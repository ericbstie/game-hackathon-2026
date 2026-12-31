"""What squeezes the lightning in the compressor: a plate on a thick rod that comes down from the lid. 0 is the middle of
its underside, which is hollow so that it closes around the ball."""

from kit import *

model = Model((-0.72, -0.12, -0.72), (0.72, 1.32, 0.72), pixels=1024, levels=(3200, 1200, 400))


def out(p):
    return np.hypot(p[:, X], p[:, Z])


def plate(p):
    q = bend(p, 0.004, 3, 2)
    side = smooth_max(out(q) - 0.655, slanted(out(q) - 0.655, q[:, Y] - 0.10), 0.02)
    return smooth_max(side, np.maximum(-0.012 - q[:, Y], q[:, Y] - 0.20), 0.02)


hollow = ellipsoid((0, -0.03, 0), (0.25, 0.19, 0.25))
model.part("plate", cut(plate, hollow, by=0.015), "slate", 1500, 0.009, along="around y")
model.part("edge", wobble(ring((0, 0.045, 0), 0.655, 0.030, flat=1.4), 0.003, 6), "brass", 900, 0.007, along="around y")
model.part("lip", ring((0, -0.008, 0), 0.262, 0.026), "brass", 560, 0.006, along="around y")
model.part("collar", cylinder((0, 0.225, 0), 0.20, 0.045, 0.02), "brass", 560, 0.007, along="around y")
model.part("rod", union(cylinder((0, 0.74, 0), 0.115, 0.52, 0.01), *[cylinder((0, y, 0), 0.128, 0.018, 0.008) for y in (0.42, 0.62, 0.82)]), "steel", 1200, 0.008, along="around y")
