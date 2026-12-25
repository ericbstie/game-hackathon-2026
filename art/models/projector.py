"""The projector of the solar station, 1 unit = 4 m: a horn with a lens that turns in the cup on top of the spindle. The game
points its +z at whatever it shines on."""

from kit import *

model = Model((-1.1, -1.1, -1.05), (1.1, 1.1, 1.75), pixels=2048, ships=1024, levels=(1700, 1700, 700), crisp=True)

# half its width at the neck and at the mouth, where it starts to open, and where it ends
NECK, MOUTH, OPEN, END = 0.40, 0.80, 0.62, 1.52


def six(p, size=0.0):
    """Six sides around z, two of which are the top and the bottom."""
    return hexagon(p[:, X], p[:, Y], size, True)


def horn(p):
    q = bend(p, 0.004, 1.6, 4)
    out, z = six(q), q[:, Z]
    outside = np.minimum(
        np.maximum(out - NECK, z - OPEN - 0.1), smooth_max(slanted(out - NECK, OPEN - z), out - MOUTH, 0.014)
    )
    inside = smooth_max(slanted(out - NECK + 0.09, OPEN + 0.02 - z), out - MOUTH + 0.075, 0.012)
    return smooth_max(smooth_max(outside, np.maximum(z - END, 0.30 - z), 0.014), -np.maximum(inside, 1.10 - z), 0.010)


def lens(p):
    """Six facets that meet in the middle."""
    out, z = six(p), p[:, Z]
    return smooth_max(out - 0.685, np.maximum(z - 1.34 + out * 0.30, 1.05 - z), 0.010)


def strap(at, size, half, thick):
    def shape(p):
        return smooth_max(np.abs(six(p, size)) - thick, np.abs(p[:, Z] - at) - half, 0.012)

    return shape


model.part(
    "ball",
    wobble(ellipsoid((0, 0, 0), (0.56, 0.56, 0.56)), 0.004, 3, 2),
    "porcelain",
    420,
    0.011,
    calm=True,
    crisp=False,
)
model.part("horn", horn, "porcelain", 420, 0.010, along=(0, 0, 1), calm=True)
model.part("lens", lens, "crystal", 120, 0.011)
model.part("rim", wobble(strap(END, MOUTH - 0.030, 0.045, 0.070), 0.003, 5, 1), "brass", 260, 0.009)
model.part(
    "straps",
    wobble(union(strap(0.50, NECK + 0.005, 0.040, 0.035), strap(-0.50, 0.325, 0.045, 0.035)), 0.003, 6, 3),
    "brass",
    260,
    0.008,
)


def weight(p):
    """What keeps it in balance."""
    q = bend(p, 0.004, 1.8, 6)
    out, z = six(q), q[:, Z]
    return smooth_max(
        smooth_max(out - 0.32, slanted(out - 0.32, -0.58 - z), 0.014), np.maximum(z + 0.30, -0.84 - z), 0.014
    )


model.part("weight", weight, "porcelain", 160, 0.010, along=(0, 0, 1), calm=True)
model.part("light", lambda p: smooth_max(six(p, 0.115), np.abs(p[:, Z] + 0.845) - 0.028, 0.008), "crystal", 40, 0.009)
model.part("light rim", wobble(strap(-0.85, 0.130, 0.036, 0.026), 0.002, 6, 5), "brass", 140, 0.007)

model.region("horn", lambda p, n: np.abs(p[:, Z] - 1.34 - 0.006 * noise(p, 3, 4)) - 0.035, "bottle")
model.region("horn", lambda p, n: np.maximum(six(p, MOUTH - 0.045), 0.9 - p[:, Z]), "slate")
model.region("weight", lambda p, n: p[:, Z] + 0.60 - 0.006 * noise(p, 3, 7), "slate")
