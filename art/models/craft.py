"""The spaceship that you fly yourself, 1 unit = 2 m, with its nose towards +z: a cabin of cream plates behind a window of flat
panes, a wooden tank with the engine at its tail, and two pods on wooden arms that push it every other way. What you see
from the seat is in cockpit.py, and its legs are strut.py. The game draws the glass."""

from kit import *

model = Model((-1.3, 0.75, -1.85), (1.3, 2.75, 1.5), pixels=3072, ships=2048, levels=(9000, 4200, 1300), crisp=True)

MIDDLE = 1.50
"""The height of the middle of the cabin."""
# from the tail to the nose: how far along, half as wide, up to the top, down to the bottom, and how much of a corner is cut
CABIN = [(-0.82, 0.48, 0.42, 0.42, 0.19), (-0.58, 0.62, 0.56, 0.55, 0.26), (0.36, 0.62, 0.56, 0.55, 0.26)]
PANES = [(0.32, 0.62, 0.56, 0.55, 0.26), (1.38, 0.52, 0.40, 0.38, 0.17)]
"""The window: one pane in front, and eight around it."""
SEAM = 0.40
"""Where it ends, in a hoop."""


def hull(rows, grow=0.0, ends=True):
    """Flat plates between a few outlines with cut corners."""
    along, wide, top, bottom, corner = np.array(rows, F).T

    def shape(p):
        z = p[:, Z]
        w, up, down, off = (np.interp(z, along, row).astype(F) for row in (wide, top, bottom, corner))
        x, y = np.abs(p[:, X]), p[:, Y] - MIDDLE
        high = np.where(y > 0, up, down)
        y = np.abs(y)
        out = smooth_max(smooth_max(x - w, y - high, 0.01), (x + y - w - high + off) / np.sqrt(2), 0.01) - grow
        return smooth_max(out * 0.94, np.maximum(along[0] - z, z - along[-1]) - grow, 0.012) if ends else out * 0.94

    return shape


def around_panes(p):
    """How far outside each pane."""
    along, wide, top, bottom, corner = np.array(PANES, F).T
    k = (p[:, Z] - along[0]) / (along[1] - along[0])
    w, up, down, off = (row[0] + (row[1] - row[0]) * k for row in (wide, top, bottom, corner))
    x, y = np.abs(p[:, X]), p[:, Y] - MIDDLE
    return np.stack(
        [
            x - w,
            y - up,
            -y - down,
            (x + y - w - up + off) / np.sqrt(2),
            (x - y - w - down + off) / np.sqrt(2),
            p[:, Z] - along[1],
        ]
    )


def bars(wide, inner, outer, back=0.0):
    """The bars between the panes, from `inner` to `outer` metres outside the glass."""

    def shape(p):
        out = np.sort(around_panes(p), 0)
        first, second = out[-1], out[-2]
        # left and right have the same pane, and so do their bars
        shell = np.maximum(first - outer, inner - first)
        edge = np.maximum(-second - wide, SEAM + back - p[:, Z])
        return smooth_max(shell, edge, 0.008) * 0.9

    return shape


def sides(shape):
    """The same on either side."""
    return lambda p: shape(np.stack([np.abs(p[:, X]), p[:, Y], p[:, Z]], 1))


def band(rows, z, half, grow, inside=None):
    """A strap around the ship."""
    around = hull(rows, grow, False)

    def shape(p):
        out = smooth_max(around(p), np.abs(p[:, Z] - z) - half, 0.012)
        return out if inside is None else smooth_max(out, -hull(rows, inside, False)(p), 0.008)

    return shape


# the cabin, which is hollow from the window to a wall behind the seat
HATCH = -0.35
"""How far along the hatch in its belly is."""


def hatch(p, size):
    return hexagon(p[:, X], p[:, Z] - HATCH, size)


def hollow(p):
    room = np.maximum(hull(CABIN, -0.045, False)(p), 0.02 - p[:, Z])
    return np.minimum(room, np.maximum(hatch(p, 0.235), p[:, Y] - MIDDLE + 0.50))


model.part("cabin", wobble(cut(hull(CABIN), hollow, 0.01), 0.003, 1.8, 4), "cream", 1500, 0.010, along=(0, 0, 1))
model.part("bars", wobble(bars(0.021, -0.004, 0.028), 0.002, 4, 2), "scarf", 1100, 0.009)
model.part("hoop", wobble(band(PANES, SEAM, 0.050, 0.045, -0.02), 0.002, 5, 3), "brass", 520, 0.009, along="around z")
model.part("strap", wobble(band(CABIN, -0.56, 0.045, 0.030), 0.003, 5, 5), "brass", 420, 0.009, along="around z")
studs = [
    (x * 0.665, MIDDLE + y, z) for x in (1, -1) for y in (0.17, -0.17) for z in (SEAM, -0.56)
] + [(x * 0.24, MIDDLE + 0.605, z) for x in (1, -1) for z in (SEAM, -0.56)]
model.part("studs", balls(studs, 0.026), "iron", 300, 0.007, crisp=False)


# the hatch: a collar in its belly, with a light behind it
def collar(p):
    y = p[:, Y] - (MIDDLE - 0.56)
    return smooth_max(smooth_max(hatch(p, 0.29), -hatch(p, 0.215), 0.01), np.abs(y) - 0.045, 0.012)


model.part("collar", wobble(collar, 0.002, 6, 6), "brass", 420, 0.009)
model.part(
    "light", lambda p: np.maximum(hatch(p, 0.225), np.abs(p[:, Y] - MIDDLE + 0.505) - 0.012), "crystal", 60, 0.010
)

# the tank: a wooden barrel with six sides
TANK = (-1.38, -0.78)


def six(p, size, y=MIDDLE):
    return hexagon(p[:, X], p[:, Y] - y, size, True)


def tank(p):
    z = p[:, Z]
    size = 0.40 + 0.025 * np.sin(np.clip((z - TANK[0]) / (TANK[1] - TANK[0]), 0, 1) * np.pi).astype(F)
    return smooth_max(six(p, 0) - size, np.maximum(TANK[0] - z, z - TANK[1]), 0.014) * 0.96


def tank_hoop(z, size, half):
    return lambda p: smooth_max(six(p, size), np.abs(p[:, Z] - z) - half, 0.012)


model.part("tank", wobble(tank, 0.004, 3, 6), "wood", 560, 0.010, along=(0, 0, 1))
hoops = union(tank_hoop(-0.92, 0.440, 0.032), tank_hoop(-1.26, 0.436, 0.032))
model.part("tank hoops", wobble(hoops, 0.003, 6, 3), "iron", 420, 0.009, along="around z")


def nozzle(p):
    z = p[:, Z] - TANK[0]
    size = np.interp(z, [-0.36, -0.10, 0.02], [0.30, 0.17, 0.24]).astype(F)
    return smooth_max(np.abs(six(p, 0) - size) * 0.88 - 0.024, np.abs(z + 0.16) - 0.19, 0.01)


model.part("nozzle", wobble(nozzle, 0.002, 5, 2), "iron", 420, 0.009, along="around z")
model.part("fire", tank_hoop(TANK[0] - 0.05, 0.19, 0.02), "ember", 60, 0.010)

# the pods, each with a nozzle at every end and one below
POD = vec(0.98, MIDDLE + 0.10, -0.26)


def pod(p):
    x, y, z = (p - POD).T
    size = np.interp(z, [-0.44, -0.30, 0.26, 0.42], [0.145, 0.205, 0.205, 0.135]).astype(F)
    return smooth_max(hexagon(x, y, 0, True) - size, np.abs(z + 0.01) - 0.43, 0.012) * 0.93


def pod_band(z, size, half):
    def shape(p):
        x, y, along = (p - POD).T
        return smooth_max(hexagon(x, y, size, True), np.abs(along - z) - half, 0.012)

    return shape


def cone(axis, way, start, long, narrow, open_):
    """A small nozzle on a pod, facing `way` (1 or -1) along `axis`."""
    a, b = [i for i in (X, Y, Z) if i != axis]

    def shape(p):
        q = p - POD
        along = q[:, axis] * way - start
        size = np.interp(along, [0, long], [narrow, open_]).astype(F)
        return smooth_max(
            np.abs(hexagon(q[:, a], q[:, b], 0) - size) * 0.9 - 0.018, np.abs(along - long / 2) - long / 2, 0.009
        )

    return shape


model.part("pods", sides(wobble(pod, 0.004, 3, 6)), "scarf", 420, 0.010, along=(0, 0, 1))
bands = union(pod_band(-0.24, 0.228, 0.030), pod_band(0.20, 0.228, 0.030))
model.part("pod bands", sides(wobble(bands, 0.002, 6, 3)), "brass", 380, 0.008, along="around z")
cones = union(
    cone(Z, -1, 0.40, 0.18, 0.085, 0.150), cone(Z, 1, 0.38, 0.12, 0.070, 0.110),
    cone(Y, -1, 0.17, 0.17, 0.085, 0.140), cone(Y, 1, 0.17, 0.09, 0.060, 0.090),
    cone(X, 1, 0.18, 0.08, 0.055, 0.080),
)  # fmt: skip
model.part("cones", sides(wobble(cones, 0.002, 6, 1)), "iron", 900, 0.008)
glows = union(
    *[
        box(POD + np.array(at, F), half, 0.004)
        for at, half in (
            ((0, 0, -0.44), (0.07, 0.07, 0.012)),
            ((0, 0, 0.41), (0.055, 0.055, 0.012)),
            ((0, -0.21, 0), (0.07, 0.012, 0.07)),
        )
    ]
)
model.part("embers", sides(glows), "ember", 120, 0.009)
arms = union(
    beam((0.52, MIDDLE + 0.20, -0.42), (0.86, MIDDLE + 0.13, -0.38), 0.042),
    beam((0.52, MIDDLE + 0.20, -0.10), (0.86, MIDDLE + 0.13, -0.14), 0.042),
    beam((0.50, MIDDLE - 0.26, -0.26), (0.86, MIDDLE + 0.04, -0.26), 0.036),
)
model.part("arms", sides(wobble(arms, 0.004, 5, 3)), "wood", 420, 0.009, along=(1, 0, 0))

# where the legs hang from
HIPS = [(0.46, MIDDLE - 0.47, 0.10), (0, MIDDLE - 0.42, -1.02)]
"""As in strut.py and in the game; the first is there on either side."""
hips = union(*[box(hip, (0.075, 0.075, 0.085), 0.014) for hip in HIPS])
model.part("hips", sides(wobble(hips, 0.003, 6, 2)), "iron", 260, 0.009)


# two lamps on its brow, a hood over each
def lamp(p):
    x, y, z = (p - vec(0.27, MIDDLE + 0.665, 0.30)).T
    out = smooth_max(hexagon(x, y, 0.095, True), np.abs(z) - 0.10, 0.012)
    return smooth_max(out, -np.maximum(hexagon(x, y, 0.066, True), 0.03 - z), 0.008)


def bulb(p):
    x, y, z = (p - vec(0.27, MIDDLE + 0.665, 0.30)).T
    return smooth_max(hexagon(x, y, 0.074, True), np.abs(z - 0.045) - 0.028, 0.01)


model.part("lamps", sides(wobble(lamp, 0.002, 6, 2)), "brass", 360, 0.008)
model.part("bulbs", sides(bulb), "ember", 120, 0.009)

# a short chimney with a pointed roof, like the one of the cargo ship
UP = MIDDLE + 0.56
model.part("chimney", wobble(box((-0.22, UP + 0.12, -0.34), (0.060, 0.20, 0.060), 0.012), 0.004), "iron", 120, 0.009)
roof = plates(
    *[
        ((-0.22 + x * 0.145, UP + 0.375, -0.34 + z * 0.145), (x, 1.25, z))
        for x, z in ((1, 0), (-1, 0), (0, 1), (0, -1))
    ],
    ((-0.22, UP + 0.355, -0.34), (0, -1, 0)), round=0.008,
)  # fmt: skip
model.part("roof", wobble(roof, 0.003, 6), "rust", 120, 0.008)
model.part("roof post", box((-0.22, UP + 0.33, -0.34), (0.035, 0.05, 0.014), 0.004), "iron", 40, 0.008)

# boards where something once went through its side
BOARDS = [(0.10, -0.16, 9), (-0.015, -0.13, -5), (-0.125, -0.18, 4)]
boards = union(
    *[
        box((0.628, MIDDLE + y, z), (0.022, 0.050, 0.23), 0.008, turned((1, 0, 0), lean))
        for y, z, lean in BOARDS
    ]
)
model.part("boards", wobble(boards, 0.003, 5, 4), "wood", 260, 0.008, along=(0, 0, 1), crisp=True)
nails = [
    (0.652, MIDDLE + y - k * 0.185 * np.sin(np.radians(lean)), z + k * 0.185) for y, z, lean in BOARDS for k in (1, -1)
]
model.part("nails", balls(nails, 0.014), "iron", 120, 0.007, crisp=False)

# painted on
low = lambda p: p[:, Y] - MIDDLE
model.region("cabin", lambda p, n: np.maximum(np.abs(low(p) + 0.33 + 0.004 * noise(p, 3, 4)) - 0.055, 0.45 - np.abs(p[:, X])), "scarf")
model.region("cabin", lambda p, n: hull(CABIN, -0.02, False)(p) + 0.0, "wood")
