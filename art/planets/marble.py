"""The marble world, as far as it shows between the slabs that art/slabs.py makes: pieces that broke off them. It has no
paint of its own, because it gets that of the slabs."""

import numpy as np
from scipy.spatial import cKDTree

from kit.shapes import F, layered_noise, noise, unit

LABEL, AIR = "Marble", "#b9c4e6"
RADIUS, TILE, GRID = 60, 512, 128

random = np.random.default_rng(8)
PIECES = unit(random.normal(size=(1500, 3)))
"""How high each piece lies, and which way it leans."""
LIFTS = random.uniform(-0.55, 0.35, 1500)
LEANS = random.normal(0, 0.09, (1500, 3))
TREE = cKDTree(PIECES)


def height(d):
    ragged = d + 0.006 * np.stack([noise(d * RADIUS, 0.6, k) for k in (61, 62, 63)], -1)
    piece = TREE.query(ragged)[1]
    lean = (LEANS[piece] * (d - PIECES[piece])).sum(-1) * RADIUS
    return (LIFTS[piece] + lean + 0.25 * layered_noise(d * RADIUS, 0.05, 1)).astype(F)


def spots():
    """What stands here stands on the slabs, so src/world places it."""
    return []
