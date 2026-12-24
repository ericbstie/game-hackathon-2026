"""The projector on the solar station, 1 unit = 4 m: a barrel with a six-sided lens between two blades, and glass panels on
either side that catch the light. It turns around y until +z is on the side of the sun, which stands 30 degrees up."""

from kit import *

model = Model((-1.95, -0.15, -1.05), (1.95, 2.35, 1.15), pixels=2560, ships=1536, levels=(5000, 2600, 900))

# the barrel: its middle, the way it looks, and up and aside as it sees them
MIDDLE = vec(0, 1.26, 0.0)
AHEAD = vec(0, np.sin(np.radians(30)), np.cos(np.radians(30)))
UP = vec(0, np.cos(np.radians(30)), -np.sin(np.radians(30)))
TURN = np.stack([vec(1, 0, 0), UP, AHEAD], 1)
"""The blades that hold it: how far aside, half their depth and their top."""
ASIDE, DEEP, PEAK = 0.55, 0.34, 2.18


def hexagon(x, y, size, flat=False):
    """How far outside a six-sided shape, `size` from its middle to a side. `flat` puts a side on top."""
    if flat:
        x, y = y, x
    x, y = np.abs(x), np.abs(y)
    return np.maximum(x, x * 0.5 + y * np.sqrt(3) / 2) - size


def seen(p):
    q = (p - MIDDLE) @ TURN
    return q[:, X], q[:, Y], q[:, Z]


def barrel(p):
    """Round at the back, and six-sided where it opens towards the lens."""
    x, y, z = seen(bend(p, 0.006, 2.2, 4))
    open_ = np.clip((z - 0.10) / 0.38, 0, 1)
    side = np.hypot(x, y) - 0.36
    mouth = hexagon(x, y, 0.36 + 0.13 * open_, True) * 0.9
    out = side * (1 - open_) + mouth * open_
    back = np.sqrt(np.maximum(x * x + y * y + (np.minimum(z + 0.40, 0) * 1.25) ** 2, 1e-9)) - 0.36
    out = np.where(z < -0.40, back, out)
    return smooth_max(out, z - 0.56, 0.02)


def well(p):
    x, y, z = seen(p)
    return np.maximum(hexagon(x, y, 0.40, True), 0.40 - z)


def lens(p):
    x, y, z = seen(p)
    bulge = np.sqrt(x * x + y * y + (z + 0.52) ** 2) - 1.04
    return smooth_max(smooth_max(hexagon(x, y, 0.405, True), bulge, 0.02), 0.36 - z, 0.01)


def rim(p):
    x, y, z = seen(p)
    return np.hypot(hexagon(x, y, 0.452, True), z - 0.565) - 0.046


model.part("barrel", cut(barrel, well, 0.01), "porcelain", 1500, 0.010, along=tuple(AHEAD), calm=True)
model.part("lens", lens, "crystal", 520, 0.010)
model.part("rim", wobble(rim, 0.004, 5, 1), "brass", 900, 0.008)


def hoop(at, radius, thick):
    return ring(MIDDLE + AHEAD * at, radius, thick, Z, 1.3, TURN)


model.part(
    "hoops", wobble(union(hoop(0.09, 0.362, 0.026), hoop(-0.38, 0.362, 0.026)), 0.003, 6, 2), "brass", 900, 0.007
)


# the fork
def blades(p):
    q = bend(p, 0.006, 1.6, 3)
    y, z = q[:, Y], q[:, Z] + 0.06
    cutting_edge = slanted(z - DEEP, y - (PEAK - 2 * DEEP / np.tan(SLANT)))
    inside = np.minimum(z + DEEP, -cutting_edge)
    thick = 0.030 + 0.034 * np.clip(inside / 0.16, 0, 1)
    outline = np.maximum(np.maximum(-inside, z - DEEP), 0.02 - y)
    return smooth_max(outline, np.abs(np.abs(q[:, X]) - ASIDE) - thick, 0.014)


model.part("blades", blades, "porcelain", 1700, 0.010, calm=True)
table = cylinder((0, 0.06, -0.06), 0.62, 0.085, 0.03)
model.part("table", wobble(table, 0.005, 4, 5), "porcelain", 700, 0.010, calm=True)
model.part("sole", wobble(ring((0, 0.0, -0.06), 0.60, 0.035), 0.004, 5, 6), "slate", 500, 0.009)
hinges = union(*[cylinder((x * (ASIDE + 0.075), 1.26, 0), 0.155, 0.035, 0.015, X) for x in (1, -1)])
model.part("hinges", wobble(hinges, 0.004, 6, 7), "brass", 500, 0.008)
pins = union(*[cylinder((x * (ASIDE + 0.02), 1.26, 0), 0.10, 0.12, 0.01, X) for x in (1, -1)])
model.part("pins", pins, "brass", 260, 0.009)

# three panels on either side
SIZE, GAP = 0.255, 0.018
"""From the middle of a panel to a side, and half of what is left between two."""
STEP = (SIZE + GAP) * 2
PANELS = [
    (s * (0.965 + STEP * np.sqrt(3) / 2 * i), STEP * j) for s in (1, -1) for i, j in ((0, 0), (1, 0.5), (1, -0.5))
]
AT = 0.10
"""How far ahead of the hinge they are."""


def panels(grow, low, high, round_):
    def shape(p):
        x, y, z = seen(p)
        side = np.minimum.reduce([hexagon(x - a, y - b, SIZE, True) for a, b in PANELS]) - grow
        return smooth_max(side, np.maximum(z - AT - high, AT + low - z), round_)

    return shape


model.part("glass", panels(-0.030, 0.0, 0.040, 0.008), "bottle", 700, 0.010, sharp=1.2)
frame = cut(panels(0.0, -0.035, 0.050, 0.014), panels(-0.045, 0.012, 0.2, 0.006), 0.006)
model.part("frames", wobble(frame, 0.003, 5, 8), "porcelain", 1500, 0.009, calm=True)
arms = []
for s in (1, -1):
    hub, near, far = (vec(*MIDDLE) + vec(s * x, 0, 0) - AHEAD * 0.03 for x in (0.66, 0.965, 0.965 + STEP * 0.62))
    arms.append([(*hub, 0.050), (*near, 0.045), (*far, 0.040)])
    for t in (1, -1):
        corner = vec(*MIDDLE) + vec(s * (0.965 + STEP * np.sqrt(3) / 2), 0, 0) + UP * (t * STEP * 0.5) - AHEAD * 0.03
        arms.append([(*far, 0.034), (*corner, 0.030)])
model.part("arms", wobble(tubes(arms, 1), 0.003, 6, 9), "brass", 800, 0.008)

model.region("barrel", lambda p, n: np.abs(seen(p)[2] + 0.17 - 0.006 * noise(p, 3, 4)) - 0.045, "bottle")
model.region("blades", lambda p, n: np.abs(p[:, Y] - 0.32 - 0.006 * noise(p, 3, 4)) - 0.022, "bottle")


def lights(p, n):
    """A pale glint across every panel."""
    x, y, _ = seen(p)
    out = np.full(len(p), 9.0, F)
    for a, b in PANELS:
        slope = (x - a) * 0.5 + (y - b) * 0.87
        out = np.minimum(out, np.maximum(np.abs(slope - 0.07) - 0.035, hexagon(x - a, y - b, SIZE - 0.06, True)))
    return out + 0.006 * noise(p, 6, 9)
