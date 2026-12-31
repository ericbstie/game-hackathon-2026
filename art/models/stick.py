"""The stick of the spaceship, 1 unit = 2 m. It turns around the ball at its foot, which is in the middle."""

from kit import *

model = Model((-0.09, -0.05, -0.12), (0.09, 0.42, 0.09), pixels=1024, ships=512, levels=None)

GRIP = vec(0, 0.30, -0.01)
model.part("boot", wobble(ribbed_tube([(0, -0.02, 0, 0.062), (0, 0.06, 0, 0.034), (0, 0.10, 0, 0.020)], 0.022, 0.006), 0.001, 9), "rubber", 500, 0.004)
model.part("stem", tube([(0, 0.04, 0, 0.0125), (0, 0.16, 0.012, 0.0125), (*(GRIP - vec(0, 0.05, 0)), 0.0125)], 6), "steel", 260, 0.004)
grip = ribbed_tube([(0, 0.235, -0.004, 0.022), (0, 0.30, -0.010, 0.026), (0, 0.372, -0.020, 0.022)], 0.020, 0.0025)
model.part("grip", wobble(grip, 0.001, 9, 2), "leather", 520, 0.003)
model.part("collar", ring((0, 0.232, -0.004), 0.021, 0.007, Y), "brass", 220, 0.004)
model.part("head", wobble(ellipsoid((0, 0.385, -0.022), (0.027, 0.020, 0.030)), 0.001, 9, 1), "scarf", 220, 0.004)
model.part("button", cylinder((0, 0.402, -0.026), 0.011, 0.006, 0.003), "brass", 120, 0.003)
