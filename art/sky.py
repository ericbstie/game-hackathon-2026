"""Paints the universe around the game into assets/sky/:   mise run art-sky
What has to be in it, and what never may be: adr/001-universe-background."""

import sys
from pathlib import Path

import cv2
import numpy as np

from kit.brushes import BRISTLES, DAB, LINE, SOFT
from kit.palette import rgb
from kit.shapes import F, layered_noise, noise, unit, vec
from kit.sphere import directions, face_directions, lay, mix, ramp, smooth

OUT = Path(__file__).parent.parent / "assets" / "sky"
SIZE = int(sys.argv[1]) if len(sys.argv) > 1 else 1536
PIXEL = 1.57 / 1536  # in radians, in the middle of a face at full size: sizes below are in these

random = np.random.default_rng(12)
NIGHT, PLUM, PURPLE, MAUVE, ROSE, PEACH, DEEP_TEAL, TEAL, CRIMSON = rgb(
    "#1b1638 #332453 #5c3d6e #94597a #cf8578 #f0b58c #2c5f78 #58a0a0 #b8486a"
)
AXIS = unit(np.array((0.25, 1.0, -0.45)))  # the bright band runs around it
EAST = unit(np.cross(AXIS, (0, 0, 1)))
NORTH = np.cross(AXIS, EAST)


# ---------- the clouds ----------
def clouds(d):
    """The colour in each direction, and how bright the band is there."""
    d = d.astype(F)
    height = d @ AXIS.astype(F) + 0.14 * layered_noise(d, 2.2, 3)  # above the band
    around = np.arctan2(d @ NORTH.astype(F), d @ EAST.astype(F))
    colour = np.broadcast_to(NIGHT, (len(d), 3)).copy()
    colour = mix(colour, PLUM, 1 - smooth(0.45, 0.95, np.abs(height)))
    colour = mix(colour, PURPLE, 1 - smooth(0.14, 0.62, np.abs(height)))
    band = np.exp(-((height / 0.30) ** 2)) * (0.55 + 0.45 * np.cos(around - 0.6))
    colour = mix(colour, MAUVE, np.clip(band * 1.15, 0, 1) * 0.85)
    colour = mix(colour, ROSE, np.clip((band - 0.42) * 1.3 * (1 + 0.7 * layered_noise(d, 5, 8)), 0, 1))
    colour = mix(colour, PEACH, np.clip((band - 0.80) * 2.2 * np.maximum(1 + 2 * layered_noise(d, 7, 18), 0), 0, 0.8))
    # cold patches on one side of it, a little crimson on the other, and a dark lane of dust through it
    cold = height - 0.30 + 0.16 * layered_noise(d, 2.6, 21)
    colour = mix(colour, DEEP_TEAL, np.exp(-((cold / 0.13) ** 2)) * 0.66 * smooth(-0.4, 0.3, layered_noise(d, 4, 30)))
    colour = mix(
        colour, TEAL, np.exp(-(((cold + 0.02) / 0.045) ** 2)) * 0.42 * smooth(-0.1, 0.5, layered_noise(d, 6, 34))
    )
    warm = height + 0.22 + 0.18 * layered_noise(d, 3, 41)
    colour = mix(colour, CRIMSON, np.exp(-((warm / 0.09) ** 2)) * 0.40 * smooth(-0.2, 0.4, layered_noise(d, 5, 44)))
    dust = smooth(0.02, 0.4, layered_noise(d, 3.2, 61)) * np.exp(-(((height + 0.03) / 0.09) ** 2)) * 0.55
    return mix(colour, NIGHT, dust).astype(F), band


def flow(d):
    """The way the brush goes: around the band, in slow swirls."""
    d = d.astype(F)
    along = unit(np.cross(d, AXIS.astype(F)))
    turn = 2.6 * layered_noise(d, 2.0, 51) + 0.3
    return (along * np.cos(turn)[:, None] + np.cross(d, along) * np.sin(turn)[:, None]).astype(F)


def strokes(d, along, long, wide, colour, paint, brush=None, bend=0.35, streaks=0.3, vary=0.4):
    """Strokes in directions `d`. `long` and `wide` are half sizes, in pixels at full size."""
    n = len(d)

    def size(value):
        return (np.broadcast_to(value, n) * PIXEL * random.uniform(1 - vary, 1 + vary, n)).astype(F)

    return dict(
        d=d.astype(F),
        along=along.astype(F),
        long=size(long),
        wide=size(wide),
        values=np.clip(np.broadcast_to(colour, (n, 3)), 0, 1),
        paint=np.broadcast_to(paint, n).astype(float),
        brush=random.integers(0, BRISTLES, n) if brush is None else np.full(n, brush),
        bend=random.normal(0, bend, n) if bend else np.zeros(n),
        streaks=streaks,
    )


def cloud_strokes(long, wide, cover, paint, warmth=0.04, light=0.05, spread=0.35, odd=0.04):
    n = int(cover * 4 * np.pi / (4 * long * wide * PIXEL**2))
    d = directions(n, random)
    colour, along = clouds(d)[0], flow(d)
    turn = random.normal(0, spread, n)[:, None]
    along = along * np.cos(turn) + np.cross(d, along) * np.sin(turn)
    colour = colour + random.normal(0, warmth, (n, 1)) * vec(0.9, 0.1, -1.0) * 0.6
    colour *= 1 + random.normal(0, light, (n, 1))
    other = random.random(n) < odd  # now and then one in an odd colour
    colour[other] = colour[other] * 0.72 + 0.28 * rgb("#5aa6b0 #e88a7a")[random.integers(0, 2, other.sum())] * 0.85
    return strokes(d, along, long, wide, colour, paint)


# ---------- galaxies ----------
"""From the heart out to the edge."""
WARM = "#fff4dc #ffd9a4 #f0a887 #c96f7e #8a4f80 #4a3568"
COOL = "#fff0d8 #f6c79c #c98a92 #7a78a4 #4f9aa4 #2c5f78"
PINK = "#fff0dc #ffc49a #ee8c84 #c2557a #7f3f7c #3f2c62"


class Galaxy:
    """A spiral, seen in direction `at` and `size` radians from its heart to its edge. `flat` is 1 when you see it from
    above and less when it leans away. `turn`: how open its arms are. `bar`: the angle of a bar through its heart."""

    def __init__(self, at, size, flat=1.0, roll=0.0, arms=2, turn=0.36, colours=WARM, hand=1, bar=None, seed=0):
        self.at = unit(np.array(at, float))
        x = unit(np.cross((0, 1, 0), self.at))
        y = np.cross(self.at, x)
        self.x, self.y = x * np.cos(roll) + y * np.sin(roll), y * np.cos(roll) - x * np.sin(roll)
        self.size, self.flat, self.arms, self.turn, self.colours = size, flat, arms, turn, colours
        self.hand, self.bar, self.seed = hand, bar, seed
        self.pixels = size / PIXEL
        self.brush = np.clip(self.pixels / 250, 0.16, 1.15)  # small ones get smaller strokes

    def point(self, out, angle):
        """A place on its disc, as a direction in the sky."""
        across, up = out * np.cos(angle), out * np.sin(angle) * self.flat
        return unit(self.at + self.size * (across[:, None] * self.x + up[:, None] * self.y))

    def along(self, out, angle):
        """The way its arms run there."""
        return unit(self.point(out * (1 + 0.02 * self.turn), angle - self.hand * 0.02) - self.point(out, angle))

    def disc(self, count, crowd=0.5):
        return random.random(count) ** crowd, random.uniform(0, 2 * np.pi, count)

    def arm(self, out, angle):
        """1 in the middle of an arm, 0 between two."""
        p = np.stack([out * np.cos(angle), out * np.sin(angle), 0 * out], 1).astype(F)
        spiral = angle + self.hand * np.log(out + 0.06) / self.turn + 0.55 * noise(p, 3.2, 100 + self.seed)
        return 0.5 + 0.5 * np.cos(self.arms * spiral)

    def look(self, out, angle):
        """Its colour there, and how much of it there is."""
        p = np.stack([out * np.cos(angle), out * np.sin(angle), 0 * out + self.seed], 1).astype(F)
        grain = layered_noise(p, 4.5, 140 + self.seed)
        heart, arms = np.exp(-((out / 0.17) ** 2)), smooth(0.10, 0.30, out)
        if self.bar is not None:
            along, across = out * np.cos(angle - self.bar), out * np.sin(angle - self.bar)
            heart = np.maximum(heart, np.exp(-((along / 0.34) ** 4) - (across / 0.085) ** 2) * 0.9)
        lit = self.arm(out, angle) ** 1.5 * arms + (1 - arms) * 0.9
        colour = ramp(self.colours, 0.04 + 0.80 * out - 0.26 * heart + 0.22 * (1 - lit) + 0.12 * grain)
        beside = self.arm(out, angle + self.hand * 0.8 / self.arms)  # a dark lane beside every arm
        lane = smooth(0.60, 0.95, beside) * arms * (1 - smooth(0.5, 1.0, out))
        colour = mix(colour, rgb("#1f1638")[0], lane * 0.4)
        body = (0.10 + 0.90 * lit) * (1 - smooth(0.55, 1.02, out + 0.14 * grain))
        return colour, np.clip(np.maximum(body, heart), 0, 1)

    def glow(self, sizes, flat, shift=0.0):
        d = unit(self.at + self.size * shift * self.y)[None]
        return [
            strokes(d, self.x[None], self.pixels * size, self.pixels * size * flat, rgb(colour), paint, SOFT, 0, 0, 0)
            for size, paint, colour in sizes
        ]

    def young_stars(self):
        """Strung along the arms."""
        out, angle = self.disc(int(1100 * self.brush**2 * self.flat**0.5) + 12, 0.62)
        here = (random.random(len(out)) < self.arm(out, angle) ** 3) & (out > 0.16)
        d = self.point(out[here], angle[here])
        n = len(d)
        size = np.exp(random.normal(-0.1, 0.45, n)) * (0.55 + 0.75 * self.brush)
        colour = rgb("#fff6e2 #ffe2c2 #cfeef0 #ff9fa6")[random.choice(4, n, p=(0.4, 0.25, 0.22, 0.13))]
        along = np.broadcast_to(self.x, d.shape)
        return [
            strokes(d, along, 3.4 * size, 3.4 * size, colour, 0.24, SOFT, 0, 0, 0),
            strokes(d, along, 1.15 * size, 1.05 * size, colour, 0.92, DAB, 0, 0, 0),
        ]

    def layers(self):
        # a soft glow under it, so that it sits in the clouds instead of on top of them
        out, angle = self.disc(int(60 * (0.4 + self.brush)))
        under = 0.10 * (1 - out) ** 0.6
        wide = self.pixels * 0.42
        layers = [
            strokes(self.point(out * 0.9, angle), self.along(out, angle), wide, wide * max(self.flat, 0.3),
                    ramp(self.colours, 0.35 + 0.6 * out), under, SOFT, 0, 0)
        ]  # fmt: skip
        for long, wide, cover in ((34, 8.5, 2.2), (19, 4.4, 2.6), (9, 2.1, 1.5)):
            long, wide = max(long * self.brush, 2.4), max(wide * self.brush, 1.0)
            n = int(cover * np.pi * self.pixels**2 * self.flat / (long * wide * 2))
            out, angle = self.disc(n)
            colour, body = self.look(out, angle)
            colour = colour * (1 + random.normal(0, 0.06, (n, 1))) + random.normal(0, 0.035, (n, 1)) * vec(0.9, 0.1, -1)
            along, paint = self.along(out, angle), 0.85 * np.clip(body * 1.25 - 0.10, 0, 1)
            shorter = 1 - (1 - self.flat) * 0.55 * (1 - np.abs(along @ self.x))  # where the disc turns away
            inwards = np.argsort(-out + 0.15 * random.random(n))
            k = inwards[paint[inwards] > 0.05]
            d = self.point(out, angle)
            layers.append(strokes(d[k], along[k], (long * shorter)[k], wide, colour[k], paint[k], None, 0.22))
        heart = ((0.36, 0.30, "#ffb987"), (0.21, 0.55, "#ffdcae"), (0.10, 0.9, "#fff6e4"))
        return layers + self.young_stars() + self.glow(heart, max(self.flat, 0.42))


class EdgeOn(Galaxy):
    """One seen from the side: a long lens of light with a dark lane across it."""

    def layers(self):
        layers = self.glow(((1.05, 0.30, "#8a4f80"),), self.flat * 2 / 1.05)
        for long, wide, cover in ((44, 7, 3.2), (24, 3.6, 3.4), (12, 1.8, 1.6)):
            long, wide = long * self.brush, max(wide * self.brush, 1.0)
            n = int(cover * self.pixels**2 * self.flat * 2 / (long * wide))
            x, level = random.uniform(-1, 1, n), random.normal(0, 0.42, n)
            thick = self.flat * (0.63 * np.exp(-((x / 0.20) ** 2)) + 0.45 * (1 - np.abs(x) ** 1.6))
            y, off = level * thick, np.abs(level)
            colour = ramp(self.colours, 0.02 + 0.62 * np.abs(x) ** 1.1 + 0.30 * off + 0.08 * random.normal(size=n))
            lane = np.exp(-(((level + 0.10 - 0.10 * np.abs(x)) / 0.13) ** 2)) * (1 - smooth(0.75, 1.02, np.abs(x)))
            colour = mix(colour, rgb("#2a1836")[0], lane * 0.86)
            lean = random.normal(0, 0.06, n) - 0.35 * np.sign(y) * np.sign(x) * self.flat * off
            along = unit(self.x + self.y * lean[:, None])
            paint = 0.85 * (1 - smooth(0.5, 1.35, off)) * (1 - smooth(0.72, 1.0, np.abs(x)))
            d = unit(self.at + self.size * (x[:, None] * self.x + y[:, None] * self.y))
            k = np.argsort(-off + 0.3 * random.random(n))
            layers.append(strokes(d[k], along[k], long, wide, colour[k], paint[k], None, 0.12))
        return layers + self.glow(((0.30, 0.35, "#ffb987"), (0.15, 0.6, "#ffe6bd")), 0.55, self.flat * 0.12)


"""The landmarks."""
LARGE = [
    Galaxy((-0.55, 0.50, -0.67), 0.245, 0.80, 0.5, 2, 0.34, WARM, 1, seed=1),
    Galaxy((0.74, 0.52, -0.43), 0.215, 0.40, -0.55, 2, 0.30, COOL, -1, seed=2),
    EdgeOn((0.10, 0.60, 0.79), 0.200, 0.135, 0.42, colours=PINK, seed=3),
    Galaxy((-0.80, -0.24, 0.55), 0.150, 0.88, 1.1, 3, 0.42, COOL, 1, seed=4),
    Galaxy((0.42, -0.74, 0.52), 0.190, 0.62, -0.9, 2, 0.40, PINK, -1, bar=0.6, seed=5),
    Galaxy((-0.30, -0.82, -0.48), 0.165, 0.46, 0.25, 2, 0.33, WARM, 1, seed=6),
    Galaxy((0.25, 0.95, -0.18), 0.130, 0.92, 0, 4, 0.46, PINK, -1, seed=7),
    Galaxy((0.93, -0.33, -0.15), 0.120, 0.55, 0.9, 2, 0.36, COOL, 1, bar=2.2, seed=8),
    EdgeOn((-0.92, 0.38, 0.10), 0.110, 0.13, -0.7, colours=WARM, seed=9),
    Galaxy((0.12, -0.18, -0.97), 0.105, 0.70, 0.3, 2, 0.38, PINK, 1, seed=10),
]
beside = LARGE[0].point(np.array([1.12]), np.array([0.95]))[0]
LARGE.append(Galaxy(beside, 0.052, 0.75, 1.2, 2, 0.4, COOL, -1, seed=11))


def clear_of_large(d, room):
    far = np.arccos(np.clip(d @ np.array([one.at for one in LARGE]).T, -1, 1))
    return (far > np.array([one.size for one in LARGE]) * room).all(1)


def small_galaxies(count=34):
    out = []
    for d in directions(400, random):
        if len(out) == count:
            break
        if not clear_of_large(d[None], 1.6)[0] or any(np.arccos(np.clip(d @ one.at, -1, 1)) < 0.26 for one in out):
            continue
        side = random.random() < 0.22
        size = max(float(np.exp(random.normal(-3.5, 0.38))), 0.045 if side else 0.018)
        flat = 0.16 if side else float(random.uniform(0.35, 0.95))
        roll, arms, turn = (
            float(random.uniform(-1.6, 1.6)),
            int(random.choice((2, 2, 3))),
            float(random.uniform(0.3, 0.46)),
        )
        colours, hand = (WARM, COOL, PINK)[random.integers(0, 3)], int(random.choice((-1, 1)))
        out.append((EdgeOn if side else Galaxy)(d, size, flat, roll, arms, turn, colours, hand, seed=20 + len(out)))
    return out


# ---------- stars ----------
def stars():
    layers = []

    def shine(d, size, glow, paint):
        n = len(d)
        colour = rgb("#fff2d8 #ffe0c0 #cfeef0 #f6c8d0")[random.integers(0, 4, n)]
        along = unit(np.cross(d, directions(n, random)))
        layers.append(strokes(d, along, size * glow, size * glow, colour, 0.28 * paint, SOFT, 0, 0, 0))
        layers.append(strokes(d, along, size * 1.05, size * 0.95, colour, 0.95 * paint, DAB, 0, 0, 0))
        return colour

    # faint ones thicken towards the band
    d = directions(9000, random)
    near = np.exp(-((d @ AXIS.astype(F) / 0.35) ** 2))
    d = d[(random.random(9000) < 0.25 + 0.75 * near) & clear_of_large(d, 0.9)]
    shine(d, np.exp(random.normal(-0.35, 0.25, len(d))), 2.2, 0.62)
    # brighter ones stand out where it is dark, some of them in clusters
    d = directions(6200, random)
    d = d[(random.random(6200) < 1.05 - 0.7 * clouds(d)[1]) & clear_of_large(d, 0.8)]
    for middle in directions(16, random):
        if clear_of_large(middle[None], 1.3)[0]:
            n = random.integers(14, 46)
            wide = random.uniform(0.012, 0.035)
            d = np.vstack([d, unit(middle + random.normal(0, wide, (n, 3)) * random.random((n, 1)) ** 0.5)])
    size = np.exp(random.normal(0.25, 0.5, len(d)))
    colour = shine(d, size, 3.2, 1.0)
    # the biggest get a cross, well apart from each other
    k = []
    for i in np.argsort(-size):
        if len(k) == 44:
            break
        if not k or (d[k] @ d[i]).max() < np.cos(0.24):
            k.append(i)
    up = unit(np.cross(d[k], (0, 1, 0)))
    layers.append(strokes(d[k], up, size[k] * 9, size[k] * 9, colour[k], 0.16, SOFT, 0, 0, 0))
    for along, longer in ((up, 1.0), (np.cross(d[k], up), 1.25)):
        layers.append(strokes(d[k], along, size[k] * 7 * longer, 1.3, colour[k], 0.9, LINE, 0, 0, 0))
    return layers


if __name__ == "__main__":
    layers = [
        cloud_strokes(74, 22, 3.2, 0.9, odd=0.015),
        cloud_strokes(40, 11, 2.6, 0.8, warmth=0.045),
        cloud_strokes(19, 4.8, 1.0, 0.65, warmth=0.035),
    ]
    for galaxy in small_galaxies() + LARGE[::-1]:
        layers += galaxy.layers()
    layers += stars()
    ROUGH = 384
    for face in range(6):
        steps = (np.arange(ROUGH) + 0.5) / ROUGH * 2 - 1
        under = clouds(face_directions(face, steps, False).reshape(-1, 3))[0].reshape(ROUGH, ROUGH, 3)
        canvas = cv2.resize(under, (SIZE, SIZE)).astype(np.float64)
        for layer in layers:
            lay(canvas, face, False, 0, **layer)
        picture = (np.clip(canvas, 0, 1) * 255)[..., ::-1].astype(np.uint8)
        cv2.imwrite(str(OUT / f"{face}.jpg"), picture, [cv2.IMWRITE_JPEG_QUALITY, 88])
        print(f"side {face + 1} of 6", flush=True)
