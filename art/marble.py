"""Paints the marble that slabs of rock are made of, as two sheets that repeat without a seam:   mise run art-marble
One is for what lies flat: white, with veins and thin flakes. The other is for broken sides: grey sheets on top of each other."""

from pathlib import Path

import cv2
import numpy as np
from scipy.ndimage import gaussian_filter

from kit.brushes import BRISTLES, BRUSHES, LINE, lay_on_canvas
from kit.palette import rgb
from kit.shapes import vec
from kit.sphere import mix, ramp, smooth

OUT = Path(__file__).parent.parent / "assets" / "planets"
SIZE = 2048
"""How many metres a sheet covers, across and down. src/look/slab.ts repeats these."""
TOP, SIDE = (14, 14), (12, 3)

WHITE = "#8d97ad #c3cbd8 #e4eaee #f4f8f8 #ffffff"
GREY = "#3f4763 #69738d #98a3b5 #c3ccd5 #e9eef0"
VEIN, FAINT, INK = rgb("#56607d")[0], rgb("#a9b3c6")[0], rgb("#262b45")[0]


def cloud(random, shape, across, down=None):
    """Smooth noise from about -1 to 1 that repeats, with blobs of so many pixels."""
    noise = gaussian_filter(random.normal(size=shape), (down or across, across), mode="wrap")
    return noise / noise.std() / 2


def stamp(canvas, strokes, brushes):
    """Lays strokes, also those that run on over an edge."""
    tall, wide = canvas.shape[:2]
    strokes = np.vstack([strokes + ([dx, dy] + [0] * 9) for dx in (-wide, 0, wide) for dy in (-tall, 0, tall)])
    near = (np.abs(strokes[:, 0] - wide / 2) < wide / 2 + 200) & (np.abs(strokes[:, 1] - tall / 2) < tall / 2 + 200)
    lay_on_canvas(canvas, strokes[near], np.tile(brushes, 9)[near], BRUSHES.astype(np.float64))


def paint(canvas, random, layers, tone, colours, way):
    """Strokes in the colour that `tone` has where they start, big ones first: how many, how long and wide, how much paint,
    and how far their colour and direction swing."""
    tall, wide_ = canvas.shape[:2]
    for count, long, wide, amount, light, turn in layers:
        x, y = random.uniform(0, wide_, count), random.uniform(0, tall, count)
        at = y.astype(int), x.astype(int)
        colour = ramp(colours, tone[at] + random.normal(0, light, count), soft=True)
        colour = colour + random.normal(0, 0.012, (count, 1)) * vec(1, 0.1, -1)
        columns = [x, y, way[at] + random.normal(0, turn, count), long * random.uniform(0.6, 1.4, count)]
        columns += [wide * random.uniform(0.6, 1.4, count), np.full(count, amount), np.full(count, 0.22)]
        strokes = np.stack([*columns, random.normal(0, 0.3, count), *np.clip(colour, 0, 1).T], 1)
        stamp(canvas, strokes, random.integers(0, BRISTLES, count) if wide > 3 else np.full(count, LINE))


def veins(random, count):
    """Lines that wander down, fork, and get thinner until they are gone: x, y, their way, and how thick, for every step."""
    step, out = 9, []
    roots = [
        (*random.uniform(0, SIZE, 2), 0.0, random.uniform(0.55, 1), random.uniform(130, 300)) for _ in range(count)
    ]
    while roots:
        x, y, lean, thick, steps = roots.pop()
        turn, steps = lean, int(steps)
        for k in range(steps):
            lean += (turn * 0.35 - lean) * 0.03 + random.normal(0, 0.10)
            lean += (random.random() < 0.05) * random.normal(0, 0.45)
            x, y = x + np.sin(lean) * step, y + np.cos(lean) * step
            here = thick * min(1, (steps - k) / 40, (k + 6) / 14) * random.uniform(0.75, 1.25)
            out.append((x % SIZE, y % SIZE, np.pi / 2 - lean, here))
            if random.random() < 0.022 and thick > 0.2 and steps - k > 30:
                fork = lean + random.choice([-1, 1]) * random.uniform(0.35, 0.8)
                roots.append((x, y, fork, thick * random.uniform(0.35, 0.65), (steps - k) * random.uniform(0.3, 0.7)))
    return np.array(out), step


def flagstones(random, count):
    """Large pieces with straight sides that lie against each other: the number of the piece, the one it is closest to, and
    how far that is."""
    grid = np.stack(np.mgrid[:SIZE, :SIZE][::-1], -1).astype(np.float32)
    for wide, far in ((70, 26), (9, 2.2)):
        grid += np.stack([cloud(random, (SIZE, SIZE), wide) for _ in range(2)], -1) * far
    middles = random.uniform(0, SIZE, (count, 2)).astype(np.float32)
    first, second = np.full((SIZE, SIZE), 1e9, np.float32), np.full((SIZE, SIZE), 1e9, np.float32)
    piece, beside = np.zeros((SIZE, SIZE), int), np.zeros((SIZE, SIZE), int)
    for k, middle in enumerate(middles):
        far = np.linalg.norm((grid - middle + SIZE / 2) % SIZE - SIZE / 2, axis=-1)
        nearest, next_ = far < first, far < second
        beside = np.where(nearest, piece, np.where(next_, k, beside))
        second = np.where(nearest, first, np.where(next_, far, second))
        first, piece = np.where(nearest, far, first), np.where(nearest, k, piece)
    return piece, beside, (second - first) / 2


def flat_sheet():
    random, shape = np.random.default_rng(5), (SIZE, SIZE)
    piece, beside, edge = flagstones(random, 15)
    tones = random.normal(0, 0.035, 15)
    tone = 0.58 + 0.10 * cloud(random, shape, 150) + 0.05 * cloud(random, shape, 40) + tones[piece]
    way = np.pi / 2 + 0.5 * cloud(random, shape, 160)
    canvas = ramp(WHITE, tone.ravel(), soft=True).reshape(SIZE, SIZE, 3).astype(np.float64)
    paint(canvas, random, [(2600, 120, 34, 0.75, 0.05, 0.5), (5200, 58, 14, 0.75, 0.06, 0.45)], tone, WHITE, way)
    lines, step = veins(random, 9)
    n, thick = len(lines), lines[:, 3]

    def draw(wide, amount, colour):
        """All veins as one shape, so that no overlap shows."""
        shape = np.zeros_like(canvas)
        columns = [*lines[:, :3].T, np.full(n, step * 0.8), np.maximum(thick * wide, 0.75), np.clip(thick * 2.2, 0, 1)]
        stamp(shape, np.stack([*columns, np.zeros(n), np.zeros(n), *np.ones((3, n))], 1), np.full(n, LINE))
        canvas[:] = mix(canvas, colour, shape[..., 0] * amount)

    draw(16, 0.22, FAINT)
    draw(7, 0.35, FAINT)
    paint(canvas, random, [(6500, 24, 5, 0.6, 0.05, 0.4), (2500, 30, 1.6, 0.35, 0.10, 0.5)], tone, WHITE, way)
    draw(2.9, 0.8, VEIN)
    # where two pieces meet there is a crack here and there, in the shadow of the higher one, which catches the light
    drawn = smooth(0.52, 0.8, 0.5 + 0.55 * cloud(random, shape, 95))
    higher = tones[piece] > tones[beside]
    canvas[:] = mix(canvas, INK, (1 - smooth(0.4 + 1.1 * drawn, 1.6 + 1.8 * drawn, edge)) * drawn * 0.72)
    canvas[:] = mix(canvas, VEIN, np.exp(-edge / 16) * ~higher * drawn * 0.24)
    canvas[:] = mix(canvas, np.ones(3), (1 - smooth(1, 4, np.abs(edge - 5.5))) * higher * drawn * 0.8)
    return canvas


def side_sheet():
    tall = SIZE // 4 * 2
    random, shape, metre = np.random.default_rng(8), (tall, SIZE), tall / SIDE[1]
    rows, columns = np.mgrid[:tall, :SIZE]
    wave = cloud(random, shape, 220, 60) * 7 + cloud(random, shape, 40, 8) * 2.4
    heights = [0]
    while heights[-1] < tall - 0.09 * metre:
        heights.append(min(heights[-1] + random.uniform(0.035, 0.17) * metre, tall))
    if tall - heights[-1] < 0.09 * metre:
        heights[-1] = tall
    else:
        heights.append(tall)
    heights = np.array(heights)
    y = (rows + wave) % tall
    row = np.searchsorted(heights, y, side="right") - 1
    row = np.minimum(row, len(heights) - 2)
    # each sheet is broken into pieces, and each piece has its own tone
    tones, joints = np.zeros(shape), np.full(shape, 99.0)
    for k in range(len(heights) - 1):
        count = random.integers(4, 9)
        breaks = np.sort(random.uniform(0, SIZE, count))
        piece = np.searchsorted(breaks, columns + 0.35 * (y - heights[k])) % count
        light = np.clip(random.normal(0.5, 0.05) + random.normal(0, 0.11, count), 0.2, 0.85) + random.normal(0, 0.09)
        away = np.abs(
            (columns[..., None] + 0.35 * (y - heights[k])[..., None] - breaks + SIZE / 2) % SIZE - SIZE / 2
        ).min(-1)
        here = row == k
        tones[here], joints[here] = light[piece][here], away[here]
    above, below = y - heights[row], heights[row + 1] - y
    thick = heights[row + 1] - heights[row]
    tone = tones + 0.10 * (0.5 - above / thick) + 0.06 * cloud(random, shape, 60, 10)
    canvas = ramp(GREY, tone.ravel(), soft=True).reshape(*shape, 3).astype(np.float64)
    way = 0.04 * cloud(random, shape, 90)
    paint(canvas, random, [(5200, 60, 8, 0.7, 0.05, 0.05), (9000, 30, 3.6, 0.65, 0.07, 0.07)], tone, GREY, way)
    drawn = np.clip(0.62 + 0.8 * cloud(random, shape, 70, 14), 0, 1)
    canvas[:] = mix(
        canvas, rgb("#eef3f4")[0], (1 - smooth(1, 4.5, np.abs(above - 5))) * 0.75 * smooth(0.45, 0.9, drawn)
    )
    canvas[:] = mix(
        canvas,
        INK,
        (1 - smooth(0.6 + drawn, 2 + 1.8 * drawn, np.minimum(below, above * 2))) * smooth(0.2, 0.5, drawn) * 0.85,
    )
    canvas[:] = mix(canvas, INK, (1 - smooth(0.6, 2.2, joints)) * 0.6 * smooth(0.4, 0.7, drawn))
    return canvas


for name, sheet in (("marble", flat_sheet), ("marble_side", side_sheet)):
    picture = (np.clip(sheet(), 0, 1) * 255).astype(np.uint8)[..., ::-1]
    cv2.imwrite(str(OUT / f"{name}.jpg"), picture, [cv2.IMWRITE_JPEG_QUALITY, 84, cv2.IMWRITE_JPEG_PROGRESSIVE, 1])
