"""The mixing chamber, 1 unit = 2.4 m. The way out is in front (+z), and three pipes climb the outside and pour in at the
top. The game draws the glass, what is in it and those pipes."""

from kit import *

model = Model((-1.4, -0.95, -1.4), (1.4, 3.0, 1.4), ships=1536)

# the glass: its bottom and top, how wide it is there, and how much wider in the middle
BOTTOM, TOP, GLASS, BULGE = 0.88, 2.20, 0.74, 0.13
DOME = 2.24
INLETS = np.radians((100, 180, 260))


def out(p):
    return np.hypot(p[:, X], p[:, Z])


def body(p):
    q = bend(p, 0.008, 1.9, 5)
    wall = smooth_max(out(q) - 0.93, slanted(out(q) - 0.93, q[:, Y] - 0.52), 0.06)
    return smooth_max(wall, np.maximum(q[:, Y] - 0.84, -0.56 - q[:, Y]), 0.05)


def sole(p):
    return smooth_max(np.abs(out(p) - 0.915) - 0.055, np.maximum(p[:, Y] - 0.085, -0.86 - p[:, Y]), 0.03)


def rod(angle):
    heights = np.linspace(BOTTOM, TOP, 9)
    wide = GLASS + BULGE * (1 - ((heights - (BOTTOM + TOP) / 2) / ((TOP - BOTTOM) / 2)) ** 2) + 0.030
    return [(np.sin(angle) * w, y, np.cos(angle) * w, 0.024) for w, y in zip(wide, heights)]


model.part("body", body, "porcelain", 3220, 0.011, calm=True)
model.part("deck", cylinder((0, 0.845, 0), 0.70, 0.02), "slate", 310, 0.011)
model.part("sole", sole, "slate", 1360, 0.011, along="around y")
model.part("seat", ring((0, BOTTOM, 0), GLASS + 0.030, 0.062, flat=1.15), "brass", 1610, 0.009, along="around y")
model.part("crown", ring((0, TOP, 0), GLASS + 0.030, 0.062, flat=1.15), "brass", 1610, 0.009, along="around y")
dome = wobble(ellipsoid((0, DOME, 0), (0.80, 0.50, 0.80)), 0.007, 2.2, 3)
model.part("dome", overlap(dome, above(DOME - 0.02), 0.03), "porcelain", 2850, 0.010, calm=True)
model.part("cap", cylinder((0, DOME + 0.50, 0), 0.15, 0.055, 0.03), "brass", 560, along="around y")
model.part("rods", wobble(tubes([rod(a) for a in np.radians((45, 140, 220, 315))], 2), 0.003, 6), "brass", 1240, 0.0075)
collar = ring((0, 2.515, 0.655), 0.185, 0.040, Z, 1.1)
model.part("collars", union(*[facing_out(collar, a) for a in INLETS]), "brass", 1610)
fin = foot(0.95, 0.085, 0.56, 0.72, 0.72, -0.88, 1.20)
feet = union(*[facing_out(fin, a) for a in np.radians((45, 135, 225, 315))])
model.part("feet", wobble(feet, 0.005, 5, 2), "porcelain", 1860, 0.010, calm=True)
# a red valve on the pipe that leads out
rim, spokes = wheel((0, 0.885, 1.13))
model.part("wheel", rim, "scarf", 680, 0.007, along="around y")
model.part("spokes", spokes, "brass", 370, 0.006)
model.part("stem", cylinder((0, 0.80, 1.13), 0.034, 0.095, 0.01), "brass", 250, 0.006)
model.part("bonnet", cylinder((0, 0.735, 1.13), 0.085, 0.040, 0.015), "brass", 310, 0.007, along="around y")

model.region(
    "body", lambda p, n: np.minimum(np.abs(p[:, Y] - 0.36 - 0.006 * noise(p, 3, 4)) - 0.024, p[:, Y] + 0.02), "bottle"
)
model.region("dome", lambda p, n: np.abs(p[:, Y] - DOME - 0.12 - 0.005 * noise(p, 3, 4)) - 0.022, "bottle")
model.region("dome", lambda p, n: p[:, Y] - DOME + 0.004, "slate")
model.region("feet", lambda p, n: p[:, Y] - 0.10 - 0.010 * noise(p, 4, 2), "slate")
