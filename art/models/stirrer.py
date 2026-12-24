"""What turns in the mixing chamber, in the same units and measured from the top of its dome: a spinning governor outside,
and white paddles with holes inside."""

from kit import *

model = Model((-0.75, -2.0, -0.75), (0.75, 0.5, 0.75), pixels=1024)

"""Of each paddle: its height and which way it points."""
PADDLES = ((-0.74, 0), (-1.14, 1.05), (-1.54, 2.1))
"""How far out each hole is, and its radius."""
HOLES = ((0.18, 0.058), (0.33, 0.050), (0.46, 0.040))


def seen_from(p, height, angle):
    """Points as (along the paddle, up, through it)."""
    c, s = np.cos(angle), np.sin(angle)
    return np.abs(p[:, X] * c + p[:, Z] * s), p[:, Y] - height, -p[:, X] * s + p[:, Z] * c


def to_holes(x, y):
    return np.minimum.reduce([np.hypot(x - at, y + 0.005) - r for at, r in HOLES])


def paddle(height, angle):
    def shape(p):
        x, y, z = seen_from(p, height, angle)
        outline = np.maximum(np.maximum(x - 0.56, 0.03 - x), slanted(y - 0.15, x - 0.40))
        outline = smooth_max(outline, np.maximum(y - 0.15, -0.13 - y), 0.02)
        return smooth_max(smooth_max(outline, np.abs(z) - 0.026, 0.014), -to_holes(x, y), 0.008)

    return shape


def around_holes(p, n):
    out = np.full(len(p), 9.0)
    for height, angle in PADDLES:
        x, y, _ = seen_from(p, height, angle)
        out = np.minimum(out, np.where(np.abs(y) < 0.2, to_holes(x, y) - 0.014, 9.0))
    return out


arms = [
    [(0, 0.20, 0, 0.020), (x * 0.18, 0.185, z * 0.18, 0.018), (x * 0.33, 0.10, z * 0.33, 0.016)]
    for x, _, z in circle(3, 1, 0)
]
model.part("shaft", cylinder((0, -0.80, 0), 0.038, 1.02, 0.01), "steel", 560)
model.part("collar", cylinder((0, 0.05, 0), 0.085, 0.035, 0.015), "brass", 310, 0.007, along="around y")
model.part("arms", tubes(arms), "brass", 560, 0.006)
model.part("weights", balls(circle(3, 0.34, 0.095), 0.068), "scarf", 740)
model.part("knob", balls([(0, 0.235, 0)], 0.060), "gold", 310, 0.007)
model.part("paddles", union(*[paddle(*one) for one in PADDLES]), "porcelain", 3220, calm=True)
clips = union(*[cylinder((0, height, 0), 0.062, 0.045) for height, _ in PADDLES])
model.part("clips", clips, "brass", 560, 0.007, along="around y")

model.region("paddles", around_holes, "bottle")
