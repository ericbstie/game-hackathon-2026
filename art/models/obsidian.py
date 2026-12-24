from kit import *

model = Model((-1.3, -0.3, -1.3), (1.3, 2.6, 1.3), pixels=1024, levels=(3200, 700, 170))

model.part("base", rock(3, (0.62, 0.26, 0.6), (0, 0.02, 0)), "basalt", 900, 0.014)
model.part("ore", cluster(3, 7, 1.25, 0.2, 0.34), "obsidian", 900)
