"""The compressor of the energy harvester, 1 unit = 2 m. Lightning comes in at the crystal on top, a press (press.py)
squeezes it together behind reinforced glass, and what is left is a ball that leaves through the pipe in front (+z). The
game draws the glass, the lightning and the crystal."""

from kit import *

model = Model((-1.36, -0.32, -1.36), (1.36, 2.78, 1.36), ships=1536)

# the glass: how wide it is, its bottom and its top; and how high the pipe leaves
GLASS, BOTTOM, TOP, PIPE = 0.74, 0.36, 1.84, 0.60
WALL, KNEE = 1.02, 0.17
"""Where the ribs stand, clear of the pipe."""
RIBS = np.radians((40, 90, 140, 220, 270, 320))
HOOPS = (0.86, 1.36)


def out(p):
    return np.hypot(p[:, X], p[:, Z])


def base(p):
    q = bend(p, 0.007, 1.9, 5)
    wall = smooth_max(out(q) - WALL, slanted(out(q) - WALL, q[:, Y] - KNEE), 0.05)
    return smooth_max(wall, np.maximum(q[:, Y] - BOTTOM, -0.20 - q[:, Y]), 0.04)


def head(p):
    """The heavy lid that the press hangs from: wide where it holds the glass, with the same cut as every white machine."""
    q = bend(p, 0.007, 1.9, 8)
    wall = smooth_max(out(q) - 1.0, slanted(out(q) - 1.0, q[:, Y] - 2.06), 0.018)
    return smooth_max(wall, np.maximum(q[:, Y] - 2.27, TOP - 0.02 - q[:, Y]), 0.022)


def rib(p):
    """A thick post outside the glass, facing +z, that widens where it is bolted down."""
    q = p - vec(0, 0, GLASS + 0.115)
    middle, half = (BOTTOM + TOP) / 2, (TOP - BOTTOM) / 2
    flare = 0.075 * np.clip((np.abs(q[:, Y] - middle) - half + 0.16) / 0.16, 0, 1)
    side = smooth_max(np.abs(q[:, X]) - 0.085 - flare * 0.8, np.abs(q[:, Z]) - 0.090, 0.02)
    # hollowed out along its front, like a steel beam
    groove = np.maximum(np.maximum(np.abs(q[:, X]) - 0.042, 0.052 - q[:, Z]), np.abs(q[:, Y] - middle) - half + 0.19)
    return smooth_max(smooth_max(side, np.abs(q[:, Y] - middle) - half - 0.05, 0.02), -groove, 0.012)


def port(p):
    """The block that the pipe leaves through. It goes in through the glass, down to where the ball lies."""
    q = bend(p, 0.006, 2.1, 3)
    side = smooth_max(np.abs(q[:, X]) - 0.42, slanted(np.abs(q[:, X]) - 0.42, q[:, Y] - 0.74), 0.04)
    front = smooth_max(q[:, Z] - 1.16, slanted(q[:, Z] - 1.16, q[:, Y] - 0.70), 0.04)
    return smooth_max(
        smooth_max(side, front, 0.04), np.maximum(np.maximum(q[:, Y] - 0.98, GLASS - 0.02 - q[:, Z]), -0.2 - q[:, Y]), 0.03
    )


tunnel = cylinder((0, PIPE, 0.9), 0.265, 0.6, 0.01, Z)
model.part("base", base, "porcelain", 2600, 0.011, calm=True)
model.part("sole", lambda p: smooth_max(np.abs(out(p) - 1.0) - 0.06, np.abs(p[:, Y] + 0.01) - 0.085, 0.03), "slate", 1240, 0.011, along="around y")
model.part("deck", cylinder((0, BOTTOM + 0.004, 0), GLASS - 0.02, 0.018), "slate", 310, 0.011)
model.part("head", head, "porcelain", 2600, 0.011, calm=True)
model.part("ribs", wobble(union(*[facing_out(rib, a) for a in RIBS]), 0.004, 5, 2), "porcelain", 3600, 0.009, calm=True)
seats = union(ring((0, BOTTOM + 0.02, 0), GLASS + 0.03, 0.055, flat=1.2), ring((0, TOP - 0.02, 0), GLASS + 0.03, 0.055, flat=1.2))
model.part("seats", wobble(seats, 0.003, 6), "brass", 2200, 0.009, along="around y")
hoops = union(*[ring((0, y, 0), GLASS + 0.045, 0.028, flat=2.6) for y in HOOPS])
model.part("hoops", wobble(cut(hoops, box((0, PIPE + 0.1, 0.9), (0.36, 0.36, 0.4))), 0.003, 6, 2), "steel", 2000, 0.008, along="around y")
bolts = [(np.sin(a) * (GLASS + 0.215), y, np.cos(a) * (GLASS + 0.215)) for a in RIBS for y in (BOTTOM + 0.05, TOP - 0.05)]
bolts += [(np.sin(a) * (GLASS + 0.175), y, np.cos(a) * (GLASS + 0.175)) for a in RIBS for y in HOOPS]
bolts += circle(12, 1.005, 1.935, np.pi / 12)
model.part("bolts", balls(bolts, 0.034), "brass", 1500, 0.006)
model.part("port", cut(port, tunnel, by=0.012), "porcelain", 1700, 0.010, calm=True)
rims = union(ring((0, PIPE, 1.175), 0.292, 0.045, Z, 0.9), ring((0, PIPE, GLASS + 0.005), 0.285, 0.040, Z, 1.0))
model.part("rims", wobble(rims, 0.003, 6, 1), "brass", 1500, 0.007)

# where the ball lies: a cup on a heavy anvil, open towards the pipe
anvil = blend(cylinder((0, 0.385, 0), 0.40, 0.05, 0.02), cylinder((0, 0.42, 0), 0.25, 0.09, 0.02), by=0.06)
hollow = union(ellipsoid((0, PIPE + 0.03, 0), (0.245, 0.215, 0.245)), cylinder((0, PIPE + 0.03, 0.4), 0.215, 0.42, 0.01, Z))
model.part("anvil", cut(anvil, hollow, by=0.015), "steel", 1240, 0.009, along="around y")
model.part("lip", cut(ring((0, 0.485, 0), 0.215, 0.030), box((0, 0.5, 0.3), (0.16, 0.2, 0.2))), "brass", 620, 0.007, along="around y")

# the insulator on top, of glazed discs as on a power line, and the cup that holds the crystal
discs = union(*[
    lambda p, y=y, r=r: smooth_max(np.maximum(out(p) - r, slanted(out(p) - r * 0.55, y + 0.075 - p[:, Y]) * -1 - 9), np.abs(p[:, Y] - y - 0.10 * np.clip(1 - out(p) / r, 0, 1)) - 0.030, 0.02)
    for y, r in ((2.315, 0.33), (2.415, 0.29), (2.515, 0.25))
])
model.part("insulator", wobble(union(discs, cylinder((0, 2.43, 0), 0.15, 0.17)), 0.004, 6, 4), "bottle", 1900, 0.008, along="around y")
claw = beam((0, 2.57, 0.135), (0, 2.70, 0.165), 0.030, 0.022, 0.01)
model.part("claws", union(cylinder((0, 2.585, 0), 0.165, 0.030, 0.012), *[facing_out(claw, a) for a in np.radians((30, 150, 270))]), "brass", 900, 0.007)

fin = foot(WALL + 0.03, 0.095, KNEE + 0.03, 0.34, 0.80, -0.22, 1.26)
feet = union(*[facing_out(fin, a) for a in np.radians((65, 115, 180, 245, 295))])
model.part("feet", wobble(feet, 0.005, 5, 2), "porcelain", 1860, 0.010, calm=True)
# a red valve on top of the block in front
rim, spokes = wheel((0, 1.115, 0.93), 0.145)
model.part("wheel", rim, "scarf", 620, 0.007, along="around y")
model.part("spokes", spokes, "brass", 310, 0.006)
model.part("stem", union(cylinder((0, 1.05, 0.93), 0.032, 0.085, 0.01), cylinder((0, 0.985, 0.93), 0.085, 0.035, 0.015)), "brass", 400, 0.006)

# how hard it squeezes: the game draws the needle
LOOK = turned((1, 0, 0), -12)
model.part("dial rim", union(ring((0, 1.985, 1.035), 0.135, 0.034, Z, 1.2, LOOK), cylinder((0, 1.985, 0.97), 0.12, 0.07, 0.01, Z)), "brass", 700, 0.006)
model.part("dial", ellipsoid((0, 1.985, 1.035), (0.13, 0.13, 0.022), LOOK), "dial", 310, 0.006, sharp=2)

model.region("base", lambda p, n: np.minimum(np.abs(p[:, Y] - 0.275 - 0.005 * noise(p, 3, 4)) - 0.020, p[:, Y] - 0.03), "bottle")
model.region("head", lambda p, n: np.abs(p[:, Y] - 2.135 - 0.005 * noise(p, 3, 4)) - 0.022, "bottle")
model.region("head", lambda p, n: p[:, Y] - 1.862 - 0.006 * noise(p, 3, 6), "slate")
model.region("port", lambda p, n: np.abs(p[:, Y] - 0.855 - 0.005 * noise(p, 3, 4)) - 0.018, "bottle")
model.region("port", lambda p, n: tunnel(p) - 0.012, "dark")
model.region("feet", lambda p, n: p[:, Y] - 0.08 - 0.010 * noise(p, 4, 2), "slate")
