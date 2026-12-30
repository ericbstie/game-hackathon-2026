"""The mound that ore grows from where the ground is dark. Its crystals are glass: art/glass.py."""

from kit import *

model = Model((-1.4, -0.3, -1.4), (1.4, 1.5, 1.4), pixels=1024, levels=(3200, 700, 170))

mound = blend(
    ellipsoid((0, -0.02, 0), (0.95, 0.24, 0.85)),
    ellipsoid((0.5, 0.03, 0.3), (0.36, 0.2, 0.32)),
    ellipsoid((-0.55, 0.02, -0.25), (0.34, 0.22, 0.36)),
    by=0.12,
)
mound = wobble(wobble(mound, 0.03, 7, 4), 0.10, 2.5, 3)


def chipped(p):
    return smooth_max(mound(p) + 0.025 * np.abs(noise(p, 4, 2)), -0.06 - p[:, Y], 0.02)


model.part("rock", chipped, "grey_stone", 2230, 0.014)
