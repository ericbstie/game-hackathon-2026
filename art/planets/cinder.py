"""Cinder, the volcano planet, where you start."""

import sys

import numpy as np

from kit import planet
from kit.palette import rgb
from kit.shapes import F, layered_noise, noise, unit, vec
from kit.sphere import mix, ramp, smooth

LABEL, AIR = "Cinder", "#e0603c"
RADIUS, TILE, GRID = 56, 1024, 128

VOLCANO = unit(vec(0.25, 0.92, 0.30))
HIGH, WIDE, CRATER = 15.0, 27.0, 3.6  # of the volcano, in metres
DEPOSITS = [unit(vec(*d)) for d in ((-0.8, 0.5, 0.2), (0.6, 0.1, 0.8), (0.2, -0.9, 0.3))]
"""Where each old crater is, and how wide."""
CRATERS = [
    (unit(vec(*d)), wide)
    for d, wide in (
        ((0.9, 0.1, -0.3), 9),
        ((-0.7, -0.2, 0.6), 11),
        ((0.1, -0.8, -0.6), 13),
        ((-0.6, 0.5, -0.7), 7),
        ((0.3, -0.3, 0.9), 6),
    )
]
"""Of each lava stream: which way it leaves the crater, and how far it runs."""
STREAMS = ((0.4, 40), (2.6, 31), (-1.7, 47))
EAST = unit(np.cross(VOLCANO, (0, 0, 1))).astype(F)
NORTH = np.cross(VOLCANO, EAST)


def to_volcano(d):
    return planet.metres(d, VOLCANO, RADIUS)


def around_volcano(d):
    return np.arctan2(d @ NORTH, d @ EAST)


# ---------- its shape ----------
def cone(d, p):
    far = to_volcano(d)
    ridges = (np.abs(np.sin(around_volcano(d) * 9 + 3 * noise(p, 0.12, 4))) - 0.6) * 1.5
    ridges = ridges * smooth(CRATER, CRATER + 5, far) * (1 - smooth(WIDE * 0.6, WIDE, far))
    outside = HIGH * np.clip((WIDE - far) / (WIDE - CRATER), 0, 1) ** 1.7 + ridges
    inside = HIGH + 0.25 * noise(p, 0.5, 8) - 3.2 * (1 - smooth(CRATER * 0.45, CRATER, far))
    return np.where(far < CRATER, inside, outside)


def lava(d, p):
    """1 where a stream runs."""
    far = to_volcano(d)
    winding = around_volcano(d) + 0.36 * noise(p, 0.14, 17) * smooth(CRATER, 18, far)
    out = 0 * far
    for way, end in STREAMS:
        off = np.abs(np.angle(np.exp(1j * (winding - way)))) * np.sin(np.minimum(far / RADIUS, 1.5)) * RADIUS
        wide = 0.9 + 0.7 * smooth(12, 26, far)
        stream = 1 - smooth(wide * 0.5, wide * 1.5, off)
        out = np.maximum(out, stream * (1 - smooth(end - 8, end, far)) * smooth(CRATER - 1.5, CRATER, far))
    return out


def ground(d):
    p = d * RADIUS
    height = 1.6 * layered_noise(p, 0.055, 1) + 0.6 * np.abs(noise(p, 0.12, 2)) + 0.18 * noise(p, 0.45, 3)
    height += planet.craters(d, CRATERS, RADIUS)
    near = 1 - smooth(WIDE * 0.7, WIDE * 1.05, to_volcano(d))
    height = height * (1 - near) + cone(d, p) * near + 0.10 * noise(p, 0.7, 6) * near
    return height - 0.8 * lava(d, p)


def height(d):
    """In metres above the radius."""
    return planet.level(d, ground, DEPOSITS, RADIUS, 2.5, 4.75)


def spots():
    """The foot of the extractor rests on the rim of the volcano."""
    return [("volcano", VOLCANO, 4.4, HIGH - 1.6)] + [("outcrop", d, 1.6, height(d[None])[0]) for d in DEPOSITS]


# ---------- its colours ----------
def paint(d, steep, hollow):
    """The colour, and how much light it gives. One ramp per kind of ground, and noise to move between them."""
    p, far = d * RADIUS, to_volcano(d)
    tone = 0.46 + 0.30 * layered_noise(p, 0.10, 21) + hollow * 0.20 + 0.12 * noise(p, 0.5, 22)
    colour = ramp("#140e24 #2b1f3e #46344f #6a4c60 #a27a80", tone, soft=True)
    ash = smooth(0.05, 0.35, layered_noise(p, 0.045, 31)) * (1 - smooth(0.25, 0.55, steep))
    colour = mix(colour, ramp("#3a1c30 #6e3438 #a05444 #c87c58 #e8b080", tone + 0.04, soft=True), ash * 0.9)
    rock = smooth(0.35, 0.7, steep) * (1 - smooth(WIDE * 0.8, WIDE, far))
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
    here &= to_volcano(layer["d"]) > WIDE * 0.8
    embers = noise(p[here], 0.3, 53)[:, None] > 0.25
    return planet.lines(
        layer, here, np.where(embers, rgb("#ff7a28"), rgb("#140a1c")), np.where(embers, rgb("#ff7a28"), 0)
    )
