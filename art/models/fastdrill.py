"""The faster drill. It stands on the same three feet as the normal one and has the same body where the pipes leave, but
an engine with two cylinders on top. What moves is on its own: crown.py digs, and there is a cap.py on each cylinder."""

from kit import *

model = Model((-1.25, -0.3, -1.25), (1.25, 2.75, 1.25), levels=(6000, 1800, 450))

"""The side that turns to the player, between the two pipes, and the way to its right."""
FRONT = unit(vec(0.866, 0, -0.5))
SIDE = vec(0.5, 0, 0.866)


def at(side, y, front, *more):
    """A place seen from the front: to the right, up, and towards you."""
    x, _, z = SIDE * side + FRONT * front
    return (float(x), y, float(z), *more)


around = circle(3, 1, 0, np.pi / 2)
legs = [
    [(x * 0.30, 1.40, z * 0.30, 0.085), (x * 0.655, 0.92, z * 0.655, 0.085), (x * 0.93, 0.08, z * 0.93, 0.080)]
    for x, _, z in around
]
knees = [(x * 0.655, 0.92, z * 0.655) for x, _, z in around]

"""The two cylinders lean away from each other."""
LEAN = 0.62
cylinders = [
    cut(
        ribbed_tube([at(s * 0.13, 1.62, 0, 0.165), at(s * (0.13 + LEAN * 0.46), 2.08, 0, 0.165)], 0.105, 0.05),
        box(
            at(s * (0.13 + LEAN * 0.75), 2.37, 0),
            (0.3, 0.3, 0.2 * np.hypot(LEAN, 1)),
            turn=facing(SIDE * s * LEAN + vec(0, 1, 0)),
        ),
    )
    for s in (1, -1)
]
exhausts = [
    [
        at(s * 0.26, 1.80, -0.06, 0.075),
        at(s * 0.30, 1.80, -0.30, 0.075),
        at(s * 0.40, 2.02, -0.40, 0.075),
        at(s * 0.53, 2.26, -0.42, 0.088),
        at(s * 0.60, 2.38, -0.42, 0.115),
    ]
    for s in (1, -1)
]
soot = [ellipsoid(at(s * 0.655, 2.475, -0.42), (0.085, 0.085, 0.085)) for s in (1, -1)]

model.part("legs", wobble(tubes(legs, 8), 0.010, 6, 1), "iron", 1490, 0.010)
model.part("knees", balls(knees, 0.125), "brass", 740, 0.009)
feet = [ellipsoid((x * 0.95, 0.07, z * 0.95), (0.20, 0.10, 0.20)) for x, _, z in around]
model.part("feet", union(*feet), "iron", 680, 0.010)
model.part("body", wobble(cylinder((0, 1.42, 0), 0.47, 0.25, 0.10), 0.012, 4, 2), "rust", 2230, 0.011)
model.part("belts", union(*[ring((0, y, 0), 0.465, 0.040) for y in (1.25, 1.59)]), "brass", 1240, along="around y")
model.part("cylinders", wobble(union(*cylinders), 0.005), "steel", 2230, 0.008)
model.part("exhausts", wobble(cut(tubes(exhausts, 8), union(*soot)), 0.005), "copper", 1490, 0.008)
model.region("exhausts", lambda p, n: union(*soot)(p) - 0.012, "dark")
model.part("dial rim", ring(at(0, 1.42, 0.47), 0.135, 0.036, Z, turn=facing(FRONT)), "brass", 560, 0.006)
model.part("dial", ellipsoid(at(0, 1.42, 0.465), (0.125, 0.125, 0.03), facing(FRONT)), "dial", 310, 0.006, sharp=2)

model.line("dial", [at(-0.02, 1.38, 0.8)[:3], at(0.075, 1.47, 0.8)[:3]], tuple(-FRONT), 0.013, "#c4302e")
