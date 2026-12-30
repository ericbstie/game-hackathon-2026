"""The cap of a cylinder of the faster drill, with the rod that it jumps up on."""

from kit import *

model = Model((-0.3, -0.55, -0.3), (0.3, 0.5, 0.3), pixels=1024, ships=512, levels=(1100, 400, 110))

cap = cut(tube([(0, 0, 0, 0.19), (0, 0.10, 0, 0.19)], 1), box((0, -0.3, 0), (0.3, 0.3, 0.3)))
model.part("cap", cap, "brass", 800, 0.008)
model.part("belt", ring((0, 0.03, 0), 0.185, 0.032), "copper", 500, 0.007, along="around y")
model.part("rim", ring((0, 0.245, 0), 0.115, 0.036), "copper", 460, 0.007, along="around y")
model.part("glow", ellipsoid((0, 0.27, 0), (0.115, 0.13, 0.115)), "ember", 300)
model.part("rod", tube([(0, -0.40, 0, 0.085), (0, 0, 0, 0.085)], 1), "steel", 240, 0.006)
