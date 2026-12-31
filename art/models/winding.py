"""The obsidian that is wound around a rod of dense ore, which together are an obsidian coil. The same windings as on the
coil of the energy harvester. The rod is in glass.py."""

from kit import *

model = Model((-0.72, -0.86, -0.72), (0.72, 0.86, 0.72), pixels=1024, ships=512, levels=(3600, 1200, 400), crisp=True)

AROUND, CLIMB, TURNS = 0.50, 0.40, 3.25
a = np.linspace(0, TURNS * 2 * np.pi, 72) + 0.6
y = np.linspace(-CLIMB * TURNS / 2, CLIMB * TURNS / 2, len(a))
thick = 0.125 * np.clip(np.minimum(np.arange(len(a)), np.arange(len(a))[::-1]) / 5 + 0.35, 0, 1)
coil = tubes([[(np.sin(t) * AROUND, h, np.cos(t) * AROUND, r) for t, h, r in zip(a, y, thick)]], 1)
model.part("coil", lambda p: coil(p) + chipped(p, 0.24, 0.045, 9), "obsidian", 3600, 0.009)
