"""STAND-IN for the marble core."""
import numpy as np
from kit.palette import rgb
from kit.shapes import F, layered_noise, noise
from kit.sphere import ramp
from kit import planet
import sys
LABEL, AIR = "Marble", "#b9c4e6"
RADIUS, TILE, GRID = 60, 512, 128
def height(d):
    return (0.5 * layered_noise(d * RADIUS, 0.07, 1)).astype(F)
def spots():
    return []
def paint(d, steep, hollow):
    c = ramp("#4a4660 #6d6a86 #8f8ca4", 0.4 + 0.3 * noise(d * RADIUS, 0.2, 2), soft=True)
    return c, np.zeros_like(c)
def cracks(random):
    layer = planet.strokes(sys.modules[__name__], random, 0.42, 0.035, count=1000, spread=0.12)
    return planet.lines(layer, np.abs(noise(layer["d"]*RADIUS, 0.16, 51)) < 0.02, rgb("#140a1c"), 0)
