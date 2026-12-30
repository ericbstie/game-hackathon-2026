"""The lever of the solar station, 1 unit = 4 m: a switch with two blades and a grip for both hands. It stands straight up here
and turns around x in the middle. What it stands on is in solar.py."""

from kit import *

model = Model((-0.32, -0.12, -0.12), (0.32, 0.60, 0.12), pixels=1024, ships=512, levels=(1100, 1100, 420), crisp=True)

BLADES, LONG, GRIP = 0.13, 0.40, 0.475


def blades(p):
    q = bend(p, 0.002, 4, 3)
    x, y, z = np.abs(np.abs(q[:, X]) - BLADES), q[:, Y], np.abs(q[:, Z])
    # wide where they go into the jaws, and thin at the hinge
    wide = 0.034 + 0.016 * np.clip((y - 0.16) / 0.06, 0, 1) - 0.022 * np.clip((y - 0.33) / 0.05, 0, 1)
    return smooth_max(np.maximum(x - 0.013, z - wide), np.maximum(y - GRIP, -0.05 - y), 0.006)


def bar(y, half, thick, x=0.0):
    """A bar with six sides, from left to right."""

    def shape(p):
        side = hexagon(p[:, Z], p[:, Y] - y, thick)
        return smooth_max(side, np.abs(np.abs(p[:, X]) - x) - half, 0.010)

    return shape


model.part("blades", blades, "brass", 200, 0.006, sharp=1.5)
model.part("pin", wobble(bar(0, 0.205, 0.026), 0.001, 8, 2), "steel", 90, 0.006, sharp=1.5)
model.part("hubs", wobble(bar(0, 0.030, 0.052, BLADES), 0.002, 7, 3), "brass", 200, 0.006, sharp=1.5)
model.part("yoke", wobble(bar(0.355, 0.175, 0.034), 0.002, 6, 4), "slate", 120, 0.006, sharp=1.5)
model.part("grip", wobble(bar(GRIP, 0.215, 0.050), 0.003, 6, 5), "scarf", 160, 0.007, sharp=1.8)
model.part("caps", wobble(bar(GRIP, 0.024, 0.060, 0.222), 0.002, 7, 6), "brass", 200, 0.006, sharp=1.5)


def light(p):
    """A rod of crystal between the blades, which lights up when it can be pulled."""
    side = hexagon(p[:, X], p[:, Z], 0.026)
    return smooth_max(side, np.maximum(p[:, Y] - 0.33, 0.02 - p[:, Y]), 0.008)


model.part("light", light, "crystal", 60, 0.007)
model.region("grip", lambda p, n: np.abs(np.abs(p[:, X]) - 0.155) - 0.012 + 0.002 * noise(p, 9, 3), "cream")
