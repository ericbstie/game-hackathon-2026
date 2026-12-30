"""One of the rings that float over the well of the teleporter, in metres."""

from kit import *

model = Model((-0.45, -0.12, -0.45), (0.45, 0.12, 0.45), pixels=512, ships=512, levels=(1600, 600, 200))

model.part("ring", wobble(ring((0, 0, 0), 0.27, 0.036, flat=1.25), 0.004, 6, 1), "brass", 1600, 0.006, along="around y")
studs = union(*[box((x, 0, z), (0.030, 0.052, 0.030), 0.012) for x, _, z in circle(3, 0.27, 0, 0.4)])
model.part("studs", studs, "crystal", 360, 0.006)
