"""The frozen whale of Cinder: lava that leapt out of the volcano and turned to obsidian in mid-air:   mise run art-whale
It is made in metres, with the origin on the ground below its middle, y up, and x away from the volcano. The planet is
round, so everything is written down as if its ground were flat: how far ahead, how far aside, and how high."""

import base64
import json
import subprocess
import time
import zlib
from pathlib import Path

import fast_simplification
import numpy as np
import trimesh
from scipy.spatial import cKDTree
from scipy.spatial.transform import Rotation

from kit.mesh import crease, triangulate
from kit.shapes import F, _tube, chipped, length, noise, pieces, smooth_min, through, tube, union, unit
from kit.sphere import smooth
from planets import cinder

HERE = Path(__file__).parent
RADIUS = cinder.RADIUS
ALOFT = RADIUS + 34  # where distances over the ground are measured: they are shorter further down
CRATER = -cinder.WHALE_APART / RADIUS * ALOFT  # how far ahead the volcano is

"""How it is turned on the planet: the columns are where its x, y and z point."""
AWAY = unit(cinder.WHALE * (cinder.WHALE @ cinder.VOLCANOES[0]) - cinder.VOLCANOES[0])
TURN = np.stack([AWAY, cinder.WHALE, np.cross(AWAY, cinder.WHALE)], 1).astype(float)
"""How high you can stand: in the cave, in the pit behind it where the heart hangs, and on the back."""
FLOOR, PIT, BACK = 32.7, 29.4, 43.3
ORE = -5.4
HEART = (-11.8, 0.0, 32.6)
EYE = (14.0, 8.25, 37.0)


def flat(p):
    """How far ahead, how far aside and how high."""
    x, y, z = p[:, 0], p[:, 1] + RADIUS, p[:, 2]
    out = np.hypot(x, z)
    k = np.where(out > 1e-4, np.arctan2(out, y) * ALOFT / np.maximum(out, 1e-4), 1)
    return (x * k).astype(F), (z * k).astype(F), (np.sqrt(x * x + y * y + z * z) - RADIUS).astype(F)


def at(ahead, aside, high):
    ahead, aside, high = np.broadcast_arrays(*(np.asarray(v, float) for v in (ahead, aside, high)))
    far = np.hypot(ahead, aside)
    k = np.sin(far / ALOFT) / np.maximum(far, 1e-6)
    up = np.stack([ahead * k, np.cos(far / ALOFT), aside * k], -1)
    return up * (RADIUS + high)[..., None] - (0, RADIUS, 0)


# ---------- its body ----------
"""From the tail to the snout: how far ahead, how high the middle is there, and half of how tall and how wide it is."""
BODY = through(
    [
        (-31.8, 17.9, 1.20, 1.30),
        (-24.1, 23.3, 2.20, 2.00),
        (-15.2, 29.7, 4.70, 4.40),
        (-10.2, 32.3, 6.40, 6.70),
        (-5.1, 34.5, 7.60, 8.00),
        (6.4, 36.3, 8.50, 9.20),
        (15.2, 35.8, 7.60, 8.80),
        (22.9, 34.0, 5.70, 7.40),
        (28.6, 32.2, 4.30, 5.70),
        (32.5, 31.1, 2.50, 3.40),
    ],
    10,
)
TAIL, SNOUT = BODY[0, 0], BODY[-1, 0]
JAW, OPEN = 12.1, 0.29  # where the mouth starts, and how fast it opens


def size(ahead):
    return (np.interp(ahead, BODY[:, 0], BODY[:, k]).astype(F) for k in (1, 2, 3))


def body(ahead, aside, high):
    """The distance to it as if its mouth were shut, and how far around it you are: -1 at its belly, 1 on its back."""
    middle, tall, wide = size(ahead)
    out, up = np.abs(aside) / wide, (high - middle) / tall
    boxy = np.where(up > 0, 2.6, 2.0)  # a broad back, and a round belly
    r = (out**boxy + np.abs(up) ** boxy) ** (1 / boxy)
    d = (r - 1) * np.minimum(tall, wide) * 0.82
    return np.maximum(d, np.maximum(TAIL - ahead, ahead - SNOUT)), up / np.maximum(r, 1e-3)


def lips(ahead):
    return np.interp(ahead, [JAW, 20.3, SNOUT], [35.3, 33.0, 29.7]).astype(F)


def dropped(ahead):
    """How far the lower jaw hangs down."""
    return np.clip(ahead - JAW, 0, None) * OPEN


def whole(ahead, aside, high):
    """Its body with the mouth open, and the grooves that whales have in their throats."""
    d, up = body(ahead, aside, high)
    drop = dropped(ahead)
    below, up_below = body(ahead, aside, high + drop)
    grooves = 0.38 * np.abs(np.sin(np.arccos(np.clip(up_below, -1, 1)) * np.sign(aside) * 9))
    grooves = grooves * smooth(0.15, 0.4, -up_below) * smooth(-9, 1, ahead)
    mouth = ahead > JAW
    upper = np.where(mouth, np.maximum(d, (lips(ahead) - high) * 0.9), d + grooves)
    lower = np.where(mouth, np.maximum(below, (high + drop - lips(ahead)) * 0.9) + grooves, 99)
    return np.minimum(upper, lower), d, up


# ---------- its cave ----------
APART = 3.9


def rib(ahead):
    """1 where a rib is."""
    return np.clip(1 - np.abs((ahead + 0.5) / APART % 1 - 0.5) / 0.15, 0, 1) ** 0.5


def ground(ahead):
    """The floor, from the pit up to the cave, and down over the tongue."""
    mouth = lips(ahead) - dropped(ahead) - 0.55
    cave = np.interp(ahead, [-10.2, -8.6], [PIT, FLOOR])
    return np.where(ahead < 13.2, cave, np.minimum(np.interp(ahead, [13.2, 20.3], [FLOOR, 30.1]), mouth + 2.5)).astype(
        F
    )


def tiles(p):
    """The floor and the back are not quite even, so that they look broken, but anything can stand on them."""
    return 0.06 * pieces(p * (1, 0.3, 1), 3.2, 21, cracks=False)[1]


def hollow(p, ahead, aside, high, closed, up):
    """What is cut out of it: the cave with its ribs, the throat, a torn side, and the hole that it breathes through."""
    floor = ground(ahead) + tiles(p)
    ribs = rib(ahead) * smooth(-13.5, -11, ahead) * (1 - smooth(12, 14, ahead))
    ribs_out = 0.15 + 0.85 * smooth(0.5, 3.5, high - floor)  # so that the floor is wide
    cave = closed + 1.05 + 1.0 * ribs * ribs_out + 1.3 * smooth(0.55, 0.95, up) + 0.12 * noise(p, 0.8, 8)
    cave = np.maximum(np.maximum(cave, -14.6 - ahead), ahead - 15.9)
    wide = np.interp(ahead, [9, 23, 34], [4.7, 4.2, 3.2])
    roof = np.interp(ahead, [9, 15.2, 21.6, 28, 34], [40.1, 38.1, 35.3, 32.2, 30.7])
    throat = (np.hypot(aside / wide, (high - floor) / (roof - floor)) - 1) * 3 + 0.12 * noise(p, 0.7, 9)
    throat = np.maximum(throat, 9 - ahead)
    torn = np.hypot((ahead + 2.6) / 10.3, (high - 35.6) / 4.7) - 1 + 0.16 * noise(p, 0.36, 10)
    torn = np.maximum(torn * 4, 1 + aside)
    torn = np.where(ribs > 0.25, np.maximum(torn, 0.8), torn)
    torn = np.maximum(torn, FLOOR + 0.4 - high)
    inside = np.minimum(np.maximum(np.minimum(cave, throat), (floor - high) * 0.9), torn)
    breath = np.hypot(ahead - 17.4, aside) - 1.5 - 0.2 * noise(p, 0.7, 11)
    return np.minimum(inside, np.maximum(breath, 35 - high))


# ---------- its fins ----------
def fin(points, faces, thin):
    """A tube through these places, each with how thick it is there, pressed flat."""
    points = np.array(points, float)
    line = at(*points[:, :3].T)
    way = unit(np.array(faces, float))

    def press(q):
        return q + np.outer((q - line[0]) @ way, way) * (thin - 1)

    curve = through(np.column_stack([press(line), points[:, 3]]), 8)
    return lambda p: _tube(press(p).astype(F), curve[:, :3].copy(), np.maximum(curve[:, 3], 1e-3))[0] / thin * 1.5


FINS = [
    fin([(-12.0, 0, 36.2, 2.4), (-14.6, 0, 38.4, 1.4), (-17.5, 0, 39.7, 0.3)], (0, 0, 1), 3.4),
]
for side in (-1, 1):
    # the one on the side of the landing field hangs down, so that you can see between its ribs from there
    arm = [(14, 6.6, 32.2, 2.2), (11.4, 11.6, 28.4, 2.4), (7, 16.8, 24.9, 2.1), (1.3, 20.3, 22.3, 1.4)]
    arm.append((-4, 21.9, 21.0, 0.45))
    if side < 0:
        arm = [(14, 6.6, 32.2, 2.2), (12, 10.6, 27.0, 2.4), (8.2, 13.9, 21.8, 2.1), (3, 15.6, 17.6, 1.4)]
        arm.append((-2.6, 15.9, 15.2, 0.45))
    fluke = [(-29.8, 0, 19.3, 1.6), (-32.5, 3.3, 17.5, 2.3), (-35.8, 7.1, 15.8, 2.0), (-39.9, 10.7, 14.6, 1.3)]
    fluke.append((-43.4, 12.4, 14.8, 0.25))
    FINS.append(
        fin([(a, side * b, h, r) for a, b, h, r in arm], (0.25, 0.8, 0.55) if side > 0 else (0.3, 0.45, -0.8), 3.4)
    )
    FINS.append(fin([(a, side * b, h, r) for a, b, h, r in fluke], (-0.6, 0.8, 0), 3.2))


# ---------- what holds it up ----------
def trail_():
    places = [
        (CRATER, 0, 9, 3.5),
        (CRATER + 0.5, 0, 15.5, 2.5),
        (CRATER + 3.0, 1.2, 21.5, 1.5),
        (CRATER + 8.0, 2.0, 26.3, 0.85),
        (CRATER + 14.0, 1.4, 26.8, 0.55),
        (CRATER + 20.0, 0, 23.8, 0.45),
        (CRATER + 25.0, -0.6, 20.4, 0.55),
        (-32.4, -0.2, 18.2, 1.15),
    ]
    places = np.array(places)
    return through(np.column_stack([at(*places[:, :3].T), places[:, 3]]), 10)


TRAIL = trail_()
VOLCANO = at(CRATER, 0, 0) + (0, RADIUS, 0)
VOLCANO = VOLCANO / np.linalg.norm(VOLCANO)
AHEAD = unit(np.array([1.0, 0, 0]) - VOLCANO * VOLCANO[0])


def splash(p):
    """What the leap threw up around the rim of the crater, like claws."""
    q = p + (0, RADIUS, 0)
    a, b, high = q @ AHEAD, q[:, 2], np.linalg.norm(q, axis=1) - RADIUS
    out, way = np.hypot(a, b), np.arctan2(b, a)
    claw = 1 - np.abs((way / (2 * np.pi) * 13 + 0.5 * noise(p, 0.4, 3)) % 1 - 0.5) * 2
    top = 14.4 + (1.6 + 6.5 * claw**1.4) * (1 + 0.5 * np.cos(way))
    for stream, _ in cinder.PAIRS[0].streams:  # the lava runs out here
        gap = (np.cos(stream) * cinder.EAST[0] + np.sin(stream) * cinder.NORTH[0]) @ TURN
        gap = np.arctan2(gap[2], gap @ AHEAD)
        top = top - 9 * np.exp(-((np.angle(np.exp(1j * (way - gap))) / 0.30) ** 2))
    wall = np.abs(out - 2.9 - 0.47 * np.clip(high - 12.5, 0, None) ** 1.18) - 0.62 * np.clip((top - high) / 5, 0.12, 1)
    return np.maximum(np.maximum(wall * 0.7, (high - top) * 0.5), 11.5 - high)


# ---------- all of it ----------
def whale(p):
    ahead, aside, high = flat(p)
    d, closed, up = whole(ahead, aside, high)
    loose = smooth(-9, -27, ahead)  # it is falling apart towards its tail
    place = np.stack([ahead, aside * 0.8, high * 0.8], 1)
    crack = pieces(place, 6.6, 4)[0]
    skin = d + chipped(p, 5.2, 0.085, 5) + 0.5 * np.clip(1 - crack / (0.5 + 0.3 * loose), 0, 1)
    skin = np.maximum(skin, np.minimum(0.42 * loose - crack, d + 0.5 + 2.2 * loose))
    middle, tall, _ = size(ahead)
    back = np.where((ahead > -1.3) & (ahead < 16), BACK, middle + tall - 0.4) + tiles(p)
    skin = np.maximum(skin, (high - back) * 0.9)
    skin = np.maximum(skin, -hollow(p, ahead, aside, high, closed, up))
    for one in FINS:
        skin = smooth_min(skin, one(p) + chipped(p, 3.0, 0.07, 12), by=1.2)
    for side in (-1, 1):  # a brow around each eye
        eye = at(EYE[0], side * EYE[1], EYE[2])
        skin = smooth_min(skin, length(p - eye.astype(F)) - 1.4, by=0.6)
        skin = np.maximum(skin, 1.2 - length(p - at(EYE[0], side * (EYE[1] + 1.2), EYE[2]).astype(F)))
    trail = _tube(p.astype(F), TRAIL[:, :3].copy(), TRAIL[:, 3].copy())[0] + chipped(p, 1.8, 0.11, 3)
    return np.minimum(smooth_min(skin, trail, by=0.9), splash(p)) * 0.85


def embers(p):
    """What is still hot: the heart on the strings that hold it, and what shows through the cracks in the tail."""
    ahead, aside, high = flat(p)
    heart = length((p - at(*HEART).astype(F)) * (1, 0.92, 1.1)) - 1.75 - 0.35 * np.abs(noise(p, 1.0, 3))
    heart = smooth_min(heart, union(*STRINGS)(p), by=0.6)
    eyes = [length(p - at(EYE[0], side * EYE[1], EYE[2]).astype(F)) - 0.96 for side in (-1, 1)]
    d, _ = body(ahead, aside, high)
    tail = np.maximum(d + 0.80 + 0.06 * noise(p, 1.1, 7), np.maximum(ahead + 15.2, -30.5 - ahead))
    return np.minimum.reduce([heart, *eyes, tail])


def string(*places):
    """Through places of how far ahead, aside and high, and how thick."""
    places = np.array(places, float)
    return tube(np.column_stack([at(*places[:, :3].T), places[:, 3]]), 4)


def artery():
    """Under the roof of the cave, all the way to its eyes."""
    for ahead, aside in ((-7.6, 0.4), (-3.8, -0.4), (1.3, 0.4), (6.4, -0.4), (11.4, 0.1)):
        middle, tall, _ = (float(v[0]) for v in size(np.array([ahead])))
        yield ahead, aside, middle + tall - 3.0, 0.32


STRINGS = [string((*HEART, 0.62), (-10.2, 0.2, 34.2, 0.42), *artery(), (14.6, 0, 40.0, 0.25))]
STRINGS += [
    string((*HEART, 0.52), (*end, 0.17))
    for end in ((-8.6, 4.4, 36.0), (-8.2, -4.0, 36.6), (-14.6, -2.4, 34.6), (-11.4, 0.6, 28.4))
]


# ---------- what is too thin to bump into ----------
class Bits:
    """Pieces with flat sides, made straight from their corners."""

    def __init__(self):
        self.meshes, self.random = [], np.random.default_rng(3)

    def spike(self, line, thick, sides, press=(1, 1)):
        """Along a line, as thick as this at each point of it, and with a point at the end."""
        line, thick = np.asarray(line, float), np.asarray(thick, float)
        way = unit(np.gradient(line, axis=0))
        x = unit(np.cross(way, (0, 0.05, 1)))
        y = np.cross(way, x)
        turn = self.random.uniform(0, 6.3) + np.arange(sides) / sides * 2 * np.pi
        turn = turn + self.random.uniform(-0.2, 0.2, sides)
        out = np.cos(turn)[None, :, None] * press[0] * x[:, None] + np.sin(turn)[None, :, None] * press[1] * y[:, None]
        rings = line[:, None] + out * thick[:, None, None]
        n = len(line) - 1
        points = np.vstack([rings[:n].reshape(-1, 3), line[-1:]])
        faces = []
        for k in range(sides):
            after = (k + 1) % sides
            for i in range(n - 1):
                a, b, c, d = i * sides + k, i * sides + after, (i + 1) * sides + k, (i + 1) * sides + after
                faces += [(a, b, d), (a, d, c)]
            faces.append(((n - 1) * sides + k, (n - 1) * sides + after, n * sides))
        self.meshes.append(trimesh.Trimesh(points, faces, process=False))

    def splinter(self, place, large):
        points = unit(self.random.normal(size=(8, 3))) * self.random.uniform(0.6, 1, (8, 1)) * (0.7, 1.7, 0.7)
        turned = points @ trimesh.transformations.random_rotation_matrix(self.random.random(3))[:3, :3]
        self.meshes.append(trimesh.convex.convex_hull(turned * large + place))

    def icicle(self, ahead, aside, high, long, thick):
        steps = np.array([0, 0.35, 1.0])
        line = at(ahead, aside, high - steps * long) + np.outer(steps > 0, self.random.normal(0, 0.05, 3))
        self.spike(line, thick * np.array([1, 0.62, 0]), 5 if thick > 0.3 else 4)


def bits(level):
    """Icicles, the comb in its mouth, threads around the trail, and what flew off. Fewer of them from further away."""
    out, random = Bits(), np.random.default_rng(5)
    for k in range(64):
        ahead, turn = random.uniform(-25, 21.5), random.uniform(-1.0, 1.0)
        middle, tall, wide = (float(v[0]) for v in size(np.array([ahead])))
        aside, high = wide * np.sin(turn), middle - tall * np.cos(turn) - dropped(np.array([ahead]))[0]
        long, thick = random.uniform(1.2, 7) * (0.5 + 0.5 * np.cos(turn)), random.uniform(0.3, 0.78)
        large = random.uniform(0.18, 0.50)
        if k % (level * 2 + 1) == 0:
            out.icicle(ahead, aside, high + 1, long + 1, thick)
            if level == 0:
                out.splinter(at(ahead, aside, high - long - random.uniform(0.6, 3)), large)
    if level < 2:
        for t in np.linspace(0, 1, 44 if level == 0 else 16):
            ahead = np.array([14.2 + t * 15.8])
            top, wide = lips(ahead)[0], next(iter([*size(ahead)][2:]))[0]
            long = (0.55 + 0.45 * np.sin(np.pi * min(t * 1.2, 1))) * dropped(ahead)[0] * 0.8 + 0.6
            for side in (-1, 1):
                line = at(
                    ahead[0] - np.array([0, 0.6]), side * wide * np.array([0.80, 0.76]), top + np.array([0.8, -long])
                )
                out.spike(line, (0.38, 0), 3, press=(0.45, 1))
    for k in range(72):
        place = TRAIL[int(random.uniform(0.05, 1) * (len(TRAIL) - 1)), :3]
        place = place + unit(random.normal(size=3)) * random.uniform(1.8, 8)
        if k % (level * 3 + 1) == 0:
            out.splinter(place, random.uniform(0.18, 0.8))
    line, thick = TRAIL[:, :3], TRAIL[:, 3]
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    way = unit(np.gradient(line, axis=0))
    x = unit(np.cross(way, (0, 0, 1)))
    for k, twist in enumerate((0.30, 0.30, 0.22) if level < 2 else ()):
        turn = (along * twist + k * 2.1)[:, None]
        away = (np.cos(turn) * x + np.sin(turn) * np.cross(way, x)) * (thick * 1.05 + 0.30)[:, None]
        every = slice(None, None, 3 if level == 0 else 6)
        out.spike((line + away)[every], (0.12 + 0.26 * thick**0.8)[every], 5 - level)
    return trimesh.util.concatenate(out.meshes)


"""Two corners of the space that it is in."""
LOW, HIGH = np.array([-52.0, -9.0, -24.0]), np.array([35.0, 46.0, 24.0])


def mesh_of(shape, detail, triangles, low=LOW, high=HIGH):
    """Coarser than machines are, with large flat sides: `agg` is how willingly it lets go of small ones."""
    mesh = triangulate(shape, low, high, detail, triangles * 3)
    for agg in (5, 7, 7, 7, 7):
        if len(mesh.faces) <= triangles:
            break
        points, faces = fast_simplification.simplify(
            mesh.vertices.astype(F), mesh.faces.astype(np.int32), target_count=triangles, agg=agg
        )
        mesh = trimesh.Trimesh(points, faces, process=True)
    parts = [part for part in mesh.split(only_watertight=False) if np.ptp(part.vertices, axis=0).max() > 0.6]
    return trimesh.util.concatenate(parts)


# ---------- what the shader knows about it ----------
"""What gives light: where, how strong, and how many metres it is until half of it is left. First the heart."""
LAMPS = [(*at(*HEART), 1.0, 9.0)]
LAMPS += [(*at(ahead, aside, high - 0.4), 0.55, 4.6) for ahead, aside, high, _ in [*artery()][1:]]
LAMPS += [(*at(EYE[0], side * (EYE[1] + 1.0), EYE[2]), 0.5, 1.7) for side in (-1, 1)]
FAR = 12.75  # the furthest that an edge can be, in metres


def split(mesh, longest):
    """The same shape without sides that are longer than this, so that light can change along them."""
    points, faces = mesh.vertices, mesh.faces
    while True:
        sides = np.sort(faces[:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2), axis=1)
        sides, place = np.unique(sides, axis=0, return_inverse=True)
        long = np.linalg.norm(points[sides[:, 0]] - points[sides[:, 1]], axis=1) > longest
        if not long.any():
            return trimesh.Trimesh(points, faces, process=False)
        middle = np.where(long, len(points) + np.cumsum(long) - 1, -1)[place.reshape(-1, 3)]
        points = np.vstack([points, points[sides[long]].mean(1)])
        out = []
        for corners, cut in zip(faces.tolist(), middle.tolist()):
            count = sum(m >= 0 for m in cut)
            first = next((k for k in range(3) if (cut[k] >= 0) and (count != 2 or cut[(k + 1) % 3] >= 0)), 0)
            (a, b, c), (x, y, z) = (v[first:] + v[:first] for v in (corners, cut))
            if count == 0:
                out.append((a, b, c))
            elif count == 1:
                out += [(a, x, c), (x, b, c)]
            elif count == 2:
                out += [(x, b, y), (a, x, y), (a, y, c)]
            else:
                out += [(a, x, z), (x, b, y), (z, y, c), (x, y, z)]
        faces = np.array(out)


def edges(mesh, sharp=22):
    """Of every corner of every triangle, how far the three sides are that lie along an outer edge of the shape, and the
    three along an inner one. This way no triangle ever looks as if it were all edge."""
    corners = mesh.triangles
    kind = np.zeros((len(corners), 3), int)
    hard = np.degrees(mesh.face_adjacency_angles) > sharp
    for side in (0, 1):
        face, shared = mesh.face_adjacency[hard, side], mesh.face_adjacency_edges[hard]
        across = ((mesh.faces[face] != shared[:, :1]) & (mesh.faces[face] != shared[:, 1:])).argmax(1)
        kind[face, across] = np.where(mesh.face_adjacency_convex[hard], 1, 2)
    out = np.full((len(corners), 3, 6), FAR)
    double = np.linalg.norm(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]), axis=1)
    for k in range(3):
        high = double / np.maximum(np.linalg.norm(corners[:, k - 2] - corners[:, k - 1], axis=1), 1e-6)
        for which in (1, 2):
            here = kind[:, k] == which
            out[here, :, k + 3 * which - 3] = 0
            out[here, k, k + 3 * which - 3] = high[here]
    return out


def light(points, normals, around, looks=48, far=9.0):
    """How open it is everywhere, and how much of the nearest lamp can be seen from there."""
    random, start = np.random.default_rng(3), points + normals * 0.06

    def sight(ways, reach, rows=slice(None)):
        hit = around.ray.intersects_first(start[rows], ways)
        corner, facing = around.triangles[hit, 0], around.face_normals[hit]
        along = (ways * facing).sum(1)
        found = ((corner - start[rows]) * facing).sum(1) / np.where(np.abs(along) < 1e-6, 1e-6, along)
        return np.where(hit >= 0, np.minimum(found, reach), reach)

    def scatter():
        return unit(random.normal(size=points.shape))

    ways = (unit(scatter() + normals * 1.001) for _ in range(looks))
    openness = np.mean([(sight(way, far) / far) ** 0.6 for way in ways], axis=0)
    seen, best = np.zeros(len(points)), np.zeros(len(points))
    for *place, strong, reach in LAMPS:
        there = np.array(place)
        near = strong / (1 + (np.linalg.norm(there - points, axis=1) / reach) ** 2)
        views = []
        for _ in range(12):
            to = there + scatter() - start
            long = np.linalg.norm(to, axis=1)
            views.append(sight(to / long[:, None], 99) > long - 1.7)
        seen, best = np.where(near > best, np.mean(views, axis=0), seen), np.maximum(best, near)
    return openness, seen


def finish(name, levels, around):
    """One part of the model, with a mesh for each level of detail."""
    rows, lods, count = [], [], 0
    for mesh in levels:
        creased, normals = crease(mesh, 30)
        openness, seen = light(creased.vertices, normals, around)
        known = np.column_stack([creased.vertices, normals, openness, seen])[creased.faces]
        every = np.concatenate([known, np.round(edges(mesh) / FAR * 255)], axis=2).reshape(-1, 14).round(4)
        every, place = np.unique(every, axis=0, return_inverse=True)
        rows.append(every)
        lods.append((place.ravel() + count).tolist())
        count += len(every)
    return np.vstack(rows), dict(name=name, index=lods[0], lods=lods)


def pack(parts):
    points, groups, count = [], [], 0
    for rows, group in parts:
        points.append(rows)
        group["lods"] = [[i + count for i in lod] for lod in group["lods"]]
        groups.append(group | dict(index=group["lods"][0]))
        count += len(rows)
    points = np.vstack(points)
    columns = dict(position=points[:, :3], normal=points[:, 3:6], uv=points[:, 6:8], edges=points[:, 8:])
    model = {key: value.ravel().tolist() for key, value in columns.items()}
    model |= dict(groups=groups, levels=None, lamps=np.round(LAMPS, 3).tolist())
    (HERE / "out" / "whale.json").write_text(json.dumps(model))
    subprocess.run(["bun", "pack.ts", "whale"], cwd=HERE, check=True)


def planet():
    """The ground below it, which takes away some of its light."""
    steps = np.linspace(-1, 1, 90)
    ahead, aside = (v.ravel() for v in np.meshgrid(steps * 75 - 14, steps * 60))
    ways = unit(at(ahead, aside, 0) + (0, RADIUS, 0))
    points = ways * (RADIUS + cinder.height((ways @ TURN.T).astype(F)))[:, None] - (0, RADIUS, 0)
    i = np.arange(len(steps) ** 2).reshape(len(steps), -1)
    a, b, c, d = i[:-1, :-1].ravel(), i[:-1, 1:].ravel(), i[1:, :-1].ravel(), i[1:, 1:].ravel()
    return trimesh.Trimesh(points, np.vstack([np.stack([a, d, b], 1), np.stack([a, c, d], 1)]), process=False)


# ---------- to stand on and to bump into ----------
def solid(mesh, cell=0.5, unit_=0.02):
    """How far it is to the rock on a grid of points, below 0 inside it, x running fastest and z slowest. Also where the
    whale hangs, measured from the middle of the planet, and where the ore is in it."""
    low = np.floor(mesh.bounds[0]) - 1
    count = np.ceil((mesh.bounds[1] + 1 - low) / cell).astype(int) + 1
    z, y, x = np.meshgrid(*(low[k] + cell * np.arange(count[k]) for k in (2, 1, 0)), indexing="ij")
    points = np.stack([x, y, z], -1).reshape(-1, 3).astype(F)
    dots, face = trimesh.sample.sample_surface(mesh, int(mesh.area * 100), seed=1)
    far, near = cKDTree(dots).query(points, distance_upper_bound=127 * unit_, workers=-1)
    found = near < len(dots)
    outside = np.where(whale(points) < 0, -1.0, 1.0)
    # close to the rock, what you see counts, and not the shape that it was made from
    close = np.where(found & (far < 0.35))[0]
    outside[close] = np.sign(((points[close] - dots[near[close]]) * mesh.face_normals[face[near[close]]]).sum(1) + 1e-9)
    steps = np.round(np.minimum(far, 127 * unit_) / unit_ * outside).astype(np.int8)
    x, y, z, w = Rotation.from_matrix(TURN).as_quat().round(6).tolist()
    ore = at(ORE, 0, FLOOR)
    up = unit(ore + (0, RADIUS, 0))
    file = dict(position=(cinder.WHALE.astype(float) * RADIUS).round(3).tolist(), quaternion=[x, y, z, w])
    file |= dict(low=low.tolist(), cell=cell, size=count.tolist(), unit=unit_)
    file["spots"] = [dict(kind="outcrop", position=ore.round(3).tolist(), up=up.round(5).tolist(), scale=1.6)]
    file["distances"] = base64.b64encode(zlib.compress(steps.tobytes(), 9)).decode()
    (HERE.parent / "assets" / "planets" / "whale.json").write_text(json.dumps(file, separators=(",", ":")))


if __name__ == "__main__":
    start = time.time()
    fine = mesh_of(whale, 0.25, 14500)
    stone = [split(fine, 3.5), mesh_of(whale, 0.5, 5200), mesh_of(whale, 0.7, 1900)]
    loose = [bits(level) for level in range(3)]
    hot = [mesh_of(embers, detail, count) for detail, count in ((0.16, 1600), (0.3, 550), (0.45, 220))]
    print(f"{time.time() - start:.0f}s", *([len(mesh.faces) for mesh in part] for part in (stone, loose, hot)))
    solid(stone[0])
    around = trimesh.util.concatenate([stone[0], loose[0], planet()])
    pack([finish("stone", stone, around), finish("bits", loose, around), finish("glow", hot, around)])
    print(f"{time.time() - start:.0f}s")
