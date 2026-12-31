"""The universe filter, 1 unit = 5.5 m. What it has to look like: adr/002-universe-scrubbers."""

from kit import *

model = Model((-1.2, -0.64, -1.2), (1.2, 3.9, 1.2), pixels=3072, ships=2048, levels=(9000, 5200, 1600))

# the base: from its middle to a side and to a cut corner, where the shoulder starts, and its top
WALL, CORNER, KNEE, DECK = 0.57, 0.66, 0.50, 0.84
DEEP = 0.56
"""How far it goes into the ground, so that it can stand on a slope."""
"""Of each blade: its place along z, half its length (which reaches the edge of the base), its top."""
BLADES = [(z * 0.27, 0.555 if abs(z) < 1 else 0.465, 3.64 if abs(z) < 1 else 3.20) for z in (-1.5, -0.5, 0.5, 1.5)]
PORTS = [i * np.pi / 2 for i in range(4)]
PORT, FACE = 0.27, WALL + 0.10


def holes_of(half, top):
    """A string of holes that follows the cutting edge, largest at the corner."""
    inset = 0.130
    corner = vec(-half + inset, top - 2 * half / np.tan(SLANT) - inset * np.tan(SLANT / 2))
    up = vec(np.sin(SLANT), np.cos(SLANT))
    holes = [(*(corner + up * (i * 0.215)), 0.064 * 0.89**i) for i in range(8)]
    holes += [(*(corner - vec(0, 1) * (i * 0.215)), 0.064 * 0.89**i) for i in range(1, 6)]
    return [hole for hole in holes if hole[1] > DECK + 0.10]


def to_holes(p, holes):
    return np.minimum.reduce([np.hypot(p[:, X] - x, p[:, Y] - y) - r for x, y, r in holes])


def blade(z, half, top):
    holes = holes_of(half, top)

    def shape(p):
        q = bend(p, 0.006, 1.6, 3) - vec(0, 0, z)
        cutting_edge = (q[:, X] - half) * np.cos(SLANT) + (top - q[:, Y]) * np.sin(SLANT)
        inside = np.minimum(q[:, X] + half, cutting_edge)
        thick = 0.019 + 0.031 * np.clip(inside / 0.16, 0, 1)  # sharp along the edge
        outline = np.maximum(np.maximum(-inside, q[:, X] - half), KNEE - 0.06 - q[:, Y])
        return smooth_max(smooth_max(outline, np.abs(q[:, Z]) - thick, 0.012), -to_holes(q, holes), 0.008)

    return shape


def octagon(p, grow=0.0):
    sides = []
    for i in range(8):
        a = i * np.pi / 4
        sides.append(p[:, X] * np.sin(a) + p[:, Z] * np.cos(a) - (CORNER if i % 2 else WALL) - grow)
    out = sides[0]
    for side in sides[1:]:
        out = smooth_max(out, side, 0.07)
    return out


def hull(p):
    q = bend(p, 0.008, 1.9, 5)
    wall = octagon(q)
    top = smooth_max(smooth_max(wall, slanted(wall, q[:, Y] - KNEE), 0.04), q[:, Y] - DECK, 0.05)
    return smooth_max(top, 0.02 - q[:, Y], 0.04)


def at_ports(shape):
    return union(*[facing_out(shape, a) for a in PORTS])


def seams(p):
    """A thin bead where each blade meets the base, equally thick where they meet at a shallow angle."""
    x, z = np.abs(p[:, X]), np.abs(p[:, Z])
    side, corner, end = z - WALL, (x + z) / np.sqrt(2) - CORNER, x - WALL
    lean = np.where(side > np.maximum(corner, end), 1.0, np.where(corner > end, 0.707, 0.0))
    lean = lean * np.cos(SLANT) * np.sign(p[:, Z]) * (p[:, Y] < DECK - 0.01)
    base, out = hull(p), np.full(len(p), 9.0, F)
    for one in BLADES:
        c = lean * np.sign(p[:, Z] - one[0])
        far = blade(*one)(p)
        out = np.minimum(out, np.hypot(far, (base - c * far) / np.sqrt(1 - c * c)))
    return smooth_max(out - 0.019, KNEE + 0.012 - p[:, Y], 0.012)


def neck(p):
    out = np.hypot(p[:, X], p[:, Y] - PORT)
    ends = np.maximum(p[:, Z] - FACE + 0.01, WALL - 0.14 - p[:, Z])
    return np.maximum(np.maximum(out - 0.150, 0.108 - out), ends) - 0.004


def sole(p):
    return smooth_max(np.abs(octagon(p, -0.04)) - 0.05, np.maximum(p[:, Y] - 0.075, -DEEP - p[:, Y]), 0.03)


for i, one in enumerate(BLADES):
    model.part(f"blade{i}", blade(*one), "porcelain", 5580, 0.009, calm=True)
opening = at_ports(cylinder((0, PORT, WALL), 0.118, 0.20, 0.005, Z))
model.part("body", cut(hull, opening, by=0.01), "porcelain", 4340, 0.010, calm=True)
model.part("sole", sole, "slate", 1610, 0.010)
model.part("seams", seams, "brass", 5580, 0.0075)
model.part("necks", wobble(at_ports(neck), 0.004, 6, 3), "porcelain", 2230, calm=True)
model.part("rims", wobble(at_ports(ring((0, PORT, FACE), 0.134, 0.031, Z, 0.9)), 0.003, 6, 1), "brass", 3220, 0.006)
model.part("throats", at_ports(cylinder((0, PORT, WALL - 0.12), 0.116, 0.02, 0.005, Z)), "dark", 370)
fin = foot(CORNER + 0.02, 0.065, KNEE, 0.60, CORNER - 0.14, -DEEP - 0.02, CORNER + 0.19)
feet = union(*[facing_out(fin, a + np.pi / 4) for a in PORTS])
model.part("feet", wobble(feet, 0.005, 5, 2), "porcelain", 1860, 0.009, calm=True)


def inside(holes):
    """The walls of the holes."""
    return lambda p, n: np.where(np.abs(n[:, Z]) < 0.72, to_holes(p, holes) - 0.022, 9.0)


for i, (_, half, top) in enumerate(BLADES):
    model.region(f"blade{i}", inside(holes_of(half, top)), "bottle")
model.region("body", lambda p, n: np.abs(p[:, Y] - 0.468 - 0.005 * noise(p, 3, 4)) - 0.020, "bottle")
model.region(
    "necks",
    lambda p, n: np.minimum(np.hypot(p[:, X], p[:, Y] - PORT), np.hypot(p[:, Z], p[:, Y] - PORT)) - 0.116,
    "dark",
)
model.region("feet", lambda p, n: p[:, Y] - 0.080 - 0.008 * noise(p, 4, 2), "slate")
