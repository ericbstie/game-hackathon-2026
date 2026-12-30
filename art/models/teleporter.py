"""The teleporter, in metres: a small sister of the universe filter. A pipe goes into either side, and what comes in shoots
up out of the well between its two blades. The rings that float over the well are halo.py."""

from kit import *

model = Model((-0.95, -0.3, -0.95), (0.95, 2.9, 0.95), pixels=2048, ships=1536, levels=(9000, 3600, 1000))

# the base: from its middle to a side and to a cut corner, where the slant starts, and its top
WALL, CORNER, KNEE, DECK = 0.64, 0.74, 0.92, 1.20
WELL = 0.285
"""The two blades: how far each is from the middle, half its length, its top, and which way it points."""
BLADES = [(0.40, 0.45, 2.70, 1), (-0.40, 0.45, 2.70, -1)]
PORT, FACE = 0.68, WALL + 0.07


def holes_of(half, top):
    """A string of holes along the cutting edge, largest at the bottom."""
    inset = 0.125
    corner = vec(-half + inset, top - 2 * half / np.tan(SLANT) - inset * np.tan(SLANT / 2))
    up = vec(np.sin(SLANT), np.cos(SLANT))
    holes = [(*(corner + up * (i * 0.205)), 0.060 * 0.90**i) for i in range(1, 8)]
    return [hole for hole in holes if hole[1] > DECK + 0.10]


def to_holes(p, half, top, way):
    return np.minimum.reduce([np.hypot(p[:, X] * way - x, p[:, Y] - y) - r for x, y, r in holes_of(half, top)])


def blade(z, half, top, way):
    def shape(p):
        q = bend(p, 0.006, 1.8, 3 + way) - vec(0, 0, z)
        along = q[:, X] * way
        cutting_edge = (along - half) * np.cos(SLANT) + (top - q[:, Y]) * np.sin(SLANT)
        inside = np.minimum(along + half, cutting_edge)
        thick = 0.017 + 0.030 * np.clip(inside / 0.15, 0, 1)  # sharp along the edge
        outline = np.maximum(np.maximum(-inside, along - half), KNEE - 0.06 - q[:, Y])
        return smooth_max(smooth_max(outline, np.abs(q[:, Z]) - thick, 0.012), -to_holes(q, half, top, way), 0.008)

    return shape


def octagon(p, grow=0.0):
    out = np.full(len(p), -9.0, F)
    for i in range(8):
        a = i * np.pi / 4
        side = p[:, X] * np.sin(a) + p[:, Z] * np.cos(a) - (CORNER if i % 2 else WALL) - grow
        out = smooth_max(out, side, 0.06)
    return out


def hull(p):
    q = bend(p, 0.008, 1.9, 5)
    wall = octagon(q)
    top = smooth_max(smooth_max(wall, slanted(wall, q[:, Y] - KNEE), 0.04), q[:, Y] - DECK, 0.04)
    return smooth_max(top, 0.02 - q[:, Y], 0.04)


def at_ports(shape):
    return union(*[facing_out(shape, side * np.pi / 2) for side in (1, -1)])


def neck(p):
    out = np.hypot(p[:, X], p[:, Y] - PORT)
    ends = np.maximum(p[:, Z] - FACE + 0.01, WALL - 0.14 - p[:, Z])
    return np.maximum(np.maximum(out - 0.330, 0.255 - out), ends) - 0.004


opening = at_ports(cylinder((0, PORT, WALL), 0.27, 0.16, 0.005, Z))
well = cylinder((0, DECK, 0), WELL, 0.17, 0.01)
model.part("body", cut(cut(hull, opening, by=0.01), well, by=0.01), "porcelain", 4340, 0.010, calm=True)
for name, one in zip(("left", "right"), BLADES):
    model.part(name, blade(*one), "porcelain", 4000, 0.009, calm=True)
    model.region(
        name,
        lambda p, n, one=one: np.where(np.abs(n[:, Z]) < 0.72, to_holes(p, *one[1:]) - 0.020, 9.0),
        "bottle",
    )
model.part(
    "sole", lambda p: smooth_max(np.abs(octagon(p, -0.02)) - 0.055, np.abs(p[:, Y]) - 0.08, 0.03), "slate", 1400, 0.010
)
model.part("necks", wobble(at_ports(neck), 0.004, 6, 3), "porcelain", 1860, calm=True)
model.part("rims", wobble(at_ports(ring((0, PORT, FACE), 0.300, 0.044, Z, 0.9)), 0.003, 6, 1), "brass", 1860, 0.007)
model.part("throats", at_ports(cylinder((0, PORT, WALL - 0.10), 0.268, 0.02, 0.005, Z)), "dark", 370)
model.part(
    "collar",
    wobble(ring((0, DECK + 0.012, 0), WELL + 0.012, 0.045), 0.003, 6, 2),
    "brass",
    1360,
    0.007,
    along="around y",
)
model.part("pool", wobble(cylinder((0, DECK - 0.075, 0), WELL + 0.01, 0.03), 0.012, 7, 4), "crystal", 620, 0.010)
fin = foot(CORNER + 0.02, 0.070, KNEE - 0.20, 0.72, CORNER - 0.14, -0.12, CORNER + 0.17)
feet = union(*[facing_out(fin, a) for a in np.pi / 4 + np.arange(4) * np.pi / 2])
model.part("feet", wobble(feet, 0.005, 5, 2), "porcelain", 1610, 0.009, calm=True)

model.region("body", lambda p, n: np.abs(p[:, Y] - KNEE + 0.045 - 0.006 * noise(p, 3, 4)) - 0.022, "bottle")
model.region(
    "body", lambda p, n: np.where(p[:, Y] > DECK - 0.2, np.hypot(p[:, X], p[:, Z]) - WELL - 0.012, 9.0), "bottle"
)
model.region("feet", lambda p, n: p[:, Y] - 0.090 - 0.010 * noise(p, 4, 2), "slate")
