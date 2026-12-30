"""What all planets share. Files in art/planets/ each describe one planet: its size, a height and a colour in every
direction, and the places where something special can be built. The shape, the paint and those places all come from the
same functions, so they always agree."""

import cv2
import numpy as np

from .brushes import BRISTLES, BRUSHES, DAB, LINE, lay_on_canvas
from .palette import rgb
from .shapes import F, noise, unit, vec
from .sphere import directions, face_directions, lay, smooth

GUTTER = 8
"""Colour, normal and glow, in one canvas."""
COLOUR, NORMAL, GLOW = slice(0, 3), slice(3, 6), slice(6, 9)


def metres(d, centre, radius):
    """Along the ground."""
    return np.arccos(np.clip(d @ centre, -1, 1)) * radius


def level(d, height, places, radius):
    """The height, made level up to `near` metres around these places, so that a machine can stand there."""
    out = height(d)
    for centre, near, far in places:
        flat = 1 - smooth(near, far, metres(d, centre, radius))
        out = out * (1 - flat) + height(centre[None])[0] * flat
    return out.astype(F)


def craters(d, places, radius):
    """Old marks, each with a rim."""
    out = np.zeros(len(d), F)
    for centre, wide in places:
        far = metres(d, centre, radius) / wide
        out += np.where(far < 1, -wide * 0.22 * (1 - far * far), 0) + wide * 0.07 * np.exp(-(((far - 1) / 0.28) ** 2))
    return out


def look(planet, d):
    """The height, the normal, how steep it is and how hollow."""
    d = d.astype(F)
    up = np.where(np.abs(d[:, 1:2]) < 0.9, vec(0, 1, 0), vec(1, 0, 0))
    a = unit(np.cross(up, d)).astype(F)
    ways = (a, -a, np.cross(d, a), -np.cross(d, a))
    here, step, around = planet.height(d), 0.45 / planet.RADIUS, []
    for way in ways:
        there = unit(d + step * way).astype(F)
        around.append(there * (planet.RADIUS + planet.height(there))[:, None])
    normal = unit(np.cross(around[0] - around[1], around[2] - around[3])).astype(F)
    normal *= np.sign((normal * d).sum(1, keepdims=True))
    wider = sum(planet.height(unit(d + 2.4 / planet.RADIUS * way).astype(F)) for way in ways) / 4
    steep = np.clip(1 - (normal * d).sum(1), 0, 1) * 2.2
    return here, normal, steep.astype(F), np.clip(here - wider, -1.2, 1.2).astype(F)


def strokes(planet, random, long, wide, cover=0.0, count=0, paint_=0.9, spread=0.45, tilt=0.0):
    """Strokes all over the planet, `long` and `wide` in metres: along the contours, and down the slopes."""
    n = count or int(4 * np.pi * planet.RADIUS**2 * cover / (4 * long * wide))
    d = directions(n, random)
    _, normal, steep, hollow = look(planet, d)
    p = d * planet.RADIUS
    colour, glow = planet.paint(d, steep, hollow)
    down = d * (normal * d).sum(1, keepdims=True) - normal
    drift = np.stack([noise(p, 0.09, 101 + i) for i in range(3)], 1)
    along = np.where((steep > 0.25)[:, None], unit(down) + 0.25 * drift, unit(np.cross(d, down)) * 0.5 + drift)
    along = unit(along - d * (along * d).sum(1, keepdims=True))
    turn = random.normal(0, spread, n)[:, None]
    along = (along * np.cos(turn) + np.cross(d, along) * np.sin(turn)).astype(F)
    colour = colour + random.normal(0, 1, (n, 1)) * vec(0.9, 0.1, -1.0) * 0.030
    colour = colour * (1 + random.normal(0, 0.06, (n, 1)))
    odd = random.random(n) < 0.05
    colour[odd] = colour[odd] * 0.68 + 0.32 * rgb("#5aa6b0 #f09070")[random.integers(0, 2, odd.sum())]
    hot = glow.max(1) > 0.2
    colour[hot] = colour[hot] * 0.3 + glow[hot] * 0.7
    if tilt:
        normal = unit(normal + random.normal(0, tilt, (n, 3)))
    return dict(
        d=d,
        along=along,
        long=(long / planet.RADIUS * random.uniform(0.65, 1.35, n)).astype(F),
        wide=(wide / planet.RADIUS * random.uniform(0.65, 1.35, n)).astype(F),
        values=np.hstack([np.clip(colour, 0, 1), normal * 0.5 + 0.5, glow]),
        paint=np.full(n, paint_),
        brush=random.integers(0, BRISTLES, n),
        bend=random.normal(0, 0.3, n),
        streaks=0.28,
    )


def lines(layer, here, colour, glow):
    """Only the strokes that are `here`, as thin lines in this colour."""
    layer = {key: value if key == "streaks" else value[here] for key, value in layer.items()}
    layer["values"][:, COLOUR] = colour
    layer["values"][:, GLOW] = glow
    layer["brush"][:] = LINE
    return layer


def atlas(planet):
    """The six faces, three by two."""
    random, tile = np.random.default_rng(7), planet.TILE
    layers = [
        strokes(planet, random, 1.7, 0.55, 3.2, paint_=0.92, spread=0.45, tilt=0.14),
        strokes(planet, random, 0.75, 0.20, 2.3, paint_=0.80, spread=0.40, tilt=0.12),
        strokes(planet, random, 0.34, 0.08, 0.55, paint_=0.70, spread=0.50, tilt=0.10),
        planet.cracks(random),
    ]
    ROUGH = 384
    out = np.zeros((2 * tile, 3 * tile, 9), F)
    for face in range(6):
        steps = ((np.arange(ROUGH) + 0.5) / ROUGH * 2 - 1) * (tile / (tile - 2 * GUTTER))
        d = face_directions(face, steps, True).reshape(-1, 3)
        _, normal, steep, hollow = look(planet, d)
        colour, glow = planet.paint(d, steep, hollow)
        under = np.hstack([colour, normal * 0.5 + 0.5, glow]).reshape(ROUGH, ROUGH, 9).astype(F)
        canvas = np.dstack([cv2.resize(under[..., k], (tile, tile)) for k in (COLOUR, NORMAL, GLOW)]).astype(np.float64)
        for layer in layers:
            lay(canvas, face, True, GUTTER, **layer)
        y, x = face // 3 * tile, face % 3 * tile
        out[y : y + tile, x : x + tile] = canvas
    return out


def close_up(size=1024):
    """A tiling sheet of strokes that the game lays over the ground close by. Middle grey leaves the paint as it is."""
    random = np.random.default_rng(5)
    canvas = np.full((size, size, 3), 0.5)
    kinds = (
        (1400, 80, 22, 0.70, 0.07, 0.025, None),
        (3200, 42, 9, 0.75, 0.11, 0.035, None),
        (2600, 9, 8, 0.80, 0.17, 0.030, DAB),
        (700, 46, 2.5, 0.80, 0.20, 0.020, LINE),
    )
    for n, long, wide, amount, light, warmth, brush in kinds:
        x, y = random.uniform(0, size, n), random.uniform(0, size, n)
        a, b = x / size * 2 * np.pi, y / size * 2 * np.pi
        flow = 1.2 * noise(np.stack([np.cos(a), np.sin(a), np.cos(b) + 2 * np.sin(b)], 1).astype(F), 1.1, 4)
        colour = 0.5 + random.normal(0, light, (n, 1)) + random.normal(0, warmth, (n, 1)) * vec(1, 0.1, -1)
        columns = [x, y, flow + random.normal(0, 0.5, n), long * random.uniform(0.6, 1.4, n)]
        columns += [wide * random.uniform(0.6, 1.4, n), np.full(n, amount), np.full(n, 0.35), random.normal(0, 0.4, n)]
        one = np.stack([*columns, *np.clip(colour, 0, 1).T], 1)
        shifts = [[dx, dy] + [0] * 9 for dx in (-size, 0, size) for dy in (-size, 0, size)]
        brushes = np.tile(random.integers(0, BRISTLES, n) if brush is None else np.full(n, brush), len(shifts))
        lay_on_canvas(canvas, np.vstack([one + shift for shift in shifts]), brushes, BRUSHES.astype(np.float64))
    return canvas - canvas.mean((0, 1)) + 0.5
