"""The carrier, 1 unit = 2.9 m: a ship for cargo with its nose towards +z, that stands on the legs in leg.py. It is built from flat
plates, with every corner cut off. The window of the storage tank fits in its hold, and on either side there is a way in that
is as wide as a pipe."""

from kit import *

model = Model((-1.25, 0.3, -1.95), (1.25, 2.6, 1.85), pixels=3072, ships=2048, levels=(9000, 4200, 1300), crisp=True)

MIDDLE = 1.10
"""The height of the middle of the hold."""
# from the tail to the nose: how far along, half as wide, up to the top, down to the bottom, and how much of a corner is cut
HOLD = [(-1.42, 0.48, 0.42, 0.42, 0.18), (-1.04, 0.76, 0.66, 0.66, 0.27), (0.82, 0.76, 0.66, 0.66, 0.27)]
NOSE = [(0.70, 0.70, 0.61, 0.61, 0.25), (0.90, 0.70, 0.61, 0.61, 0.25), (1.62, 0.49, 0.42, 0.37, 0.19)]
SIDE = HOLD[1][1]
# the window as in store.py: the height of its middle, half its width and height, where it is along the ship, and its corners
WINDOW, WIDE, TALL, PANE, CORNER = MIDDLE + 0.03, 0.50, 0.215, 0.18, 0.11
PORT = -0.66
"""Where the ways in are along the ship."""


def hull(rows, grow=0.0):
    """Flat plates between a few outlines with cut corners."""
    along, wide, top, bottom, corner = np.array(rows, F).T

    def shape(p):
        q = bend(p, 0.004, 1.6, 4)
        z = q[:, Z]
        w, up, down, off = (np.interp(z, along, row).astype(F) for row in (wide, top, bottom, corner))
        x, y = np.abs(q[:, X]), q[:, Y] - MIDDLE
        high = np.where(y > 0, up, down)
        y = np.abs(y)
        out = smooth_max(smooth_max(x - w, y - high, 0.01), (x + y - w - high + off) / np.sqrt(2), 0.01) - grow
        return smooth_max(out * 0.93, np.maximum(along[0] - z, z - along[-1]) - grow, 0.012)

    return shape


def sides(shape):
    """The same on either side."""
    return lambda p: shape(np.stack([np.abs(p[:, X]), p[:, Y], p[:, Z]], 1))


def window(p):
    a, b = np.abs(p[:, Z] - PANE) - WIDE, np.abs(p[:, Y] - WINDOW) - TALL
    return np.maximum(np.maximum(a, b), (a + b + CORNER) / np.sqrt(2))


def port(p):
    return np.hypot(p[:, Z] - PORT, p[:, Y] - MIDDLE)


def band(rows, z, half, grow):
    """A strap around the ship."""
    around = hull(rows, grow)
    return lambda p: smooth_max(around(p), np.abs(p[:, Z] - z) - half, 0.012)


def holes(p):
    """What is taken out of the hold: a shallow box behind the window, and the way in."""
    x = np.abs(p[:, X])
    return np.minimum(np.maximum(window(p), SIDE - 0.10 - x), np.maximum(port(p) - 0.205, SIDE - 0.16 - x))


def frame(p):
    return smooth_max(np.abs(window(p) - 0.018) - 0.044, np.abs(p[:, X] - SIDE - 0.012) - 0.052, 0.014)


def neck(p):
    out = smooth_max(hexagon(p[:, Z] - PORT, p[:, Y] - MIDDLE, 0.225, True), 0.185 - port(p), 0.01)
    return smooth_max(out, np.maximum(p[:, X] - 0.87, 0.62 - p[:, X]), 0.012)


def flange(p):
    out = smooth_max(hexagon(p[:, Z] - PORT, p[:, Y] - MIDDLE, 0.268, True), 0.192 - port(p), 0.012)
    return smooth_max(out, np.abs(p[:, X] - 0.868) - 0.042, 0.014)


model.part("hold", cut(hull(HOLD), holes, 0.01), "teal", 1500, 0.010, along=(0, 0, 1))
model.part("frames", sides(wobble(frame, 0.003, 5, 7)), "brass", 520, 0.008)
model.part("necks", sides(neck), "copper", 300, 0.009)
model.part("rims", sides(wobble(flange, 0.003, 6, 1)), "brass", 460, 0.007)
model.part("throats", sides(cylinder((0.62, MIDDLE, PORT), 0.20, 0.015, 0.005, X)), "dark", 100, 0.009)
hoops = union(*[band(HOLD, z, 0.050, 0.034) for z in (-1.02, -0.385)])
model.part("hoops", wobble(hoops, 0.003, 5, 2), "brass", 480, 0.009, along="around z")


# the hatch in its tail
def hatch(grow, low, high):
    def shape(p):
        x, y, back = np.abs(p[:, X]) - 0.27, np.abs(p[:, Y] - MIDDLE + 0.03) - 0.25, HOLD[0][0] - p[:, Z]
        side = np.maximum(np.maximum(x, y), (x + y + 0.10) / np.sqrt(2)) - grow
        return smooth_max(side, np.maximum(back - high, low - back), 0.012)

    return shape


model.part("hatch", hatch(0.0, -0.05, 0.028), "ochre", 120, 0.010, along=(1, 0, 0))
model.part(
    "hatch frame",
    wobble(cut(hatch(0.045, -0.05, 0.050), hatch(-0.028, -0.2, 0.2), 0.01), 0.003, 5),
    "brass",
    300,
    0.008,
)
bars = [box((0, MIDDLE - 0.03 + y, HOLD[0][0] - 0.045), (0.24, 0.026, 0.028), 0.008) for y in (0.11, -0.11)]
model.part("hatch bars", wobble(union(*bars), 0.002, 6), "iron", 120, 0.007)

# the nose: six plates around one window with six sides
AHEAD = unit(vec(0, 0.13, 1))
EYE = vec(0, MIDDLE + 0.005, 1.575)
FACE = facing(AHEAD)


def seen(p):
    """From the middle of the window: aside, up and ahead."""
    return ((p - EYE) @ FACE).T


def nose(p):
    x, y, z = seen(p)
    out = smooth_max(hull(NOSE)(p), z, 0.012)
    return smooth_max(out, -np.maximum(hexagon(x, y, 0.295, True), -0.10 - z), 0.01)


def eye(p):
    x, y, z = seen(p)
    return smooth_max(np.abs(hexagon(x, y, 0.325, True)) - 0.050, np.abs(z + 0.01) - 0.062, 0.016)


def glass(p):
    """Six facets that meet in the middle."""
    x, y, z = seen(p)
    return smooth_max(
        hexagon(x, y, 0.305, True), np.maximum(z + 0.02 + hexagon(x, y, 0.0, True) * 0.28, -0.14 - z), 0.008
    )


model.part("nose", wobble(nose, 0.004, 2.2, 3), "copper", 700, 0.010, along=(0, 0, 1))
model.part("collar", wobble(band(HOLD, 0.77, 0.085, 0.052), 0.003, 5, 5), "iron", 320, 0.010, along="around z")
model.part("glass", glass, "bottle", 200, 0.009, sharp=1.3)
model.part("eye", wobble(eye, 0.003, 5, 5), "brass", 380, 0.008)
corners = [(0.375 * np.sin(a), 0.375 * np.cos(a), 0.052) for a in np.arange(6) * np.pi / 3 + np.pi / 6]
model.part("studs", balls(EYE + np.array(corners, F) @ FACE.T, 0.026), "iron", 200, 0.007, crisp=False)

# its lamp, in a box on top
LAMP = vec(0, MIDDLE + 0.70, 0.93)


def lamp_box(p):
    x, y, z = (p - LAMP).T
    out = smooth_max(hexagon(x, y, 0.125, True), np.abs(z) - 0.11, 0.012)
    return smooth_max(out, -np.maximum(hexagon(x, y, 0.082, True), 0.03 - z), 0.008)


def lamp(p):
    x, y, z = (p - LAMP).T
    return smooth_max(hexagon(x, y, 0.09, True), np.abs(z - 0.045) - 0.03, 0.01)


model.part("lamp box", wobble(lamp_box, 0.002, 6, 2), "brass", 260, 0.007)
model.part("lamp", lamp, "ember", 120, 0.008)

# two engines on its shoulders
ENGINE = vec(0.56, MIDDLE + 0.71, -0.90)


def engine(p):
    x, y, z = (p - ENGINE).T
    size = np.interp(z, [-0.56, -0.34, 0.30, 0.50], [0.185, 0.255, 0.255, 0.205]).astype(F)
    return smooth_max(hexagon(x, y, 0, True) - size, np.maximum(z - 0.50, -0.56 - z), 0.012) * 0.95


def nozzle(p):
    x, y, z = (p - ENGINE).T
    size = np.interp(z, [-0.88, -0.52], [0.275, 0.150]).astype(F)
    return smooth_max(np.abs(hexagon(x, y, 0, True) - size) * 0.9 - 0.022, np.abs(z + 0.69) - 0.18, 0.01)


def engine_band(z, size, half, inside=None):
    def shape(p):
        x, y, along = (p - ENGINE).T
        out = smooth_max(hexagon(x, y, size, True), np.abs(along - z) - half, 0.012)
        return out if inside is None else smooth_max(out, inside - hexagon(x, y, 0, True), 0.01)

    return shape


model.part("engines", sides(wobble(engine, 0.004, 3, 6)), "rust", 420, 0.010, along=(0, 0, 1))
bands = union(engine_band(-0.30, 0.282, 0.036), engine_band(0.22, 0.282, 0.036))
model.part("bands", sides(wobble(bands, 0.002, 6, 3)), "brass", 380, 0.008, along="around z")
model.part("intakes", sides(engine_band(0.46, 0.248, 0.066, 0.165)), "iron", 320, 0.008, along="around z")
model.part("inside", sides(engine_band(0.49, 0.18, 0.018)), "dark", 60, 0.009)
model.part("nozzles", sides(nozzle), "iron", 420, 0.008, along="around z")
model.part("fire", sides(engine_band(-0.60, 0.17, 0.02)), "ember", 100, 0.009)
LOW = MIDDLE + 0.50
pylon = plates(
    ((0.42, LOW, 0), (-1, 0.2, 0)), ((0.72, LOW, 0), (1, 0.2, 0)), ((0, MIDDLE + 0.62, 0), (0, 1, 0)),
    ((0, MIDDLE + 0.34, 0), (0, -1, 0)), ((0, LOW, -0.52), (0, 0.5, 1)), ((0, LOW, -1.22), (0, 0.5, -1)),
)  # fmt: skip
model.part("pylons", sides(wobble(pylon, 0.004, 4)), "ochre", 260, 0.010)

# the sleeves its four legs slide into, which are in leg.py, and four nozzles between them to lift off with
LEGS = [(0.64, 0.45), (0.64, -0.92)]
"""Where its feet are, out to the side and along the ship."""
SLEEVES = [
    beam(vec(x - 0.14 * k, 0.06 + 0.62 * k, z), vec(x - 0.14 * j, 0.06 + 0.62 * j, z), 0.092)
    for x, z in LEGS
    for k, j in [(1.12, 0.62)]
]
model.part("sleeves", sides(wobble(union(*SLEEVES), 0.003, 5, 2)), "ochre", 260, 0.009)
LIFT = [(0.27, 0.34), (0.27, -0.80)]
UNDER = MIDDLE - HOLD[1][3]


def lift(outer, inner, low, high):
    """A bell that opens downwards."""

    def shape(p):
        out = np.minimum.reduce([hexagon(p[:, X] - x, p[:, Z] - z, 0, True) for x, z in LIFT])
        y = p[:, Y] - UNDER
        size = np.interp(y, [-0.07, 0.02], [0.03, 0.0]).astype(F)
        return smooth_max(np.maximum(out - outer - size, inner + size - out), np.maximum(y - high, low - y), 0.010)

    return shape


model.part("lifts", sides(wobble(lift(0.125, 0.085, -0.07, 0.03), 0.002, 6, 4)), "iron", 420, 0.007)
model.part("lift fire", sides(lift(0.10, -1.0, -0.012, 0.02)), "ember", 120, 0.008)

# a square chimney with a pointed roof
model.part("chimney", wobble(box((0, 1.98, 0.0), (0.072, 0.30, 0.072), 0.012), 0.004), "iron", 160, 0.009)
model.part("chimney band", wobble(box((0, 1.96, 0.0), (0.094, 0.028, 0.094), 0.010), 0.002, 7), "brass", 160, 0.007)
roof = plates(
    *[((x * 0.185, 2.345, z * 0.185), (x, 1.25, z)) for x, z in ((1, 0), (-1, 0), (0, 1), (0, -1))],
    ((0, 2.32, 0), (0, -1, 0)), round=0.008,
)  # fmt: skip
model.part("roof", wobble(roof, 0.003, 6), "rust", 160, 0.008)
model.part(
    "roof posts", union(*[box((x, 2.30, 0), (0.014, 0.06, 0.05), 0.004) for x in (0.045, -0.045)]), "iron", 80, 0.007
)

# a patch where something once went wrong, on the plate above the window
PATCH = vec(SIDE - 0.135, MIDDLE + 0.525, 0.22)
UPWARDS = vec(-1, 1, 0) / np.sqrt(2)


def patch(p):
    up, z = (p - PATCH) @ UPWARDS, p[:, Z] - PATCH[Z]
    flat = np.maximum(np.abs(z + up * 0.12) - 0.21, np.abs(up - z * 0.10) - 0.115)
    return np.where(p[:, X] > 0, np.maximum(flat, MIDDLE + 0.40 - p[:, Y]), 9.0)


rivets = [
    PATCH + UPWARDS * (y * 0.082 + z * 0.018) + vec(0, 0, z * 0.175 - y * 0.010) for y in (1, -1) for z in (1, -1)
]
model.part("rivets", balls(rivets, 0.021), "brass", 160, 0.007, crisp=False)
model.region("hold", lambda p, n: patch(p), "rust")

# painted on
model.region(
    "hold",
    lambda p, n: np.where(
        np.minimum(window(p), port(p) - 0.2) < 0.0,
        9.0,
        np.maximum(np.abs(p[:, Y] - MIDDLE + 0.325 - 0.005 * noise(p, 3, 4)) - 0.036, SIDE - 0.05 - np.abs(p[:, X])),
    ),
    "cream",
)
model.region("hold", lambda p, n: window(p) - 0.006, "dark")
model.region("hold", lambda p, n: port(p) - 0.20, "dark")
