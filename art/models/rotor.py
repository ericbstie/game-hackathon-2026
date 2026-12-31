"""What the electric drill digs with: four claws of steel that whirl around the crystals, with lightning between their
tips. In the same units as electricdrill.py, and measured from the ground."""

from kit import *

model = Model((-0.85, -0.1, -0.85), (0.85, 1.4, 0.85), ships=768, levels=(2400, 900, 260), crisp=True)

COUNT = 4
"""Down along a claw: how far out it is, how high, how far around it has swept, and half its size outwards and sideways."""
CLAW = [
    (0.30, 1.02, 0.00, 0.075, 0.100),
    (0.60, 0.94, 0.04, 0.070, 0.105),
    (0.68, 0.62, 0.14, 0.060, 0.095),
    (0.63, 0.32, 0.30, 0.045, 0.075),
    (0.52, 0.12, 0.46, 0.022, 0.040),
]


def place(row):
    r, y, turn = row[:3]
    return vec(np.sin(turn) * r, y, np.cos(turn) * r)


def bars(rows, grow=0.0):
    """Straight pieces from one joint to the next, each with its own thickness."""
    shapes = []
    for a, b in zip(rows, rows[1:]):
        start, end = place(a), place(b)
        turn = facing(end - start, up=unit(vec(*(start + end)) * vec(1, 0, 1)))
        half = np.linalg.norm(end - start) / 2

        def one(p, middle=(start + end) / 2, turn=turn, half=half, a=a, b=b):
            q = (p - middle) @ turn
            k = np.clip(q[:, 2] / half * 0.5 + 0.5, 0, 1)
            wide, tall = a[4] + (b[4] - a[4]) * k + grow, a[3] + (b[3] - a[3]) * k + grow
            x, y = np.abs(q[:, 0]), np.abs(q[:, 1])
            side = np.maximum(np.maximum(x - wide, y - tall), (x + y - wide - tall * 0.45) / np.sqrt(2))
            return smooth_max(side, np.abs(q[:, 2]) - half - 0.02, 0.01)

        shapes.append(one)
    return union(*shapes)


def four(shape):
    return union(*[facing_out(shape, k * 2 * np.pi / COUNT) for k in range(COUNT)])


model.part("claws", wobble(four(bars(CLAW)), 0.004, 6, 1), "steel", 1300, 0.008)
tip = [CLAW[3], CLAW[4]]
between = lambda k: tuple(np.array(CLAW[3]) * (1 - k) + np.array(CLAW[4]) * k)
model.part("tips", four(bars([between(0.42), between(1.08)], 0.010)), "lemon", 260, 0.008)
model.part("sleeves", wobble(four(bars([between(0.22), between(0.44)], 0.022)), 0.002, 7, 2), "brass", 420, 0.007)
joints = union(*[
    facing_out(cylinder(tuple(place(CLAW[1])), 0.105, 0.115, 0.015, X), k * 2 * np.pi / COUNT) for k in range(COUNT)
])
model.part("joints", joints, "brass", 420, 0.008)
model.part("hub", wobble(cylinder((0, 1.03, 0), 0.34, 0.085, 0.03), 0.005), "slate", 420, 0.009, along="around y", crisp=False)
model.part("ring", ring((0, 0.60, 0), 0.625, 0.034), "brass", 700, 0.007, along="around y", crisp=False)

"""Hangs in the middle: the lightning comes out of it."""
model.part("cone", cylinder((0, 0.90, 0), 0.15, 0.07, 0.02), "brass", 240, 0.008, along="around y", crisp=False)
model.part("needle", crystal((0, 0.80, 0), 0.19, 0.095, (0, -1, 0)), "lemon", 120, 0.008)
