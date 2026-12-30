"""A lump of obsidian, as you carry it. Volcanic glass breaks in scoops, like a shell: each has rings around the spot
where it was struck, and where two scoops meet the edge is as sharp as a razor."""

from kit import *

model = Model((-1.15, -1.0, -0.85), (1.05, 1.2, 0.85), pixels=1024, ships=512, levels=(2600, 900, 320), crisp=True)


def scoop(way, deep, wide, struck, rings=0.0032):
    """Takes a hollow out of the side that faces `way`. `struck` is where the rings start, `wide` how round it is."""
    way = unit(vec(*way))
    middle = way * (deep + wide)
    struck = vec(*struck)

    def shape(p):
        far = length(p - struck)
        ripple = rings * np.sin(far * 38 + 1.5 * noise(p, 2.2, 5)) * np.clip(far * 2.2, 0.15, 1)
        return length(p - middle) - wide + ripple

    return shape


def core(p):
    """An axe head: thick at the foot, thin along its edge, and pointed."""
    x, y, z = p.T
    up, down = np.clip((y + 0.2) / 1.32, 0, None), np.clip((-0.2 - y) / 0.8, 0, None)
    return (np.hypot((x + 0.16 * y) / 0.74, z / 0.56) - 1 + up**1.35 + down**2.6) * 0.38


SCOOPS = [
    scoop((-0.32, 0.36, 1.0), 0.235, 1.30, (-0.35, 0.95, 0.2)),
    scoop((0.95, 0.42, 0.66), 0.300, 0.95, (0.25, 0.95, 0.1)),
    scoop((0.42, -0.50, 1.0), 0.330, 0.75, (0.66, -0.20, 0.3)),
    scoop((-1.0, -0.06, 0.50), 0.400, 0.85, (-0.45, 0.50, 0.1)),
    scoop((-0.50, -0.90, 0.75), 0.480, 0.65, (-0.60, -0.35, 0.3)),
    scoop((0.72, 1.0, -0.05), 0.560, 0.95, (0.60, 0.40, 0.0)),
    scoop((-0.95, 0.85, 0.05), 0.590, 0.90, (-0.60, 0.40, 0.0)),
    scoop((0.25, 0.30, -1.0), 0.230, 1.20, (0.30, 0.90, -0.1)),
    scoop((-0.75, -0.15, -0.9), 0.320, 0.85, (-0.55, 0.35, -0.2)),
    scoop((0.9, -0.5, -0.5), 0.430, 0.65, (0.60, 0.05, -0.2)),
    scoop((0.1, -1.0, -0.1), 0.700, 0.90, (0.45, -0.70, 0.0)),
]


def lump(p):
    """Leaning over, so that it fills a square picture."""
    p = p @ turned((0, 0, 1), 24) / vec(1.2, 0.98, 1.1)
    out = core(p)
    for hollow in SCOOPS:
        out = np.maximum(out, -hollow(p))
    return out


model.part("lump", lump, "obsidian", 2600, 0.010)
