"""A leg of the spaceship, 1 unit = 2 m, with its foot on the ground in the middle and its hip at HIP. It leans towards -x, and
all three are the same one: the game turns them around their hips when it flies."""

from kit import *

model = Model((-0.42, -0.01, -0.20), (0.20, 1.14, 0.20), pixels=1024, ships=512, levels=(1100, 420, 160), crisp=True)

HIP, ANKLE = vec(-0.30, 1.04, 0), vec(0, 0.055, 0)
KNEE = HIP + (ANKLE - HIP) * 0.52


def plate(p):
    a, b, y = np.abs(p[:, X]), np.abs(p[:, Z]), p[:, Y]
    flat = np.maximum(np.maximum(a, b) - 0.150, (a + b - 0.245) / np.sqrt(2))
    return smooth_max(smooth_max(flat, slanted(flat, y - 0.030), 0.012), np.maximum(y - 0.090, -y), 0.012)


model.part("foot", plate, "iron", 260, 0.009)
model.part("thigh", wobble(beam(HIP + (HIP - KNEE) * 0.06, KNEE, 0.055), 0.003, 6, 1), "wood", 240, 0.008, along=tuple(HIP - ANKLE))
model.part("shin", beam(KNEE, ANKLE, 0.034), "steel", 160, 0.008)
cuffs = union(*[beam(HIP + (ANKLE - HIP) * a, HIP + (ANKLE - HIP) * b, 0.068) for a, b in ((0.02, 0.10), (0.44, 0.54))])
model.part("cuffs", wobble(cuffs, 0.002, 6, 2), "brass", 320, 0.008)
model.part("knuckle", beam(ANKLE + (HIP - ANKLE) * 0.02, ANKLE + (HIP - ANKLE) * 0.10, 0.058), "scarf", 160, 0.008)
