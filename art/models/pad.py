"""A round stone platform with a cairn beside it."""

from kit import *

model = Model((-1.4, -0.3, -1.4), (1.4, 0.9, 1.4), pixels=1024, levels=(3200, 700, 170))

disc, groove = cylinder((0, 0.02, 0), 0.80, 0.08, 0.05), ring((0, 0.10, 0), 0.42, 0.018)


def slab(p):
    q = bend(bend(p, 0.05, 3, 2), 0.015, 10, 5)
    around, out = np.arctan2(q[:, X], q[:, Z]), np.hypot(q[:, X], q[:, Z])
    cracks = np.maximum(np.abs(((around * 8 / (2 * np.pi)) % 1) - 0.5) * out * 0.7 - 0.012, 0.42 - out)
    return smooth_max(smooth_max(disc(q), -cracks, 0.006), -groove(q), 0.008)


cairn = [
    ellipsoid((-0.95, y, 0.1), (r, r * 0.6, r * 0.9))
    for y, r in ((0.05, 0.17), (0.21, 0.13), (0.33, 0.095), (0.42, 0.06))
]
pebbles = [((0.93, 0.03, -0.2), 0.10), ((0.45, 0.02, 0.90), 0.07), ((-0.3, 0.02, -0.95), 0.09)]
pebbles = [ellipsoid(at, (r * 1.2, r * 0.8, r)) for at, r in pebbles]

model.part("slab", slab, "stone", 2480, 0.009)
model.part("cairn", wobble(union(*cairn), 0.03, 9, 4), "grey_stone", 930)
model.part("pebbles", wobble(union(*pebbles), 0.03, 9, 2), "grey_stone", 500)
