"""Paints a model the way a painter would: thousands of strokes laid on the surface in 3D, from big to small.

First it scatters samples over every part and measures what a painter would see there: how the light falls, where it is
hollow, where the form turns and where things touch. Then it paints in layers. Each layer picks samples, and lays one
stroke at each."""

import cv2
import numpy as np
import trimesh
from scipy.spatial import cKDTree
from trimesh.ray.ray_pyembree import RayMeshIntersector

from .brushes import BRISTLES, BRUSHES, DAB, LINE, STROKE, lay_on_surface, spread_over_texture
from .palette import COOL, RAMPS, SHINE, WARM, rgb, tint
from .shapes import F, layered_noise, noise, through, unit, vec

DENSITY = 9000
AXES = np.eye(3, dtype=F)


def slope_of(shape, p, step=0.0025):
    """The direction in which the distance grows: the normal, when p is on the surface."""
    return unit(np.stack([shape(p + step * e) - shape(p - step * e) for e in AXES], 1))


class Painter:
    def __init__(self, model, points, faces, uv, owner, crisp=None):
        self.model, self.parts = model, model.parts
        self.points, self.faces, self.uv, self.owner = points, faces, uv, owner
        self.random = np.random.default_rng(7)
        self.index = {part.name: i for i, part in enumerate(self.parts)}
        a, b, c = (points[faces[:, k]] for k in range(3))
        normal = np.cross(b - a, c - a)
        self.area, self.face_normal = np.linalg.norm(normal, axis=1) / 2, unit(normal)
        self.normals = np.zeros_like(points)
        for i, part in enumerate(self.parts):
            mine = owner == i
            self.normals[mine] = slope_of(part.shape, points[mine], 0.004)
        # where a wall is so thin that the shape gives the wrong side, the triangles know better
        around = np.zeros_like(points)
        for k in range(3):
            np.add.at(around, faces[:, k], normal)
        around = unit(around)
        wrong = (around * self.normals).sum(1) < 0.35
        self.normals[wrong] = around[wrong]
        if crisp is not None:
            self.normals = np.where(np.isnan(crisp), self.normals, crisp).astype(F)
        self.shine = np.array([SHINE.get(part.paint, 0) for part in self.parts], F)
        self.layers = []

    # ---------- what a painter sees ----------
    def look(self):
        random = self.random
        rays = RayMeshIntersector(trimesh.Trimesh(self.points, self.faces, process=False))
        face_part = self.owner[self.faces[:, 0]]
        low = np.array([self.points[self.owner == i].min(0) for i in range(len(self.parts))])
        high = np.array([self.points[self.owner == i].max(0) for i in range(len(self.parts))])
        found = []
        for i, part in enumerate(self.parts):
            faces = np.where(face_part == i)[0]
            area = self.area[faces]
            n = int(np.clip(area.sum() * DENSITY * (1.2 if area.sum() > 0.05 else 2.5), 60, 40000))
            face = faces[random.choice(len(faces), n, p=area / area.sum())]
            u = random.random((n, 2))
            over = u.sum(1) > 1
            u[over] = 1 - u[over]
            a, b, c = (self.points[self.faces[face, k]] for k in range(3))
            p = (a * (1 - u.sum(1))[:, None] + b * u[:, :1] + c * u[:, 1:]).astype(F)
            normal = slope_of(part.shape, p, 0.003)
            wrong = (normal * self.face_normal[face]).sum(1) < 0.2
            normal[wrong] = self.face_normal[face][wrong]
            found.append(
                dict(p=p, normal=normal.astype(F), part=np.full(n, i), size=np.full(n, (high[i] - low[i]).max()))
                | self._bends(part, p, normal)
                | self._touches(i, p, low, high)
            )
        self.seen = seen = {key: np.concatenate([one[key] for one in found]) for key in found[0]}

        # how open it is to the sky: the share of random directions that get away
        n, looks = len(seen["p"]), 28
        blocked = np.zeros(n, F)
        for _ in range(looks):
            away = unit(unit(random.normal(size=(n, 3))) + seen["normal"] * 1.02)
            blocked += rays.intersects_any(seen["p"] + seen["normal"] * 0.004, away)
        open_ = 1 - blocked / looks
        near = np.hstack([seen["p"], seen["normal"] * 0.05, seen["part"][:, None] * 5.0])
        seen["open"] = open_[cKDTree(near).query(near, 10, workers=4)[1]].mean(1)

    def _bends(self, part, p, normal):
        """How much the surface bends, most and least (outwards is positive), and in which directions."""
        h = 0.006 if part.detail > 0.004 else 0.004
        up = np.where(np.abs(normal[:, 1:2]) < 0.9, [[0, 1, 0]], [[0, 0, 1]])
        a = unit(np.cross(up, normal))
        b = np.cross(normal, a)
        here = part.shape(p)

        def step(x, y):
            return part.shape((p + h * (x * a + y * b)).astype(F)) - here

        aa, bb = (step(1, 0) + step(-1, 0)) / h**2, (step(0, 1) + step(0, -1)) / h**2
        ab = (step(1, 1) - step(1, -1) - step(-1, 1) + step(-1, -1)) / (4 * h * h)
        middle, off = (aa + bb) / 2, np.sqrt(((aa - bb) / 2) ** 2 + ab**2)
        angle = 0.5 * np.arctan2(2 * ab, aa - bb)
        most = np.cos(angle)[:, None] * a + np.sin(angle)[:, None] * b
        return dict(most=middle + off, least=middle - off, most_way=most, least_way=np.cross(normal, most))

    def _touches(self, i, p, low, high):
        """How far the nearest other part is, and which way."""
        gap, way = np.full(len(p), 1.0, F), np.zeros((len(p), 3), F)
        for j, other in enumerate(self.parts):
            if j == i or np.any(low[j] > high[i] + 0.02) or np.any(high[j] < low[i] - 0.02):
                continue
            near = np.where(np.all((p > low[j] - 0.03) & (p < high[j] + 0.03), 1))[0]
            if not len(near):
                continue
            d = other.shape(p[near])
            nearer = (np.abs(d) < np.abs(gap[near])) & (d > -0.02)
            if nearer.any():
                gap[near[nearer]] = np.maximum(d[nearer], 0)
                way[near[nearer]] = slope_of(other.shape, p[near][nearer], 0.003)
        return dict(gap=gap, gap_way=way)

    def _regions(self, i, p, normal):
        """0 for a part's own paint, or the number of the region that is painted on it."""
        out = np.zeros(len(p), np.int32)
        for k, (where, _) in enumerate(self.model.regions.get(self.parts[i].name, [])):
            out[where(p, normal) < 0] = k + 1
        return out

    # ---------- colour ----------
    def _tone(self):
        """How light it is, from 0 to 1. The light is painted in: from above, darker in hollows, never even."""
        p, n = self.seen["p"], self.seen["normal"]
        tone = 0.5 + 0.27 * n[:, 1] + 0.07 * n[:, 2] + 0.05 * n[:, 0]
        tone = tone - 0.62 * (1 - self.seen["open"]) ** 1.1 + 0.07 * layered_noise(p, 5, 3) + 0.05 * noise(p, 16, 9)
        tone += 0.035 * np.clip(self.seen["most"] * 0.012, 0, 2) - 0.05 * np.clip(-self.seen["least"] * 0.012, 0, 2)
        return tone + 0.10 * (np.clip(p[:, 1] / 1.6, 0, 1) - 0.55)

    def _ramp(self, i, region, tone):
        part = self.parts[i]
        ramps = [RAMPS[part.paint]] + [RAMPS[paint] for _, paint in self.model.regions.get(part.name, [])]
        return tint(np.stack(ramps)[region], tone)

    def _colour(self, tone):
        out = np.zeros((len(tone), 3), F)
        for i, part in enumerate(self.parts):
            mine = self.seen["part"] == i
            p, n, t = self.seen["p"][mine], self.seen["normal"][mine], tone[mine]
            colour = self._ramp(i, self.seen["region"][mine], t)
            if part.paint == "crystal":  # flat facets, each in one colour
                facing = (n @ unit(vec(0.4, 0.7, 0.6))) * 0.5 + 0.5
                colour = RAMPS["crystal"][np.clip(facing * 4.2 + 0.4, 0, 4).astype(int)]
            elif part.paint == "ember":  # hot spots
                colour = RAMPS["ember"][np.clip(2.2 + 2.6 * layered_noise(p, 6, 5), 0, 3.99).astype(int)]
            elif part.paint == "copper":  # patches of green
                green = np.clip((noise(p, 5, 33) - 0.28) * 3, 0, 0.55)[:, None]
                colour = colour * (1 - green) + green * vec(0.36, 0.42, 0.40) * (0.5 + 0.8 * t[:, None])
            out[mine] = colour
        return out

    def _vary(self, colour, warmth, light, picked):
        """No two strokes have the same colour: a swing between warm and cool, and one in how light it is."""
        n, random = len(colour), self.random
        calm = np.where(self.calm[picked], 0.4, 1.0)[:, None]
        swing = random.normal(0, 1, (n, 1)) * warmth * calm
        colour = colour + swing * vec(0.9, 0.1, -1.0) * (0.4 + (colour @ vec(0.3, 0.59, 0.11))[:, None])
        return colour * (1 + random.normal(0, 1, (n, 1)) * light * calm)

    # ---------- strokes ----------
    def _pick(self, long, wide, cover, chance=None):
        """Enough samples for strokes of this size to cover every part `cover` times."""
        each = cover * self.room / (4 * long * wide)
        if chance is not None:
            each = each * chance
        return np.repeat(np.arange(len(each)), self.random.poisson(np.minimum(each, 6)))

    def _lay(
        self, picked, way, long, wide, colour, paint, brush=None, streaks=0.32, relief=0.0, tilt=0.0, shine=None,
        bend=0.25, stay=True, spread=0.0,
    ):  # fmt: skip
        """`spread`: how far strokes wander from `way`. `relief` and `tilt`: how much the paint stands out."""
        n, random = len(picked), self.random
        if not n:
            return
        seen, normal = self.seen, self.seen["normal"][picked]
        way = unit(way - normal * (way * normal).sum(1, keepdims=True)) * random.choice([-1, 1], n)[:, None]
        if spread:
            turn = random.normal(0, spread, n)[:, None]
            way = way * np.cos(turn) + np.cross(normal, way) * np.sin(turn)
        s = np.zeros((n, 22), F)
        s[:, STROKE["tilt"]] = unit(normal + random.normal(0, tilt, (n, 3))) if tilt else normal
        s[:, STROKE["at"]], s[:, STROKE["normal"]], s[:, STROKE["along"]] = seen["p"][picked], normal, way
        s[:, STROKE["long"]], s[:, STROKE["wide"]] = long, wide
        s[:, STROKE["colour"]], s[:, STROKE["paint"]] = np.clip(colour, 0, 1), paint
        s[:, STROKE["streaks"]] = np.where(self.calm[picked], streaks * 0.45, streaks)
        s[:, STROKE["relief"]] = relief
        s[:, STROKE["shine"]] = self.shine[seen["part"][picked]] if shine is None else shine
        s[:, STROKE["bend"]] = random.normal(0, bend, n)
        brushes = random.integers(0, BRISTLES, n) if brush is None else np.full(n, brush)
        # now and then a stroke runs over the border of its region
        region = np.where(random.random(n) < 0.08, -1, seen["region"][picked]) if stay else np.full(n, -1)
        self.layers.append((seen["part"][picked], s, brushes, region))

    def paint(self):
        self.look()
        seen, random = self.seen, self.random
        p, normal, part = seen["p"], seen["normal"], seen["part"]
        n = len(p)
        seen["region"], self.border, self.border_way = np.zeros(n, np.int32), np.full(n, 1.0, F), np.zeros((n, 3), F)
        self.calm = np.array([one.calm for one in self.parts])[part]
        for i, one in enumerate(self.parts):
            mine = np.where(part == i)[0]
            seen["region"][mine] = self._regions(i, p[mine], normal[mine])
            for where, _ in self.model.regions.get(one.name, []):
                far = where(p[mine], normal[mine])
                nearer = np.abs(far) < np.abs(self.border[mine])
                self.border[mine[nearer]] = far[nearer]
                self.border_way[mine[nearer]] = slope_of(lambda q, on=where, n=normal[mine]: on(q, n), p[mine], 0.003)[
                    nearer
                ]
        area = np.bincount(self.owner[self.faces[:, 0]], self.area, len(self.parts))
        self.room = (area / np.bincount(part, minlength=len(self.parts)))[part]
        self.tone = tone = self._tone()
        size = seen["size"]

        # the brush follows the form, bends around it where it turns, and drifts
        along = np.zeros((n, 3), F)
        for i, one in enumerate(self.parts):
            mine = part == i
            if one.along == "around y":
                along[mine] = np.stack([normal[mine][:, 2], 0 * p[mine][:, 0], -normal[mine][:, 0]], 1)
            elif one.along == "around z":
                along[mine] = np.cross(normal[mine], unit(p[mine] - p[mine].mean(0)))
            else:
                along[mine] = one.along
        straight = seen["least_way"] * np.sign((seen["least_way"] * along).sum(1, keepdims=True) + 1e-6)
        turns = np.clip((seen["most"] - np.maximum(seen["least"], 0)) * 0.03, 0, 1)[:, None]
        drift = np.stack([noise(p, 4, 31), noise(p, 4, 32), noise(p, 4, 33)], 1)
        flow = unit(along * (1 - 0.75 * turns) + straight * 0.9 * turns + 0.5 * drift)

        def vary_size(value, low, high, picked):
            return (value * random.uniform(low, high, n))[picked]

        # 1. block in: big strokes that cover everything, in a few flat tones
        base = self._colour(np.round(tone * 9) / 9)
        long = np.minimum(0.085, size * 0.45)
        wide = long * 0.34
        k = self._pick(long, wide, 4.0)
        self._lay(k, flow[k], vary_size(long, 0.7, 1.3, k), vary_size(wide, 0.7, 1.3, k),
                  self._vary(base[k], 0.045, 0.07, k), 0.92, relief=0.85, tilt=0.13, spread=0.45)  # fmt: skip
        # 2. form: smaller strokes in the real tones
        middle = self._colour(tone + 0.10 * noise(p, 30, 12))
        long = np.minimum(0.048, size * 0.35)
        wide = long * 0.26
        k = self._pick(long, wide, 3.2)
        k = k[random.random(len(k)) < 0.85]
        self._lay(k, flow[k], vary_size(long, 0.6, 1.4, k), vary_size(wide, 0.6, 1.4, k),
                  self._vary(middle[k], 0.04, 0.06, k), 0.85, relief=0.6, tilt=0.10, spread=0.38)  # fmt: skip
        # 3. broken colour: a few strokes of the opposite temperature
        long = np.minimum(0.040, size * 0.3)
        wide = long * 0.20
        odd = np.where((tone > 0.52)[:, None], base * 0.72 + 0.28 * WARM, base * 0.62 + 0.38 * COOL)
        patches = np.clip(1.2 + 2 * noise(p, 7, 21), 0, 2)
        k = self._pick(long, wide, 0.34, patches * np.where(self.calm, 0.35, 1))
        self._lay(k, flow[k], vary_size(long, 0.6, 1.5, k), wide[k], self._vary(odd[k], 0.03, 0.05, k), 0.62,
                  relief=0.2, spread=0.4)  # fmt: skip
        # 4. detail, only where the form turns or is hollow
        busy = np.abs(seen["most"]) * 0.012 + np.clip(-seen["least"], 0, 200) * 0.02 + (1 - seen["open"]) * 0.6 - 0.25
        long = np.minimum(0.024, size * 0.3)
        wide = long * 0.24
        k = self._pick(long, wide, 2.2, np.clip(busy, 0, 1))
        fine = self._colour(tone + 0.04 * noise(p, 50, 2))
        self._lay(k, straight[k], vary_size(long, 0.7, 1.6, k), wide[k], self._vary(fine[k], 0.03, 0.05, k), 0.85,
                  relief=0.3, tilt=0.05, spread=0.2)  # fmt: skip
        # 5. light catching the edges, with gaps in it
        edge = np.clip((seen["most"] - 26) * 0.03, 0, 1) * np.clip((tone - 0.36) * 4, 0, 1) * (noise(p, 13, 40) > -0.35)
        long, wide = np.minimum(0.026, size * 0.35), np.full(n, 0.0024)
        bright = self._colour(np.clip(tone + 0.36, 0, 0.97))
        k = self._pick(long, wide * 2.2, 1.0, edge)
        self._lay(k, seen["least_way"][k], vary_size(long, 0.6, 1.6, k), vary_size(wide, 0.6, 1.7, k), bright[k], 0.8,
                  streaks=0.2, spread=0.10, bend=0.4)  # fmt: skip
        self._ink()
        for mark in self.model.marks:
            getattr(self, f"_{mark[0]}")(*mark[1:])
        return self._bake()

    def _ink(self):
        """Drawn lines, in the deepest colour of what they are drawn on. They come and go, like a pen that skips."""
        seen, random = self.seen, self.random
        p, normal, tone, size = seen["p"], seen["normal"], self.tone, seen["size"]
        n = len(p)
        inked = np.array([not part.glows for part in self.parts])[seen["part"]]
        ink = self._colour(np.full(n, 0.03)) * 0.62 + 0.02

        def patches(frequency, seed, least):
            return np.clip((noise(p, frequency, seed) - least) * 4, 0, 1)

        def draw(k, way, long, wide, colour, paint, longer=(0.6, 1.4), wider=(1.0, 1.0), **more):
            long = (long * random.uniform(*longer, n))[k]
            self._lay(k, way[k], long, (wide * random.uniform(*wider, n))[k], colour[k], paint, **more)

        long, wide = np.minimum(0.026, size * 0.35), np.full(n, 0.0024)
        # in folds
        fold = np.clip((-seen["least"] - 22) * 0.03, 0, 1) * patches(9, 51, -0.45) * inked
        draw(self._pick(long, wide * 2.4, 1.5, fold), seen["most_way"], long, wide, ink, 0.72,
             (0.6, 1.7), (0.5, 1.6), streaks=0.2, spread=0.10, bend=0.35, shine=0)  # fmt: skip
        # where one thing meets another
        seam = np.cross(normal, seen["gap_way"])
        meets = np.clip((0.0055 - seen["gap"]) / 0.0035, 0, 1) * (np.linalg.norm(seam, axis=1) > 0.25) * inked
        draw(self._pick(long, wide * 2.4, 1.6, meets), unit(seam), long, wide, ink, 0.85,
             (0.7, 1.6), (0.8, 1.9), streaks=0.2, spread=0.05, bend=0.2, shine=0)  # fmt: skip
        # around painted regions
        border = np.clip((0.0045 - np.abs(self.border)) / 0.002, 0, 1) * patches(11, 58, -0.65)
        short = np.minimum(long, 0.016)
        draw(self._pick(short, wide * 2, 1.7, border), unit(np.cross(normal, self.border_way)), short, wide, ink, 0.8,
             (0.7, 1.5), (0.5, 1.3), streaks=0.2, spread=0.05, bend=0.1, stay=False, shine=0)  # fmt: skip
        # hatching, all in one diagonal and in patches: dark in the shadows, light on the lit side
        diagonal = vec(0.75, 0.45, 0.5)
        lines = (np.sin((p @ diagonal) * 2 * np.pi / 0.0165) > 0.72) * inked * (size > 0.12) * 3
        way, long, room = unit(np.cross(normal, diagonal[None]) + 1e-6), np.full(n, 0.034), np.full(n, 0.0045)
        shadow = np.clip((0.40 - tone) * 5, 0, 1) * patches(5, 61, 0.02) * lines
        draw(self._pick(long, room, 1.5, shadow), way, long, np.full(n, 0.0017), ink, 0.55,
             brush=LINE, spread=0.05, bend=0.3, shine=0)  # fmt: skip
        light = np.clip((tone - 0.62) * 5, 0, 1) * patches(5, 71, 0.10) * lines
        draw(self._pick(long, room, 1.0, light), way, long, np.full(n, 0.0019),
             self._colour(np.clip(tone + 0.22, 0, 0.95)), 0.5, (0.5, 1.2), spread=0.05, bend=0.3)  # fmt: skip

    # ---------- marks from the model file ----------
    def _drop(self, part, points, towards):
        """Moves points along a direction until they are on the surface of a part."""
        shape = self.parts[self.index[part]].shape
        p, towards = np.array(points, F), unit(np.asarray(towards, F))
        for _ in range(90):
            far = shape(p)
            p = p + towards * (far * 0.75)[:, None]
            if np.abs(far).max() < 2e-4:
                break
        return p, slope_of(shape, p), np.abs(shape(p)) < 0.003

    def _line(self, part, points, towards, width, colour):
        p, normal, hit = self._drop(part, through(points, 2) if len(points) > 1 else points, towards)
        step = p[1:] - p[:-1]
        far, normal, hit = np.linalg.norm(step, axis=1), unit(normal[:-1] + normal[1:]), hit[1:] & hit[:-1]
        s = np.zeros((len(step), 22), F)
        s[:, STROKE["at"]], s[:, STROKE["normal"]] = (p[:-1] + p[1:]) / 2, normal
        s[:, STROKE["along"]] = unit(step - normal * (step * normal).sum(1, keepdims=True))
        s[:, STROKE["long"]], s[:, STROKE["wide"]] = np.maximum(far * 0.5 * 1.25, width), width
        s[:, STROKE["colour"]], s[:, STROKE["paint"]] = rgb(colour)[0], 1
        self._mark(part, s[hit], LINE)

    def _dot(self, part, point, towards, radius, colour):
        p, normal, hit = self._drop(part, [point], towards)
        up = vec(0, 1, 0) if abs(normal[0][1]) < 0.9 else vec(1, 0, 0)
        s = np.zeros((1, 22), F)
        s[:, STROKE["at"]], s[:, STROKE["normal"]], s[:, STROKE["along"]] = p, normal, unit(np.cross(up, normal[0]))
        s[:, STROKE["long"]] = s[:, STROKE["wide"]] = radius
        s[:, STROKE["colour"]], s[:, STROKE["paint"]] = rgb(colour)[0], 1
        self._mark(part, s[hit], DAB)

    def _mark(self, part, strokes, brush):
        n = len(strokes)
        self.layers.append((np.full(n, self.index[part]), strokes, np.full(n, brush), np.full(n, -1)))

    # ---------- onto the texture ----------
    def _bake(self):
        """Lays all strokes. Returns the pictures: colour, bumps (as a normal map) and shine."""
        size, count = self.model.pixels, len(self.parts)
        values = np.hstack([self.points, self.normals]).astype(F)
        part_map, face_map, values = spread_over_texture(self.uv, self.faces, self.owner, values, size)
        rows, columns = np.where(part_map >= 0)
        part = part_map[rows, columns].astype(np.int32)
        p, normal = values[rows, columns, :3], unit(values[rows, columns, 3:])

        # sort the texels into small cubes, part by part
        cell = 0.02
        corner = np.array([p[part == i].min(0) for i in range(count)], F) - 1e-4
        cells = np.array([np.floor((p[part == i].max(0) - corner[i]) / cell) + 1 for i in range(count)]).astype(
            np.int64
        )
        part_cell = np.concatenate([[0], np.cumsum(cells.prod(1))])
        c = np.minimum(np.floor((p - corner[part]) / cell).astype(np.int64), cells[part] - 1)
        key = part_cell[part] + (c[:, 0] * cells[part, 1] + c[:, 1]) * cells[part, 2] + c[:, 2]
        order = np.argsort(key, kind="stable")
        p, normal, part, rows, columns = p[order], normal[order], part[order], rows[order], columns[order]
        cell_start = np.concatenate([[0], np.cumsum(np.bincount(key, minlength=part_cell[-1]))])

        region, colour = np.zeros(len(part), np.int32), np.zeros((len(part), 3), F)
        for i in range(count):
            mine = part == i
            region[mine] = self._regions(i, p[mine], normal[mine])
            colour[mine] = self._ramp(i, region[mine], np.full(mine.sum(), 0.4))
        shine, bumps = self.shine[part].copy(), normal.copy()
        for owner, strokes, brushes, regions in self.layers:
            by_part = np.argsort(owner, kind="stable")
            first = np.searchsorted(owner[by_part], np.arange(count + 1))
            lay_on_surface(
                p, normal, region, order, cell_start, cells, corner, cell, part_cell[:-1],
                strokes[by_part].astype(F), regions[by_part].astype(np.int32), brushes[by_part].astype(np.int32), first,
                colour, bumps, shine, BRUSHES,
            )  # fmt: skip

        def picture(value, empty):
            """The texels as a picture, with the paint running on a little past the seams."""
            out = np.zeros((size, size, value.shape[1]), F)
            out[rows, columns] = value
            filled, box = part_map >= 0, np.ones((3, 3), F)
            for _ in range(5):
                weight = cv2.filter2D(filled.astype(F), -1, box)
                total = cv2.filter2D(out * filled[..., None], -1, box).reshape(size, size, -1)
                new = ~filled & (weight > 0)
                out[new] = total[new] / weight[new][:, None]
                filled = filled | new
            out = (np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8)
            out[~filled] = empty
            return out

        bumps = self._in_texture_space(unit(bumps), normal, face_map[rows, columns], rows, columns)
        return dict(
            base=picture(np.clip(colour, 0, 1), (90, 80, 84)),
            normal=picture(bumps * 0.5 + 0.5, (128, 128, 255)),
            gloss=picture(shine[:, None], 0)[..., 0],
        )

    def _in_texture_space(self, bumps, normal, face, rows, columns):
        a, b, c = (self.faces[:, k] for k in range(3))
        e1, e2 = self.points[b] - self.points[a], self.points[c] - self.points[a]
        u1, u2 = self.uv[b] - self.uv[a], self.uv[c] - self.uv[a]
        side = np.sign(u1[:, 0] * u2[:, 1] - u2[:, 0] * u1[:, 1] + 1e-20)[:, None]
        right, down = np.zeros_like(self.points), np.zeros_like(self.points)
        for k in range(3):
            np.add.at(right, self.faces[:, k], (e1 * u2[:, 1:] - e2 * u1[:, 1:]) * side)
            np.add.at(down, self.faces[:, k], (e2 * u1[:, :1] - e1 * u2[:, :1]) * side)
        right = unit(right - self.normals * (right * self.normals).sum(1, keepdims=True))
        hand = np.sign((np.cross(self.normals, right) * down).sum(1) + 1e-20)
        _, _, right = spread_over_texture(self.uv, self.faces, self.owner, right.astype(F), self.model.pixels)
        right = right[rows, columns]
        right = unit(right - normal * (right * normal).sum(1, keepdims=True))
        down = np.cross(normal, right) * hand[self.faces[face, 0]][:, None]
        return np.stack([(bumps * right).sum(1), (bumps * down).sum(1), (bumps * normal).sum(1)], 1)
