"""The carrier, 1 unit = 2.9 m: a ship for cargo that stands on its legs with its nose towards +z. Its hold is as thick as the
storage tank, so the same window fits in it, and has a way in on either side that is as wide as a pipe."""

from kit import *

model = Model((-1.25, -0.1, -1.95), (1.25, 2.6, 1.75), pixels=3072, ships=2048, levels=(9000, 4200, 1300))

# the hold: the height of its middle, how thick it is, and from where to where it is straight
MIDDLE, RADIUS, BACK, FRONT, END = 1.10, 0.74, -0.95, 0.76, 0.56
# the window as in store.py: the height of its middle, half its width and height, and where it is along the ship
WINDOW, WIDE, TALL, PANE = MIDDLE + 0.03, 0.50, 0.215, 0.18
PORT = -0.66
"""Where the ways in are along the ship."""


def out(p):
    return np.hypot(p[:, X], p[:, Y] - MIDDLE)


def hold(p):
    q = bend(p, 0.008, 1.8, 4)
    end = np.maximum(BACK - q[:, Z], 0) * (RADIUS / END)
    d = np.sqrt(end * end + out(q) ** 2) - RADIUS
    d = d * np.where(end > 0, END / RADIUS + (1 - END / RADIUS) * np.clip(1 - end / RADIUS, 0, 1), 1)
    return smooth_max(d, q[:, Z] - FRONT, 0.02)


def window(p):
    return np.hypot(np.maximum(np.abs(p[:, Z] - PANE) - (WIDE - TALL), 0), p[:, Y] - WINDOW) - TALL


def port(p):
    return np.hypot(p[:, Z] - PORT, p[:, Y] - MIDDLE)


def body(p):
    d = hold(p)
    return smooth_max(d, -np.maximum(np.minimum(window(p), port(p) - 0.19), 0.10 - (d + 0.16)), 0.012)


def sides(shape):
    """The same on either side."""
    return lambda p: shape(np.stack([np.abs(p[:, X]), p[:, Y], p[:, Z]], 1))


def frame(p):
    return np.hypot(window(p), hold(p) * 0.95) - 0.040


def neck(p):
    ends = np.maximum(p[:, X] - 0.86, 0.60 - p[:, X])
    return smooth_max(smooth_max(port(p) - 0.245, 0.195 - port(p), 0.02), ends, 0.02)


model.part("hold", body, "teal", 3200, 0.011, along=(0, 0, 1))
model.part("frames", sides(frame), "brass", 1500, 0.009)
model.part("necks", sides(neck), "copper", 900, 0.009)
rims = sides(ring((0.86, MIDDLE, PORT), 0.222, 0.042, X, 1.1))
model.part("rims", wobble(rims, 0.004, 6, 1), "brass", 1100, 0.008)
model.part("throats", sides(cylinder((0.62, MIDDLE, PORT), 0.20, 0.015, 0.005, X)), "dark", 160, 0.009)
hoops = union(*[ring((0, MIDDLE, z), RADIUS + 0.004, 0.046, Z, 1.2) for z in (-0.98, -0.355)])
model.part("hoops", hoops, "brass", 1700, 0.010, along="around z")

# the nose: the helmet of a diver, with one round window
HEAD = vec(0, MIDDLE + 0.01, 0.80)
AHEAD = unit(vec(0, 0.10, 1))
EYE = HEAD + AHEAD * 0.60
helmet = overlap(ellipsoid(HEAD, (0.70, 0.69, 0.74)), lambda p: 0.70 - p[:, Z], 0.02)
hole = lambda p: np.maximum(np.hypot(*((p - HEAD) @ facing(AHEAD)).T[:2]) - 0.39, 0.40 - (p - HEAD) @ AHEAD)
model.part("helmet", cut(wobble(helmet, 0.010, 2.2, 3), hole, 0.02), "copper", 1900, 0.011, along=(0, 1, 0))
model.part("neckline", ring((0, MIDDLE, 0.78), 0.725, 0.066, Z, 1.25), "iron", 1100, 0.011, along="around z")
glass = overlap(ellipsoid(HEAD + AHEAD * 0.46, (0.44, 0.44, 0.27), facing(AHEAD)), lambda p: 0.46 - (p - HEAD) @ AHEAD)
model.part("glass", glass, "bottle", 500, 0.010, sharp=1.3)
model.part(
    "eye", wobble(ring(EYE - AHEAD * 0.03, 0.40, 0.066, Z, turn=facing(AHEAD)), 0.006, 5, 5), "brass", 1300, 0.009
)
studs = np.array(circle(10, 0.42, 0, 0.3)) @ np.array([[1, 0, 0], [0, 0, 1], [0, 1, 0]])
model.part("studs", balls(EYE + (studs @ facing(AHEAD).T) + AHEAD * 0.032, 0.022), "iron", 500, 0.007)
model.part("lamp", balls([(0, MIDDLE + 0.80, 1.02)], 0.10), "ember", 300, 0.009)
model.part("lamp ring", ring((0, MIDDLE + 0.79, 1.05), 0.10, 0.032, Z), "brass", 420, 0.007)

# two engines on its shoulders
ENGINE = vec(0.56, MIDDLE + 0.70, -0.92)


def engine(p):
    q = p - ENGINE
    around = np.hypot(q[:, X], q[:, Y])
    wide = np.interp(q[:, Z], [-0.62, -0.42, -0.1, 0.25, 0.50], [0.20, 0.24, 0.285, 0.275, 0.22]).astype(F)
    return smooth_max((around - wide) * 0.95, np.abs(q[:, Z] + 0.05) - 0.50, 0.05)


def nozzle(p):
    q = p - ENGINE
    around = np.hypot(q[:, X], q[:, Y])
    wide = np.interp(q[:, Z], [-0.86, -0.50], [0.27, 0.16]).astype(F)
    return smooth_max(np.abs(around - wide) * 0.9 - 0.022, np.abs(q[:, Z] + 0.68) - 0.18, 0.015)


model.part("engines", sides(wobble(engine, 0.008, 3, 6)), "rust", 1300, 0.011, along=(0, 0, 1))
bands = sides(union(*[ring(ENGINE + vec(0, 0, z), r, 0.030, Z, 1.2) for z, r in ((-0.40, 0.245), (0.18, 0.275))]))
model.part("bands", bands, "brass", 1200, 0.009, along="around z")
model.part("intakes", sides(ring(ENGINE + vec(0, 0, 0.44), 0.205, 0.050, Z)), "iron", 700, 0.009, along="around z")
model.part("inside", sides(cylinder(ENGINE + vec(0, 0, 0.43), 0.19, 0.02, 0.005, Z)), "dark", 160, 0.009)
model.part("nozzles", sides(nozzle), "iron", 900, 0.008, along="around z")
model.part("fire", sides(cylinder(ENGINE + vec(0, 0, -0.58), 0.17, 0.02, 0.01, Z)), "ember", 200, 0.009)
model.part(
    "shoulders",
    sides(wobble(box(ENGINE - vec(0.16, 0.24, 0.02), (0.13, 0.16, 0.30), 0.05), 0.008, 4)),
    "ochre",
    500,
    0.010,
)

# four legs
LEGS = [(0.64, 0.45), (0.64, -0.92)]
"""Its feet, out to the side and along the ship."""
struts = [
    [(0.46, MIDDLE - 0.42, z * 0.86, 0.085), (x * 0.95, 0.36, z * 0.97, 0.062), (x, 0.06, z, 0.055)] for x, z in LEGS
]
model.part("legs", sides(wobble(tubes(struts, 6), 0.006, 6, 1)), "steel", 1100, 0.009)
cuffs = [[(0.47, MIDDLE - 0.44, z * 0.87, 0.115), (0.55, MIDDLE - 0.60, z * 0.92, 0.100)] for _, z in LEGS]
model.part("cuffs", sides(wobble(tubes(cuffs, 1), 0.006, 5, 2)), "ochre", 700, 0.009)
model.part("feet", sides(union(*[ellipsoid((x, 0.035, z), (0.17, 0.075, 0.17)) for x, z in LEGS])), "iron", 700, 0.010)

# a chimney, as on the miner
chimney = tube([(0, MIDDLE + 0.66, 0.02, 0.085), (0, 2.12, 0.0, 0.075), (0, 2.26, -0.01, 0.075)], 4)
model.part("chimney", wobble(chimney, 0.006), "iron", 400, 0.009)
model.part("chimney ring", ring((0, 1.96, 0.005), 0.085, 0.024), "brass", 380, 0.007, along="around y")


def roof(p):
    around, y = np.hypot(p[:, X], p[:, Z] + 0.01), p[:, Y] - 2.36
    return smooth_max(np.maximum((y - 0.10 + around * 0.75) * 0.8, -y - 0.03), around - 0.17, 0.02)


model.part("roof", roof, "rust", 320, 0.009)
model.part(
    "roof posts",
    tubes([[(x, 2.2, z - 0.01, 0.012), (x, 2.36, z - 0.01, 0.012)] for x, z in ((0.06, 0), (-0.06, 0))], 1),
    "iron",
    100,
    0.007,
)

# a patch where something once went wrong
PATCH, ALONG, UP = vec(0.60, MIDDLE + 0.44, 0.24), 0.19, 0.15


def patch(p):
    y, z = (p[:, Y] - PATCH[Y]), (p[:, Z] - PATCH[Z])
    return np.where(p[:, X] > 0, np.maximum(np.abs(z + y * 0.15) - ALONG, np.abs(y - z * 0.15) - UP), 9.0)


corners = [
    PATCH + vec(0, y * (UP - 0.035) + z * 0.024, z * (ALONG - 0.035) - y * 0.018) for y in (1, -1) for z in (1, -1)
]
corners = [(np.sqrt(RADIUS**2 - (y - MIDDLE) ** 2) + 0.002, y, z) for _, y, z in corners]
model.part("rivets", balls(corners, 0.022), "brass", 240, 0.007)
model.region("hold", lambda p, n: patch(p), "rust")

# painted on
model.region(
    "hold",
    lambda p, n: np.where(
        np.minimum(window(p), port(p) - 0.2) < 0.0,
        9.0,
        np.abs(p[:, Y] - MIDDLE + 0.44 - 0.008 * noise(p, 3, 4)) - 0.045,
    ),
    "cream",
)
model.region("hold", lambda p, n: window(p) - 0.006, "dark")
model.region("hold", lambda p, n: port(p) - 0.20, "dark")
