"""The coil of the energy harvester, in metres, around a bolt of lightning that is up to 2 m thick: windings of obsidian
between two heavy collars. The game winds raw ore between them, which leaves at the top in front (+z) as the wire to the
compressor. The jaws that hold on to the bolt are jaw.py."""

from kit import *

model = Model((-1.75, -1.32, -1.75), (1.75, 1.32, 1.95), ships=1536, levels=(8000, 2800, 800), crisp=True)

"""How far the middle of the windings is from the middle, how much one of them climbs, and how many there are."""
AROUND, CLIMB, TURNS = 1.24, 0.46, 4
COLLARS = (-1.06, 1.06)


def out(p):
    return np.hypot(p[:, X], p[:, Z])


def collar(at, up):
    """Eight sides, cut at 30 degrees on the outside, and a round hole."""

    def shape(p):
        y = (p[:, Y] - at) * up
        sides = np.full(len(p), -9.0, F)
        for i in range(8):
            a = i * np.pi / 4
            sides = np.maximum(sides, p[:, X] * np.sin(a) + p[:, Z] * np.cos(a) - 1.46)
        wall = np.maximum(np.maximum(sides, slanted(sides, y - 0.02)), 1.09 - out(p))
        return smooth_max(wall, np.abs(y) - 0.17, 0.02) + chipped(p, 0.34, 0.022, 4)

    return shape


def winding():
    a = np.linspace(0, TURNS * 2 * np.pi, int(TURNS * 20) + 1) + 0.4
    y = np.linspace(-CLIMB * TURNS / 2, CLIMB * TURNS / 2, len(a))
    return [(np.sin(t) * AROUND, h, np.cos(t) * AROUND, 0.140) for t, h in zip(a, y)]


coil = tubes([winding()], 1)
model.part("coil", lambda p: coil(p) + chipped(p, 0.30, 0.030, 9), "obsidian", 3600, 0.014)
model.part("collars", union(*[collar(y, np.sign(y)) for y in COLLARS]), "obsidian", 2000, 0.016)
# rods that keep the collars apart
posts = [[(np.sin(a) * 1.47, -1.0, np.cos(a) * 1.47, 0.045), (np.sin(a) * 1.47, 1.0, np.cos(a) * 1.47, 0.045)] for a in np.radians((67.5, 157.5, 247.5, 337.5))]
model.part("posts", tubes(posts, 1), "brass", 700, 0.010)
nuts = [(x, y, z) for (x, _, z, _), _ in posts for y in (-0.86, 0.86)]
model.part("nuts", union(*[cylinder(n, 0.085, 0.045, 0.012) for n in nuts]), "brass", 900, 0.009)
# where the wire leaves: a glazed insulator with a brass mouth
glaze = union(cylinder((0, 1.06, 1.56), 0.125, 0.16, 0.02, Z), *[cylinder((0, 1.06, z), 0.195, 0.028, 0.02, Z) for z in (1.53, 1.62)])
model.part("insulator", glaze, "bottle", 900, 0.009, along="around z")
model.part("mouth", cut(cylinder((0, 1.06, 1.74), 0.155, 0.055, 0.015, Z), cylinder((0, 1.06, 1.8), 0.095, 0.07, 0.01, Z)), "brass", 620, 0.008, along="around z")
