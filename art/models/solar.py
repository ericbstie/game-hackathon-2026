"""The foot of the solar station, 1 unit = 4 m: it stands in the crater on Flint, with a lever at the front. The projector
turns on top of it."""

from kit import *

model = Model((-1.4, -0.4, -1.4), (1.4, 1.5, 1.75), pixels=2048, ships=1536, levels=(3900, 1700, 600))

# the deck: from its middle to a side and to a cut corner, where its shoulder starts, and its top
WALL, CORNER, KNEE, TOP = 0.98, 1.05, 0.10, 0.27
# the drum on it: the same, up to where the projector turns
DRUM, EDGE, NECK, HIGH = 0.56, 0.61, 0.86, 1.12


def octagon(p, wall, corner, grow=0.0):
    out = np.full(len(p), -9.0, F)
    for i in range(8):
        a = i * np.pi / 4
        out = smooth_max(out, p[:, X] * np.sin(a) + p[:, Z] * np.cos(a) - (corner if i % 2 else wall) - grow, 0.05)
    return out


def tier(wall, corner, knee, top, bottom):
    """An eight-sided block with a slanted shoulder."""

    def shape(p):
        q = bend(p, 0.007, 1.9, 5)
        out = octagon(q, wall, corner)
        up = smooth_max(smooth_max(out, slanted(out, q[:, Y] - knee), 0.04), q[:, Y] - top, 0.03)
        return smooth_max(up, bottom - q[:, Y], 0.03)

    return shape


model.part("deck", tier(WALL, CORNER, KNEE, TOP, -0.34), "porcelain", 1500, 0.011, along=(1, 0, 0), calm=True)
model.part("drum", tier(DRUM, EDGE, NECK, HIGH, TOP - 0.05), "porcelain", 1300, 0.010, calm=True)


def seam(p):
    """Where the drum stands on the deck."""
    return np.hypot(octagon(p, DRUM, EDGE), p[:, Y] - TOP) - 0.026


model.part("seam", wobble(seam, 0.003, 6), "brass", 700, 0.008)
model.part("bearing", wobble(ring((0, HIGH + 0.01, 0), 0.38, 0.055, Y, 1.0), 0.004, 5, 3), "brass", 900, 0.008)
model.part("cap", cylinder((0, HIGH, 0), 0.36, 0.05, 0.01), "slate", 200, 0.010)

fin = foot(CORNER + 0.05, 0.075, KNEE + 0.02, 0.50, DRUM - 0.02, -0.36, CORNER + 0.20)
feet = union(*[facing_out(fin, a) for a in np.radians((45, 135, 225, 315))])
model.part("feet", wobble(feet, 0.005, 5, 2), "porcelain", 1000, 0.010, calm=True)

# a round window on either side, with someone at home
FACE = DRUM + 0.005
SIDES = [np.pi / 2, -np.pi / 2, np.pi]


def round_sides(shape):
    return union(*[facing_out(shape, a) for a in SIDES])


model.part("panes", round_sides(cylinder((0, 0.70, FACE), 0.115, 0.02, 0.008, Z)), "ember", 300, 0.008)
model.part(
    "frames", wobble(round_sides(ring((0, 0.70, FACE + 0.01), 0.125, 0.032, Z)), 0.003, 6, 1), "brass", 1000, 0.007
)

# the lever, at the front, where you can reach it from the ground
DESK = WALL + 0.17
"""The middle of what it stands on."""
PIVOT = vec(0, 0.255, DESK - 0.02)
WAY = vec(0, np.cos(np.radians(24)), -np.sin(np.radians(24)))


def desk(p):
    """A block with a slanted front."""
    q = bend(p, 0.004, 4, 8)
    x, y, z = np.abs(q[:, X]) - 0.15, q[:, Y], q[:, Z] - DESK
    body = smooth_max(smooth_max(x, slanted(z - 0.17, y - 0.17), 0.025), smooth_max(y - 0.28, z - 0.20, 0.03), 0.03)
    return smooth_max(body, np.maximum(-0.34 - y, -0.22 - z), 0.02)


slot = box((0, 0.29, DESK - 0.03), (0.034, 0.09, 0.13), 0.01)
model.part("desk", cut(desk, slot, 0.008), "porcelain", 700, 0.007, sharp=1.4, calm=True)
model.part("slot", box((0, 0.205, DESK - 0.03), (0.040, 0.01, 0.135), 0.004), "dark", 60, 0.008)
cheeks = union(*[cylinder((x, 0.275, DESK - 0.03), 0.075, 0.016, 0.008, X) for x in (-0.066, 0.066)])
model.part("cheeks", wobble(cheeks, 0.002, 8, 2), "brass", 420, 0.006, sharp=1.5)
model.part("lever", tube([(*PIVOT, 0.022), (*(PIVOT + WAY * 0.27), 0.017)], 1), "steel", 200, 0.005, sharp=1.5)
knob = ellipsoid(PIVOT + WAY * 0.30, (0.054, 0.061, 0.054))
model.part("knob", wobble(knob, 0.003, 9, 4), "scarf", 420, 0.005, sharp=1.8)

model.region("deck", lambda p, n: p[:, Y] - 0.05 - 0.010 * noise(p, 3, 5), "slate")
model.region(
    "deck", lambda p, n: np.where(n[:, Y] > 0.8, octagon(p, WALL, CORNER, -0.12 + 0.008 * noise(p, 3, 3)), 9.0), "slate"
)
model.region("drum", lambda p, n: np.abs(p[:, Y] - 0.45 - 0.006 * noise(p, 3, 4)) - 0.022, "bottle")
model.region("feet", lambda p, n: p[:, Y] - 0.05 - 0.010 * noise(p, 4, 2), "slate")
model.region("desk", lambda p, n: p[:, Y] - 0.05 - 0.010 * noise(p, 4, 4), "slate")
