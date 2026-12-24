from kit import *

model = Model((-1.2, -0.3, -1.2), (1.2, 2.5, 1.2), pixels=1024)

around = circle(3, 1, 0, np.pi / 2)
legs = [
    [(x * 0.27, 1.42, z * 0.27, 0.06), (x * 0.62, 0.92, z * 0.62, 0.055), (x * 0.92, 0.08, z * 0.92, 0.065)]
    for x, _, z in around
]


def bit(p):
    out, around, y = np.hypot(p[:, X], p[:, Z]), np.arctan2(p[:, X], p[:, Z]), p[:, Y]
    thread = 0.035 * (np.sin(around * 2 + y * 26) > 0.1) * np.clip((y - 0.24) * 5, 0, 1)
    wide = np.clip((y - 0.18) * 0.34, 0.012, 0.215) + thread
    return np.maximum((out - wide) * 0.6, np.maximum(y - 0.92, 0.18 - y))


spokes = [[(0.47, 1.43 + k * 0.17 * np.sin(a), k * 0.17 * np.cos(a), 0.02) for k in (1, -1)] for a in (0, 1.05, 2.1)]
axle = [(0.30, 1.43, 0, 0.045), (0.50, 1.43, 0, 0.045)]
hose = [(-0.44, 1.66, 0, 0.04), (-0.40, 1.86, 0.08, 0.04), (-0.22, 1.82, 0.14, 0.04), (-0.10, 1.66, 0.16, 0.04)]

model.part("legs", wobble(tubes(legs, 8), 0.008, 6, 1), "steel", 1360, 0.009)
model.part(
    "feet",
    union(*[ellipsoid((x * 0.93, 0.06, z * 0.93), (0.15, 0.08, 0.15)) for x, _, z in around]),
    "iron",
    620,
    0.010,
)
model.part("motor", wobble(box((0, 1.42, 0), (0.34, 0.27, 0.30), 0.10), 0.012, 4, 2), "teal", 1740, 0.010)
model.part("belt", box((0, 1.42, 0), (0.352, 0.055, 0.312), 0.025), "brass", 740, 0.007)
model.part("cap", wobble(ellipsoid((0, 1.70, 0), (0.22, 0.12, 0.22)), 0.006), "cream", 560, 0.009)
model.part("lamp", balls([(0, 1.86, 0)], 0.085), "crystal", 310, 0.007)
model.part("lamp ring", ring((0, 1.81, 0), 0.09, 0.022), "brass", 310, 0.006, along="around y")
model.part("bit", bit, "iron", 1610, 0.006)
model.part("shaft", cylinder((0, 1.03, 0), 0.085, 0.16), "steel", 310, 0.007)
model.part("chuck", ring((0, 0.93, 0), 0.19, 0.05), "copper", 740, 0.007, along="around y")
model.part("wheel", wobble(ring((0.47, 1.43, 0), 0.17, 0.033, X), 0.005), "rust", 740, 0.007)
model.part("spokes", tubes([*spokes, axle], 1), "brass", 500, 0.006)
model.part("tank", wobble(cylinder((-0.44, 1.42, 0), 0.13, 0.22, 0.09), 0.006), "ochre", 680, 0.009)
straps = union(*[ring((-0.44, y, 0), 0.132, 0.022) for y in (1.32, 1.52)])
model.part("straps", straps, "leather", 500, 0.006, along="around y")
model.part("hose", tube(hose, 10), "rubber", 500, 0.006)
model.part("dial rim", ring((0, 1.44, 0.31), 0.11, 0.03, Z), "brass", 500, 0.006, along="around z")
model.part("dial", cylinder((0, 1.44, 0.30), 0.105, 0.022, 0.008, Z), "dial", 250, 0.006, sharp=2)

model.line("dial", [(0, 1.44, 0.5), (0.06, 1.49, 0.5)], (0, 0, -1), 0.010, "#c4302e")
