"""One of the jaws of the coil, in metres: it slides in along -z until its pad presses against the glass, 0.29 m from the
middle of the bolt, which is 0 here."""

from kit import *

model = Model((-0.17, -0.14, 0.26), (0.17, 0.14, 0.94), pixels=512, levels=(1200, 500, 200))

model.part("pad", box((0, 0, 0.312), (0.125, 0.085, 0.024), 0.012), "rubber", 310, 0.006)
model.part("plate", box((0, 0, 0.350), (0.105, 0.070, 0.018), 0.008), "brass", 310, 0.006)
model.part("rod", cylinder((0, 0, 0.60), 0.036, 0.25, 0.008, Z), "steel", 400, 0.006, along="around z")
nut = lambda p: np.maximum(hexagon(p[:, X], p[:, Y], 0.072), np.abs(p[:, Z] - 0.835) - 0.036)
model.part("nut", nut, "brass", 250, 0.006)
