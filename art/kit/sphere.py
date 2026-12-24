"""Painting all around you or all around a planet: strokes on the six faces of a cube, so that they run on over its edges."""

import numpy as np

from .brushes import BRUSHES, lay_on_canvas
from .palette import rgb
from .shapes import F, unit

"""Of each face: where it points, and which way its columns and rows run. In the order of a three.js CubeTexture."""
FACES = [
    tuple(np.array(axis, F) for axis in face)
    for face in (
        ((1, 0, 0), (0, 0, -1), (0, -1, 0)),
        ((-1, 0, 0), (0, 0, 1), (0, -1, 0)),
        ((0, 1, 0), (1, 0, 0), (0, 0, 1)),
        ((0, -1, 0), (1, 0, 0), (0, 0, -1)),
        ((0, 0, 1), (1, 0, 0), (0, -1, 0)),
        ((0, 0, -1), (-1, 0, 0), (0, -1, 0)),
    )
]


def smooth(low, high, value):
    t = np.clip((value - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, amount):
    return a * (1 - amount[..., None]) + b * amount[..., None]


def ramp(colours, tone, soft=False):
    """The colour at a tone from 0 to 1, along any number of colours."""
    colours = rgb(colours)
    x = np.clip(tone, 0, 1) * (len(colours) - 1)
    i = np.minimum(x.astype(int), len(colours) - 2)
    f = (x - i)[:, None]
    if soft:
        f = f * f * (3 - 2 * f)
    return colours[i] * (1 - f) + colours[i + 1] * f


def directions(count, random):
    """Random directions, evenly spread."""
    return unit(random.normal(size=(count, 3))).astype(F)


def face_directions(face, steps, even):
    """The direction of every pixel. `even` makes them all cover about as much ground, for planets."""
    out, right, down = FACES[face]
    a, b = np.meshgrid(steps, steps)
    if even:
        a, b = np.tan(a * np.pi / 4), np.tan(b * np.pi / 4)
    return unit(out + a[..., None] * right + b[..., None] * down).astype(F)


def _place(face, d, even):
    out, right, down = FACES[face]
    ahead = d @ out
    front = ahead > 0.3
    ahead = np.where(front, ahead, 1)
    a, b = (d @ right) / ahead, (d @ down) / ahead
    if even:
        a, b = np.arctan(a) * 4 / np.pi, np.arctan(b) * 4 / np.pi
    return a, b, front


def lay(canvas, face, even, gutter, d, along, long, wide, values, paint, streaks, brush, bend):
    """Lays strokes on one face. They are given around the sphere: a direction `d`, a way to go `along`, and half their
    length and width in radians. A gutter around the face gets paint too, so that no seam shows when it is blurred."""
    size = canvas.shape[0]
    inner = size - 2 * gutter
    a, b, front = _place(face, d, even)
    a2, b2, _ = _place(face, unit(d + along * 0.01), even)
    reach = 1 + 2.2 * gutter / inner + long * 1.8
    k = np.where(front & (np.abs(a) < reach) & (np.abs(b) < reach))[0]
    if not len(k):
        return
    pixels = np.hypot(a2[k] - a[k], b2[k] - b[k]) / 0.01 * inner / 2  # in a radian
    s = np.zeros((len(k), 8 + values.shape[1]))
    s[:, 0], s[:, 1] = (gutter + (x[k] + 1) / 2 * inner - 0.5 for x in (a, b))
    s[:, 2] = np.arctan2(b2[k] - b[k], a2[k] - a[k])
    s[:, 3], s[:, 4] = np.maximum(long[k] * pixels, 1.2), np.maximum(wide[k] * pixels, 0.7)
    s[:, 5], s[:, 6], s[:, 7], s[:, 8:] = paint[k], streaks, bend[k], values[k]
    lay_on_canvas(canvas, s, brush[k], BRUSHES.astype(np.float64))
