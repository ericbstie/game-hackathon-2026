"""The storage tank, 1 unit = 2 m: a white tank lying down with a window along its front, a hatch on top (its lid is
hatch.py), a pipe into either end and one out of its back. The game draws what is behind the window."""

from kit import *

model = Model((-1.5, -0.7, -1.05), (1.5, 2.0, 1.05), ships=1536)

# its radius, the height of its middle, half its straight part, and how far the ends bulge
RADIUS, MIDDLE, STRAIGHT, END = 0.74, 0.90, 0.66, 0.46
# the window: the height of its middle, half its width and half its height
WINDOW, WIDE, TALL = 0.93, 0.50, 0.215


def shell(p):
    q = bend(p, 0.007, 1.8, 4)
    end = np.maximum(np.abs(q[:, X]) - STRAIGHT, 0) * (RADIUS / END)
    out = np.sqrt(end * end + (q[:, Y] - MIDDLE) ** 2 + q[:, Z] ** 2) - RADIUS
    return out * np.where(end > 0, END / RADIUS + (1 - END / RADIUS) * np.clip(1 - end / RADIUS, 0, 1), 1)


def window(p):
    return np.hypot(np.maximum(np.abs(p[:, X]) - (WIDE - TALL), 0), p[:, Y] - WINDOW) - TALL


def body(p):
    d = shell(p)
    d = np.where(p[:, Z] > 0, smooth_max(d, -np.maximum(window(p), 0.10 - (d + 0.16)), 0.012), d)
    hatch = np.maximum(np.hypot(p[:, X], p[:, Z]) - 0.245, MIDDLE + RADIUS - 0.12 - p[:, Y])
    return smooth_max(d, -hatch, 0.01)


def frame(p):
    return np.where(p[:, Z] > 0, np.hypot(window(p), shell(p) * 0.95) - 0.040, 9.0)


def neck(p):
    out = np.hypot(p[:, X], p[:, Z])
    ends = np.maximum(p[:, Y] - (MIDDLE + RADIUS + 0.10), MIDDLE + RADIUS - 0.17 - p[:, Y])
    return smooth_max(smooth_max(out - 0.325, 0.245 - out, 0.02), ends, 0.025)


def cradle(p):
    """Two saddles, cut like the feet of the pipes."""
    z, y, out = np.abs(p[:, Z]), p[:, Y], np.full(len(p), 9.0, F)
    side = np.maximum(slanted(z - 0.66, y - 0.20), z - 0.66)
    for x in (-0.40, 0.40):
        saddle = smooth_max(side, np.abs(p[:, X] - x) - 0.115, 0.035)
        out = np.minimum(out, smooth_max(saddle, np.maximum(y - MIDDLE, -0.64 - y), 0.02))
    return smooth_max(out, -(np.hypot(y - MIDDLE, p[:, Z]) - RADIUS + 0.02), 0.008)


def pair(shape):
    return union(*[shape(side) for side in (1, -1)])


model.part("body", body, "porcelain", 5580, 0.010, along=(1, 0, 0), calm=True)
model.part("frame", frame, "brass", 2110)
hoops = pair(lambda side: ring((side * (STRAIGHT + 0.03), MIDDLE, 0), RADIUS + 0.004, 0.044, X, 1.2))
model.part("hoops", hoops, "brass", 2600, 0.009)
model.part("neck", wobble(neck, 0.004, 5, 2), "porcelain", 1360, 0.009, calm=True)
model.part("collar", ring((0, MIDDLE + RADIUS + 0.10, 0), 0.285, 0.040), "brass", 1050, along="around y")
model.part("well", cylinder((0, MIDDLE + RADIUS - 0.10, 0), 0.25, 0.015), "dark", 220, 0.009)
model.part("cradle", wobble(cradle, 0.005, 5, 2), "porcelain", 1610, 0.010, calm=True)
model.part("ends", pair(lambda side: ring((side * 1.085, MIDDLE - 0.05, 0), 0.265, 0.042, X, 1.1)), "brass", 1360)
# the way out: a sleeve, because the back is round
BACK = MIDDLE - 0.05
sleeve = cut(cylinder((0, BACK, -0.66), 0.285, 0.125, 0.014, Z), cylinder((0, BACK, -0.70), 0.225, 0.2, 0.01, Z))
model.part("sleeve", wobble(sleeve, 0.004, 5, 3), "porcelain", 700, 0.010, along="around z", calm=True)
model.part("back", ring((0, BACK, -0.785), 0.268, 0.042, Z, 1.1), "brass", 700, along="around z")

model.region("sleeve", lambda p, n: np.abs(p[:, Z] + 0.722 - 0.004 * noise(p, 4, 6)) - 0.013, "bottle")
model.region("body", lambda p, n: np.where(p[:, Z] < -0.4, np.hypot(p[:, X], p[:, Y] - BACK) - 0.23, 9.0), "dark")
model.region("body", lambda p, n: np.abs(np.abs(p[:, X]) - STRAIGHT + 0.105 - 0.005 * noise(p, 3, 4)) - 0.018, "bottle")
model.region("body", lambda p, n: np.where(p[:, Z] > 0, window(p) - 0.006, 9.0), "dark")
model.region(
    "body",
    lambda p, n: np.where(np.abs(p[:, X]) > 0.95, np.hypot(p[:, Y] - MIDDLE + 0.05, p[:, Z]) - 0.25, 9.0),
    "dark",
)
model.region("cradle", lambda p, n: p[:, Y] - 0.10 - 0.010 * noise(p, 4, 2), "slate")
