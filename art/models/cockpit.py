"""What you see from the seat of the spaceship, in the same place and units as craft.py: 1 unit = 2 m. Your eyes are at EYE, and
+x is on your left. The game adds the glass, the needles, the ball and the stick."""

from kit import *

from .craft import MIDDLE, PANES, SEAM, around_panes, band, bars, hull

model = Model((-0.66, 0.90, 0.0), (0.66, 2.12, 1.42), pixels=4096, ships=2048, levels=None, crisp=True)

EYE = vec(0, 1.575, 0.45)
# the dashboard from the side, as (z, y): the far edge of its top, its near edge, and the bottom of its face
FAR, BROW, CHIN = (1.12, 1.372), (0.925, 1.395), (0.785, 1.270)
HALF, TURN = 0.285, np.radians(30)
"""Half as wide as its middle is, and how far its wings turn towards you."""

ALONG = unit(vec(0, BROW[1] - CHIN[1], BROW[0] - CHIN[0]))
OUT = unit(vec(0, ALONG[2], -ALONG[1]))
"""Up its face, and out of it towards you."""
CENTRE = vec(0, (BROW[1] + CHIN[1]) / 2, (BROW[0] + CHIN[0]) / 2)


def folded(p):
    """The wings folded back in line with the middle, so that all three are one long dashboard."""
    q = p.copy()
    for side in (1, -1):
        out = p[:, X] * side > HALF
        x, z = p[:, X] * side - HALF, p[:, Z] - BROW[0]
        a, b = x * np.cos(TURN) - z * np.sin(TURN), x * np.sin(TURN) + z * np.cos(TURN)
        beyond = out | (a > 0) & (p[:, X] * side > HALF - 0.12) & (z < 0)
        q[beyond, 0], q[beyond, 2] = side * (HALF + a[beyond]), BROW[0] + b[beyond]
    return q


def unfold(x, up=0.0, out=0.0):
    """A place on the face: `x` along the whole dashboard, `up` from the middle of the face and `out` of it. And the way it faces."""
    at = CENTRE + ALONG * up + OUT * out + vec(0, 0, 0)
    side = np.sign(x) if abs(x) > HALF else 0
    a, b = abs(x) - HALF, at[2] - BROW[0]
    if not side:
        return vec(x, at[1], at[2]), OUT
    c, s = np.cos(TURN), np.sin(TURN)
    place = vec(side * (HALF + a * c + b * s), at[1], BROW[0] - a * s + b * c)
    return place, vec(side * OUT[2] * s, OUT[1], OUT[2] * c)


def inside(p, grow=-0.036):
    return around_panes(p).max(0) - grow


def side_of(points, round=0.008):
    """A flat shape in z and y, whose corners go around clockwise."""

    def shape(p):
        out = np.full(len(p), -9.0, F)
        for (z0, y0), (z1, y1) in zip(points, points[1:] + points[:1]):
            way = np.array((y1 - y0, z0 - z1), F)
            way /= np.linalg.norm(way)
            out = smooth_max(out, (p[:, Z] - z0) * -way[0] + (p[:, Y] - y0) * -way[1], round)
        return out

    return shape


DESK = side_of([CHIN, BROW, FAR, (1.12, 1.08), (0.86, 1.17)])


def desk(p):
    return smooth_max(smooth_max(DESK(folded(p)) * 0.9, inside(p), 0.006), np.abs(p[:, X]) - 0.585, 0.01)


def on_face(p):
    """Along the dashboard, up its face and out of it."""
    q = folded(p)
    d = q - CENTRE
    return q[:, X], d @ ALONG, d @ OUT


def plate(p):
    """Painted metal on its face."""
    x, up, out = on_face(p)
    x = np.abs(x)
    middle, wing = x - HALF + 0.012, np.maximum(HALF + 0.012 - x, x - 0.545)
    flat = np.maximum(np.minimum(middle, wing), np.abs(up) - 0.078)
    return smooth_max(flat, np.abs(out - 0.002) - 0.008, 0.005) * 0.9


model.part("desk", desk, "wood", 700, 0.007, along=(1, 0, 0), sharp=1.3)
model.part("plate", wobble(plate, 0.001, 6, 2), "teal", 420, 0.005, along=(1, 0, 0), sharp=1.5)
model.region("desk", lambda p, n: np.maximum(np.abs(p[:, Y] - 1.372 - 0.003 * noise(p, 7, 3)) - 0.012, 0.9 - n[:, Y] * 3), "leather")

DIALS = [(0.165, 0.004, 0.066), (-0.165, 0.004, 0.066), (0.415, 0.004, 0.062)]
"""Speed, height and thrust: along the dashboard, up its face, and how large."""
BALL = (0.0, 0.004, 0.068)
"""The ball that shows which way is down floats in a cup in the middle."""


def flat_ring(x, up, size, thick, high):
    at, way = unfold(x, up, high)
    return ring(at, size, thick, Z, turn=facing(way))


def disc(x, up, size, low, high):
    at, way = unfold(x, up, (low + high) / 2)
    turn = facing(way)

    def shape(p):
        q = (p - at) @ turn
        return smooth_max(np.hypot(q[:, 0], q[:, 1]) - size, np.abs(q[:, 2]) - (high - low) / 2, 0.003)

    return shape


rims = union(*[flat_ring(x, up, size, 0.0085, 0.014) for x, up, size in [*DIALS, BALL]])
model.part("rims", wobble(rims, 0.001, 8, 1), "brass", 1500, 0.004, sharp=1.4, crisp=False)
model.part("dials", union(*[disc(x, up, size, 0.0, 0.0145) for x, up, size in DIALS]), "dial", 360, 0.005, sharp=2)
model.part("cup", disc(*BALL, 0.0, 0.010), "dark", 90, 0.006)

# marks on the dials, and what they are about in the middle
INK, RED = "#2a1a28", "#c4302e"


def on(x, up, size, angle, far, high=0.03):
    """A place on a dial: `angle` goes clockwise from the top as you see it, `far` from its middle."""
    at, way = unfold(x, up, high)
    right = unit(np.cross(ALONG if abs(x) < HALF else facing(way)[:, 1], way))
    above = np.cross(way, right)
    return at + right * (np.sin(angle) * far * size) + above * (np.cos(angle) * far * size), -way


for x, up, size in DIALS[:2]:
    for k in range(9):
        angle = np.radians(-130 + k * 32.5)
        long = 0.70 if k % 2 == 0 else 0.78
        (a, way), (b, _) = on(x, up, size, angle, long), on(x, up, size, angle, 0.90)
        model.line("dials", [a, b], tuple(way), 0.0050 if k % 2 == 0 else 0.0032, INK if k < 7 else RED)
for k in range(4):
    (a, way), (b, _) = on(*DIALS[2], k * np.pi / 2, 0.86), on(*DIALS[2], k * np.pi / 2, 0.94)
    model.line("dials", [a, b], tuple(way), 0.012, INK)

# three small lamps and a switch for each on the right wing
LAMPS = [(-0.355 - k * 0.062, 0.030) for k in range(3)]
"""Off here; the game lights them."""
lamps = [unfold(x, up, 0.016) for x, up in LAMPS]
model.part("lamps", balls([at for at, _ in lamps], 0.0155), "rubber", 260, 0.004, crisp=False)
model.part("lamp rims", union(*[flat_ring(x, up, 0.019, 0.005, 0.009) for x, up in LAMPS]), "brass", 420, 0.004, crisp=False)
stems = [beam(unfold(x, -0.038, 0.0)[0], unfold(x, -0.030, 0.034)[0], 0.0055, round=0.002) for x, _ in LAMPS]
model.part("switches", union(*stems), "steel", 120, 0.004)
model.part("switch plates", union(*[disc(x, -0.038, 0.016, 0.0, 0.0125) for x, _ in LAMPS]), "brass", 160, 0.004)
screws = [unfold(x, up, 0.009)[0] for x in (0.262, -0.262, 0.309, -0.309, 0.533, -0.533, 0.082, -0.082) for up in (0.064, -0.064)]
model.part("screws", balls(screws, 0.0075), "brass", 420, 0.003, crisp=False)

# the lens on top, to the right of the middle, that words are projected from
LENS = vec(-0.155, 1.390, 0.985)
model.part("lens cup", ring(LENS + vec(0, 0.008, 0), 0.030, 0.010, Y), "brass", 260, 0.004, crisp=False)
model.part("lens", ellipsoid(LENS + vec(0, 0.006, 0), (0.026, 0.016, 0.026)), "crystal", 160, 0.004, crisp=False)

# the bars of the window from inside, in wood, with a brass plate on every joint
model.part("bars", wobble(bars(0.034, -0.034, -0.005), 0.002, 5, 7), "wood", 1300, 0.007, along=(0, 0, 1))
model.part("hoop", wobble(band(PANES, SEAM - 0.02, 0.040, -0.006, -0.050), 0.002, 5, 3), "wood", 420, 0.008, along="around z")
W, H, L, C = PANES[1][1:]
corners = [
    (x * a, MIDDLE + b)
    for x in (1, -1)
    for a, b in ((W - 0.028, H - C - 0.010), (W - C - 0.012, H - 0.028), (W - 0.028, C - L + 0.010), (W - C - 0.012, 0.028 - L))
]
model.part(
    "joints", union(*[box((x, y, PANES[1][0] - 0.034), (0.030, 0.030, 0.012), 0.006) for x, y in corners]), "brass", 320, 0.006
)
model.part("joint studs", balls([(x, y, PANES[1][0] - 0.048) for x, y in corners], 0.009), "iron", 220, 0.004, crisp=False)

# a sill down either side, with a copper pipe along it
sill = beam((0.545, 1.262, 0.36), (0.520, 1.268, 0.80), 0.045, 0.032)


def mirrored(shape):
    return lambda p: shape(np.stack([np.abs(p[:, X]), p[:, Y], p[:, Z]], 1))


model.part("sills", lambda p: smooth_max(mirrored(sill)(p), inside(p, -0.02), 0.005), "wood", 260, 0.007, along=(0, 0, 1))
pipe = tube([(0.525, 1.312, 0.34, 0.014), (0.512, 1.316, 0.60, 0.014), (0.490, 1.318, 0.74, 0.014), (0.470, 1.27, 0.80, 0.014)], 6)
model.part("pipes", mirrored(pipe), "copper", 420, 0.005, crisp=False)
model.part("clips", mirrored(union(*[box((0.519 - k * 0.012, 1.306, 0.44 + k * 0.18), (0.022, 0.018, 0.012), 0.004) for k in (0, 1)])), "brass", 160, 0.005)

# the room around the seat: boards, two ribs, and a wall behind you with a round door in it
ROOM = [(0.03, *PANES[0][1:]), (0.40, *PANES[0][1:])]
WALL = 0.045


def shell(grow, inner, low, high):
    around = hull(ROOM, grow, False)
    return lambda p: smooth_max(
        np.maximum(around(p), -hull(ROOM, inner, False)(p)), np.maximum(low - p[:, Z], p[:, Z] - high), 0.006
    )


model.part("room", shell(-0.052, -0.068, 0.03, 0.40), "wood", 420, 0.009, along=(0, 0, 1))
model.part(
    "wall",
    lambda p: smooth_max(hull(ROOM, -0.055, False)(p), np.abs(p[:, Z] - WALL + 0.010) - 0.010, 0.004),
    "wood", 200, 0.009, along=(0, 1, 0),
)  # fmt: skip
model.part("ribs", wobble(shell(-0.060, -0.100, 0.20, 0.245), 0.002, 6, 3), "iron", 420, 0.008, along="around z")


def round_door(p, size):
    return hexagon(p[:, X], p[:, Y] - 1.52, size, True)


model.part("door", lambda p: smooth_max(round_door(p, 0.30), np.abs(p[:, Z] - WALL - 0.006) - 0.012, 0.006), "ochre", 120, 0.009)
model.part(
    "door frame",
    wobble(lambda p: smooth_max(np.abs(round_door(p, 0.315)) - 0.026, np.abs(p[:, Z] - WALL - 0.008) - 0.020, 0.008), 0.002, 5, 2),
    "brass", 420, 0.008,
)  # fmt: skip
tubes_ = union(
    tube([(0.43, 1.05, 0.085, 0.022), (0.43, 1.40, 0.085, 0.022), (0.43, 1.72, 0.085, 0.022), (0.30, 1.90, 0.085, 0.022)], 6),
    tube([(-0.45, 1.05, 0.080, 0.016), (-0.45, 1.45, 0.080, 0.016), (-0.45, 1.75, 0.080, 0.016), (-0.33, 1.88, 0.080, 0.016)], 6),
)
model.part("wall pipes", wobble(tubes_, 0.002, 6), "copper", 700, 0.007, crisp=False)
model.part("belt", box((0.43, 1.45, 0.075), (0.040, 0.016, 0.045), 0.006), "brass", 60, 0.007)
# a floor, up to the window that you look down through
model.part(
    "floor",
    lambda p: smooth_max(np.maximum(np.abs(p[:, X]) - 0.40, np.abs(p[:, Y] - 0.985) - 0.012), np.maximum(0.05 - p[:, Z], p[:, Z] - 0.46), 0.005),
    "leather", 100, 0.009, along=(1, 0, 0),
)  # fmt: skip

model.part("board", wobble(beam((-0.43, 1.045, 0.68), (0.43, 1.045, 0.68), 0.036, 0.013), 0.002, 5), "wood", 80, 0.007, along=(1, 0, 0))

# the seat
seat = union(
    box((0, 1.33, 0.115), (0.165, 0.27, 0.040), 0.030, turned((1, 0, 0), -8)),
    box((0, 1.115, 0.30), (0.175, 0.045, 0.19), 0.030),
    box((0, 1.665, 0.075), (0.095, 0.065, 0.034), 0.024),
)
model.part("seat", wobble(seat, 0.003, 4, 2), "scarf", 520, 0.010, crisp=False)
model.part("seat leg", box((0, 1.03, 0.26), (0.10, 0.06, 0.12), 0.012), "iron", 60, 0.010)
