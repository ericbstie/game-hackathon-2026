"""The lid of the storage chest, in the same units and measured from its hinge at the back."""

from kit import *

model = Model((-0.5, -0.2, -0.2), (0.5, 0.45, 0.75), pixels=1024, ships=512)

MIDDLE = 0.33

lid = overlap(ellipsoid((0, 0.02, MIDDLE), (0.315, 0.135, 0.315)), above(0.015), 0.02)
model.part("lid", wobble(lid, 0.004, 5, 2), "porcelain", 1120, calm=True)
model.part("rim", ring((0, 0.025, MIDDLE), 0.300, 0.032), "brass", 930, 0.007, along="around y", sharp=1.3)
model.part("stem", cylinder((0, 0.20, MIDDLE), 0.032, 0.07, 0.01), "brass", 220, 0.006)
rim, spokes = wheel((0, 0.255, MIDDLE))
model.part("wheel", rim, "scarf", 740, 0.007, along="around y")
model.part("spokes", spokes, "brass", 370, 0.006)
hinge = union(cylinder((0, 0, 0), 0.040, 0.13, axis=X), box((0, 0.012, 0.06), (0.075, 0.022, 0.07), 0.012))
model.part("hinge", hinge, "brass", 430, 0.007)

model.region(
    "lid", lambda p, n: np.abs(np.hypot(p[:, X], p[:, Z] - MIDDLE) - 0.215 - 0.004 * noise(p, 4, 4)) - 0.015, "bottle"
)
