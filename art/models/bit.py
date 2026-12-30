"""The screw of the normal drill, in the same place as in drill.py."""

from kit import *

model = Model((-0.35, 0, -0.35), (0.35, 1.3, 0.35), pixels=1024, ships=512, levels=(2300, 800, 180))


def bit(p):
    out, around, y = np.hypot(p[:, X], p[:, Z]), np.arctan2(p[:, X], p[:, Z]), p[:, Y]
    thread = 0.035 * (np.sin(around * 2 + y * 26) > 0.1) * np.clip((y - 0.24) * 5, 0, 1)
    wide = np.clip((y - 0.18) * 0.34, 0.012, 0.215) + thread
    return np.maximum((out - wide) * 0.6, np.maximum(y - 0.92, 0.18 - y))


model.part("bit", bit, "iron", 1610, 0.006)
model.part("shaft", cylinder((0, 1.03, 0), 0.085, 0.16), "steel", 310, 0.007)
model.part("chuck", ring((0, 0.93, 0), 0.19, 0.05), "copper", 740, 0.007, along="around y")
