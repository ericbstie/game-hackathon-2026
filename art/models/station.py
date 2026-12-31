"""The space station, 1 unit = 4 m: a deck that the carrier lands on, and beside it the dock, a tower that pipes go into. The
game slides an arm out of the dock and lays the pipes that lead into it."""

from kit import *

model = Model((-2.1, -1.15, -1.75), (2.1, 3.3, 1.75), pixels=3072, ships=2048, levels=(9000, 4200, 1300))

# the deck: its middle along x, from there to a side and to a cut corner, where its shoulder starts, and its top
DECK, WALL, CORNER, KNEE, TOP = 0.33, 1.38, 1.46, 0.09, 0.25
LOW = -1.06
"""How far it goes into the ground, so that it can stand on a slope."""
# the dock: its middle, half its size along x and z, where the slant starts, and its top
AT_X, AT_Z, DEEP, WIDE, SLOPE, PEAK = -1.36, -0.25, 0.42, 0.33, 1.36, 2.02
BLADE = 0.50
"""Half the length of the blades on either side of it."""
ARM = 1.0
"""The height of the arm."""
LEGS = [(DECK + x * 0.44, z) for x in (1, -1) for z in (0.62, -0.42)]
"""Where the feet of the carrier land."""


def octagon(p, grow=0.0):
    out = np.full(len(p), -9.0, F)
    for i in range(8):
        a = i * np.pi / 4
        side = (p[:, X] - DECK) * np.sin(a) + p[:, Z] * np.cos(a) - (CORNER if i % 2 else WALL) - grow
        out = smooth_max(out, side, 0.07)
    return out


def deck(p):
    q = bend(p, 0.008, 1.7, 5)
    wall = octagon(q)
    top = smooth_max(smooth_max(wall, slanted(wall, q[:, Y] - KNEE), 0.04), q[:, Y] - TOP, 0.03)
    return smooth_max(top, -0.33 - q[:, Y], 0.04)


def step(p):
    """Low enough to walk up onto the deck."""
    return smooth_max(
        smooth_max(octagon(p, 0.10), -octagon(p, -0.10), 0.02), np.maximum(p[:, Y], LOW - p[:, Y]), 0.03
    )


def tower(p):
    """What the arm comes out of, between two blades that stand on a foot of their own."""
    q = bend(p, 0.007, 1.7, 9) - vec(AT_X, 0, AT_Z)
    x, y, z = q[:, X], q[:, Y], np.abs(q[:, Z])
    core = smooth_max(smooth_max(np.abs(x) - DEEP, z - WIDE, 0.06), slanted(x - DEEP, y - SLOPE), 0.05)
    core = smooth_max(core, y - PEAK, 0.05)
    out = octagonal(x, z, DEEP + 0.13, WIDE + 0.15, 0.13)
    skirt = smooth_max(smooth_max(out, slanted(out, y - 0.36), 0.04), y - 0.58, 0.04)
    return smooth_max(np.minimum(core, skirt), LOW - y, 0.04)


def octagonal(x, z, deep, wide, corner):
    """A box with its corners cut off."""
    side = smooth_max(np.abs(x) - deep, z - wide, 0.04)
    return smooth_max(side, (np.abs(x) - deep + z - wide + corner) / np.sqrt(2), 0.05)


RIM = ((-1, -1), (1, -1), (1, 1), (-1, 1), (-1, -1))


def blades(p):
    q = bend(p, 0.006, 1.6, 3) - vec(AT_X, 0, AT_Z)
    cutting_edge = slanted(q[:, X] - BLADE, q[:, Y] - SLOPE - 0.10)
    inside = np.minimum(q[:, X] + BLADE, -cutting_edge)
    thick = 0.026 + 0.034 * np.clip(inside / 0.16, 0, 1)
    outline = np.maximum(np.maximum(-inside, q[:, X] - BLADE), 0.30 - q[:, Y])
    return smooth_max(outline, np.abs(np.abs(q[:, Z]) - WIDE - 0.01) - thick, 0.014)


# the window of whoever keeps watch, in the slanted side
LOOK = unit(vec(np.cos(SLANT), np.sin(SLANT), 0))
WINDOW = vec(AT_X + DEEP - np.tan(SLANT) * 0.33, SLOPE + 0.33, AT_Z)
ACROSS = facing(LOOK)


def window(p, grow=0.0):
    q = (p - WINDOW) @ ACROSS
    return np.hypot(np.maximum(np.abs(q[:, X]) - 0.13, 0), q[:, Y]) - 0.105 - grow, q[:, Z]


def pane(p):
    out, ahead = window(p)
    return smooth_max(out, np.abs(ahead) - 0.025, 0.01)


def frame(p):
    out, ahead = window(p)
    return np.hypot(out, ahead - 0.005) - 0.034


model.part("deck", deck, "porcelain", 3400, 0.012, along=(1, 0, 0), calm=True)
model.part("step", step, "slate", 1200, 0.012)
model.part("tower", tower, "porcelain", 2600, 0.012, calm=True)
model.part("blades", blades, "porcelain", 2200, 0.010, calm=True)
seams = [
    [(AT_X + x * (BLADE + 0.01), 0.585, AT_Z + side * (WIDE + 0.01 + z * 0.07), 0.020) for x, z in RIM]
    for side in (1, -1)
]
model.part("seams", wobble(tubes(seams, 1), 0.003, 6), "brass", 900, 0.008)
model.part("pane", pane, "ember", 300, 0.008)
model.part("frame", wobble(frame, 0.004, 6, 2), "brass", 900, 0.008)

# where the arm comes out
socket = wobble(cylinder((AT_X + DEEP, ARM, AT_Z), 0.215, 0.11, 0.03, X), 0.004, 5, 3)
bore = cylinder((AT_X + DEEP + 0.1, ARM, AT_Z), 0.158, 0.16, 0.005, X)
model.part("socket", cut(socket, bore, 0.01), "porcelain", 700, 0.009, calm=True)
model.part("well", cylinder((AT_X + DEEP - 0.03, ARM, AT_Z), 0.17, 0.015, 0.005, X), "dark", 100, 0.009)
collar = ring((AT_X + DEEP + 0.11, ARM, AT_Z), 0.190, 0.036, X, 1.2)
model.part("collar", wobble(collar, 0.004, 6, 4), "brass", 900, 0.008)

# a dish that listens for ships
DISH = vec(AT_X - 0.14, PEAK + 0.52, AT_Z)
SKY = unit(vec(0.62, 0.72, 0.30))
TURN = facing(SKY)


def dish(p):
    q = (p - DISH) @ TURN
    out = np.hypot(q[:, X], q[:, Y])
    return smooth_max(np.abs(q[:, Z] - out * out * 1.15) * 0.8 - 0.020, out - 0.30, 0.02)


model.part(
    "mast", tube([(AT_X - 0.14, PEAK - 0.06, AT_Z, 0.06), (*(DISH - SKY * 0.02), 0.045)], 1), "brass", 260, 0.009
)
model.part("dish", wobble(dish, 0.005, 4, 6), "porcelain", 900, 0.008, calm=True)
rim = ring(DISH + SKY * 0.30 * 0.30 * 1.15, 0.30, 0.026, Z, turn=TURN)
model.part("rim", wobble(rim, 0.004, 5, 7), "brass", 800, 0.008)
model.part("horn", tube([(*DISH, 0.018), (*(DISH + SKY * 0.24), 0.018)], 1), "brass", 120, 0.007)
model.part("tip", balls([DISH + SKY * 0.26], 0.045), "crystal", 220, 0.008)

# lamps around the deck, so that it can be found from above
lamps = [(DECK + np.sin(a) * 1.33, TOP + 0.02, np.cos(a) * 1.33) for a in np.arange(8) * np.pi / 4 + np.pi / 8]
lamps = [lamp for lamp in lamps if lamp[0] > AT_X + DEEP + 0.15]
model.part("lamps", balls(lamps, 0.05), "crystal", 480, 0.009)
cups = union(*[ring((x, TOP, z), 0.055, 0.020) for x, _, z in lamps])
model.part("cups", cups, "brass", 700, 0.008, along="around y")

fin = foot(CORNER + 0.05, 0.085, KNEE + 0.02, TOP - 0.03, CORNER - 0.18, LOW - 0.02, CORNER + 0.20)
feet = union(*[facing_out(fin, a) for a in np.radians((45, 135, 225, 315))])
model.part("feet", wobble(lambda p: feet(p - vec(DECK, 0, 0)), 0.005, 5, 2), "porcelain", 1100, 0.011, calm=True)

# where to land
model.region("deck", lambda p, n: np.where(n[:, Y] > 0.8, octagon(p, -0.13 + 0.008 * noise(p, 3, 3)), 9.0), "slate")


def around(p):
    return np.hypot(p[:, X] - DECK, p[:, Z])


def marks(p):
    ring = np.abs(around(p) - 1.03 - 0.006 * noise(p, 4, 8)) - 0.030
    pads = [np.abs(np.hypot(p[:, X] - x, p[:, Z] - z) - 0.155) - 0.018 for x, z in LEGS]
    return np.minimum.reduce([ring, *pads])


model.region("deck", lambda p, n: np.where(n[:, Y] > 0.8, marks(p), 9.0), "cream")
model.region("tower", lambda p, n: np.abs(p[:, Y] - 0.32 - 0.006 * noise(p, 3, 4)) - 0.022, "bottle")
model.region("tower", lambda p, n: p[:, Y] - 0.06 - 0.010 * noise(p, 3, 5), "slate")
model.region("feet", lambda p, n: p[:, Y] - 0.03 - 0.010 * noise(p, 4, 2), "slate")
