"""Cinder, the volcano planet: three volcanoes, each with an ore deposit beside it."""

import sys

import numpy as np

from kit import planet
from kit.palette import rgb
from kit.shapes import F, bend, layered_noise, noise, pieces, unit, vec
from kit.sphere import mix, ramp, smooth

LABEL, AIR = "Cinder", "#e0603c"
RADIUS, TILE, GRID = 56, 1024, 192

"""Where you come in from Prism."""
FRONT = unit(vec(-0.436, -0.813, 0.389))


def along(d, way, metres_):
    """Where you get to from `d`: `way` is an angle, as on a map with FRONT in the middle and up at the top."""
    east = unit(np.cross((0, 1, 0), d))
    there = np.cos(way) * east + np.sin(way) * np.cross(d, east)
    return unit(np.cos(metres_ / RADIUS) * d + np.sin(metres_ / RADIUS) * there).astype(F)


CRATER = 3.6  # of every volcano, in metres, because the extractor fits on it


class Pair:
    """A volcano and the deposit that belongs to it, `apart` metres from each other, with room for a mixing chamber."""

    def __init__(self, middle, way, apart, high, wide, streams):
        self.volcano, self.deposit = along(middle, way, apart / 2), along(middle, way + np.pi, apart / 2)
        self.high, self.wide, self.streams = high, wide, streams
        away = (wide * 1.05 + apart - 4.75) / 2  # halfway between the foot and the deposit
        self.mixer = along(middle, way, apart / 2 - away)
        """More room around the deposit, for pipes and another mixing chamber."""
        self.yards = [along(self.deposit, way + turn, 11.5) for turn in (2.0, 3.6)]


"""The first one is the landmark. Of each lava stream: which way it leaves the crater, and how far it runs."""
PAIRS = [
    Pair(along(FRONT, 1.4, 24), 2.9, 42, 15.0, 27.0, ((0.4, 40), (2.6, 31), (-1.2, 47))),
    Pair(along(FRONT, 0.25, 118), 0.9, 36, 9.0, 18.0, ((1.2, 27), (-2.3, 33))),
    Pair(along(FRONT, 0.35 + np.pi, 118), -1.2, 35, 6.5, 14.0, ((-1.2, 24), (2.9, 19))),
]
"""The whale fills the first crater, so that volcano has a second one on its side, for the extractor."""
VENT_HIGH, VENT_WIDE, RIM = 7.5, 14.0, 1.6
_across = PAIRS[0].deposit - PAIRS[0].volcano * (PAIRS[0].deposit @ PAIRS[0].volcano)
VENT = unit(np.cos(17 / RADIUS) * PAIRS[0].volcano + np.sin(17 / RADIUS) * unit(_across)).astype(F)
VOLCANOES = np.stack([*(pair.volcano for pair in PAIRS), VENT])
HIGH, WIDE = (
    np.array([getattr(pair, key) for pair in PAIRS] + [vent], F)
    for key, vent in (("high", VENT_HIGH), ("wide", VENT_WIDE))
)
EAST = unit(np.cross(VOLCANOES, (0, 0, 1))).astype(F)
NORTH = np.cross(VOLCANOES, EAST)
"""Below the frozen whale of art/whale.py, which leapt out of the first volcano: how far from it, and which way. You see
the whale when you land, and also from the first world."""
WHALE_APART, WHALE_WAY = 37, 2.44
WHALE = np.cos(WHALE_WAY) * EAST[0] + np.sin(WHALE_WAY) * NORTH[0]
WHALE = unit(np.cos(WHALE_APART / RADIUS) * VOLCANOES[0] + np.sin(WHALE_APART / RADIUS) * WHALE).astype(F)
"""Room for a space station, and beside it for a universe filter."""
FIELD = along(FRONT, -0.24, 16)
FILTER = along(FIELD, 0.4, 16)
"""What is level: a place, how far around it, and where the slopes begin."""
LEVEL = (
    [(pair.deposit, 2.5, 4.75) for pair in PAIRS]
    + [(pair.mixer, 3.6, 6.0) for pair in PAIRS]
    + [(yard, 4.6, 7.5) for pair in PAIRS for yard in pair.yards]
    + [(FIELD, 8.2, 13.0), (FILTER, 4.4, 7.0)]
)
"""Where each old crater is, and how wide."""
CRATERS = [
    (unit(vec(*d)), wide)
    for d, wide in (
        ((0.62, -0.78, 0.13), 13),
        ((-0.91, -0.1, -0.39), 11),
        ((0.99, 0.07, -0.11), 9),
        ((-0.22, -0.52, -0.82), 8),
        ((-0.09, 0.27, 0.96), 6),
    )
]


def to_volcano(d):
    """How far the nearest one is, and which."""
    far = planet.metres(d, VOLCANOES.T, RADIUS)
    which = far.argmin(1)
    return far[np.arange(len(d)), which], which


def around_volcano(d, which):
    return np.arctan2((d * NORTH[which]).sum(1), (d * EAST[which]).sum(1))


def on_volcano(d, start, end):
    """1 on every volcano, until it runs out between these parts of how wide it is."""
    far = planet.metres(d, VOLCANOES.T, RADIUS)
    return 1 - smooth(start, end, far / WIDE).min(1)


def wild(d):
    """How rough the ground is: not on a volcano, nor where something is going to stand."""
    out = 1 - on_volcano(d, 0.75, 1.15)
    for centre, near, far in LEVEL:
        out = out * smooth(near + 1, far + 5, planet.metres(d, centre, RADIUS))
    return out


# ---------- its shape ----------
def cones(d, p):
    far = planet.metres(d, VOLCANOES.T, RADIUS)
    fold, floor, out = 3 * noise(p, 0.12, 4), 0.25 * noise(p, 0.5, 8), np.zeros(len(d), F)
    for i, (high, wide) in enumerate(zip(HIGH, WIDE)):
        rim = CRATER + (RIM if i == len(PAIRS) else 0)
        ridges = (np.abs(np.sin(around_volcano(d, i) * 9 + fold)) - 0.6) * high / 10
        ridges = ridges * smooth(rim, rim + 5, far[:, i]) * (1 - smooth(wide * 0.6, wide, far[:, i]))
        outside = high * np.clip((wide - far[:, i]) / (wide - rim), 0, 1) ** 1.7 + ridges
        inside = high + floor - 3.2 * (1 - smooth(CRATER * 0.45, CRATER, far[:, i]))
        out = np.where(far[:, i] < CRATER, inside, np.maximum(out, outside))
    return out


def plates(p):
    """The crust is broken into plates."""
    return pieces(bend(p, 1.6, 0.18, 61), 12, 12)


def lava(d, p):
    """1 where a stream runs."""
    far, which = to_volcano(d)
    winding = around_volcano(d, which) + 0.36 * noise(p, 0.14, 17) * smooth(CRATER, 18, far)
    out = 0 * far
    for i, pair in enumerate(PAIRS):
        for way, end in pair.streams:
            off = np.abs(np.angle(np.exp(1j * (winding - way)))) * np.sin(np.minimum(far / RADIUS, 1.5)) * RADIUS
            wide = 0.9 + 0.7 * smooth(12, 26, far)
            stream = (which == i) * (1 - smooth(wide * 0.5, wide * 1.5, off))
            out = np.maximum(out, stream * (1 - smooth(end - 8, end, far)) * smooth(CRATER - 1.5, CRATER, far))
    # and between the plates
    hot = smooth(0.12, 0.42, layered_noise(p, 0.05, 81)) * wild(d)
    return np.maximum(out, hot * (1 - smooth(0.15, 0.65, plates(p)[0] + 0.35 * noise(p, 0.6, 9))))


def ground(d):
    p = d * RADIUS
    rough, near = wild(d), on_volcano(d, 0.7, 1.05)
    crack, own, tilt = plates(p)
    _, small_own, small_tilt = pieces(p, 3.4, 15, cracks=False)
    ridge = np.clip(1 - np.abs(layered_noise(p, 0.045, 71)) * 2.6, 0, 1) ** 2
    height = 1.1 * layered_noise(p, 0.055, 1) + 0.25 * np.abs(noise(p, 0.3, 2)) + 0.10 * noise(p, 0.8, 3)
    height += rough * (tilt * 0.30 + own + ridge * (2.4 + 0.8 * own) + small_tilt * 0.22 + small_own * 0.28)
    height += planet.craters(d, CRATERS, RADIUS) * 0.6
    height -= rough * 1.7 * (1 - smooth(0.6, 2.6, crack + 0.4 * noise(p, 0.6, 9)))
    chips = (small_tilt * 0.16 + small_own * 0.17) * smooth(CRATER + 2, CRATER + 6, to_volcano(d)[0])
    return height * (1 - near) + (cones(d, p) + chips) * near - 0.8 * lava(d, p)


def height(d):
    """In metres above the radius."""
    return planet.level(d, ground, LEVEL, RADIUS)


def spots():
    """The foot of the extractor rests on the rim of the volcano."""
    for pair in PAIRS:
        volcano, high = (VENT, VENT_HIGH) if pair is PAIRS[0] else (pair.volcano, pair.high)
        yield "volcano", volcano, 4.4, high - 1.6
        yield "outcrop", pair.deposit, 1.6, height(pair.deposit[None])[0]


# ---------- its colours ----------
def paint(d, steep, hollow):
    """The colour, and how much light it gives. One ramp per kind of ground, and noise to move between them."""
    p = d * RADIUS
    far, which = to_volcano(d)
    tone = 0.46 + 0.30 * layered_noise(p, 0.10, 21) + hollow * 0.20 + 0.12 * noise(p, 0.5, 22)
    colour = ramp("#140e24 #2b1f3e #46344f #6a4c60 #a27a80", tone, soft=True)
    ash = smooth(0.05, 0.35, layered_noise(p, 0.045, 31)) * (1 - smooth(0.25, 0.55, steep))
    colour = mix(colour, ramp("#3a1c30 #6e3438 #a05444 #c87c58 #e8b080", tone + 0.04, soft=True), ash * 0.9)
    rock = smooth(0.35, 0.7, steep) * (1 - smooth(WIDE[which] * 0.8, WIDE[which], far))
    colour = mix(colour, ramp("#120c20 #241a34 #3a2a44 #5c3e50 #8c6468", tone, soft=True), rock * 0.7)
    scorched = 1 - smooth(CRATER, CRATER + 5, far)
    colour = mix(colour, ramp("#2a1024 #5a1c2c #8c3030 #b85038 #e08858", tone, soft=True), scorched * 0.6)
    lake = 1 - smooth(CRATER * 0.5, CRATER * 0.7, far)
    hot = np.maximum(lava(d, p), lake)
    heat = 0.55 + 0.55 * noise(p, 0.8, 41) + 0.3 * lake * noise(p, 0.35, 42) + 0.25 * (1 - smooth(5, 20, far))
    glow = ramp("#7a1c20 #d8401c #ff8c20 #ffc848 #fff0a8", heat, soft=True)
    crust = smooth(0, 0.3, hot) * (1 - smooth(0.3, 0.7, hot))
    colour = mix(colour, ramp("#1c0c18 #38141c #5a1c1c", tone, soft=True), crust * 0.8)
    hot = smooth(0.35, 0.75, hot)
    return mix(colour, glow, hot), glow * hot[:, None]


def cracks(random):
    """Thin lines where the noise passes through zero, some with embers in them."""
    layer = planet.strokes(sys.modules[__name__], random, 0.42, 0.035, count=330000, spread=0.12)
    p = layer["d"] * RADIUS
    here = (np.abs(noise(p, 0.16, 51)) < 0.02) & (layered_noise(p, 0.05, 52) > 0.1)
    far, which = to_volcano(layer["d"])
    here &= far > WIDE[which] * 0.8
    embers = noise(p[here], 0.3, 53)[:, None] > 0.25
    return planet.lines(
        layer, here, np.where(embers, rgb("#ff7a28"), rgb("#140a1c")), np.where(embers, rgb("#ff7a28"), 0)
    )
