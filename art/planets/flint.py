"""Flint, a small rock close to the sun: a crater to build in, and sharp stones around it."""

import sys

import numpy as np

from kit import planet
from kit.palette import rgb
from kit.shapes import F, layered_noise, noise, unit, vec
from kit.sphere import mix, ramp, smooth

LABEL, AIR = "Flint", "#7f9cff"
RADIUS, TILE, GRID = 22, 512, 96

"""Where the sun is, which follows from src/world/world.ts. From the crater it stands 30 degrees above the horizon."""
SUNWARD = unit(vec(0.9514, 0.2774, -0.1342))
SITE = unit(vec(0.3503, 0.1548, -0.9236))
WIDE = 6.4
"""How far the crater reaches, in metres."""
CRATERS = [
    (unit(vec(*d)), wide)
    for d, wide in (((-0.5, 0.8, 0.3), 5), ((0.7, -0.5, 0.5), 4), ((-0.7, -0.6, -0.1), 6), ((0.75, 0.6, 0.35), 3))
]
"""Of each stone: where it stands, how wide and how high it is, how it is turned, and which way its top is cut."""
AHEAD = unit(SUNWARD - SITE * (SUNWARD @ SITE)).astype(F)
ASIDE = np.cross(SITE, AHEAD).astype(F)


def beside(way, far):
    """The place this many metres from the crater, `way` around from where the sun is, in degrees."""
    a, b = np.radians(way), far / RADIUS
    return unit(SITE * np.cos(b) + (AHEAD * np.cos(a) + ASIDE * np.sin(a)) * np.sin(b)).astype(F)


STONES = [
    (beside(158, 10.5), 2.6, 6.2, 0.3, 0.4),
    (beside(190, 9.8), 1.7, 3.6, 1.1, 2.0),
    (beside(128, 11.0), 1.9, 4.2, 2.0, -0.6),
    (beside(222, 11.5), 2.3, 4.6, 0.7, 1.4),
    (beside(102, 12.5), 1.3, 2.2, 1.6, 0.2),
    (beside(250, 13.0), 1.2, 1.9, 0.1, -1.2),
    (unit(vec(-0.75, 0.55, -0.35)).astype(F), 2.4, 5.0, 0.9, 0.8),
    (unit(vec(-0.62, 0.70, -0.32)).astype(F), 1.4, 2.6, 0.2, 2.4),
    (unit(vec(0.10, -0.75, 0.65)).astype(F), 2.7, 5.6, 1.9, -0.9),
    (unit(vec(-0.12, -0.72, 0.68)).astype(F), 1.6, 3.2, 0.5, 1.9),
    (unit(vec(0.30, 0.62, 0.72)).astype(F), 1.8, 3.4, 1.3, 0.5),
]


def stones(d, p):
    """How high a sharp stone sticks out here: a crooked block with flat sides and a slanted top."""
    out = np.zeros(len(d), F)
    for centre, wide, high, turn, cut in STONES:
        east = unit(np.cross(centre, (0.31, 0.89, 0.33))).astype(F)
        x, y = d @ east * RADIUS, d @ np.cross(centre, east) * RADIUS
        there = d @ centre > 0.7
        x, y = x + 0.16 * noise(p, 0.8, 61), y + 0.16 * noise(p, 0.8, 62)
        side = np.max(
            [
                (x * np.cos(a + turn) + y * np.sin(a + turn)) / (wide * k)
                for a, k in ((0, 1), (1.2, 0.72), (2.3, 0.95), (3.4, 0.62), (4.7, 0.85))
            ],
            axis=0,
        )
        wall = np.clip((1 - side) * 1.9, 0, 1)
        top = 0.72 - 0.42 * (x * np.cos(cut) + y * np.sin(cut)) / wide
        out = np.maximum(out, high * np.minimum(wall, np.clip(top, 0, 1) * (wall > 0)) * there)
    return out


# ---------- its shape ----------
def to_site(d):
    return planet.metres(d, SITE, RADIUS)


def ground(d):
    p, far = d * RADIUS, to_site(d)
    height = 1.1 * layered_noise(p, 0.09, 1) + 0.35 * np.abs(noise(p, 0.3, 2)) + 0.10 * noise(p, 0.8, 3)
    height += planet.craters(d, CRATERS, RADIUS)
    near = 1 - smooth(WIDE, WIDE * 1.7, far)
    rim = 0.85 * np.exp(-(((far - WIDE * 1.03) / 1.0) ** 2)) * (1 + 0.6 * noise(p, 0.5, 5))
    bowl = -0.75 * (1 - smooth(WIDE * 0.72, WIDE, far))
    return height * (1 - near) + bowl + rim + stones(d, p)


def height(d):
    """In metres above the radius."""
    return planet.level(d, ground, [SITE], RADIUS, WIDE * 0.72, WIDE * 0.9)


def spots():
    return [("crater", SITE, 4.6, height(SITE[None])[0])]


# ---------- its colours ----------
def paint(d, steep, hollow):
    """The colour, and how much light it gives: slate, bleached where the sun always shines, and dark glassy stone."""
    p, far = d * RADIUS, to_site(d)
    tone = 0.47 + 0.30 * layered_noise(p, 0.16, 21) + hollow * 0.26 + 0.12 * noise(p, 0.7, 22)
    colour = ramp("#15162e #2a2f52 #4a5478 #7a86a6 #b8c2d2", tone, soft=True)
    bleached = smooth(0.15, 0.55, d @ SUNWARD + 0.35 * layered_noise(p, 0.10, 31)) * (1 - smooth(0.3, 0.6, steep))
    bleached *= smooth(WIDE * 0.9, WIDE * 1.25, far + 0.6 * noise(p, 0.6, 33))
    colour = mix(colour, ramp("#4a2f4c #82606c #b8957f #dcc096 #f8e8bc", tone + 0.04, soft=True), bleached * 0.9)
    rose = smooth(0.25, 0.5, layered_noise(p, 0.13, 41)) * (1 - bleached) * (1 - smooth(0.3, 0.6, steep))
    colour = mix(colour, ramp("#2a1836 #54304c #85506a #b47c84 #dcb0a4", tone, soft=True), rose * 0.8)
    stone = smooth(0.4, 1.0, stones(d, p) + 0.2 * noise(p, 1.1, 42))
    colour = mix(colour, ramp("#0c0e22 #1c2542 #35485f #5f8088 #b4d4c8", tone + 0.06, soft=True), stone * 0.95)
    inside = 1 - smooth(WIDE * 0.85, WIDE, far + 0.4 * noise(p, 0.7, 43))
    colour = mix(colour, ramp("#12142c #232a4c #3a4568 #5c6a8c #93a2ba", tone, soft=True), inside * 0.85)
    return colour, 0 * colour


def cracks(random):
    """Thin dark lines where the noise passes through zero."""
    layer = planet.strokes(sys.modules[__name__], random, 0.36, 0.030, count=120000, spread=0.12)
    p = layer["d"] * RADIUS
    here = (np.abs(noise(p, 0.26, 51)) < 0.022) & (layered_noise(p, 0.08, 52) > 0.05)
    return planet.lines(layer, here, rgb("#0c0a20"), 0)
