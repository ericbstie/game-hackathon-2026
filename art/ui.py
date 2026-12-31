"""Paints what the interface is made of into assets/ui/, with the same brushes as everything else:   mise run art-ui
What has a colour of its own in the game (a resource, an answer) is painted in greys here, and gets its colour in the
CSS. Everything is twice as large as on the screen."""

from pathlib import Path

import cv2
import numpy as np

from kit.brushes import BRISTLES, LINE, lay_on_canvas, make_brushes
from kit.palette import RAMPS, rgb
from kit.shapes import F

OUT = Path(__file__).parent.parent / "assets" / "ui"
BRUSHES = make_brushes(14, 512, 128, 5)
random = np.random.default_rng(4)
NIGHT = rgb("#1d1430")[0]
PLUMS = rgb("#171026 #211738 #281c42 #30214c #1a1a3a")
INK = rgb("#140d22")[0]
TEAL, CORAL = rgb("#2c5f78 #7d3f5c")
BRASS = RAMPS["brass"]
GLINT = rgb("#4f8f92")[0]
SUN = np.array((-0.52, -0.66, 0.54))  # where the light comes from: the left, above and in front


class Canvas:
    """A picture that starts out empty: its colours, and how much paint there is."""

    def __init__(self, wide, high, colour=NIGHT):
        self.colour = np.broadcast_to(colour, (high, wide, 3)).astype(F).copy()
        self.paint = np.zeros((high, wide, 1), F)

    def lay(self, x, y, angle, long, wide, colour, paint=1.0, streaks=0.3, bend=0.1, brush=None, on_paint=False):
        """Strokes, of which any value can be one for all. `long` and `wide` are half sizes. `on_paint`: only where there
        is paint already."""
        n = max(np.size(v) for v in (x, y, angle, long, wide))
        columns = [np.broadcast_to(v, n) for v in (x, y, angle, long, wide, paint, streaks)]
        columns.append(random.normal(0, 1, n) * bend)
        colour = np.broadcast_to(colour, (n, 3))
        brush = random.integers(0, BRISTLES, n) if brush is None else np.full(n, brush)
        strokes = np.column_stack([*columns, colour]).astype(np.float64)
        lay_on_canvas(self.colour, strokes, brush, BRUSHES)
        if on_paint:
            return
        strokes = np.column_stack([*columns, np.ones(n)]).astype(np.float64)
        strokes[:, 6] = 0
        lay_on_canvas(self.paint, strokes, brush, BRUSHES)

    def save(self, name, quality=88):
        picture = np.concatenate([self.colour[..., ::-1], self.paint], -1)
        cv2.imwrite(
            str(OUT / f"{name}.webp"),
            (picture.clip(0, 1) * 255 + 0.5).astype(np.uint8),
            [cv2.IMWRITE_WEBP_QUALITY, quality],
        )


def pick(colours, n):
    return colours[random.integers(0, len(colours), n)]


def along(points, step):
    """Places at every `step` along a line through points, and which way it goes there."""
    points = np.asarray(points, float)
    far = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(points, axis=0).T))])
    at = np.arange(step / 2, far[-1], step)
    x, y = (np.interp(at, far, points[:, i]) for i in (0, 1))
    ahead = [np.interp(at + 2, far, points[:, i]) - np.interp(at - 2, far, points[:, i]) for i in (0, 1)]
    return x, y, np.arctan2(ahead[1], ahead[0])


def rounded(left, top, right, bottom, r, wobble=0):
    """The outline of a rectangle with round corners, clockwise from the middle of the top. `r`: at the top and at the
    bottom."""
    r1, r2 = np.broadcast_to(r, 2)
    points = [((left + right) / 2, top)]
    for x, y, radius, start in (
        (right - r1, top + r1, r1, -90),
        (right - r2, bottom - r2, r2, 0),
        (left + r2, bottom - r2, r2, 90),
        (left + r1, top + r1, r1, 180),
    ):
        for a in np.radians(np.linspace(start, start + 90, 12)):
            points.append((x + np.cos(a) * radius, y + np.sin(a) * radius))
    points.append(points[0])
    points = np.array(points)
    x, y, _ = along(points, 8)
    wave = np.convolve(np.tile(random.normal(0, 1, len(x)), 3), np.hanning(25) / 12, "same")[len(x) : 2 * len(x)]
    line = np.column_stack([x + wave * wobble, y + np.roll(wave, 7) * wobble])
    return np.vstack([line, line[:1]])


def slow(n, over):
    """Noise that changes slowly along a line, from about -1 to 1."""
    wave = np.convolve(np.tile(random.normal(0, 1, n), 3), np.hanning(over), "same")[n : 2 * n]
    return wave / (np.abs(wave).max() + 1e-6)


def brass(canvas, line, wide):
    """A brass band the way the machines have it: mostly brown, light from the top left in a few flat patches that lie
    close together, and one clean line of ink on both sides."""
    x, y, a = along(line, wide / 4)
    n = len(x)
    everywhere = np.arange(n)
    # strokes are shorter where the line turns
    turn = np.abs(np.angle(np.exp(1j * (np.roll(a, -4) - np.roll(a, 4)))))
    room = np.where(turn > 0.12, 0.5, 1)
    patches = slow(n, 40)

    def at(i, across):
        """`across` is -1 on the inside of the band and 1 on the outside."""
        return x[i] + np.sin(a[i]) * across * wide, y[i] - np.cos(a[i]) * across * wide

    def light(i, across):
        normal = np.column_stack([np.sin(a[i]) * across, -np.cos(a[i]) * across, np.sqrt(np.maximum(0, 1 - across**2))])
        return normal @ SUN

    def dabs(each, half, long, where, colour, streaks=0.35, lean=0.12, brush=None):
        """`where` decides from the light there whether there is a dab."""
        i = random.integers(0, n, int(n * each))
        across = random.uniform(1.2 * half - 1.02, 1.02 - 1.2 * half, len(i))
        keep = where(light(i, across) + random.normal(0, 0.09, len(i)), patches[i])
        i, across = i[keep], across[keep]
        if not len(i):
            return
        long = long * wide * room[i] * random.uniform(0.6, 1.4, len(i))
        half = half * wide * random.uniform(0.8, 1.2, len(i))
        turned = a[i] + random.normal(0, lean, len(i))
        canvas.lay(*at(i, across), turned, long, half, colour, 1, streaks, 0.12, brush)

    canvas.lay(x, y, a, wide * 0.9 * room, wide * (1.2 + 0.1 * slow(n, 60)), INK, 1, 0, 0, LINE)
    canvas.lay(x, y, a, wide * 0.8 * room, wide * 0.98, BRASS[1], 1, 0, 0, LINE)
    dabs(3, 0.32, 1.8, lambda lit, patch: lit + 0.4 * patch < 0.52, BRASS[0] * 0.3 + BRASS[1] * 0.7)
    dabs(3.2, 0.24, 1.8, lambda lit, patch: lit + 0.4 * patch > 0.58, BRASS[2] * 0.7 + BRASS[1] * 0.3)
    dabs(1.1, 0.17, 1.6, lambda lit, patch: lit + 0.4 * patch > 0.74, BRASS[2] * 1.06)
    dabs(1.8, 0.22, 1.5, lambda lit, patch: lit + 0.2 * patch < 0.14, BRASS[0])
    dabs(1.3, 0.19, 1.7, lambda lit, patch: lit + 0.42 * patch > 0.98, BRASS[3], 0.2)
    dabs(1.2, 0.13, 1.3, lambda lit, patch: lit + 0.5 * patch > 1.2, BRASS[4], 0, 0.04, LINE)
    for side in (-1, 1):
        # a little sky in the shade, thinner towards its ends
        sky = slow(n, 110) - 0.2
        shaded = np.flatnonzero((light(everywhere, np.full(n, side * 0.8)) < 0.05) & (sky > 0))
        if len(shaded):
            thin = wide * 0.13 * np.sqrt(sky[shaded])
            canvas.lay(*at(shaded, side * 0.8), a[shaded], wide * 0.4 * room[shaded], thin, GLINT, 0.4, 0.4, 0, LINE)
        # the ink again, over what sticks out
        edge = side * (1.08 + 0.03 * slow(n, 50))
        canvas.lay(*at(everywhere, edge), a, wide * 0.6 * room, wide * (0.17 + 0.05 * slow(n, 70)), INK, 1, 0, 0, LINE)
    scratches = np.flatnonzero(random.random(n) < 0.03)
    if len(scratches):
        k = len(scratches)
        turned = a[scratches] + random.normal(0.9, 0.3, k)
        long = wide * random.uniform(0.3, 0.6, k)
        canvas.lay(
            *at(scratches, random.uniform(-0.5, 0.5, k)), turned, long, max(0.8, wide * 0.05), INK, 0.5, 0, 0.3, LINE
        )


def panel():
    """What a menu stands on: a few wide sweeps of plum that run dry at their ends."""
    wide, high = 1760, 1160
    canvas = Canvas(wide, high)
    middle, half = wide / 2, wide / 2 - 130
    y = np.linspace(110, high - 110, 20)
    canvas.lay(middle, y, random.normal(0, 0.006, 20), half, 74, NIGHT, 1, 0.1, 0.05, LINE)
    # along the top and the bottom
    x = np.tile(np.linspace(300, wide - 300, 7), 2) + random.normal(0, 30, 14)
    y = np.repeat((76, high - 76), 7) + random.normal(0, 9, 14)
    canvas.lay(x, y, random.normal(0, 0.03, 14), random.uniform(230, 290, 14), 62, NIGHT, 1, 0.15, 0.1)
    # short, broad strokes in from both sides, none of them quite level
    for side in (-1, 1):
        y = np.repeat(np.linspace(66, high - 66, 11), 2) + random.normal(0, 16, 22)
        long, wide_ = random.uniform(120, 210, 22), random.uniform(34, 62, 22)
        x = middle + side * (wide / 2 - random.uniform(14, 90, 22) - long)
        angle = random.normal(0, 0.075, 22) + (np.pi if side < 0 else 0)
        canvas.lay(x, y, angle, long, wide_, NIGHT, 1, 0.15, 0.2)
        y, long = random.uniform(50, high - 50, 16), random.uniform(60, 120, 16)
        x = middle + side * (wide / 2 - random.uniform(30, 120, 16) - long)
        canvas.lay(
            x,
            y,
            random.normal(0, 0.11, 16) + (np.pi if side < 0 else 0),
            long,
            random.uniform(10, 22, 16),
            PLUMS[2],
            0.9,
            0.2,
            0.3,
        )
    n = 460
    x, y = random.uniform(40, wide - 40, n), random.uniform(20, high - 20, n)
    long, half = random.uniform(60, 250, n), random.uniform(12, 36, n)
    paint = random.uniform(0.25, 0.8, n)
    canvas.lay(x, y, random.normal(0, 0.09, n), long, half, pick(PLUMS, n), paint, 0.35, 0.25, on_paint=True)
    # teal light on the left of everything, coral on the right
    for side, colour in ((0, TEAL), (wide, CORAL)):
        n = 40
        x, y = np.abs(side - random.uniform(50, 200, n)), random.uniform(30, high - 30, n)
        long, half = random.uniform(30, 80, n), random.uniform(6, 15, n)
        canvas.lay(x, y, random.normal(0, 0.15, n), long, half, colour, 0.4, 0.3, 0.3, on_paint=True)
    canvas.save("panel")


def glass():
    """The brass ring around the window of a tank, with light on the glass."""
    wide, high = 900, 580
    canvas = Canvas(wide, high, BRASS[1])
    # flat patches with hard edges that lean the same way, as on the tanks
    shine = np.array((0.86, 0.95, 1.0))
    x, y = (132, 176, 92, wide - 96), (150, 122, 372, 428)
    canvas.lay(x, y, 1.86, (92, 62, 44, 60), (17, 6, 8, 9), shine, (0.26, 0.2, 0.18, 0.16), 0, 0, LINE)
    brass(canvas, rounded(26, 26, wide - 26, high - 26, (44, 84), 2), 16)
    canvas.save("glass")


def pipe():
    """The end of a pipe, into the left of a tank: warm white, with violet in the shade."""
    wide, high = 190, 116
    white, teal = rgb("#7f74b0 #b3a5cf #e6dbe6 #f7efe9 #fffaf2"), rgb("#1c3f52 #2c5f70 #5f9aa0")
    canvas = Canvas(wide, high, white[2])
    top, bottom, middle = 22, high - 22, wide / 2 + 30
    canvas.lay(middle, np.linspace(top, bottom, 12), 0, wide / 2, 6, INK, 1, 0, 0, LINE)
    cv2.rectangle(canvas.colour, (24, top - 3), (wide, bottom + 3), white[2].tolist(), -1)
    for y, colour in zip(np.linspace(top + 3, bottom - 3, 8), white[[3, 4, 3, 2, 2, 1, 0, 0]], strict=True):
        canvas.lay(middle, y, random.normal(0, 0.015), wide / 2, 6, colour, 1, 0.1, 0.05, LINE, on_paint=True)
    n = 22
    y = random.uniform(top + 5, bottom - 5, n)
    shade = ((bottom - y) / (bottom - top) * 4 + random.normal(0, 0.4, n)).clip(0, 4).astype(int)
    long, half = random.uniform(14, 34, n), random.uniform(3, 6, n)
    canvas.lay(
        random.uniform(50, wide, n),
        y,
        random.normal(0, 0.1, n),
        long,
        half,
        white[shade],
        0.85,
        0.15,
        0.2,
        on_paint=True,
    )
    for y, colour in zip(np.linspace(top + 6, bottom - 6, 5), teal[[2, 1, 1, 0, 0]], strict=True):
        canvas.lay(66, y, np.pi / 2, 12, 7, colour, 1, 0.2, 0.1, LINE, on_paint=True)
    canvas.lay(middle, (top - 2, bottom + 2), (0.006, -0.006), wide / 2, 3.5, INK, 1, 0, 0, LINE)
    brass(canvas, np.array([(26, 10), (24, high / 2), (26, high - 10)], float), 13)
    canvas.paint[:6] = canvas.paint[high - 6 :] = 0
    canvas.lay(26, (7, high - 7), (0.05, -0.05), 15, 3, INK, 1, 0, 0, LINE)
    canvas.save("pipe")


def dabs():
    """Single touches of a loaded brush, for whatever can be clicked. Middle grey is the colour itself."""
    grey = np.array((0.5, 0.5, 0.5))
    for i in range(4):
        wide, high = 320, 112
        canvas = Canvas(wide, high, grey)
        for y, half in ((36, 34), (76, 34), (56, 40)):
            canvas.lay(
                wide / 2 + random.normal(0, 3),
                y + random.normal(0, 3),
                random.normal(0, 0.02) + np.pi * (i % 2),
                wide / 2 - random.uniform(2, 12),
                half,
                grey,
                1,
                0.35,
                0.12,
            )
        n = 16
        canvas.lay(
            random.uniform(40, wide - 40, n),
            random.uniform(20, high - 20, n),
            random.normal(0, 0.08, n),
            random.uniform(30, 90, n),
            random.uniform(4, 13, n),
            pick(rgb("#6e6e6e #747474 #969696 #a0a0a0"), n),
            0.6,
            0.3,
            0.3,
            on_paint=True,
        )
        canvas.save(f"dab{i + 1}")

    # behind a line of words: there is paint all the way to both ends
    wide, high = 720, 116
    canvas = Canvas(wide, high, grey)
    canvas.lay(wide / 2, (40, 76), 0, wide / 2 - 36, 34, grey, 1, 0, 0, LINE)
    canvas.lay(
        wide / 2,
        (34, 82, 58, 40, 74),
        (0.006, np.pi, np.pi, 0, -0.006),
        wide / 2 - 4,
        (30, 30, 36, 30, 30),
        grey,
        1,
        0.3,
        0.08,
    )
    canvas.save("swipe")


def patches():
    """The same for what is square: a slot, a key on the keyboard."""
    grey = np.array((0.5, 0.5, 0.5))
    size, middle = 200, 100
    canvas = Canvas(size, size, grey)
    canvas.lay(middle, np.linspace(40, size - 40, 4), 0, 82, 30, grey, 1, 0, 0, LINE)
    for i, y in enumerate(np.linspace(32, size - 32, 6)):
        canvas.lay(middle + random.normal(0, 3), y, np.pi * (i % 2) + random.normal(0, 0.03), 96, 26, grey, 1, 0.3, 0.1)
    n = 26
    canvas.lay(
        random.uniform(30, 170, n),
        random.uniform(20, 180, n),
        random.normal(0, 0.12, n),
        random.uniform(20, 60, n),
        random.uniform(4, 13, n),
        pick(rgb("#6c6c6c #747474 #929292 #9a9a9a"), n),
        0.6,
        0.3,
        0.3,
        on_paint=True,
    )
    canvas.save("patch")

    canvas = Canvas(96, 84, grey)
    canvas.lay(48, (24, 42, 60), (0.03, 0, -0.03), 44, 20, grey, 1, 0, (0.4, 0, -0.4), LINE)
    canvas.lay(48, (20, 42, 64), (0.04, np.pi, -0.03), 46, 17, grey, 1, 0.2, 0.2)
    canvas.lay((40, 56), (26, 60), 0.05, 26, 5, rgb("#a0a0a0 #707070"), 0.6, 0.2, 0.2, on_paint=True)
    canvas.save("key")


def ring(canvas, inner, outer, colours, n, middle):
    """Strokes that go around, like those on a plate."""
    for r in np.linspace(inner + 26, outer - 26, 5):
        a = np.arange(0, 2 * np.pi, 80 / r)
        # a stroke that is this long bends this much
        canvas.lay(middle + np.cos(a) * r, middle + np.sin(a) * r, a + np.pi / 2, 90, 30, colours[0], 1, 0.12, 0)
    r, a = np.sqrt(random.uniform((inner + 8) ** 2, (outer - 8) ** 2, n)), random.uniform(0, 2 * np.pi, n)
    turn = a + np.pi / 2 + random.normal(0, 0.08, n)
    canvas.lay(
        middle + np.cos(a) * r,
        middle + np.sin(a) * r,
        turn,
        random.uniform(24, 90, n) * r / outer,
        random.uniform(6, 18, n),
        pick(colours, n),
        random.uniform(0.3, 0.8, n),
        0.35,
        0.25,
        on_paint=True,
    )


def wheel():
    """The build circle, a second one in cream for the part that is pointed at, and the brass between two parts."""
    size, middle, inner, outer = 880, 440, 180, 400
    turn = np.linspace(0, 2 * np.pi, 400)
    wave = [1 + 0.004 * np.sin(turn * k + p) for k, p in ((5, 0), (7, 2))]
    circle = lambda r, w: np.column_stack([middle + np.cos(turn) * r * w, middle + np.sin(turn) * r * w])
    for name, colours in (
        ("wheel", np.vstack([[NIGHT], PLUMS])),
        ("wheel-on", rgb("#ecd3a6 #f8e6c4 #e2c08c #fff0d2 #d9b27c")),
    ):
        canvas = Canvas(size, size, colours[0])
        cv2.circle(canvas.paint, (middle, middle), outer, 0.95, -1, cv2.LINE_AA)
        ring(canvas, inner - 6, outer, colours, 420, middle)
        if name == "wheel":
            # the middle, where the words are
            y = random.uniform(middle - inner + 20, middle + inner - 20, 40)
            half = np.sqrt((inner - 8) ** 2 - (y - middle) ** 2)
            canvas.lay(
                middle,
                y,
                random.normal(0, 0.03, 40),
                half,
                random.uniform(10, 26, 40),
                pick(PLUMS[:3], 40),
                0.6,
                0.3,
                0.1,
            )
        brass(canvas, circle(outer, wave[0]), 6)
        brass(canvas, circle(inner, wave[1]), 5)
        canvas.save(name, 80)
    canvas = Canvas(40, outer - inner + 20, BRASS[1])
    y = np.linspace(4, outer - inner + 16, 20)
    brass(canvas, np.column_stack([20 + 1.5 * np.sin(y / 40), y]), 4.5)
    canvas.save("spoke")


def seamless(canvas, x, y, *rest, high=0, **more):
    """The same strokes again beyond every edge that has to fit onto the opposite one."""
    wide = canvas.paint.shape[1]
    state = random.bit_generator.state
    for dx in (-wide, 0, wide):
        for dy in (-high, 0, high) if high else (0,):
            random.bit_generator.state = state
            canvas.lay(x + dx, y + dy, *rest, **more)


def liquid():
    """What the layers in a tank look like, and the wave on top of them. Middle grey is the colour itself."""
    wide, high = 900, 520
    grey = (0.5, 0.5, 0.5)
    canvas = Canvas(wide, high, grey)
    canvas.paint[:] = 1
    n = 420
    x, y = random.uniform(0, wide, n), random.uniform(0, high, n)
    tone = pick(rgb("#5a5a5a #666666 #747474 #868686 #909090 #9e9e9e"), n)
    long, half, paint = random.uniform(50, 170, n), random.uniform(7, 22, n), random.uniform(0.4, 0.9, n)
    seamless(canvas, x, y, random.normal(0, 0.10, n), long, half, tone, paint, 0.35, 0.35, high=high, on_paint=True)
    canvas.save("liquid", 80)

    wide, high = 600, 64
    canvas = Canvas(wide, high, grey)
    x = np.arange(0, wide, 12.0)
    up = 30 + 5 * np.sin(x / wide * 2 * np.pi * 3) + 3 * np.sin(x / wide * 2 * np.pi * 5 + 1)
    slope = np.arctan2(np.roll(up, -1) - np.roll(up, 1), 24)
    seamless(canvas, x, up + 9, slope, 40, 14, rgb("#8a8a8a")[0], 1, 0.2, 0.05, brush=LINE)
    keep = random.random(len(x)) < 0.75
    seamless(
        canvas,
        x[keep],
        up[keep],
        slope[keep],
        random.uniform(24, 44, keep.sum()),
        random.uniform(5, 9, keep.sum()),
        pick(rgb("#b4b4b4 #c4c4c4 #a8a8a8"), keep.sum()),
        1,
        0.3,
        0.1,
    )
    canvas.save("wave")


def pearl():
    """The sheen on obsidian: a few ribbons that swell and run out, with bands of colour beside each other as in rainbow
    obsidian. In between it stays black."""
    wide, high = 900, 520
    canvas = Canvas(wide, high, NIGHT)
    # each band: where it lies across the ribbon, half its width, how far it is ahead of the others, and its colour
    bands = (
        (0.00, 1.00, 0.0, "#2f2158"),
        (-0.10, 0.74, 0.1, "#5f4a96"),
        (0.60, 0.17, 0.5, "#9ee8d8"),
        (-0.30, 0.36, 0.2, "#b9a4ff"),
        (0.12, 0.27, -0.3, "#f2b8d4"),
        (-0.06, 0.08, -0.1, "#fff2e6"),
    )
    for middle, thick, start in ((60, 40, 0.3), (165, 26, 3.4), (275, 34, 2.0), (375, 24, 5.4), (460, 34, 4.2)):
        x = np.arange(0, wide, 7.0)
        turn = x / wide * 2 * np.pi
        line = middle + 20 * np.sin(turn + start) + 9 * np.sin(3 * turn + 2 * start)
        slope = np.arctan2(np.roll(line, -1) - np.roll(line, 1), 14)
        for across, half, ahead, colour in bands:
            # it swells once or twice on its way, and is gone in between
            swell = 0.55 * np.sin(turn - start + ahead) + 0.55 * np.sin(2 * turn + 3 * start + ahead) + 0.1
            there = np.flatnonzero(swell + random.normal(0, 0.05, len(x)) > 0.08 + 0.3 * (1 - half))
            size = thick * np.sqrt(np.maximum(swell[there], 0.05))
            n = len(there)
            seamless(
                canvas,
                x[there],
                line[there] + (across + random.normal(0, 0.06, n)) * size,
                slope[there],
                random.uniform(22, 46, n),
                half * size * np.minimum(1, 0.35 + swell[there]) + 1,
                rgb(colour)[0] * random.uniform(0.92, 1.03, (n, 1)),
                1,
                0.3,
                0.12,
                high=high,
            )
    canvas.save("pearl", 80)


def orbit():
    """One sweep of a dry brush around the planet that you fly to, that doesn't quite close."""
    size, middle, r = 640, 320, 284
    canvas = Canvas(size, size, np.array((0.5, 0.5, 0.5)))
    turns = np.radians(np.linspace(-62, 282, 58))
    # the brush lifts at the end
    press = np.interp(np.linspace(0, 1, len(turns)), (0, 0.05, 0.6, 1), (0.6, 1, 0.8, 0.25))
    out = r + slow(len(turns), 21) * 5
    for wide, paint, streaks in ((13, 1, 0.35), (8, 0.8, 0.2)):
        canvas.lay(
            middle + np.cos(turns) * out,
            middle + np.sin(turns) * out,
            turns + np.pi / 2,
            34,
            wide * press,
            np.array((0.5, 0.5, 0.5)),
            paint,
            streaks,
            0,
            brush=3,
        )
    canvas.save("orbit")


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    for paint in (panel, glass, pipe, dabs, patches, wheel, liquid, pearl, orbit):
        paint()
