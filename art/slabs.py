"""Slabs of layered rock, for a world that is built from them:   mise run art-slabs
A slab lies flat, with the middle of its top at the origin. One unit is a metre. They share two painted sheets, one for
what lies flat and one for broken sides, so what is made here is only their shape."""

import json
import subprocess
from pathlib import Path

import numpy as np

HERE = Path(__file__).parent
TAU = 2 * np.pi

"""Of each slab: its sides (which way each faces in degrees, how far from the middle it is, and how much further out every
next layer comes), how thick its layers are from the top down, and of a layer that isn't whole, the pieces that are left,
each cut off by sides of its own."""
SLABS = dict(
    # a wide floor to build on, with stairs on two sides and cliffs on the others
    slab1=(
        [(8, 13.5, 0.05), (62, 10.4, 0.9), (118, 11.2, 1.15), (171, 14.2, 0.05), (228, 10.6, 0.05), (301, 11.6, 0.15)],
        [0.40, 0.42, 0.30, 0.44, 0.85, 0.35, 1.15, 0.9],
        {0: [[(205, 6.2)], [(25, -6.7)]]},
    ),
    # long, with a point: it also stands on its end
    slab2=(
        [(28, 11.6, 0.1), (84, 5.4, 0.12), (150, 9.8, 1.0), (196, 11.4, 0.9), (262, 5.8, 0.05), (318, 11.0, 0.05)],
        [0.34, 0.26, 0.42, 0.75, 0.3, 0.9],
        {0: [[(182, 5.6)]]},
    ),
    # a hill: a small top, and broad steps down on one side
    slab3=(
        [(15, 5.6, 0.9), (75, 5.2, 1.35), (131, 5.8, 1.2), (190, 5.2, 0.5), (246, 5.0, 0.05), (310, 5.4, 0.1)],
        [0.42, 0.40, 0.44, 0.38, 0.44, 0.42, 1.3],
        {},
    ),
    # broken in two, with one half lower than the other
    slab4=(
        [(35, 7.6, 0.1), (100, 6.6, 0.75), (160, 8.2, 0.1), (222, 6.2, 0.05), (287, 7.0, 0.9)],
        [0.38, 0.36, 0.5, 0.7, 0.55],
        {0: [[(248, -0.4)]], 1: [[(248, -0.4)], [(68, -0.2)]], 2: [[(248, 0.1)], [(68, -0.5)]]},
    ),
    # thin and flat
    slab5=(
        [(0, 5.6, 0.3), (70, 5.0, 0.05), (128, 5.4, 0.7), (205, 6.0, 0.1), (278, 4.4, 0.05)],
        [0.30, 0.24, 0.42, 0.6],
        {},
    ),
    # a shard
    slab6=([(20, 3.6, 0.05), (112, 2.3, 0.35), (196, 4.4, 0.1), (268, 2.5, 0.05)], [0.26, 0.34, 0.2, 0.7], {}),
)

"""What the shader knows about a point: how many metres it is from the edge that a line is drawn along, up to FAR, and how
light it is there. Edges that are worn off are the lightest."""
FAR = 4.0
WORN, TOP, LEDGE, SIDE, FOOT, UNDER = 1.0, 0.85, 0.30, 0.68, 0.42, 0.22


def corner(way_a, far_a, way_b, far_b):
    return np.linalg.solve(np.array([way_a, way_b]), np.array([far_a, far_b]))


def convex(ways, far):
    """The sides of a convex shape in order, without those that the others cut off, and the corner where each starts."""
    order = np.argsort(np.arctan2(ways[:, 1], ways[:, 0]))
    ways, far = ways[order], far[order]
    outline = [np.array(p, float) for p in ((-99, -99), (99, -99), (99, 99), (-99, 99))]
    for way, reach in zip(ways, far):
        kept = []
        for a, b in zip(outline, outline[1:] + outline[:1]):
            here, there = a @ way - reach, b @ way - reach
            if here <= 0:
                kept.append(a)
            if here * there < 0:
                kept.append(a + (b - a) * here / (here - there))
        outline = kept
    middles = [(a + b) / 2 for a, b in zip(outline, outline[1:] + outline[:1])]
    used = [k for k in range(len(far)) if any(abs(middle @ ways[k] - far[k]) < 1e-6 for middle in middles)]
    ways, far = ways[used], far[used]
    return ways, far, np.array([corner(ways[k - 1], far[k - 1], ways[k], far[k]) for k in range(len(far))])


class Skin:
    """Triangles between rings of points around the same middle. Every point also knows its distance to an edge and its light."""

    def __init__(self):
        self.points, self.known, self.faces, self.count = [], [], [], 0

    def _add(self, flat, high, edge, light):
        n = len(flat)
        self.points.append(np.stack([flat[:, 0], np.broadcast_to(high, n), flat[:, 1]], 1))
        self.known.append(np.stack([np.broadcast_to(np.clip(edge / FAR, 0, 1), n), np.full(n, light)], 1))
        self.count += n
        return np.arange(self.count - n, self.count)

    def band(self, above, below, edges, lights):
        """Fills in between two rings, the first of which is above the other when you look at it from outside."""
        (a, high_a), (b, high_b) = above, below
        middle = (a if len(a) < len(b) else b).mean(0)
        turn_a, turn_b = (np.arctan2(*(ring - middle).T[::-1]) for ring in (a, b))
        first = np.argmin(np.abs(np.angle(np.exp(1j * (turn_b - turn_a[0])))))
        b, turn_b = np.roll(b, -first, 0), np.roll(turn_b, -first)
        if np.ndim(high_b):
            high_b = np.roll(high_b, -first)
        i, j = self._add(a, high_a, edges[0], lights[0]), self._add(b, high_b, edges[1], lights[1])
        turn_a, turn_b = (np.unwrap(np.append(turn, turn[0])) for turn in (turn_a, turn_b))
        turn_b += np.round((turn_a[0] - turn_b[0]) / TAU) * TAU
        x = y = 0
        while x < len(i) or y < len(j):
            if y == len(j) or (x < len(i) and turn_a[x + 1] <= turn_b[y + 1]):
                self.faces.append((i[x], i[(x + 1) % len(i)], j[y % len(j)]))
                x += 1
            else:
                self.faces.append((j[(y + 1) % len(j)], j[y], i[x % len(i)]))
                y += 1

    def fill(self, ring, light, up):
        flat, high = ring
        middle = flat.mean(0)[None]
        i, (m,) = self._add(flat, high, 0, light), self._add(middle, np.mean(high), FAR, light)
        self.faces += [(a, m, b) if up else (b, m, a) for a, b in zip(i, np.roll(i, -1))]


class Layer:
    """One step of a slab, to walk on and to bump into: a convex outline, and how high it is."""

    def __init__(self, sides, top, bottom, random):
        ways = np.array([(np.cos(a), np.sin(a)) for a, _ in sides])
        self.ways, self.far, self.outline = convex(ways, np.array([far for _, far in sides], float))
        self.top, self.bottom, self.sheets = top, bottom, []
        while top - bottom > 1e-6:
            thick = random.uniform(0.10, 0.36)
            under = bottom if top - thick - bottom < 0.13 else top - thick
            worn = 0 if top == self.top else random.choice([random.uniform(0.0, 0.05), random.uniform(0.08, 0.20)])
            self.sheets.append(self._sheet(top, under, worn, random))
            top = under

    def _sheet(self, top, bottom, worn, random):
        """A thin sheet of it. Along its sides chunks broke off, a little further in or out."""
        chips = []
        for k, way in enumerate(self.ways):
            along = np.array([-way[1], way[0]])
            start, end = self.outline[k] @ along, self.outline[(k + 1) % len(self.far)] @ along
            pieces = max(1, round((end - start) / random.uniform(1.8, 4.2)))
            breaks = np.linspace(start, end, pieces + 1)[1:-1]
            breaks = breaks + random.uniform(-0.3, 0.3, len(breaks)) * (end - start) / pieces
            far = random.uniform(-0.10, 0.06, pieces) - 0.12 * (random.random(pieces) < 0.14) - worn
            half = random.uniform(0.03, 0.14, len(breaks))
            chips.append((np.stack([breaks - half, breaks + half], 1).ravel(), np.repeat(far, 2)))
        points, out = [], []
        for k, (places, far) in enumerate(chips):
            way, after = self.ways[k], (k + 1) % len(self.far)
            along, beyond = np.array([-way[1], way[0]]), self.ways[after]
            points += [way * (self.far[k] + chip) + along * at for at, chip in zip(places, far[1:])]
            points.append(corner(way, self.far[k] + far[-1], beyond, self.far[after] + chips[after][1][0]))
            out += [way] * len(places) + [(way + beyond) / np.linalg.norm(way + beyond)]
        return np.array(points), np.array(out), top, bottom

    def hidden(self, others):
        """The part of it that the largest of these layers lies on, or None. A little smaller, so that nothing shows through."""
        if not others:
            return None
        other = max(others, key=lambda layer: np.prod(np.ptp(layer.outline, axis=0)))
        ways, far = np.vstack([self.ways, other.ways]), np.concatenate([self.far - 0.45, other.far - 0.5])
        try:
            outline = convex(ways, far)[2]
        except (IndexError, ValueError, np.linalg.LinAlgError):
            return None
        return outline if len(outline) > 2 and np.ptp(outline, axis=0).min() > 1 else None

    def build(self, skin, level, above, below, random):
        """Its skin, without what the layers above and below it hide. Close by (0) it has all its sheets, further off (1) it
        is one piece, and from space (2) its sides are straight."""
        if level == 2:
            first = last = self.outline
            skin.band((first, self.top), (last, self.bottom), (self.top - self.bottom, 0), (SIDE, FOOT))
        else:
            last = None
            for rim, out, top, bottom in self.sheets if level == 0 else [(*self.sheets[0][:3], self.bottom)]:
                bevel = random.uniform(0.03, 0.11, len(rim))
                lean = random.uniform(-0.05, 0.07, len(rim)) * min(1, (top - bottom) / 0.3)
                flat, edge = rim - out * bevel[:, None], top - bevel * random.uniform(0.5, 1.1, len(rim))
                if last is None:
                    first = flat
                else:
                    skin.band((last, top), (flat, top), (0, 0.1), (FOOT, SIDE))
                last = rim + out * lean[:, None]
                skin.band((flat, top), (rim, edge), (0.1, 0.1), (WORN, WORN))
                skin.band((rim, edge), (last, bottom), (edge - bottom, 0), (SIDE, FOOT))
        hole = self.hidden(above)
        if hole is None:
            skin.fill((first, self.top), TOP, True)
        else:
            skin.band((hole, self.top), (first, self.top), (1.5, 0), (LEDGE, TOP))
        hole = self.hidden(below)
        if hole is None:
            skin.fill((last, self.bottom), UNDER, False)
        elif level < 2:
            skin.band((last, self.bottom), (hole, self.bottom), (0.3, 1), (UNDER, UNDER))


def slab(sides, layers, pieces, random):
    """Its layers, from the top down."""
    out, top = [], 0.0
    for k, thick in enumerate(layers):
        found = []
        for angle, far, stair in sides:
            turn, shift = (random.normal(0, 3.5), random.uniform(-0.3, 0.3)) if k else (0, 0)
            found.append((np.radians(angle + turn), far + stair * k + shift))
        # a corner or two that broke off
        for i in random.permutation(len(sides))[: random.integers(1, 3)]:
            (a, far_a), (b, far_b) = found[i], found[(i + 1) % len(sides)]
            ways = [np.array([np.cos(angle), np.sin(angle)]) for angle in (a, b)]
            if abs(np.linalg.det(ways)) < 0.3:
                continue
            tip, angle = corner(ways[0], far_a, ways[1], far_b), np.angle(np.exp(1j * a) + np.exp(1j * b))
            angle += random.uniform(-0.3, 0.3)
            deep = random.uniform(0.05, 0.22) * np.linalg.norm(tip) * 0.6
            found.append((angle, tip @ np.array([np.cos(angle), np.sin(angle)]) - deep))
        for piece in pieces.get(k, [[]]):
            out.append(Layer(found + [(np.radians(angle), far) for angle, far in piece], top, top - thick, random))
        top -= thick
    return out


def flat_normals(points, faces, degrees=28):
    """Points with a normal, one copy for each side of an edge, so that the light doesn't bend around it."""
    corners = points[faces]
    across = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
    normals = across / np.maximum(np.linalg.norm(across, axis=1, keepdims=True), 1e-12)
    meets = [[] for _ in points]
    for face, triangle in enumerate(faces):
        for point in triangle:
            meets[point].append(face)
    keys, place = {}, np.zeros_like(faces)
    for face, triangle in enumerate(faces):
        for side, point in enumerate(triangle):
            near = [other for other in meets[point] if normals[other] @ normals[face] > np.cos(np.radians(degrees))]
            normal = across[near].sum(0)
            normal = normal / max(np.linalg.norm(normal), 1e-12)
            key = (point, *np.round(normal * 24).astype(int))
            place[face, side] = keys.setdefault(key, (len(keys), point, normal))[0]
    return place, np.array([point for _, point, _ in keys.values()]), np.array([normal for *_, normal in keys.values()])


def build(name, seed):
    layers = slab(*SLABS[name], np.random.default_rng(seed))
    position, normal, uv, lods, count = [], [], [], [], 0
    for level in range(3):
        random, skin = np.random.default_rng(seed + 50), Skin()
        for layer in layers:
            above = [other for other in layers if abs(other.bottom - layer.top) < 0.01]
            below = [other for other in layers if abs(other.top - layer.bottom) < 0.01]
            layer.build(skin, level, above, below, random)
        points, known, faces = np.vstack(skin.points), np.vstack(skin.known), np.array(skin.faces)
        a, b, c = (points[faces[:, k]] for k in range(3))
        faces = faces[np.linalg.norm(np.cross(b - a, c - a), axis=1) > 1e-5]
        faces, copied, normals = flat_normals(points, faces)
        position.append(points[copied])
        normal.append(normals)
        uv.append(known[copied])
        lods.append((faces + count).ravel().tolist())
        count += len(copied)
    model = {
        key: np.vstack(value).ravel().round(5).tolist()
        for key, value in dict(position=position, normal=normal, uv=uv).items()
    }
    model |= dict(groups=[dict(name="paint", index=[i for lod in lods for i in lod], lods=lods)], levels=None)
    model["layers"] = [
        dict(outline=layer.outline.round(3).tolist(), top=round(layer.top, 3), bottom=round(layer.bottom, 3))
        for layer in layers
    ]
    (HERE / "out" / f"{name}.json").write_text(json.dumps(model))


if __name__ == "__main__":
    (HERE / "out").mkdir(exist_ok=True)
    for seed, name in enumerate(SLABS):
        build(name, seed + 1)
    subprocess.run(["bun", HERE / "pack.ts", *SLABS], check=True)
