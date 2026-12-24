"""The builder tool that the player holds. It shares its origin with hand.py and points at +z."""

from kit import *

model = Model((-0.8, -0.15, -1.0), (0.8, 1.55, 1.05), ships=1536, levels=None)

claws = [
    [
        (np.cos(a) * 0.13, 0.64 + np.sin(a) * 0.13, 0.43, 0.034),
        (np.cos(a) * 0.245, 0.64 + np.sin(a) * 0.245, 0.54, 0.028),
        (np.cos(a) * 0.222, 0.64 + np.sin(a) * 0.222, 0.66, 0.03),
    ]
    for a in (np.pi / 2, np.pi * 7 / 6, np.pi * 11 / 6)
]
gems = crystals(
    [
        ((0, 0.64, 0.62), 0.14, 0.062, (0, 0.1, 1)),
        ((0.045, 0.61, 0.56), 0.09, 0.032, (0.5, -0.2, 1)),
        ((-0.045, 0.68, 0.56), 0.085, 0.030, (-0.5, 0.35, 1)),
    ]
)
grip = ribbed_tube(
    [(0, 0.50, -0.17, 0.095), (0, 0.31, -0.25, 0.078), (0, 0.10, -0.33, 0.088)], every=0.048, depth=0.008
)
trigger = tube([(0, 0.50, -0.06, 0.026), (0, 0.42, -0.075, 0.02), (0, 0.39, -0.12, 0.016)])
guard = tube([(0, 0.50, 0.07, 0.022), (0, 0.36, 0.02, 0.022), (0, 0.30, -0.11, 0.022), (0, 0.25, -0.24, 0.022)])
hose = tube(
    [(0, 0.43, 0.34, 0.028), (0.05, 0.42, 0.44, 0.028), (0.13, 0.50, 0.45, 0.028), (0.14, 0.60, 0.38, 0.028)], 10
)
pipe = tube(
    [(-0.13, 0.72, -0.30, 0.03), (-0.205, 0.75, -0.18, 0.03), (-0.205, 0.755, 0.16, 0.03), (-0.15, 0.72, 0.30, 0.03)],
    10,
)
sight = tube(
    [
        (-0.045, 0.78, 0.14, 0.016),
        (-0.04, 0.875, 0.16, 0.016),
        (0, 0.905, 0.165, 0.016),
        (0.04, 0.875, 0.16, 0.016),
        (0.045, 0.78, 0.14, 0.016),
    ]
)
mast = tube([(0.10, 0.78, -0.18, 0.014), (0.12, 0.98, -0.23, 0.011), (0.11, 1.16, -0.27, 0.008)], 5)

body = blend(
    box((0, 0.63, -0.02), (0.17, 0.165, 0.36), 0.10), ellipsoid((0, 0.66, -0.10), (0.185, 0.18, 0.24)), by=0.06
)
model.part("body", wobble(body, 0.008, 6, 1), "copper", 1980, 0.007)
for name, side in (("left", 1), ("right", -1)):
    plate = box((side * 0.172, 0.63, -0.03), (0.028, 0.095, 0.24), 0.026)
    model.part(f"{name} plate", wobble(plate, 0.005, 9, 2), "cream", 430, 0.006)
    screws = [(side * 0.203, y, z) for y in (0.565, 0.695) for z in (-0.23, 0.17)]
    model.part(f"{name} screws", balls(screws, 0.018), "brass", 370, 0.004)
    model.region(f"{name} plate", lambda p, n: np.abs(p[:, Z] - 0.06 + (p[:, Y] - 0.63) * 0.5) - 0.022, "scarf")
    model.region(f"{name} plate", lambda p, n: np.abs(p[:, Z] - 0.11 + (p[:, Y] - 0.63) * 0.5) - 0.010, "ochre")
model.part(
    "collar", wobble(cylinder((0, 0.64, 0.39), 0.165, 0.085, 0.03, Z), 0.005), "iron", 930, 0.006, along="around z"
)
model.part("collar ring", ring((0, 0.64, 0.335), 0.168, 0.022, Z), "brass", 620, 0.005, along="around z")
model.part(
    "ring", wobble(ring((0, 0.64, 0.66), 0.215, 0.038, Z, 1.15), 0.005, 9, 3), "brass", 1490, 0.005, along="around z"
)
model.part("claws", tubes(claws, 7), "iron", 990, 0.005)
model.part("crystal", gems, "crystal", 430, 0.004, sharp=1.5)
model.part("grip", wobble(grip, 0.006, 9, 4), "leather", 1120, 0.005, along=(1, 0, 0))
pommel = ellipsoid((0, 0.085, -0.337), (0.105, 0.055, 0.105), turned((1, 0, 0), 22))
model.part("pommel", wobble(pommel, 0.004), "iron", 370, 0.006)
model.part("trigger", trigger, "brass", 310, 0.004)
model.part("guard", guard, "iron", 430, 0.005)
model.part(
    "tank", wobble(cylinder((0, 0.43, 0.19), 0.088, 0.16, 0.06, Z), 0.004), "bottle", 740, 0.006, along="around z"
)
model.part("tank caps", union(*[ring((0, 0.43, z), 0.088, 0.017, Z) for z in (0.085, 0.295)]), "brass", 560, 0.004)
model.part("hose", hose, "rubber", 560, 0.005)
model.part("pipe", pipe, "copper", 560, 0.005)
model.part("dial rim", ring((0, 0.665, -0.385), 0.10, 0.026, Z), "brass", 620, 0.005, along="around z")
model.part("dial", cylinder((0, 0.665, -0.372), 0.10, 0.02, 0.008, Z), "dial", 310, 0.005, sharp=2)
model.part("knob", balls([(0.12, 0.565, -0.375)], 0.03), "gold", 220, 0.004)
model.part("sight", sight, "iron", 370, 0.004)
model.part("mast", mast, "steel", 220, 0.004)
model.part("bead", balls([(0.11, 1.175, -0.272)], 0.028), "scarf", 220, 0.004)

for a in np.linspace(-0.6, 3.7, 8):
    model.dot("dial", (np.cos(a) * 0.072, 0.665 + np.sin(a) * 0.072, -0.45), (0, 0, 1), 0.009, "#3a2438")
model.line("dial", [(0, 0.66, -0.45), (0.05, 0.715, -0.45)], (0, 0, 1), 0.008, "#c4302e")
model.dot("dial", (0, 0.66, -0.45), (0, 0, 1), 0.016, "#2a1a28")
