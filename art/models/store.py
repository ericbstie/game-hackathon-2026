"""The storage chest, 1 unit = 2 m: a chunky white box with a window along its front and a pipe into its back. Its lid is
hatch.py. The game draws what is behind the window."""

from kit import *

model = Model((-1.25, -0.95, -1.0), (1.25, 1.3, 1.0), ships=1536)

# half as wide and as deep as it is, its bottom and its top, and how deep it is inside
WIDE, DEEP, LOW, HIGH, FLOOR = 0.98, 0.64, 0.17, 1.02, 0.74
# the window: the height of its middle, half its width and half its height
WINDOW, PANE, TALL = 0.58, 0.50, 0.215
BACK = 0.64
"""How high the pipe comes in."""


def outline(p, grow=0.0):
    """From above: a rectangle with its corners cut off."""
    x, z = np.abs(p[:, X]) - WIDE - grow, np.abs(p[:, Z]) - DEEP - grow
    return smooth_max(np.maximum(x, z), (x + z + 0.16) / np.sqrt(2), 0.02)


def window(p):
    return np.hypot(np.maximum(np.abs(p[:, X]) - (PANE - TALL), 0), p[:, Y] - WINDOW) - TALL


def body(p):
    q = bend(p, 0.007, 1.7, 4)
    d = smooth_max(outline(q), np.maximum(q[:, Y] - HIGH, LOW - 0.06 - q[:, Y]), 0.03)
    inside = np.maximum(outline(p, -0.13), FLOOR - p[:, Y])
    hole = np.maximum(window(p), DEEP - 0.10 - p[:, Z])
    return smooth_max(smooth_max(d, -inside, 0.015), -hole, 0.012)


def frame(p):
    return np.hypot(window(p), (p[:, Z] - DEEP) * 0.95) - 0.042


def base(p):
    """The foot, with the same cut as every white machine."""
    side = smooth_max(outline(p, 0.10), slanted(outline(p, 0.10), p[:, Y] - 0.14), 0.02)
    return smooth_max(side, np.maximum(p[:, Y] - LOW - 0.03, -0.85 - p[:, Y]), 0.03)


def band(y, half, grow):
    return lambda p: smooth_max(np.abs(outline(p, grow)) - 0.022, np.abs(p[:, Y] - y) - half, 0.012)


def strap(p):
    """Down the front and the back, under the ones of the lid."""
    x = np.abs(np.abs(p[:, X]) - 0.70) - 0.062
    return smooth_max(np.maximum(np.maximum(x, outline(p, 0.028)), -outline(p, -0.02)), np.maximum(p[:, Y] - HIGH + 0.01, LOW - p[:, Y]), 0.01)


model.part("body", body, "porcelain", 5000, 0.011, calm=True)
model.part("base", wobble(base, 0.005, 5, 2), "slate", 2200, 0.011)
model.part("frame", frame, "brass", 2000, 0.008)
model.part("rim", wobble(band(HIGH - 0.005, 0.030, 0.006), 0.003, 6, 1), "brass", 2000, 0.009, along="around y")
model.part("straps", wobble(strap, 0.003, 6, 3), "brass", 1500, 0.009)
model.part("light", band(HIGH - 0.075, 0.018, -0.135), "crystal", 700, 0.009)
model.part("floor", box((0, FLOOR, 0), (WIDE - 0.11, 0.012, DEEP - 0.11), 0.004), "dark", 200, 0.010)
bolts = [(s * 0.70, y, t * (DEEP + 0.032)) for s in (1, -1) for y in (0.30, 0.86) for t in (1, -1)]
model.part("bolts", balls(bolts, 0.030), "brass", 400, 0.006)
sleeve = cut(cylinder((0, BACK, -0.70), 0.285, 0.09, 0.014, Z), cylinder((0, BACK, -0.76), 0.225, 0.2, 0.01, Z))
model.part("sleeve", wobble(sleeve, 0.004, 5, 3), "porcelain", 700, 0.010, along="around z", calm=True)
model.part("back", ring((0, BACK, -0.79), 0.268, 0.042, Z, 1.1), "brass", 700, along="around z")

model.region("body", lambda p, n: np.where(p[:, Z] < -0.4, np.hypot(p[:, X], p[:, Y] - BACK) - 0.23, 9.0), "dark")
model.region("body", lambda p, n: np.where(p[:, Z] > 0, window(p) - 0.006, 9.0), "dark")
model.region("body", lambda p, n: np.where((outline(p) < -0.10) & (p[:, Y] < HIGH - 0.06), 0.0, 9.0) - 0.001, "dark")
model.region("body", lambda p, n: np.where(outline(p) > -0.10, np.abs(p[:, Y] - 0.27 - 0.004 * noise(p, 3, 4)) - 0.018, 9.0), "bottle")
