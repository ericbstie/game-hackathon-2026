"""Tempest: a thunderstorm that froze. Dark sand, melted where the lightning went in, stands out of a floor of fog."""

import sys

import numpy as np

from kit import planet
from kit.palette import rgb
from kit.shapes import F, bend, layered_noise, noise, pieces, unit, vec
from kit.sphere import mix, ramp, smooth

LABEL, AIR = "Tempest", "#d99be0"
ROCK = ["#221c4e", "#3c2e70", "#6450a0", "#a48cc8"]
RADIUS, TILE, GRID = 56, 1024, 192

"""Where you come in from Prism, and which way is up as you see it from there."""
FRONT = unit(vec(0.474, -0.626, 0.622))
_UP = vec(-0.15, 0.80, 0.59)
_NORTH = unit(_UP - FRONT * (_UP @ FRONT))
_EAST = np.cross(_NORTH, FRONT)


def there(apart, way):
    """In degrees: how far around the planet from FRONT, and which way, clockwise from the top."""
    apart, way = np.radians((apart, way))
    return unit(np.cos(apart) * FRONT + np.sin(apart) * (np.cos(way) * _NORTH + np.sin(way) * _EAST)).astype(F)


def beside(d, to, metres_):
    """Where you get to when you walk from `d` towards another place."""
    way = unit(to - d * (to @ d))
    return unit(np.cos(metres_ / RADIUS) * d + np.sin(metres_ / RADIUS) * way).astype(F)


"""Where lightning struck. The first is the largest, and stands up from the edge of the planet as you see it from Prism."""
BOLTS = [there(50, 8), there(43, 128), there(46, 248), there(98, 70), there(100, 306), there(104, 188), there(160, 20)]
"""Room for a space station: one in the middle of the first three, and one beside each of the others."""
FIELDS = [there(3, 0)] + [beside(BOLTS[i], BOLTS[to], 25) for i, to in ((3, 1), (4, 0), (5, 2), (6, 5))]
"""Ore, near all of them but the largest."""
DEPOSITS = [beside(BOLTS[i], BOLTS[to], 21) for i, to in ((1, 5), (2, 4), (3, 6), (4, 6), (5, 1), (6, 3))]
"""What is level: a place, how far around it, and where the slopes begin."""
LEVEL = [(d, 11.0, 17.0) for d in BOLTS] + [(d, 8.4, 14.0) for d in FIELDS] + [(d, 6.5, 11.0) for d in DEPOSITS]
HIGH = 2.6  # above the lowest ground, for all of those

"""The bolts melt and light up what is around them, up to this many metres off."""
WARM = 15.0


def to_bolt(d):
    """How far the nearest one is, and which."""
    far = planet.metres(d, np.stack(BOLTS).T, RADIUS)
    which = far.argmin(1)
    return far[np.arange(len(d)), which], which


def around_bolt(d, which):
    up = np.stack(BOLTS)
    east = unit(np.cross(up, (0.23, 0.4, 1))).astype(F)
    return np.arctan2((d * np.cross(up, east)[which]).sum(1), (d * east[which]).sum(1))


# ---------- its shape ----------
def island(d, p):
    """1 on the high ground, 0 where the fog lies."""
    out = smooth(0.12, 0.40, layered_noise(p, 0.036, 5) + 0.10 * noise(p, 0.14, 6))
    near = np.min([planet.metres(d, c, RADIUS) / far for c, _, far in LEVEL], axis=0)
    return np.maximum(out, 1 - smooth(1.0, 1.32, near + 0.42 * layered_noise(p, 0.07, 7)))


def ground(d):
    p = d * RADIUS
    isle = island(d, p)
    low = layered_noise(p, 0.05, 11)
    dune = 1 - np.abs(np.sin(p @ vec(0.24, 0.15, 0.19) + 2.4 * noise(p, 0.055, 8)))
    height = isle * (HIGH + 1.5 * low) + 0.35 * low + (0.55 * dune + 0.16 * noise(p, 0.4, 9)) * (0.35 + 0.65 * isle)
    # its sides are steps, like sand that sets in layers
    step = np.round(height * 1.15 + 0.25 * noise(p, 0.2, 10)) / 1.15
    return height * 0.35 + step * 0.65


def height(d):
    """In metres above the radius."""
    out = ground(d)
    for centre, near, far in LEVEL:
        flat = 1 - smooth(near, far, planet.metres(d, centre, RADIUS))
        out = out * (1 - flat) + HIGH * flat
    return out.astype(F)


def fog(d):
    """How high the fog lies: heaps, packed like cauliflower, so low that you can look over them from the lowest ground."""
    p = d * RADIUS
    out = np.full(len(d), -9.0)
    for spacing, small, large, sink, seed in ((6.5, 4.0, 6.6, 4.3, 1), (3.2, 1.9, 3.3, 1.6, 2)):
        random = np.random.default_rng(seed)
        middles = unit(_even(spacing) + random.normal(size=_even(spacing).shape) * spacing * 0.3 / RADIUS) * RADIUS
        size = random.uniform(small, large, len(middles))
        far, which = _tree(middles).query(p, k=6)
        heap = np.sqrt(np.clip(size[which] ** 2 - far**2, 0, None)) - sink
        out = np.maximum(out, (heap + (0 if seed == 1 else np.maximum(out, -1)[:, None] * 0.7)).max(1))
    return (0.55 + 0.42 * np.clip(out, -1, 2.4) + 0.35 * layered_noise(p, 0.03, 43)).astype(F)


def _even(spacing):
    count = int(4 * np.pi * RADIUS**2 / spacing**2)
    k = np.arange(count) + 0.5
    down, turn = np.arccos(1 - 2 * k / count), np.pi * (1 + 5**0.5) * k
    return np.stack([np.cos(turn) * np.sin(down), np.sin(turn) * np.sin(down), np.cos(down)], 1)


def _tree(points):
    from scipy.spatial import cKDTree

    return cKDTree(points)


def spots():
    for d in BOLTS:
        yield "bolt", d, 2.2, HIGH
    for d in DEPOSITS:
        yield "outcrop", d, 1.6, HIGH


# ---------- its colours ----------
def veins(d, p, wide=0.10):
    """1 on the glass that the lightning left in the sand: it runs away from every bolt and forks."""
    far, which = to_bolt(d)
    way = around_bolt(d, which) + 0.30 * noise(p, 0.35, 17) + 0.10 * noise(p, 1.3, 18)
    out = np.zeros(len(d), F)
    for count, start, end in ((7, 0, 15), (14, 5, 12), (28, 8.5, 11)):
        reach = end + 3 * noise(p, 0.09, 19 + count)
        off = np.abs(np.angle(np.exp(1j * (way * count + which * 1.7)))) / count * far
        thin = wide * (1.3 - far / reach) * (far > start) * (far < reach)
        out = np.maximum(out, 1 - smooth(0.6, 1.4, off / np.maximum(thin, 1e-3)))
    return out * (far > 1)


def paint(d, steep, hollow):
    p = d * RADIUS
    far, _ = to_bolt(d)
    ripple = noise(bend(p, 2.0, 0.12, 60) * vec(1.0, 0.35, 0.6), 1.3, 24)
    tone = 0.44 + 0.30 * layered_noise(p, 0.10, 21) + hollow * 0.22 + 0.13 * ripple + 0.06 * noise(p, 0.6, 22)
    colour = ramp("#2c2350 #4b3a78 #74589c #a884bc #dcbcd8", tone, soft=True)
    teal = smooth(0.10, 0.40, layered_noise(p, 0.05, 31)) * (1 - smooth(0.2, 0.5, steep))
    colour = mix(colour, ramp("#232c5c #38508c #5c80b0 #94b4cc #d4e4e4", tone, soft=True), teal * 0.55)
    side = smooth(0.22, 0.55, steep)
    colour = mix(colour, ramp("#1a1638 #2e2458 #48387c #6c559c #a084bc", tone, soft=True), side * 0.8)
    # warm around the bolts, in patches
    warmth = (1 - smooth(1.0, WARM, far)) + 0.35 * layered_noise(p, 0.22, 33) * (1 - smooth(6, WARM, far))
    warm = ramp("#8c3c78 #d0587c #f48c74 #ffc070 #fff0a0", np.clip(warmth, 0, 1) * 0.95, soft=True)
    colour = mix(colour, warm, smooth(0.28, 0.85, warmth) * 0.85)
    light = warm * (smooth(0.30, 1.0, warmth) * 0.95)[:, None]
    glass = veins(d, p)
    lemon = ramp("#e8a02c #ffd23c #fff08c #ffffe0", 0.55 + 0.6 * noise(p, 1.7, 41))
    return mix(colour, lemon, glass), light * (1 - glass)[:, None] + lemon * glass[:, None] * 0.95


def cracks(random):
    """Thin lines where the sand is about to break."""
    layer = planet.strokes(sys.modules[__name__], random, 0.42, 0.030, count=300000, spread=0.12)
    p = layer["d"] * RADIUS
    edge = pieces(bend(p, 1.6, 0.18, 61), 9, 12)[0]
    here = (edge < 0.10) & (layered_noise(p, 0.05, 52) > 0.05) & (to_bolt(layer["d"])[0] > 9)
    return planet.lines(layer, here, rgb("#171232"), 0)
