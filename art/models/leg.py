"""A leg of the carrier, 1 unit = 2.9 m, with its foot on the ground in the middle: it slides up into the ship along itself. It
leans towards -x, and all four are the same one."""

from kit import *

model = Model((-0.24, -0.01, -0.18), (0.18, 0.72, 0.18), pixels=512, levels=(700, 300, 120), crisp=True)

ANKLE, HIP = vec(0, 0.06, 0), vec(-0.14, 0.68, 0)
"""As in carrier.py."""


def plate(p):
    a, b, y = np.abs(p[:, X]), np.abs(p[:, Z]), p[:, Y]
    flat = np.maximum(np.maximum(a, b) - 0.165, (a + b - 0.27) / np.sqrt(2))
    return smooth_max(smooth_max(flat, slanted(flat, y - 0.035), 0.012), np.maximum(y - 0.105, -y), 0.012)


model.part("foot", plate, "iron", 340, 0.009)
model.part("strut", wobble(beam(HIP, ANKLE, 0.054), 0.002, 6, 1), "steel", 260, 0.008)
model.part("knuckle", beam(ANKLE + (HIP - ANKLE) * 0.04, ANKLE + (HIP - ANKLE) * 0.17, 0.082), "brass", 300, 0.008)
model.region("strut", lambda p, n: np.abs(p[:, Y] - 0.27) - 0.022, "cream")
