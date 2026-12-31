"""The electric drill. It stands where the other two do and its pipes leave at the same places, but it runs on an energy cube,
which the game puts between the three prongs on top. An obsidian coil under the cube feeds what digs: rotor.py."""

from kit import *

model = Model((-1.25, -0.3, -1.25), (1.25, 2.75, 1.25), levels=(6500, 2000, 500))

"""The side that turns to the player, between the two pipes."""
FRONT = unit(vec(0.866, 0, -0.5))
SIDE = vec(0.5, 0, 0.866)
LEGS = np.radians((90, 210, 330))
PRONGS = np.radians((60, 180, 300))
LOW, HIGH = 1.16, 1.66


def at(side, y, front):
    """A place seen from the front: to the right, up, and towards you."""
    return tuple(float(v) for v in SIDE * side + FRONT * front + vec(0, y, 0))


def body(p):
    """Eight sides, cut off at the top and the bottom."""
    q = bend(p, 0.005, 2.2, 5)
    x, z = np.abs(q[:, X]), np.abs(q[:, Z])
    side = np.maximum(np.maximum(x, z), (x + z) / np.sqrt(2)) - 0.46
    wall = smooth_max(smooth_max(side, slanted(side, q[:, Y] - 1.56), 0.02), slanted(side, 1.27 - q[:, Y]), 0.02)
    return smooth_max(wall, np.maximum(q[:, Y] - HIGH, LOW - q[:, Y]), 0.02)


def leg(p):
    """Facing +z: out of the body, a knee, and straight down onto a wide foot."""
    top, knee, end = (0, 1.42, 0.34), (0, 0.98, 0.76), (0, 0.10, 0.95)
    return blend(beam(top, knee, 0.085, 0.10, 0.02), beam(knee, end, 0.070, 0.085, 0.02), by=0.02)(p)


def prong(p):
    """Facing +z: up from the edge of the body, and then in towards the cube."""
    a, b, c = (0, 1.50, 0.45), (0, 2.02, 0.615), (0, 2.40, 0.50)
    return blend(beam(a, b, 0.065, 0.075, 0.015), beam(b, c, 0.050, 0.055, 0.015), by=0.015)(p)


def cup(p):
    return beam((0, 2.33, 0.535), (0, 2.50, 0.455), 0.066, 0.040, 0.012)(p)


def sole(p):
    x, z, y = np.abs(p[:, X]), np.abs(p[:, Z] - 0.95), p[:, Y]
    flat = np.maximum(np.maximum(x, z) - 0.19, (x + z - 0.30) / np.sqrt(2))
    return smooth_max(smooth_max(flat, slanted(flat, y - 0.06), 0.015), np.maximum(y - 0.15, -0.06 - y), 0.015)


def all_around(shape, angles):
    return union(*[facing_out(shape, a) for a in angles])


model.part("legs", wobble(all_around(leg, LEGS), 0.006, 5, 1), "iron", 1900, 0.010)
model.part("feet", wobble(all_around(sole, LEGS), 0.006, 5, 2), "iron", 900, 0.010)
knees = all_around(cylinder((0, 0.98, 0.76), 0.105, 0.105, 0.02, X), LEGS)
model.part("knees", wobble(knees, 0.002, 6, 3), "brass", 740, 0.008)
model.part("body", wobble(body, 0.006, 4, 2), "ochre", 2300, 0.011)
girdle = lambda p: smooth_max(body(p) - 0.022, np.abs(p[:, Y] - 1.41) - 0.036, 0.01)
model.part("girdle", wobble(girdle, 0.002, 6, 4), "brass", 1000, 0.008, along="around y")
collar = union(cylinder((0, 1.13, 0), 0.36, 0.055, 0.015), cylinder((0, 1.69, 0), 0.43, 0.040, 0.012))
model.part("collar", wobble(collar, 0.004, 6), "copper", 900, 0.009, along="around y")
model.part("prongs", wobble(all_around(prong, PRONGS), 0.005, 6, 5), "steel", 1300, 0.009)
hinges = all_around(cylinder((0, 2.02, 0.615), 0.075, 0.075, 0.012, X), PRONGS)
model.part("hinges", hinges, "brass", 400, 0.007)
model.part("cups", all_around(cup, PRONGS), "copper", 700, 0.007)
bolts = [(np.sin(a) * 0.535, 1.60, np.cos(a) * 0.535) for a in PRONGS]
bolts += [at(x, y, 0.47) for x in (-0.22, 0.22) for y in (1.32, 1.50)]
model.part("bolts", balls(bolts, 0.032), "brass", 300, 0.006)
# a hose that someone added later
hose = [at(0.30, 1.30, 0.40), at(0.40, 1.24, 0.56), at(0.44, 1.52, 0.62), at(0.36, 1.74, 0.46), at(0.24, 1.72, 0.34)]
model.part("hose", tube([(*p, 0.042) for p in hose], 10), "rubber", 500, 0.006)

# the coil, around a post that carries the light up to the cube
turns, climb = 3.0, 0.155
a = np.linspace(0, turns * 2 * np.pi, 60)
y = 1.80 + climb * a / (2 * np.pi) - 0.01
thick = 0.085 * np.clip(np.minimum(np.arange(len(a)), np.arange(len(a))[::-1]) / 4 + 0.4, 0, 1)
winding = tubes([[(np.sin(t) * 0.31, h, np.cos(t) * 0.31, r) for t, h, r in zip(a, y, thick)]], 1)
model.part("winding", lambda p: winding(p) + chipped(p, 0.16, 0.030, 9), "obsidian", 2400, 0.008)
post = union(cylinder((0, 1.95, 0), 0.17, 0.25, 0.02), cylinder((0, 2.21, 0), 0.235, 0.030, 0.012))
model.part("post", post, "brass", 700, 0.008, along="around y")

model.part("dial rim", ring(at(0, 1.41, 0.47), 0.135, 0.036, Z, turn=facing(FRONT)), "brass", 560, 0.006)
model.part("dial", ellipsoid(at(0, 1.41, 0.465), (0.125, 0.125, 0.03), facing(FRONT)), "dial", 310, 0.006, sharp=2)
model.line("dial", [at(-0.02, 1.37, 0.8), at(0.075, 1.47, 0.8)], tuple(-FRONT), 0.013, "#c4302e")
