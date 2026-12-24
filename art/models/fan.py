"""What turns on top of the turbine."""

from kit import *

model = Model((-1.0, -0.3, -1.0), (1.0, 0.5, 1.0), pixels=512, ships=512)


def blade(i):
    a = i * 2 * np.pi / 5
    out, along = vec(np.cos(a), 0, np.sin(a)), vec(-np.sin(a), 0, np.cos(a))
    turn = np.stack([out, vec(0, 1, 0), along], 1).astype(F) @ turned((1, 0, 0), 26)
    return wobble(ellipsoid(out * 0.40, (0.30, 0.022, 0.135), turn), 0.006, 7, i)


arms = [[(0, 0, 0, 0.03), (x, y, z, 0.02)] for x, y, z in circle(5, 0.34, 0)]

model.part("blades", union(*[blade(i) for i in range(5)]), "cream", 1860, 0.007, along=(1, 0, 0))
model.part("arms", tubes(arms, 1), "iron", 370, 0.006)
model.part("hub", wobble(ellipsoid((0, 0.03, 0), (0.13, 0.11, 0.13)), 0.004), "rust", 500, 0.007)
model.part("nose", balls([(0, 0.15, 0)], 0.05), "gold", 220, 0.006)
