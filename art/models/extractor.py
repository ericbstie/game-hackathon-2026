from kit import *

model = Model((-1.2, -0.75, -1.2), (1.2, 2.5, 1.2), ships=1536)

corners = circle(4, 1, 0, np.pi / 4)
legs = [
    [
        (x * 0.50, 0.52, z * 0.50, 0.075),
        (x * 0.86, 0.40, z * 0.86, 0.07),
        (x * 0.99, -0.02, z * 0.99, 0.062),
        (x * 1.06, -0.45, z * 1.06, 0.07),
    ]
    for x, _, z in corners
]
struts = [[(x * 0.72, 0.06, z * 0.72, 0.045), (x * 0.46, 0.50, z * 0.46, 0.045)] for x, _, z in circle(4, 1, 0)]
rivets = circle(14, 0.545, 0.56) + circle(14, 0.545, 1.04, 0.22)
hose = tube([(0, 0.55, 0, 0.20), (0, 0.15, 0, 0.17), (0, -0.30, 0, 0.19)], 6)
chimney = tube([(-0.14, 1.30, -0.14, 0.10), (-0.19, 1.66, -0.19, 0.085), (-0.19, 1.92, -0.19, 0.085)], 6)
pipe = tube(
    [(0.34, 1.25, 0.10, 0.07), (0.60, 1.45, 0.12, 0.07), (0.83, 1.20, 0.12, 0.07), (0.83, 0.86, 0.12, 0.07)], 10
)
lumps = crystals(
    [
        ((0.76, 0.90, 0.08), 0.17, 0.07, (0.2, 1, -0.2)),
        ((0.88, 0.88, 0.20), 0.13, 0.06, (0.6, 1, 0.5)),
        ((0.72, 0.88, 0.22), 0.12, 0.055, (-0.3, 1, 0.6)),
    ]
)
grille = [
    [(-0.17, 0.80, 0.525, 0.016), (0.17, 0.80, 0.525, 0.016)],
    [(0, 0.63, 0.525, 0.016), (0, 0.97, 0.525, 0.016)],
]


def ribbed_hose(p):
    return hose(p) - 0.018 * (np.abs(np.sin(np.pi * p[:, Y] / 0.13)) - 0.5)


def roof(p):
    out, y = np.hypot(p[:, X] + 0.19, p[:, Z] + 0.19), p[:, Y] - 2.06
    return smooth_max(np.maximum((y - 0.10 + out * 0.75) * 0.8, -y - 0.05), out - 0.19, 0.02)


model.part(
    "collar", wobble(ring((0, 0.06, 0), 0.74, 0.085, flat=0.85), 0.012, 5, 1), "iron", 1860, 0.012, along="around y"
)
model.part("legs", wobble(tubes(legs, 7), 0.010, 6, 2), "copper", 1740, 0.010)
feet = [ellipsoid((x * 1.07, -0.47, z * 1.07), (0.135, 0.075, 0.135)) for x, _, z in corners]
model.part("feet", union(*feet), "iron", 740, 0.010)
model.part("struts", tubes(struts, 1), "iron", 560, 0.009)
model.part("drum", wobble(cylinder((0, 0.80, 0), 0.50, 0.33, 0.09), 0.012, 4, 3), "ochre", 2230, 0.012)
hoops = union(*[ring((0, y, 0), 0.505, 0.042) for y in (0.56, 1.04)])
model.part("hoops", hoops, "brass", 1610, along="around y")
model.part("rivets", balls(rivets, 0.026), "brass", 930, 0.006)
dome = overlap(ellipsoid((0, 1.10, 0), (0.45, 0.36, 0.45)), above(1.10), 0.03)
model.part("dome", wobble(dome, 0.008, 5, 4), "cream", 1490, 0.012)
model.part("hose", wobble(ribbed_hose, 0.008), "rubber", 1490, 0.009)
model.part("nozzle", ring((0, -0.34, 0), 0.185, 0.05), "iron", 560, along="around y")
model.part("chimney", wobble(chimney, 0.008), "iron", 740, 0.009)
model.part("roof", roof, "rust", 560)
model.part("pipe", wobble(pipe, 0.006), "copper", 930, 0.009)
model.part("hopper", wobble(box((0.80, 0.66, 0.12), (0.21, 0.22, 0.23), 0.07), 0.010, 5, 6), "bottle", 930, 0.010)
model.part("obsidian", lumps, "dark", 500, 0.007)
model.part("door rim", ring((0, 0.80, 0.50), 0.17, 0.045, Z), "brass", 740, 0.007, along="around z")
model.part("fire", cylinder((0, 0.80, 0.475), 0.16, 0.035, 0.02, Z), "ember", 310, 0.007)
model.part("grille", tubes(grille, 1), "iron", 310, 0.006)
model.part("lamp", balls([(0, 1.53, 0)], 0.11), "ember", 310)
cage = union(*[ring((0, 1.52, 0), 0.12, 0.018, axis) for axis in (X, Z)])
model.part("lamp cage", cage, "brass", 500, 0.006)

model.region("drum", lambda p, n: np.abs(p[:, Y] - 0.80) - 0.035, "slate")
