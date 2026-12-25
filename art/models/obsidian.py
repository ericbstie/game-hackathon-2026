"""A lump of obsidian, as you carry it: volcanic glass that broke into blades."""

from kit import *

model = Model((-0.85, -0.65, -0.8), (0.85, 1.15, 0.8), pixels=1024, ships=512, levels=(2000, 800, 300), crisp=True)


def blade(seed, foot, way, long, wide):
    """A splinter with a sharp tip: flat sides at odd angles, and a slanted break."""
    random = np.random.default_rng(seed)
    turn = facing(way, (0, 0, 1))
    sides = 5
    angles = (np.arange(sides) + random.uniform(-0.28, 0.28, sides)) * 2 * np.pi / sides
    out = wide * random.uniform(0.75, 1.15, sides)
    lean = random.uniform(0.16, 0.42, sides)
    tip = random.uniform(0.32, 0.62, 3)

    def shape(p):
        x, y, z = ((p - vec(*foot)) @ turn).T
        d = np.maximum(-z - 0.25, z - long)
        for a, far, slope in zip(angles, out, lean):
            d = np.maximum(d, (np.cos(a) * x + np.sin(a) * y + slope * (z / long) * wide - far) * 0.97)
        for k, steep in enumerate(tip):
            a = angles[0] + k * 2.2
            d = np.maximum(d, ((np.cos(a) * x + np.sin(a) * y) + (z - long) * steep) * 0.88)
        return d

    return shape


blades = union(
    blade(1, (0, -0.25, 0), (0.08, 1, 0.05), 1.36, 0.31),
    blade(2, (0.16, -0.30, 0.10), (0.62, 1, 0.22), 1.06, 0.27),
    blade(3, (-0.18, -0.28, 0.06), (-0.66, 1, 0.24), 0.98, 0.27),
    blade(6, (0.06, -0.30, 0.20), (0.22, 0.75, 0.80), 0.80, 0.24),
    blade(9, (-0.10, -0.32, 0.22), (-0.75, 0.42, 0.85), 0.62, 0.21),
    blade(5, (0.0, -0.28, -0.18), (0.10, 1, -0.75), 0.94, 0.26),
)


def broken_off(p):
    """Where it came loose from the ground."""
    return np.maximum(blades(p), -0.42 - p[:, Y] + 0.12 * p[:, X])


model.part("blades", broken_off, "obsidian", 1100, 0.010)
