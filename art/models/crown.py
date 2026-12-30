"""What the faster drill digs with: a ring of obsidian blades that turns around the crystals. In the same units as
fastdrill.py, and measured from the ground."""

from kit import *

model = Model((-0.85, -0.1, -0.85), (0.85, 1.4, 0.85), ships=768, levels=(2400, 900, 260), crisp=True)

COUNT = 5
"""The middle of a blade at a few heights: how far out it is, how far around it has swept, and half its size outwards and
sideways."""
HEIGHTS = (0.03, 0.18, 0.45, 0.78, 1.04)
OUT = (0.44, 0.545, 0.600, 0.530, 0.400)
SWEEP = (0.42, 0.28, 0.12, 0.02, 0.0)
THICK = (0.004, 0.050, 0.078, 0.080, 0.070)
BROAD = (0.004, 0.085, 0.150, 0.155, 0.120)


def blades(p):
    """Each is cut like a flint: four sides that meet in sharp edges, with bits chipped off them."""
    p = (
        p
        + 0.018 * np.stack([noise(p, 5, k) for k in (1, 2, 3)], 1)
        + 0.008 * np.stack([noise(p, 13, k) for k in (4, 5, 6)], 1)
    )
    out, y = np.hypot(p[:, X], p[:, Z]), p[:, Y]
    middle, sweep, thick, broad = (np.interp(y, HEIGHTS, line) for line in (OUT, SWEEP, THICK, BROAD))
    step = 2 * np.pi / COUNT
    angle = (np.arctan2(p[:, X], p[:, Z]) - sweep + step / 2) % step - step / 2
    side = angle * out
    d = np.abs(out - middle) / thick + np.abs(side + 0.25 * (out - middle)) / broad - 1
    d = d * np.minimum(thick, broad) * 0.62
    return np.maximum(d, np.maximum(HEIGHTS[0] - y, y - HEIGHTS[-1]))


def teeth(p):
    out, angle = np.hypot(p[:, X], p[:, Z]), np.arctan2(p[:, X], p[:, Z])
    wide = 0.395 + 0.035 * np.clip(np.sin(angle * 18) * 2.2, -1, 1)
    return np.maximum((out - wide) * 0.8, np.maximum(np.abs(p[:, Y] - 1.135) - 0.045, 0.2 - out))


clamps = [box((0, 0.955, 0.445), (0.125, 0.085, 0.10), 0.035) for _ in range(COUNT)]
model.part("blades", blades, "obsidian", 1000, 0.008)
model.part(
    "hub", wobble(cylinder((0, 1.04, 0), 0.36, 0.075, 0.03), 0.006), "iron", 400, 0.009, along="around y", crisp=False
)
model.part("teeth", teeth, "brass", 560, 0.007, along="around y", crisp=False)
model.part(
    "clamps",
    wobble(union(*[facing_out(c, k * 2 * np.pi / COUNT) for k, c in enumerate(clamps)]), 0.005),
    "brass",
    560,
    0.008,
    crisp=False,
)
model.part("spike", crystal((0, 0.90, 0), 0.20, 0.12, (0, -1, 0)), "obsidian", 120, 0.008)

"""The edge that catches the light."""
for k in range(COUNT):
    edge = []
    for y in np.linspace(HEIGHTS[1], 0.86, 12):
        out, sweep, thick = (np.interp(y, HEIGHTS, line) for line in (OUT, SWEEP, THICK))
        angle = k * 2 * np.pi / COUNT + sweep - 0.25 * thick / out
        edge.append((0.9 * np.sin(angle), float(y), 0.9 * np.cos(angle)))
    x, _, z = edge[len(edge) // 2]
    model.line("blades", edge, tuple(-unit(vec(x, 0, z))), 0.011, "#e6d8ee")
