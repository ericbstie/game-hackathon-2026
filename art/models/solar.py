"""The solar station, 1 unit = 4 m: a space station that goes around the sun. Its middle is a tall spindle with six sides, and the
projector stands on top of that. Around it is a ring where people live, with a dock for the carrier on the right (+x) and a
wing of glass on the left. The sun is ahead, 30 degrees up."""

from kit import *

model = Model((-4.6, -3.85, -2.15), (4.5, 3.4, 2.35), pixels=4096, ships=2048, levels=(7300, 7300, 3600), crisp=True)

SUN = vec(0, np.sin(np.radians(30)), np.cos(np.radians(30)))
OVER = vec(0, np.cos(np.radians(30)), -np.sin(np.radians(30)))
"""Up, for what faces the sun."""


def six(p, size, x=0.0):
    """Six sides that go straight up, two of which face x."""
    return hexagon(p[:, X] - x, p[:, Z], size)


CORNERS = np.radians(np.arange(6) * 60)
SIDES = np.radians((30, -30, 150, -150))
"""The sides without anything on them."""

# the spindle: how wide it is, where its cuts start above and below, its top, and the shaft under it
HUB, SHOULDER, HIP, TOP, SHAFT, TIP = 0.80, 1.00, -1.02, 1.42, 0.30, -3.18


def hub(p):
    q = bend(p, 0.005, 1.3, 5)
    out, y = six(q, HUB), q[:, Y]
    body = smooth_max(smooth_max(out, slanted(out, y - SHOULDER), 0.016), y - TOP, 0.016)
    body = smooth_max(smooth_max(body, slanted(out, HIP - y), 0.016), -2.2 - y, 0.016)
    thin = six(q, SHAFT)
    shaft = smooth_max(smooth_max(thin, slanted(thin, TIP - y), 0.014), np.maximum(y + 1.4, TIP - 0.34 - y), 0.014)
    return np.minimum(body, shaft)


def fin(p):
    """Below: made around +z."""
    q = bend(p, 0.004, 1.5, 6)
    y, z = q[:, Y], q[:, Z]
    cutting_edge = slanted(z - 1.20, -1.24 - y)
    thick = 0.024 + 0.030 * np.clip(-cutting_edge / 0.16, 0, 1)
    outline = np.maximum(np.maximum(cutting_edge, z - 1.20), np.maximum(y + 0.70, 0.12 - z))
    return smooth_max(outline, np.abs(q[:, X]) - thick, 0.012)


BLADE = dict(aside=HUB + 0.035, deep=0.44, cut=1.72, low=-0.62)


def blades(p):
    """One on either side of the projector."""
    q = bend(p, 0.005, 1.4, 3)
    y, z = q[:, Y], q[:, Z] + 0.04
    cutting_edge = slanted(z - BLADE["deep"], y - BLADE["cut"])
    inside = np.minimum(z + BLADE["deep"], -cutting_edge)
    thick = 0.030 + 0.034 * np.clip(inside / 0.16, 0, 1)
    under = slanted(z - BLADE["deep"], BLADE["low"] - y)
    outline = np.maximum(np.maximum(-inside, z - BLADE["deep"]), under)
    return smooth_max(outline, np.abs(np.abs(q[:, X]) - BLADE["aside"]) - thick, 0.012)


model.part("hub", hub, "porcelain", 620, 0.012, calm=True)
model.part("fins", union(*[facing_out(fin, a) for a in np.radians((60, 180, 300))]), "porcelain", 260, 0.011, calm=True)
model.part("blades", blades, "porcelain", 420, 0.011, calm=True)


def around_hub(size, y, half, thick, x=0.0):
    """A strap with six sides."""

    def shape(p):
        return smooth_max(np.abs(six(p, size, x)) - thick, np.abs(p[:, Y] - y) - half, 0.012)

    return shape


# what the projector turns in
cup = around_hub(0.505, 1.56, 0.17, 0.055)
model.part("cup", wobble(cup, 0.003, 5, 3), "slate", 200, 0.010)
model.part("cup rim", wobble(around_hub(0.51, 1.735, 0.035, 0.080), 0.003, 5, 4), "brass", 260, 0.008)
model.part("cup floor", cylinder((0, 1.42, 0), 0.50, 0.03, 0.01), "dark", 60, 0.012)
model.part("strap", wobble(around_hub(SHAFT, -2.72, 0.045, 0.045), 0.003, 5, 5), "brass", 220, 0.008)
model.part("beacon", crystal((0, TIP - 0.38, 0), 0.20, 0.13, (0, -1, 0)), "crystal", 80, 0.009, crisp=False)

# the ring: its inner and outer sides, its bottom, where it slants and its top
INNER, OUTER, LOW, KNEE, ROOF = 1.32, 1.80, -0.40, 0.02, 0.24


def ring_body(p):
    q = bend(p, 0.005, 1.2, 8)
    out, y = six(q, 0), q[:, Y]
    wall = smooth_max(out - OUTER, INNER - out, 0.016)
    return smooth_max(smooth_max(wall, slanted(out - OUTER, y - KNEE), 0.016), np.maximum(y - ROOF, LOW - y), 0.016)


model.part("ring", ring_body, "porcelain", 560, 0.012, along="around y", calm=True)
spokes = union(
    *[
        beam(
            (np.sin(a) * 0.7, -0.10, np.cos(a) * 0.7),
            (np.sin(a) * 1.62, -0.10, np.cos(a) * 1.62),
            0.075,
            0.115,
            up=(0, 1, 0),
        )
        for a in CORNERS
    ]
)
model.part("spokes", wobble(spokes, 0.003, 4, 9), "porcelain", 160, 0.011, calm=True)


# lit windows all around: someone is at home
def strip(half, tall, grow, high):
    """A long window with cut corners in an outer side of the ring, made facing +z."""

    def shape(p):
        a, b = np.abs(p[:, X]) - half, np.abs(p[:, Y] + 0.185) - tall
        out = np.maximum(np.maximum(a, b), (a + b + 0.05) / np.sqrt(2)) - grow
        return out, np.abs(p[:, Z] - OUTER) - high

    return shape


def strip_pane(p):
    out, high = strip(0.62, 0.085, 0, 0.020)(p)
    return smooth_max(out, high, 0.006)


def strip_frame(p):
    out, high = strip(0.62, 0.085, 0, 0.034)(p)
    bars = np.maximum(np.minimum.reduce([np.abs(p[:, X] - x) for x in (-0.21, 0.21)]) - 0.020, out)
    return smooth_max(np.minimum(np.abs(out - 0.014) - 0.024, bars), high, 0.008)


model.part("windows", union(*[facing_out(strip_pane, a) for a in SIDES]), "ember", 80, 0.009)
model.part(
    "window frames", wobble(union(*[facing_out(strip_frame, a) for a in SIDES]), 0.002, 6, 1), "brass", 560, 0.007
)


# the light on its way up to the projector
def slit(grow, high):
    def shape(p):
        a, b = np.abs(p[:, X]) - 0.075, np.abs(p[:, Y] - 0.62) - 0.27
        out = np.maximum(np.maximum(a, b), (a + b + 0.045) / np.sqrt(2)) - grow
        return smooth_max(out, np.abs(p[:, Z] - HUB) - high, 0.007)

    return shape


model.part("slits", union(*[facing_out(slit(0, 0.024), a) for a in SIDES]), "crystal", 120, 0.009)
slit_frame = cut(slit(0.040, 0.034), slit(-0.006, 0.1), 0.006)
model.part("slit frames", wobble(union(*[facing_out(slit_frame, a) for a in SIDES]), 0.002, 6, 2), "brass", 420, 0.007)

# the dock: the middle of its deck, half its width, its top, and the arm that holds on to the carrier (its height and place)
DOCK, WIDE, DECK, ARM_Y, ARM_Z = 3.10, 1.24, -0.12, 0.6775, -0.31
FEET = [(DOCK + x * 0.464, z) for x in (1, -1) for z in (0.496, -0.497)]
"""Where the feet of the carrier stand."""


def deck(p):
    q = bend(p, 0.005, 1.3, 11)
    out, y = six(q, WIDE, DOCK), q[:, Y]
    edge = smooth_max(smooth_max(out, y - DECK, 0.016), slanted(out, -0.24 - y), 0.016)
    return smooth_max(edge, -0.50 - y, 0.016)


model.part("deck", deck, "porcelain", 360, 0.012, along=(1, 0, 0), calm=True)
model.part("bridge", box((1.86, -0.26, 0), (0.24, 0.085, 0.52), 0.014), "slate", 60, 0.012)
braces = [beam((0.50, -1.10, z * 0.24), (2.95, -0.44, z * 0.52), 0.045, 0.075) for z in (1, -1)]
model.part("braces", wobble(union(*braces), 0.003, 4, 12), "brass", 120, 0.010)
lamps = [(DOCK + np.sin(a) * 1.27, DECK + 0.03, np.cos(a) * 1.27) for a in CORNERS]
model.part("lamps", union(*[crystal(at, 0.07, 0.055, (0, 1, 0)) for at in lamps]), "crystal", 260, 0.008, crisp=False)
cups = union(
    *[
        lambda p, at=at: smooth_max(
            np.abs(hexagon(p[:, X] - at[0], p[:, Z] - at[2], 0.065)) - 0.018,
            np.abs(p[:, Y] - DECK - 0.012) - 0.026,
            0.008,
        )
        for at in lamps
    ]
)
model.part("cups", cups, "brass", 360, 0.007)

# what the arm comes out of, with a window over the deck
FACE, HEAD = 1.86, 1.16


def tower(p):
    q = bend(p, 0.004, 1.6, 13)
    x, y, z = q[:, X], q[:, Y], np.abs(q[:, Z] - ARM_Z)
    side = smooth_max(np.maximum(x - FACE, 1.30 - x), z - 0.36, 0.014)
    side = smooth_max(side, (np.abs(x - 1.58) - 0.28 + z - 0.36 + 0.09) / np.sqrt(2), 0.014)
    return smooth_max(smooth_max(side, slanted(x - FACE, y - 0.98), 0.014), np.maximum(y - 1.34, 0.0 - y), 0.014)


LOOK = vec(np.cos(SLANT), np.sin(SLANT), 0)
GLASS = vec(FACE, 0.98, ARM_Z) + vec(-np.sin(SLANT), np.cos(SLANT), 0) * 0.20
ACROSS = facing(LOOK)


def lookout(grow, high):
    def shape(p):
        x, y, z = ((p - GLASS) @ ACROSS).T
        a, b = np.abs(x) - 0.20, np.abs(y) - 0.085
        return smooth_max(np.maximum(np.maximum(a, b), (a + b + 0.05) / np.sqrt(2)) - grow, np.abs(z) - high, 0.007)

    return shape


model.part("tower", tower, "porcelain", 300, 0.011, calm=True)
model.part("lookout", lookout(0, 0.016), "ember", 40, 0.009)
model.part(
    "lookout frame", wobble(cut(lookout(0.042, 0.036), lookout(-0.004, 0.1), 0.006), 0.002, 6), "brass", 150, 0.007
)


def nut(size, bore, x, half):
    """Six sides around a round hole."""

    def shape(p):
        y, z = p[:, Y] - ARM_Y, p[:, Z] - ARM_Z
        out = smooth_max(hexagon(z, y, size, True), bore - np.hypot(y, z), 0.010)
        return smooth_max(out, np.abs(p[:, X] - x) - half, 0.010)

    return shape


model.part("socket", nut(0.215, 0.158, FACE + 0.05, 0.075), "porcelain", 200, 0.009, calm=True)
model.part("socket rim", wobble(nut(0.240, 0.156, FACE + 0.135, 0.028), 0.002, 6, 3), "brass", 260, 0.007)
model.part("well", cylinder((FACE + 0.005, ARM_Y, ARM_Z), 0.165, 0.012, 0.004, X), "dark", 60, 0.010)
model.part(
    "pipe", cylinder((1.10, ARM_Y, ARM_Z), 0.115, 0.26, 0.005, X), "porcelain", 160, 0.010, calm=True, crisp=False
)
model.part("pipe rims", union(nut(0.165, 0.0, 0.925, 0.032), nut(0.165, 0.0, 1.285, 0.032)), "brass", 160, 0.008)

# the wing: seven panes that catch the light
PANE, GAP, WING = 0.405, 0.016, vec(-3.14, 0.10, 0.0)
STEP = (PANE + GAP) * 2
PANES = [(0, 0)] + [(np.sin(a) * STEP, np.cos(a) * STEP) for a in np.radians(np.arange(6) * 60 + 30)]
TURN = np.stack([vec(1, 0, 0), OVER, SUN], 1)


def on_wing(p):
    return ((p - WING) @ TURN).T


def panes(grow, low, high, round_=0.010):
    def shape(p):
        x, y, z = on_wing(p)
        side = np.minimum.reduce([hexagon(x - a, y - b, PANE) for a, b in PANES]) - grow
        return smooth_max(side, np.maximum(z - high, low - z), round_)

    return shape


model.part("glass", panes(-0.035, -0.03, 0.026, 0.006), "bottle", 280, 0.011, along=(1, 0, 0))
model.part(
    "wing frames",
    wobble(cut(panes(0.0, -0.045, 0.052), panes(-0.055, -0.008, 0.2), 0.006), 0.003, 4, 8),
    "porcelain",
    700,
    0.010,
    calm=True,
)


def wing_point(x, y, z=-0.085):
    return WING + x * TURN[:, 0] + y * TURN[:, 1] + z * TURN[:, 2]


arms = [beam(wing_point(0, 0), wing_point(x * 1.12, y * 1.12), 0.034, 0.045, up=SUN) for x, y in PANES[1:]]
model.part("arms", wobble(union(*arms), 0.002, 5, 9), "brass", 220, 0.009)
boom = [
    beam((-1.70, -0.08, 0), wing_point(0, 0, -0.12), 0.075, 0.10),
    beam((-0.50, -1.10, 0), wing_point(0, -0.05, -0.12), 0.045, 0.075),
]
model.part("boom", wobble(union(*boom), 0.003, 4, 10), "brass", 120, 0.010)


def boss(p):
    x, y, z = on_wing(p)
    return smooth_max(hexagon(x, y, 0.17), np.abs(z + 0.10) - 0.075, 0.012)


model.part("boss", boss, "slate", 80, 0.010)
model.part(
    "tail light",
    lambda p: smooth_max(hexagon(*on_wing(p)[:2], 0.10), np.abs(on_wing(p)[2] + 0.18) - 0.022, 0.008),
    "crystal",
    40,
    0.009,
)

# what the lever turns in, on the corner of the ring that points at the sun, so that you look over it at the sphere. The lever
# itself is in lever.py. It starts upright, and its blades fall into the jaws on your side.
TABLE, HINGE = ROOF + 0.10, vec(0, 0.47, 1.85)
JAWS, BLADES = 1.586, 0.13


def table(p):
    q = bend(p, 0.003, 4, 8)
    x, y, z = np.abs(q[:, X]) - 0.25, q[:, Y] - TABLE, np.abs(q[:, Z] - 1.72) - 0.27
    side = smooth_max(smooth_max(x, z, 0.014), (x + z + 0.07) / np.sqrt(2), 0.014)
    return smooth_max(smooth_max(side, slanted(side + 0.03, y), 0.012), np.maximum(y, -0.24 - y), 0.012)


def plate(p):
    x, z = np.abs(p[:, X]) - 0.20, np.abs(p[:, Z] - 1.72) - 0.215
    side = np.maximum(np.maximum(x, z), (x + z + 0.05) / np.sqrt(2))
    return smooth_max(side, np.abs(p[:, Y] - TABLE - 0.005) - 0.022, 0.008)


def cheek(p):
    y, z = p[:, Y] - HINGE[1], np.abs(p[:, Z] - HINGE[2])
    outline = np.maximum(np.maximum(z - 0.075, slanted(z - 0.075, y - 0.02)), np.maximum(y - 0.075, -0.16 - y))
    return smooth_max(outline, np.abs(np.abs(p[:, X]) - 0.192) - 0.017, 0.008)


def jaws(p):
    """Two springs for each blade, that open a little at the top."""
    y, z = p[:, Y] - TABLE, np.abs(p[:, Z] - JAWS)
    gap = np.abs(np.abs(np.abs(p[:, X]) - BLADES) - 0.030 - 0.16 * np.maximum(y - 0.17, 0))
    foot_ = np.maximum(np.abs(np.abs(p[:, X]) - BLADES) - 0.045, np.maximum(y - 0.05, z - 0.062))
    return smooth_max(np.minimum(np.maximum(gap - 0.010, np.maximum(y - 0.225, z - 0.048)), foot_), -0.05 - y, 0.006)


model.part("table", table, "porcelain", 260, 0.009, sharp=1.5, calm=True)
model.part("plate", wobble(plate, 0.002, 6, 2), "slate", 80, 0.008, sharp=1.5)
model.part("cheeks", wobble(cheek, 0.002, 7, 2), "porcelain", 160, 0.007, sharp=1.5, calm=True)
model.part("jaws", wobble(jaws, 0.0015, 8, 4), "brass", 420, 0.006, sharp=1.5)
# its power goes along the spoke to the projector
cables = [
    tube([(x, 0.22, 1.50, 0.034), (x, 0.20, 1.33, 0.034), (x, 0.03, 1.22, 0.034), (x, 0.06, 0.80, 0.034)], 14)
    for x in (-0.062, 0.062)
]
model.part("cables", wobble(union(*cables), 0.002, 6, 7), "slate", 420, 0.008, crisp=False)
clamps = union(*[box((0, 0.045, z), (0.115, 0.050, 0.022), 0.008) for z in (1.14, 0.965)])
model.part("clamps", wobble(clamps, 0.002, 7, 8), "brass", 120, 0.007)

# painted on
model.region("hub", lambda p, n: p[:, Y] + 1.06 - 0.010 * noise(p, 3, 5), "slate")
model.region("hub", lambda p, n: np.abs(p[:, Y] + 0.78 - 0.006 * noise(p, 3, 4)) - 0.030, "bottle")
model.region("blades", lambda p, n: np.abs(p[:, Y] - 0.55 - 0.006 * noise(p, 3, 4)) - 0.026, "bottle")
model.region("fins", lambda p, n: np.abs(p[:, Y] + 1.30 - 0.006 * noise(p, 3, 7)) - 0.026, "bottle")
model.region("ring", lambda p, n: p[:, Y] + 0.315 - 0.008 * noise(p, 3, 6), "slate")
model.region("deck", lambda p, n: p[:, Y] + 0.29 - 0.008 * noise(p, 3, 2), "slate")
model.region(
    "deck", lambda p, n: np.where(n[:, Y] > 0.8, six(p, WIDE - 0.10, DOCK) + 0.008 * noise(p, 3, 3), 9.0), "slate"
)


def marks(p, n):
    lines = [np.abs(six(p, 0.94, DOCK) - 0.006 * noise(p, 4, 8)) - 0.028]
    lines += [np.abs(np.maximum(np.abs(p[:, X] - x), np.abs(p[:, Z] - z)) - 0.165) - 0.016 for x, z in FEET]
    return np.where(n[:, Y] > 0.8, np.minimum.reduce(lines), 9.0)


model.region("deck", marks, "cream")
model.region("table", lambda p, n: np.abs(p[:, Y] - ROOF - 0.035 - 0.004 * noise(p, 4, 6)) - 0.014, "scarf")
model.region("tower", lambda p, n: np.abs(p[:, Y] - 0.36 - 0.006 * noise(p, 3, 4)) - 0.022, "bottle")


def glint(p, n):
    """A pale stroke across every pane."""
    x, y, _ = on_wing(p)
    out = np.full(len(p), 9.0, F)
    for a, b in PANES:
        across = (x - a) * 0.5 + (y - b) * 0.87
        out = np.minimum(out, np.maximum(np.abs(across - 0.10) - 0.04, hexagon(x - a, y - b, PANE - 0.07)))
    return out + 0.006 * noise(p, 6, 9)


model.region("glass", glint, "teal")
