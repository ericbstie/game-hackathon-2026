from kit import *

model = Model((-1.4, -0.3, -1.4), (1.4, 0.9, 1.4), pixels=1024, levels=(3200, 700, 170))


def mound(p):
    q = bend(bend(p, 0.07, 3, 8), 0.02, 9, 1)
    out = np.hypot(q[:, X], q[:, Z])
    height = np.interp(out, [0, 0.20, 0.34, 0.46, 0.64, 0.85, 1.08], [0.02, 0.03, 0.27, 0.25, 0.13, 0.08, -0.05])
    height = height + 0.022 * (np.sin(out * 34) > 0.3) * (out > 0.42)
    return smooth_max((q[:, Y] - height) * 0.6, np.maximum(out - 1.08, -0.1 - p[:, Y]), 0.04)


stones = [
    ((0.92, 0.05, 0.25), 0.12),
    ((-0.72, 0.06, -0.62), 0.16),
    ((-0.55, 0.05, 0.80), 0.09),
    ((0.35, 0.05, -0.95), 0.10),
]
stones = union(*[ellipsoid(at, (r * 1.2, r * 0.8, r)) for at, r in stones])

model.part("mound", mound, "dust", 3100, 0.011)
model.part("pool", cylinder((0, 0.10, 0), 0.34, 0.03, 0.02), "crystal", 310, 0.009)
model.part("stones", wobble(stones, 0.04, 8, 2), "stone", 930, 0.009)
