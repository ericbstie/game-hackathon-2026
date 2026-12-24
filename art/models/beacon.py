from kit import *

model = Model((-1.2, -0.15, -1.2), (1.2, 2.55, 1.2), pixels=1024)

mast = tube([(0, 0.15, 0, 0.10), (0.02, 0.80, 0, 0.072), (0, 1.55, 0, 0.058)])
wraps = [ring((0.015, y, 0), r, 0.026) for y, r in ((0.55, 0.085), (0.62, 0.082), (1.30, 0.068))]
wires = [[(0, 1.30, 0, 0.014), (x, 0.10, z, 0.014)] for x, _, z in circle(3, 0.72, 0, 0.5)]
gems = crystals(
    [
        ((0, 1.86, 0), 0.25, 0.095, (0.05, 1, 0)),
        ((0.08, 1.78, 0.03), 0.15, 0.05, (0.5, 1, 0.2)),
        ((-0.07, 1.77, -0.04), 0.14, 0.048, (-0.5, 1, -0.3)),
    ]
)
cage = [
    [(x * 0.95, 1.62, z * 0.95, 0.022), (x * 1.15, 1.90, z * 1.15, 0.02), (x * 0.75, 2.14, z * 0.75, 0.02)]
    for x, _, z in circle(4, 0.20, 0, np.pi / 4)
]


def hood(p):
    out, y = np.hypot(p[:, X], p[:, Z]), p[:, Y] - 2.24
    return smooth_max(np.maximum((y - 0.14 + out * 0.62) * 0.8, -y - 0.10), out - 0.27, 0.025)


def flag(p):
    x, y, z = p[:, X] - 0.03, p[:, Y] - 1.18, p[:, Z]
    half = 0.15 * np.clip(1 - x / 0.62, 0, 1) + 0.012
    flat, tall = np.abs(z - 0.06 * np.sin(x * 11)) - 0.014, np.abs(y - 0.03 * np.sin(x * 8)) - half
    return np.maximum.reduce([flat * 0.7, tall * 0.8, -x, x - 0.60])


model.part("base", wobble(cylinder((0, 0.11, 0), 0.36, 0.11, 0.06), 0.016, 5, 1), "iron", 1120, 0.011)
model.part("rim", ring((0, 0.22, 0), 0.30, 0.035), "brass", 740, along="around y")
model.part("mast", wobble(mast, 0.010, 4, 2), "wood", 1120)
model.part("wraps", union(*wraps), "leather", 740, 0.006, along="around y")
model.part("wires", tubes(wires, 1), "steel", 370, 0.006)
model.part("pegs", balls(circle(3, 0.72, 0.08, 0.5), 0.075), "iron", 370)
model.part("plate", cylinder((0, 1.60, 0), 0.24, 0.05, 0.025), "brass", 620, 0.007, along="around y")
model.part("crystal", gems, "crystal", 560, 0.006, sharp=1.5)
model.part("cage", tubes(cage, 7), "iron", 680, 0.006)
model.part("hood", wobble(hood, 0.006, 8, 3), "teal", 930)
model.part("finial", balls([(0, 2.42, 0)], 0.05), "gold", 220, 0.006)
model.part("flag", flag, "scarf", 930, 0.006, along=(1, 0, 0))
