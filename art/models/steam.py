"""A puff of steam, as big as a lump of the other things."""

from kit import *

model = Model((-0.95, -0.7, -0.85), (0.95, 0.95, 0.85), pixels=1024, ships=512, levels=(2400, 900, 300))

PUFFS = [
    ((-0.02, 0.10, 0), 0.47),
    ((-0.50, -0.12, 0.08), 0.32),
    ((0.48, -0.12, -0.04), 0.35),
    ((-0.32, 0.36, 0.02), 0.31),
    ((0.10, -0.14, 0.36), 0.32),
    ((0.24, 0.32, 0.16), 0.28),
    ((-0.02, -0.12, -0.36), 0.33),
    # what drifts off
    ((0.60, 0.56, 0.06), 0.13),
    ((0.74, 0.80, 0.02), 0.07),
]
cloud = blend(*[ellipsoid(at, (r, r, r)) for at, r in PUFFS], by=0.03)
flat = lambda p: -0.34 - p[:, 1]
model.part("cloud", lambda p: smooth_max(wobble(cloud, 0.02, 3, 7)(p), flat(p), 0.12), "steam", 1800, 0.012)
