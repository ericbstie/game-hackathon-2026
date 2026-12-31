"""The lightning of Tempest and the clouds it comes out of:   mise run art-storm
A bolt is a list of straight pieces, in metres from its foot, y up. A cloud is made around the place where a bolt goes in,
and there are fewer of them than bolts: they are used again, turned and in another size."""

import json
import time

import numba as nb
import numpy as np
from scipy.spatial.transform import Rotation

from kit.rock import HERE, finish, mesh_of, pack, solid
from kit.shapes import F, noise, smooth_max, smooth_min, unit
from planets import tempest
from planets.tempest import BOLTS, HIGH, RADIUS

"""Of every bolt: which cloud it comes from, how large that is, how far it is turned, how high it hangs, how thick the bolt
is, and what makes it different from the others."""
STORMS = [
    ("tower", 1.0, 200, 43, 0.42, 21),
    ("anvil", 1.0, 40, 24, 0.26, 12),
    ("heap", 1.15, 250, 27, 0.26, 13),
    ("heap", 0.85, 100, 21, 0.22, 14),
    ("anvil", 1.2, 160, 31, 0.28, 15),
    ("heap", 1.0, 10, 23, 0.22, 16),
    ("anvil", 0.9, 300, 25, 0.26, 17),
]
WIDE = dict(tower=34, anvil=21, heap=17)
"""What a coil fits around: half as thick as it is, and how long."""
ROD, LONG = 0.22, 2.4


def turn(way):
    """The columns are where x, y and z of a bolt point."""
    x = unit(np.cross(way, (0.23, 0.4, 1)))
    return np.stack([x, way, np.cross(x, way)], 1).astype(float)


# ---------- lightning ----------
class Bolt:
    def __init__(self, which):
        self.way, self.random, self.pieces = BOLTS[which].astype(float), np.random.default_rng(STORMS[which][5]), []
        self.turn = turn(self.way)
        self.foot = self.way * (RADIUS + HIGH)

    def add(self, points, thick, **more):
        for a, b, start, end in zip(points, points[1:], thick, thick[1:]):
            self.pieces.append(dict(a=np.array(a, float), b=np.array(b, float), r=(start, end)) | more)

    def on_ground(self, x, z, above):
        way = unit(self.foot + self.turn @ (x, 0, z))
        return self.turn.T @ (way * (RADIUS + tempest.height(way[None].astype(F))[0] + above) - self.foot)

    def jagged(self, a, b, start, end, count, wild):
        """Straight pieces with sharp turns, from one place to another."""
        random, way = self.random, np.asarray(b, float) - a
        far = np.linalg.norm(way)
        side = unit(np.cross(way, random.normal(size=3)))
        k = np.linspace(0, 1, count + 1)
        k[1:-1] += random.normal(size=count - 1) * 0.2 / count
        off = random.normal(size=(count + 1, 2)) * wild * far / count
        off[0] = off[-1] = 0
        off[1::2] *= -1
        points = a + way * k[:, None] + side * off[:, :1] + unit(np.cross(way, side)) * off[:, 1:]
        return points, start + (end - start) * k

    def rods(self, foot, lean, count, start=1.5):
        """Up from the ground, with places for a coil. Returns where it ends."""
        random = self.random
        at = np.array([foot[0], -0.6, foot[1]])
        around = random.uniform(0, 6.3)
        for i in range(count):
            wide = 1.3 if i else 0.1
            to = (
                np.array([foot[0], start, foot[1]])
                if i == 0
                else at + (np.cos(around) * wide, 0.75, np.sin(around) * wide)
            )
            self.add([at, to], [ROD * 1.3 if i == 0 else ROD, ROD])
            around += 2.4 + random.normal() * 0.3
            way = unit(np.array([lean[0] + 0.42 * np.cos(around), 1, lean[1] + 0.42 * np.sin(around)]))
            at = to + way * LONG
            self.add([to, at], [ROD, ROD], slot=True)
            if at[1] > 5:  # a fork that went nowhere
                off = around + random.uniform(1.5, 4.5)
                end = at + np.array([np.cos(off), random.uniform(-0.5, 0.3), np.sin(off)]) * random.uniform(2.5, 4.5)
                self.add(*self.jagged(at, end, ROD * 0.5, 0.03, 4, 0.5))
        return at

    def roots(self, foot, count, far):
        """Out over the ground, along with the glass in it."""
        random = self.random
        for k in range(count):
            around = (k + random.normal() * 0.15) / count * 2 * np.pi
            reach = np.linspace(0.3, far * random.uniform(0.7, 1.1), 6)
            around = around + np.cumsum(random.normal(size=6) * 0.17)
            points = [
                self.on_ground(foot[0] + np.cos(a) * q, foot[1] + np.sin(a) * q, 0.02 + max(0, 0.7 - q) * 0.6)
                for a, q in zip(around, reach)
            ]
            thick = np.linspace(0.13, 0.03, 6)
            self.add(points, thick)
            x, _, z = points[3]
            aside = around[3] + random.choice([-1, 1]) * 0.8
            q = random.uniform(1.5, 3)
            self.add([points[3], self.on_ground(x + np.cos(aside) * q, z + np.sin(aside) * q, 0.03)], [0.07, 0.03])

    def crown(self, start, high, wide, thick, start_thick):
        """From there up into the cloud, with branches that fork again."""
        random = self.random
        top = np.array([random.normal() * wide * 0.05, high + 5, random.normal() * wide * 0.05])
        count = max(5, round((high - start[1]) / 2.4))
        trunk, radii = self.jagged(start, top, start_thick, thick * 0.6, count, 0.42)
        radii[1:] = np.maximum(radii[1:], thick * np.linspace(0.95, 0.6, count))
        self.add(trunk, radii)
        for i in range(1, count):
            for _ in range(2):
                around, reach = random.uniform(0, 6.3), wide * random.uniform(0.3, 0.75)
                up = min(trunk[i][1] + random.uniform(0.5, 1.0) * (high - trunk[i][1]) + 4, high + 4)
                if random.random() < 0.25:  # one that never got there
                    up, reach = trunk[i][1] + random.uniform(-0.05, 0.3) * (high - trunk[i][1]), reach * 0.7
                end = trunk[i] * (1, 0, 1) + (np.cos(around) * reach, up, np.sin(around) * reach)
                branch, size = self.jagged(trunk[i], end, radii[i] * 0.6, radii[i] * 0.2, 6, 0.46)
                self.add(branch, size)
                for _ in range(3):
                    j, way = random.integers(1, 6), end - trunk[i]
                    far = np.linalg.norm(way)
                    to = branch[j] + unit(way / far + random.normal(size=3) * 0.7) * far * random.uniform(0.18, 0.4)
                    to[1] = max(to[1], 9)
                    self.add(*self.jagged(branch[j], to, size[j] * 0.6, 0.03, 3, 0.5))

    def across(self, start, to, thick):
        """Over to the cloud of another bolt."""
        random, k = self.random, np.linspace(0, 1, 13)[:, None]
        a, b = self.foot + self.turn @ start, self.foot * 0 + to
        long = np.linalg.norm(a) * (1 - k) + np.linalg.norm(b) * k + 7 * np.sin(k * np.pi)
        points = unit(a * (1 - k) + b * k) * long + random.normal(size=(13, 3)) * 2.4 * np.sin(k * np.pi)
        points = (points - self.foot) @ self.turn
        size = thick * (1 - k[:, 0]) + 0.2 * k[:, 0]
        self.add(points, size)
        for i in range(2, 12):
            if random.random() < 0.7:
                end = points[i] + (unit(points[-1] - points[0]) * 0.6 + random.normal(size=3) * 0.6) * random.uniform(
                    5, 11
                )
                self.add(*self.jagged(points[i], end, size[i] * 0.5, 0.03, 4, 0.45))

    def file(self):
        def row(piece):
            return [
                *piece["a"].round(3).tolist(),
                *piece["b"].round(3).tolist(),
                *(round(float(r), 3) for r in piece["r"]),
            ]

        pieces = sorted(self.pieces, key=lambda piece: "slot" not in piece)
        return dict(
            position=self.foot.round(3).tolist(),
            quaternion=Rotation.from_matrix(self.turn).as_quat().round(6).tolist(),
            slots=sum("slot" in piece for piece in pieces),
            pieces=[row(piece) for piece in pieces],
        )


def bolt(which):
    cloud, size, _, high, thick, _ = STORMS[which]
    out, wide = Bolt(which), WIDE[cloud] * size
    if which:
        out.roots((0, 0), 5, 8)
        out.crown(out.rods((0, 0), (0, 0), 3), high, wide, thick, ROD)
        return out
    # the largest came down in three strands, that meet high up
    for k in range(3):
        around = 0.5 + k * 2 * np.pi / 3
        foot = np.array([np.cos(around), np.sin(around)]) * 5.4
        out.roots(foot, 4, 6)
        end = out.rods(foot, -foot / 5.4 * 0.10, 1, 2.2)
        out.add(*out.jagged(end, (foot[0] * 0.08, 14.5 + k, foot[1] * 0.08), ROD, 0.3, 6, 0.4))
    out.crown(np.array([0, 14.0, 0]), high, wide, thick, 0.4)
    for other in (1, 2, 4):
        away = out.turn.T @ BOLTS[other]
        start = np.array([away[0], 0, away[2]]) / np.hypot(away[0], away[2]) * wide * 0.45 + (0, high + 5, 0)
        out.across(start, BOLTS[other] * (RADIUS + STORMS[other][3] + 9), 0.3)
    return out


# ---------- clouds ----------
@nb.njit(parallel=True, fastmath=True, cache=True)
def _puffs(p, balls, soft):
    out = np.empty(len(p), np.float32)
    for q in nb.prange(len(p)):
        best = 60.0
        for i in range(len(balls)):
            x, y, z = p[q, 0] - balls[i, 0], p[q, 1] - balls[i, 1], p[q, 2] - balls[i, 2]
            d = np.sqrt(x * x + y * y + z * z) - balls[i, 3]
            if d > best + soft:
                continue
            h = max(soft - abs(best - d), 0.0) / soft
            best = min(best, d) - h * h * soft * 0.25
        out[q] = best
    return out


def cloud(name, seed):
    """A thunderhead: towers that boil up from a dark flat base. Its middle is where that base is."""
    random, wide = np.random.default_rng(seed), WIDE[name]
    tall = wide * dict(tower=1.05, anvil=0.8, heap=0.9)[name]
    large, wind = [], random.uniform(0, 6.3)

    def put(out, around, up, size, drift=0.0):
        x, z = np.cos(around) * out + np.cos(wind) * drift, np.sin(around) * out + np.sin(wind) * drift
        large.append((x, up, z, size))

    for _ in range(int(24 + wide)):  # a broad shelf at the bottom
        size = wide * random.uniform(0.11, 0.19)
        put(
            wide * random.random() ** 0.5 * 0.86,
            random.uniform(0, 6.3),
            wide * 0.09 + size * random.uniform(0.2, 0.7),
            size,
        )
    for k in range(dict(tower=8, anvil=5, heap=7)[name]):  # towers of different heights
        out = wide * (0.08 if k == 0 else random.uniform(0.22, 0.6))
        around, top = random.uniform(0, 6.3), tall * (1 if k == 0 else random.uniform(0.35, 0.75))
        size = wide * (0.38 if k == 0 else random.uniform(0.19, 0.28))
        for f in np.linspace(0, 1, 7):
            swell = size * (0.95 - 0.22 * f + 0.25 * np.sin(f * 9 + k))
            put(out + random.normal() * wide * 0.05, around, wide * 0.16 + (top - size) * f, swell)
    if name != "heap":  # what the wind blew out over the top
        for _ in range(int(12 + wide * 0.8)):
            f, side = random.uniform(-0.35, 1), random.normal() * 0.2
            size = wide * random.uniform(0.13, 0.2) * (1.1 - 0.45 * max(f, 0))
            put(wide * abs(side), wind + np.sign(side) * np.pi / 2, tall * (0.97 + 0.05 * f), size, wide * f * 0.95)
    large = np.array(large, F)
    curls = [
        (*(place + way * size * 0.9), size * random.uniform(0.24, 0.44))
        for *place, size in large
        for way in unit(random.normal(size=(8, 3)) + (0, 0.3, 0))
    ]
    curls = np.array(curls, F)
    sag = [
        (wide * random.uniform(0.05, 0.75), random.uniform(0, 6.3), random.uniform(0.07, 0.13))
        for _ in range(int(16 + wide))
    ]
    sag = np.array([(np.cos(a) * q, wide * 0.05, np.sin(a) * q, r * wide) for q, a, r in sag], F)

    def shape(p):
        d = smooth_min(_puffs(p, large, wide * 0.06), _puffs(p, curls, wide * 0.018), by=wide * 0.014)
        d = smooth_max(d, wide * 0.04 - p[:, 1] + 0.5 * noise(p, 0.22, 5), wide * 0.05)
        d = smooth_min(d, _puffs(p, sag, 0.5), by=1.2)
        return (d + 0.16 * wide / 18 * noise(p, 7 / wide, 6)).astype(F)

    return shape, (large[:, :3] - large[:, 3:] * 1.5).min(0) - 2, (large[:, :3] + large[:, 3:] * 1.5).max(0) + 2


if __name__ == "__main__":
    start = time.time()
    file = dict(bolts=[bolt(which).file() for which in range(len(BOLTS))], clouds=[])
    for (name, size, around, high, *_), way in zip(STORMS, BOLTS):
        there = turn(way.astype(float)) @ Rotation.from_euler("y", around, degrees=True).as_matrix()
        quaternion = Rotation.from_matrix(there).as_quat().round(6).tolist()
        position = (way.astype(float) * (RADIUS + HIGH + high)).round(3).tolist()
        file["clouds"].append(dict(name=name, scale=size, position=position, quaternion=quaternion))
    (HERE.parent / "assets" / "planets" / "storm.json").write_text(json.dumps(file, separators=(",", ":")))
    print([len(one["pieces"]) for one in file["bolts"]])
    for name, seed, triangles in (("tower", 121, 9000), ("anvil", 112, 5500), ("heap", 113, 5500)):
        shape, low, high = cloud(name, seed)
        wide = WIDE[name]
        fine = wide / 45
        levels = [mesh_of(shape, low, high, fine * (1 + k * 0.7), int(triangles / 3**k)) for k in range(3)]
        solid(name, shape, levels[0], (0, 0, 0), np.eye(3), cell=1.0, unit_=0.03)
        lamps = [(0, -1.0, 0, 1.7, wide * 0.42), (0, -wide * 0.35, 0, 1.0, wide * 0.6)]
        pack(name, [finish("cloud", levels, levels[0], lamps, soft=60, far=wide * 0.5)], lamps)
        print(
            f"{time.time() - start:.0f}s",
            name,
            [len(mesh.faces) for mesh in levels],
            levels[0].bounds.round(1).tolist(),
        )
