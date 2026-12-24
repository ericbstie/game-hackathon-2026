from kit import *

model = Model((-1.2, -0.1, -1.2), (1.2, 2.5, 1.2), pixels=1024)

posts = [
    [(x * 0.66, 0.22, z * 0.66, 0.055), (x * 0.50, 0.80, z * 0.50, 0.048), (x * 0.40, 1.42, z * 0.40, 0.055)]
    for x, _, z in circle(4, 1, 0, np.pi / 4)
]
boiler = blend(cylinder((0, 0.82, 0), 0.33, 0.34, 0.14), ellipsoid((0, 1.14, 0), (0.27, 0.16, 0.27)), by=0.08)
intake = tube([(0, 0.50, 0, 0.17), (0, 0.28, 0, 0.20), (0, 0.06, 0, 0.27)], 6)
beams = [
    [(-0.42, 1.46, 0, 0.035), (0.42, 1.46, 0, 0.035)],
    [(0, 1.46, -0.42, 0.035), (0, 1.46, 0.42, 0.035)],
]
pipe = tube(
    [(0.28, 0.95, -0.08, 0.06), (0.58, 1.02, -0.14, 0.06), (0.66, 0.80, -0.16, 0.06), (0.66, 0.36, -0.16, 0.06)], 10
)

model.part(
    "base", wobble(ring((0, 0.14, 0), 0.68, 0.135, flat=0.9), 0.016, 4, 1), "stone", 1860, 0.014, along="around y"
)
model.part("band", ring((0, 0.28, 0), 0.66, 0.045), "copper", 990, along="around y")
model.part("posts", wobble(tubes(posts, 7), 0.007, 6, 2), "iron", 1120, 0.009)
model.part("boiler", wobble(boiler, 0.010, 5, 3), "copper", 1860, 0.010)
hoops = union(*[ring((0, y, 0), 0.335, 0.032) for y in (0.66, 0.99)])
model.part("hoops", hoops, "brass", 1120, 0.007, along="around y")
model.part("rivets", balls(circle(10, 0.365, 0.66) + circle(10, 0.365, 0.99, 0.3), 0.022), "brass", 620, 0.006)
model.part("intake", wobble(intake, 0.008), "rubber", 740, 0.010)
model.part("top", ring((0, 1.46, 0), 0.42, 0.055), "brass", 990, along="around y")
model.part("beams", tubes(beams, 1), "iron", 370, 0.007)
model.part("spindle", cylinder((0, 1.55, 0), 0.05, 0.30), "steel", 310, 0.007)
model.part("dial rim", ring((0, 0.83, 0.335), 0.12, 0.032, Z), "brass", 560, 0.006, along="around z")
model.part("dial", cylinder((0, 0.83, 0.322), 0.115, 0.022, 0.008, Z), "dial", 250, 0.006, sharp=2)
model.part("pipe", wobble(pipe, 0.006), "bottle", 810)
model.part("lamp", balls([(0.66, 1.14, -0.16)], 0.065), "ember", 250, 0.007)

model.line("dial", [(0, 0.83, 0.6), (0.06, 0.88, 0.6)], (0, 0, -1), 0.010, "#c4302e")
