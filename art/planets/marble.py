"""The marble world, as far as it shows between the slabs that art/slabs.py makes: grey pieces that broke off them."""

import sys

import numpy as np
from scipy.spatial import cKDTree

from kit import planet
from kit.palette import rgb
from kit.shapes import F, layered_noise, noise, unit
from kit.sphere import mix, ramp, smooth

LABEL, AIR = "Marble", "#b9c4e6"
RADIUS, TILE, GRID = 60, 512, 128

random = np.random.default_rng(8)
PIECES = unit(random.normal(size=(1500, 3)))
"""How high each piece lies, which way it leans, and how light it is."""
LIFTS = random.uniform(-0.55, 0.35, 1500)
LEANS = random.normal(0, 0.09, (1500, 3))
TONES = random.normal(0, 0.09, 1500)
TREE = cKDTree(PIECES)


def pieces(d):
    """The piece that lies here, and how many metres it is to the next one."""
    ragged = d + 0.006 * np.stack([noise(d * RADIUS, 0.6, k) for k in (61, 62, 63)], -1)
    far, near = TREE.query(ragged, 2)
    return near[:, 0], (far[:, 1] - far[:, 0]) / 2 * RADIUS


def height(d):
    piece, _ = pieces(d)
    lean = (LEANS[piece] * (d - PIECES[piece])).sum(-1) * RADIUS
    return (LIFTS[piece] + lean + 0.25 * layered_noise(d * RADIUS, 0.05, 1)).astype(F)


def spots():
    """What stands here stands on the slabs, so src/world places it."""
    return []


def paint(d, steep, hollow):
    p = d * RADIUS
    piece, edge = pieces(d)
    tone = 0.46 + TONES[piece] + 0.16 * layered_noise(p, 0.16, 21) + 0.10 * noise(p, 0.7, 22) + 0.15 * hollow
    colour = ramp("#1f2636 #3a4256 #5f687c #8d96a6 #c3cbd3", tone - 0.12 * (1 - smooth(0.1, 0.9, edge)), soft=True)
    vein = np.abs(noise(p + 2.5 * noise(p, 0.12, 24)[:, None], 0.09, 23))
    colour = mix(colour, rgb("#dfe6ea"), (1 - smooth(0.004, 0.02, vein)) * 0.45)
    return colour, np.zeros_like(colour)


def cracks(random):
    layer = planet.strokes(sys.modules[__name__], random, 0.42, 0.035, count=330000, spread=0.12)
    _, edge = pieces(layer["d"])
    return planet.lines(layer, edge < 0.05, rgb("#0d0f1c"), 0)
