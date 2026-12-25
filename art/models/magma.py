"""A lump of magma, as you carry it: plates of dark crust that drift on something hot."""

from kit import *

model = Model((-0.85, -0.75, -0.85), (0.85, 0.85, 0.85), pixels=1024, ships=512, levels=(3000, 1000, 300), crisp=True)

RADII, COUNT = (0.68, 0.56, 0.62), 15
random = np.random.default_rng(4)
# plates of about the same size: points that are spread evenly over a ball, and then nudged
turns = np.arange(COUNT) * np.pi * (3 - np.sqrt(5))
high = 1 - 2 * (np.arange(COUNT) + 0.5) / COUNT
PLATES = np.stack([np.sqrt(1 - high**2) * np.cos(turns), high, np.sqrt(1 - high**2) * np.sin(turns)], 1)
PLATES = unit(PLATES + random.normal(size=PLATES.shape) * 0.16).astype(F)
CRACK = random.uniform(0.045, 0.125, len(PLATES)).astype(F)
LIFT = random.uniform(-0.01, 0.045, len(PLATES)).astype(F)

hot = wobble(ellipsoid((0, 0, 0), (0.60, 0.495, 0.545)), 0.012, 4, 3)
lump = ellipsoid((0, 0, 0), RADII)


def crust(p):
    q = bend(p, 0.05, 3.0, 5)
    near = unit(q) @ PLATES.T
    mine = near.argmax(1)
    rest = near.copy()
    rest[np.arange(len(p)), mine] = -9
    other = rest.argmax(1)
    apart = np.linalg.norm(PLATES[mine] - PLATES[other], axis=1)
    border = (near.max(1) - rest.max(1)) / apart * np.linalg.norm(q, axis=1)
    flat = np.einsum("ij,ij->i", q, PLATES[mine]) - 0.60 - LIFT[mine]
    outside = smooth_max(lump(q), flat, 0.01)
    return smooth_max(smooth_max(outside, CRACK[mine] - border, 0.015), -(lump(q) + 0.16), 0.01)


model.part("hot", hot, "ember", 700, 0.012, crisp=False)
model.part("crust", crust, "basalt", 1900, 0.010)
