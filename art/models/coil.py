"""The coil of the energy harvester, in metres, around a bolt of lightning that is 0.6 m thick: windings of obsidian
between two heavy collars. The game winds raw ore between them, which leaves at the top in front (+z) as the wire to the
compressor. The jaws that hold on to the bolt are jaw.py."""

from kit import *

model = Model((-0.98, -1.02, -0.98), (0.98, 1.02, 1.12), ships=1536, levels=(6500, 2400, 800), crisp=True)

"""How far the middle of the windings is from the middle, how much one of them climbs, and how many there are."""
AROUND, CLIMB, TURNS = 0.58, 0.29, 5
TOP = 0.80


def out(p):
    return np.hypot(p[:, X], p[:, Z])


def collar(up):
    """Eight sides, cut at 30 degrees on the outside, and a round hole."""

    def shape(p):
        y = p[:, Y] * up - TOP
        sides = np.full(len(p), -9.0, F)
        for i in range(8):
            a = i * np.pi / 4
            sides = np.maximum(sides, p[:, X] * np.sin(a) + p[:, Z] * np.cos(a) - 0.77)
        wall = np.maximum(np.maximum(sides, slanted(sides, y - 0.01)), 0.45 - out(p))
        return smooth_max(wall, np.abs(y) - 0.125, 0.012) + chipped(p, 0.20, 0.022, 4)

    return shape


def winding():
    a = np.linspace(0, TURNS * 2 * np.pi, TURNS * 20 + 1) + 0.4
    y = np.linspace(-CLIMB * TURNS / 2, CLIMB * TURNS / 2, len(a))
    return [(np.sin(t) * AROUND, h, np.cos(t) * AROUND, 0.092) for t, h in zip(a, y)]


coil = tubes([winding()], 1)
model.part("coil", lambda p: coil(p) + chipped(p, 0.17, 0.028, 9), "obsidian", 3600, 0.009)
model.part("collars", union(collar(1), collar(-1)), "obsidian", 2000, 0.010)
# rods that keep the collars apart
corners = [(np.sin(a) * 0.765, np.cos(a) * 0.765) for a in np.radians((67.5, 157.5, 247.5, 337.5))]
model.part("posts", tubes([[(x, -0.76, z, 0.030), (x, 0.76, z, 0.030)] for x, z in corners], 1), "brass", 700, 0.007)
nuts = [cylinder((x, y, z), 0.058, 0.032, 0.008) for x, z in corners for y in (-0.655, 0.655)]
model.part("nuts", union(*nuts), "brass", 900, 0.006)
# where the wire leaves: a glazed insulator with a brass mouth
glaze = union(
    cylinder((0, TOP, 0.82), 0.085, 0.10, 0.015, Z),
    *[cylinder((0, TOP, z), 0.135, 0.021, 0.015, Z) for z in (0.80, 0.87)],
)
model.part("insulator", glaze, "bottle", 900, 0.007, along="around z")
mouth = cut(cylinder((0, TOP, 0.95), 0.110, 0.042, 0.010, Z), cylinder((0, TOP, 1.0), 0.072, 0.05, 0.01, Z))
model.part("mouth", mouth, "brass", 620, 0.006, along="around z")
