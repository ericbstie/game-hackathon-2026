"""The lid of the storage chest, in the same units and measured from its hinge at the back."""

from kit import *

model = Model((-1.1, -0.12, -0.12), (1.1, 0.45, 1.45), pixels=1536, ships=1024, levels=(3200, 1000, 300))

WIDE, DEEP, MIDDLE, HIGH = 0.98, 0.64, 0.64, 0.30


def outline(p, grow=0.0):
    x, z = np.abs(p[:, X]) - WIDE - grow, np.abs(p[:, Z] - MIDDLE) - DEEP - grow
    return smooth_max(np.maximum(x, z), (x + z + 0.16) / np.sqrt(2), 0.02)


def lid(p, grow=0.0):
    """Straight up, and then in at the same angle as every white machine."""
    q = bend(p, 0.006, 1.7, 6)
    out = outline(q, grow)
    return smooth_max(smooth_max(out, slanted(out, q[:, Y] - 0.17), 0.02), np.maximum(q[:, Y] - HIGH - grow, 0.022 - q[:, Y]), 0.025)


def hollow(p):
    return np.maximum(outline(p, -0.13), p[:, Y] - 0.13)


def strap(p):
    x = np.abs(np.abs(p[:, X]) - 0.70) - 0.062
    return smooth_max(np.maximum(np.maximum(x, lid(p, 0.028)), -lid(p, -0.02)), 0.03 - p[:, Y], 0.01)


model.part("lid", cut(lid, hollow, by=0.012), "porcelain", 3200, 0.011, calm=True)
model.part("straps", wobble(strap, 0.003, 6, 2), "brass", 1300, 0.009)
rim = lambda p: smooth_max(np.abs(outline(p, 0.004)) - 0.020, np.abs(p[:, Y] - 0.045) - 0.022, 0.010)
model.part("rim", wobble(rim, 0.003, 6, 1), "brass", 1300, 0.009, along="around y")
model.part("bolts", balls([(s * 0.70, 0.095, 2 * DEEP + 0.030) for s in (1, -1)], 0.030), "brass", 120, 0.006)

# the lock: a small wheel in front that pulls the lid down
FRONT = MIDDLE + DEEP
model.part("plate", box((0, 0.10, FRONT + 0.01), (0.16, 0.075, 0.03), 0.02), "brass", 300, 0.007)
turned_ = lambda shape: lambda p: shape(np.stack([p[:, X], p[:, Z] - FRONT, 0.10 - p[:, Y]], 1))
grip, spokes = wheel((0, 0.085, 0), 0.105)
model.part("stem", cylinder((0, 0.10, FRONT + 0.05), 0.030, 0.05, 0.01, Z), "brass", 160, 0.006)
model.part("wheel", turned_(grip), "scarf", 640, 0.007, along="around z")
model.part("spokes", turned_(spokes), "brass", 340, 0.006)
hinges = union(*[cylinder((s * 0.70, 0.0, -0.035), 0.045, 0.11, 0.01, X) for s in (1, -1)])
model.part("hinges", hinges, "brass", 300, 0.007)
model.region("lid", lambda p, n: np.where((hollow(p) < 0.03) & (p[:, Y] > 0.06), 0.0, 9.0) - 0.001, "slate")
model.region("lid", lambda p, n: np.where(p[:, Y] > 0.25, np.abs(outline(p) + 0.36 - 0.004 * noise(p, 3, 4)) - 0.016, 9.0), "bottle")
