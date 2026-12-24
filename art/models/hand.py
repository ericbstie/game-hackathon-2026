"""The right hand of the player around the grip of builder.py, and the sleeve behind it."""

from kit import *

model = Model((-0.9, -0.45, -1.45), (0.55, 0.75, 0.15), ships=1536, levels=None)

ARM = [
    (-0.10, 0.22, -0.41, 0.098),
    (-0.22, 0.10, -0.60, 0.115),
    (-0.34, -0.02, -0.82, 0.14),
    (-0.50, -0.16, -1.12, 0.165),
]
palm = ellipsoid((-0.085, 0.29, -0.30), (0.085, 0.145, 0.115), turned((1, 0, 0), 22))
fingers = []
for y in (0.385, 0.295, 0.205):
    z = -0.25 - (0.385 - y) * 0.40
    curled = [
        (-0.11, y, z - 0.02, 0.05),
        (-0.07, y - 0.005, z + 0.11, 0.048),
        (0.04, y - 0.012, z + 0.115, 0.044),
        (0.105, y - 0.018, z + 0.03, 0.038),
    ]
    fingers.append(tube(curled, 6))
thumb = tube([(-0.075, 0.40, -0.33, 0.058), (0.03, 0.455, -0.34, 0.05), (0.105, 0.43, -0.25, 0.038)], 6)
mitt = blend(blend(palm, *fingers, by=0.012), thumb, by=0.02)


def around_arm(centre, radius, thickness):
    turn = facing(np.subtract(ARM[2][:3], ARM[0][:3]))
    return wobble(ring(centre, radius, thickness, Z, turn=turn), 0.006, 9, 1)


sleeve = ribbed_tube(ARM, every=0.085, depth=0.022, shift=0.3, bias=0.4, fade=0.05)
model.part("mitt", wobble(mitt, 0.006, 8, 2), "glove", 1740, 0.005)
model.part("sleeve", wobble(sleeve, 0.012, 7, 4), "teal", 2230, along=(0.45, 0.33, 0.83))
model.part("cuff", around_arm((-0.195, 0.128, -0.56), 0.105, 0.040), "leather", 870, 0.006)
model.part("studs", balls([(-0.13, 0.21, -0.53), (-0.17, 0.23, -0.57)], 0.022), "brass", 220, 0.004)
model.part("stripe", around_arm((-0.335, -0.015, -0.815), 0.147, 0.020), "scarf", 620, 0.006)

model.region("sleeve", lambda p, n: np.abs(p[:, Z] + 0.70) - 0.022, "cream")
