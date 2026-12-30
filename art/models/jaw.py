"""One of the jaws of the coil, in metres: it slides in along -z until its pad presses against the glass, 0.86 m from the
middle of the bolt, which is 0 here."""

from kit import *

model = Model((-0.32, -0.26, 0.80), (0.32, 0.26, 1.72), pixels=512, levels=(1300, 500, 200))

model.part("pad", box((0, 0, 0.905), (0.24, 0.15, 0.040), 0.02), "rubber", 310, 0.008)
model.part("plate", box((0, 0, 0.965), (0.20, 0.12, 0.030), 0.012), "brass", 310, 0.008)
model.part("rod", cylinder((0, 0, 1.28), 0.062, 0.32, 0.01, Z), "steel", 400, 0.008, along="around z")
model.part("nut", lambda p: np.maximum(hexagon(p[:, X], p[:, Y], 0.120), np.abs(p[:, Z] - 1.565) - 0.055), "brass", 250, 0.008)
