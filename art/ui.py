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


def brass(canvas, line, wide):
    """A brass band the way the machines have it: ink on both sides, dark below, light where the sun is."""
    x, y, a = along(line, wide)
    n = len(x)
    # strokes bend with the line, so in a corner they are short
    turn = np.abs(np.angle(np.exp(1j * (np.roll(a, -2) - np.roll(a, 2)))))
    room = np.where(turn > 0.12, 0.45, 1)
    lit = 0.5 + 0.5 * np.cos(a - 0.35)  # the top and the left

    def touch(colour, half, long, off=0.0, chance=1.0, paint=1.0, streaks=0.4, brush=None):
        keep = np.flatnonzero(random.random(n) < chance)
        side = off * wide + random.normal(0, 0.05 * wide, len(keep))
        long = long * wide * room[keep] * random.uniform(0.7, 1.3, len(keep))
        half = half * wide * random.uniform(0.85, 1.15, len(keep))
        at = x[keep] + np.sin(a[keep]) * side, y[keep] - np.cos(a[keep]) * side
        canvas.lay(*at, a[keep] + random.normal(0, 0.02, len(keep)), long, half, colour, paint, streaks, 0.08, brush)

    touch(INK, 1.32, 2.2, streaks=0, brush=LINE)
    touch(BRASS[1], 1.0, 2.6)
    touch(BRASS[2], 0.72, 3.4, 0.16, 0.8)
    touch(BRASS[0], 0.24, 3.0, -0.62, 0.35, 0.8)
    touch(BRASS[3], 0.42, 3.2, 0.30, 0.10 + 0.28 * lit, 0.9)
    touch(BRASS[4], 0.17, 2.4, 0.42, 0.03 + 0.12 * lit, 0.95, 0.1)
    touch(BRASS[1], 0.3, 1.6, -0.1, 0.12, 0.7)


def panel():
    """What a menu stands on: a few wide sweeps of plum that run dry at their ends."""
    wide, high = 1760, 1160
    canvas = Canvas(wide, high)
    middle, half = wide / 2, wide / 2 - 170
    for y in np.linspace(96, high - 96, 10):
        canvas.lay(middle, y, random.normal(0, 0.006), half, 74, NIGHT, 1, 0.1, 0.05, LINE)
    for i, y in enumerate(np.linspace(84, high - 84, 12)):
        for _ in range(2):
            x, long = middle + random.normal(0, 34), wide / 2 - random.uniform(14, 70)
            canvas.lay(
                x,
                y + random.normal(0, 10),
                np.pi * (i % 2) + random.normal(0, 0.012),
                min(long, x - 6, wide - 6 - x),
                78,
                NIGHT,
                1,
                0.12,
                0.08,
            )
    n = 460
    x, y = random.uniform(40, wide - 40, n), random.uniform(20, high - 20, n)
    long, half = random.uniform(60, 250, n), random.uniform(12, 36, n)
    canvas.lay(
        x,
        y,
        random.normal(0, 0.09, n),
        long,
        half,
        pick(PLUMS, n),
        random.uniform(0.25, 0.8, n),
        0.35,
        0.25,
        on_paint=True,
    )
    # teal light on the left of everything, coral on the right
    for side, colour in ((0, TEAL), (wide, CORAL)):
        n = 60
        x, y = np.abs(side - random.uniform(40, 200, n)), random.uniform(30, high - 30, n)
        canvas.lay(
            x,
            y,
            random.normal(0, 0.12, n),
            random.uniform(30, 100, n),
            random.uniform(4, 13, n),
            colour,
            0.45,
            0.4,
            0.3,
            on_paint=True,
        )
    canvas.save("panel")


def glass():
    """The brass ring around the window of a tank, with light on the glass."""
    wide, high = 900, 580
    canvas = Canvas(wide, high, BRASS[1])
    shine = np.array((1, 0.96, 0.88))
    canvas.lay(80, (150, 330, 452), np.pi / 2, (90, 70, 24), 11, shine, 0.55, 0.2, 0.1)
    canvas.lay(108, 130, np.pi / 2, 58, 5, shine, 0.45, 0.2, 0.1)
    canvas.lay(wide - 84, (400, 440), np.pi / 2, (60, 30), 7, shine, 0.3, 0.2, 0.1)
    brass(canvas, rounded(26, 26, wide - 26, high - 26, (44, 84), 2), 16)
    canvas.save("glass")


def pipe():
    """The end of a pipe, into the left of a tank."""
    wide, high = 190, 116
    white, teal = RAMPS["porcelain"], rgb("#1c3f52 #2c5f70 #5f9aa0")
    canvas = Canvas(wide, high, white[2])
    top, bottom = 24, high - 24
    canvas.lay((wide + 20) / 2, high / 2, 0, wide / 2, 42, INK, 1, 0, 0, LINE)
    for y, colour in zip(np.linspace(top, bottom, 9), white[[3, 3, 2, 2, 2, 1, 1, 0, 0]], strict=True):
        canvas.lay((wide + 10) / 2, y, np.pi + random.normal(0, 0.02), wide / 2 - 6, 7, colour, 1, 0.25, 0.1)
    n = 26
    y = random.uniform(top, bottom, n)
    colour = white[np.clip(((y - top) / (bottom - top) * -3.2 + 3.4 + random.normal(0, 0.5, n)).astype(int), 0, 4)]
    canvas.lay(
        random.uniform(50, wide + 20, n),
        y,
        random.normal(0, 0.06, n),
        random.uniform(14, 40, n),
        random.uniform(3, 6, n),
        colour,
        0.8,
        0.3,
        0.2,
        on_paint=True,
    )
    for y, colour in zip(np.linspace(top + 2, bottom - 2, 5), teal[[2, 1, 1, 0, 0]], strict=True):
        canvas.lay(66, y, np.pi / 2, 14, 7, colour, 1, 0.3, 0.1, LINE, on_paint=True)
    brass(canvas, np.array([(26, 10), (24, high / 2), (26, high - 10)], float), 13)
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


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    for paint in (panel, glass, pipe, dabs, patches, wheel, liquid):
        paint()
