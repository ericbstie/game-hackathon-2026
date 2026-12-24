"""Paints Cinder, the volcano planet, into assets/planets/:   mise run art-planet
A planet is a ball with a height and a colour in every direction. The heights, the paint and the places where something
can be built all come from the functions below, so they always agree."""

import base64
import json
import zlib
from pathlib import Path

import cv2
import numpy as np

from kit.brushes import BRISTLES, BRUSHES, DAB, LINE, lay_on_canvas
from kit.palette import rgb
from kit.shapes import F, layered_noise, noise, unit, vec
from kit.sphere import directions, face_directions, lay, mix, ramp, smooth

OUT = Path(__file__).parent.parent / "assets" / "planets"
TILE, GUTTER, GRID = 1024, 8, 128
"""Colour, normal and glow, in one canvas."""
COLOUR, NORMAL, GLOW = slice(0, 3), slice(3, 6), slice(6, 9)

RADIUS = 56
VOLCANO = unit(vec(0.25, 0.92, 0.30))
HIGH, WIDE, CRATER = 15.0, 27.0, 3.6  # of the volcano, in metres
DEPOSITS = [unit(vec(*d)) for d in ((-0.8, 0.5, 0.2), (0.6, 0.1, 0.8), (0.2, -0.9, 0.3))]
"""Where each old crater is, and how wide."""
CRATERS = [
    (unit(vec(*d)), wide)
    for d, wide in (
        ((0.9, 0.1, -0.3), 9),
        ((-0.7, -0.2, 0.6), 11),
        ((0.1, -0.8, -0.6), 13),
        ((-0.6, 0.5, -0.7), 7),
        ((0.3, -0.3, 0.9), 6),
    )
]
"""Of each lava stream: which way it leaves the crater, and how far it runs."""
STREAMS = ((0.4, 40), (2.6, 31), (-1.7, 47))
EAST = unit(np.cross(VOLCANO, (0, 0, 1))).astype(F)
NORTH = np.cross(VOLCANO, EAST)


def metres(d, centre):
    """Along the ground."""
    return np.arccos(np.clip(d @ centre, -1, 1)) * RADIUS


def around_volcano(d):
    return np.arctan2(d @ NORTH, d @ EAST)


# ---------- its shape ----------
def cone(d, p):
    far = metres(d, VOLCANO)
    ridges = (np.abs(np.sin(around_volcano(d) * 9 + 3 * noise(p, 0.12, 4))) - 0.6) * 1.5
    ridges = ridges * smooth(CRATER, CRATER + 5, far) * (1 - smooth(WIDE * 0.6, WIDE, far))
    outside = HIGH * np.clip((WIDE - far) / (WIDE - CRATER), 0, 1) ** 1.7 + ridges
    inside = HIGH + 0.25 * noise(p, 0.5, 8) - 3.2 * (1 - smooth(CRATER * 0.45, CRATER, far))
    return np.where(far < CRATER, inside, outside)


def lava(d, p):
    """1 where a stream runs."""
    far = metres(d, VOLCANO)
    winding = around_volcano(d) + 0.36 * noise(p, 0.14, 17) * smooth(CRATER, 18, far)
    out = 0 * far
    for way, end in STREAMS:
        off = np.abs(np.angle(np.exp(1j * (winding - way)))) * np.sin(np.minimum(far / RADIUS, 1.5)) * RADIUS
        wide = 0.9 + 0.7 * smooth(12, 26, far)
        stream = 1 - smooth(wide * 0.5, wide * 1.5, off)
        out = np.maximum(out, stream * (1 - smooth(end - 8, end, far)) * smooth(CRATER - 1.5, CRATER, far))
    return out


def ground(d):
    p = d * RADIUS
    height = 1.6 * layered_noise(p, 0.055, 1) + 0.6 * np.abs(noise(p, 0.12, 2)) + 0.18 * noise(p, 0.45, 3)
    for centre, wide in CRATERS:
        far = metres(d, centre) / wide
        height += np.where(far < 1, -wide * 0.22 * (1 - far * far), 0) + wide * 0.07 * np.exp(
            -(((far - 1) / 0.28) ** 2)
        )
    near = 1 - smooth(WIDE * 0.7, WIDE * 1.05, metres(d, VOLCANO))
    height = height * (1 - near) + cone(d, p) * near + 0.10 * noise(p, 0.7, 6) * near
    return height - 0.8 * lava(d, p)


def height(d):
    """In metres above the radius. It is level around every deposit, so that a machine can stand there."""
    out = ground(d)
    for centre in DEPOSITS:
        level = 1 - smooth(2.5, 4.75, metres(d, centre))
        out = out * (1 - level) + ground(centre[None])[0] * level
    return out.astype(F)


def look(d):
    """The height, the normal, how steep it is and how hollow."""
    d = d.astype(F)
    up = np.where(np.abs(d[:, 1:2]) < 0.9, vec(0, 1, 0), vec(1, 0, 0))
    a = unit(np.cross(up, d)).astype(F)
    ways = (a, -a, np.cross(d, a), -np.cross(d, a))
    here, step, around = height(d), 0.45 / RADIUS, []
    for way in ways:
        there = unit(d + step * way).astype(F)
        around.append(there * (RADIUS + height(there))[:, None])
    normal = unit(np.cross(around[0] - around[1], around[2] - around[3])).astype(F)
    normal *= np.sign((normal * d).sum(1, keepdims=True))
    wider = sum(height(unit(d + 2.4 / RADIUS * way).astype(F)) for way in ways) / 4
    steep = np.clip(1 - (normal * d).sum(1), 0, 1) * 2.2
    return here, normal, steep.astype(F), np.clip(here - wider, -1.2, 1.2).astype(F)


# ---------- its colours ----------
def paint(d, steep, hollow):
    """The colour, and how much light it gives. One ramp per kind of ground, and noise to move between them."""
    p, far = d * RADIUS, metres(d, VOLCANO)
    tone = 0.46 + 0.30 * layered_noise(p, 0.10, 21) + hollow * 0.20 + 0.12 * noise(p, 0.5, 22)
    colour = ramp("#140e24 #2b1f3e #46344f #6a4c60 #a27a80", tone, soft=True)
    ash = smooth(0.05, 0.35, layered_noise(p, 0.045, 31)) * (1 - smooth(0.25, 0.55, steep))
    colour = mix(colour, ramp("#3a1c30 #6e3438 #a05444 #c87c58 #e8b080", tone + 0.04, soft=True), ash * 0.9)
    rock = smooth(0.35, 0.7, steep) * (1 - smooth(WIDE * 0.8, WIDE, far))
    colour = mix(colour, ramp("#120c20 #241a34 #3a2a44 #5c3e50 #8c6468", tone, soft=True), rock * 0.7)
    scorched = 1 - smooth(CRATER, CRATER + 5, far)
    colour = mix(colour, ramp("#2a1024 #5a1c2c #8c3030 #b85038 #e08858", tone, soft=True), scorched * 0.6)
    lake = 1 - smooth(CRATER * 0.5, CRATER * 0.7, far)
    hot = np.maximum(lava(d, p), lake)
    heat = 0.55 + 0.55 * noise(p, 0.8, 41) + 0.3 * lake * noise(p, 0.35, 42) + 0.25 * (1 - smooth(5, 20, far))
    glow = ramp("#7a1c20 #d8401c #ff8c20 #ffc848 #fff0a8", heat, soft=True)
    crust = smooth(0, 0.3, hot) * (1 - smooth(0.3, 0.7, hot))
    colour = mix(colour, ramp("#1c0c18 #38141c #5a1c1c", tone, soft=True), crust * 0.8)
    hot = smooth(0.35, 0.75, hot)
    return mix(colour, glow, hot), glow * hot[:, None]


def strokes(random, long, wide, cover=0.0, count=0, paint_=0.9, spread=0.45, tilt=0.0):
    """Strokes all over the planet, `long` and `wide` in metres: along the contours, and down the slopes."""
    n = count or int(4 * np.pi * RADIUS**2 * cover / (4 * long * wide))
    d = directions(n, random)
    _, normal, steep, hollow = look(d)
    p = d * RADIUS
    colour, glow = paint(d, steep, hollow)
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
        long=(long / RADIUS * random.uniform(0.65, 1.35, n)).astype(F),
        wide=(wide / RADIUS * random.uniform(0.65, 1.35, n)).astype(F),
        values=np.hstack([np.clip(colour, 0, 1), normal * 0.5 + 0.5, glow]),
        paint=np.full(n, paint_),
        brush=random.integers(0, BRISTLES, n),
        bend=random.normal(0, 0.3, n),
        streaks=0.28,
    )


def cracks(random):
    """Thin lines where the noise passes through zero, some with embers in them."""
    layer = strokes(random, 0.42, 0.035, count=330000, spread=0.12)
    p = layer["d"] * RADIUS
    here = (np.abs(noise(p, 0.16, 51)) < 0.02) & (layered_noise(p, 0.05, 52) > 0.1)
    here &= metres(layer["d"], VOLCANO) > WIDE * 0.8
    layer = {key: value if key == "streaks" else value[here] for key, value in layer.items()}
    embers = noise(p[here], 0.3, 53)[:, None] > 0.25
    layer["values"][:, COLOUR] = np.where(embers, rgb("#ff7a28"), rgb("#140a1c"))
    layer["values"][:, GLOW] = np.where(embers, rgb("#ff7a28"), 0)
    layer["brush"][:] = LINE
    return layer


def atlas():
    """The six faces, three by two."""
    random = np.random.default_rng(7)
    layers = [
        strokes(random, 1.7, 0.55, 3.2, paint_=0.92, spread=0.45, tilt=0.14),
        strokes(random, 0.75, 0.20, 2.3, paint_=0.80, spread=0.40, tilt=0.12),
        strokes(random, 0.34, 0.08, 0.55, paint_=0.70, spread=0.50, tilt=0.10),
        cracks(random),
    ]
    ROUGH = 384
    out = np.zeros((2 * TILE, 3 * TILE, 9), F)
    for face in range(6):
        steps = ((np.arange(ROUGH) + 0.5) / ROUGH * 2 - 1) * (TILE / (TILE - 2 * GUTTER))
        d = face_directions(face, steps, True).reshape(-1, 3)
        _, normal, steep, hollow = look(d)
        colour, glow = paint(d, steep, hollow)
        under = np.hstack([colour, normal * 0.5 + 0.5, glow]).reshape(ROUGH, ROUGH, 9).astype(F)
        canvas = np.dstack([cv2.resize(under[..., k], (TILE, TILE)) for k in (COLOUR, NORMAL, GLOW)]).astype(np.float64)
        for layer in layers:
            lay(canvas, face, True, GUTTER, **layer)
        y, x = face // 3 * TILE, face % 3 * TILE
        out[y : y + TILE, x : x + TILE] = canvas
    return out


# ---------- strokes for the ground close up ----------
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


def save(name, picture, quality, size=None):
    picture = (np.clip(picture, 0, 1) * 255).astype(np.uint8)[..., ::-1]
    if size:
        picture = cv2.resize(picture, size, interpolation=cv2.INTER_AREA)
    cv2.imwrite(str(OUT / name), picture, [cv2.IMWRITE_JPEG_QUALITY, quality, cv2.IMWRITE_JPEG_PROGRESSIVE, 1])


def spot(kind, d, scale, lift):
    """Somewhere that a machine fits."""
    position = d.astype(float) * (RADIUS + lift)
    return dict(kind=kind, position=position.round(3).tolist(), up=d.astype(float).round(4).tolist(), scale=scale)


if __name__ == "__main__":
    steps = np.linspace(-1, 1, GRID + 1)
    heights = np.stack([height(face_directions(face, steps, True).reshape(-1, 3)) for face in range(6)])
    low, high = float(heights.min()), float(heights.max())
    packed = np.round((heights - low) / (high - low) * 65535).astype("<u2").tobytes()
    # the foot of the extractor rests on the rim of the volcano
    spots = [spot("volcano", VOLCANO, 4.4, HIGH - 1.6)]
    spots += [spot("outcrop", d, 1.6, float(height(d[None])[0])) for d in DEPOSITS]
    planet = dict(label="Cinder", radius=RADIUS, air="#e0603c", grid=GRID, tile=TILE, gutter=GUTTER)
    planet |= dict(heightMin=low, heightMax=high, spots=spots)
    planet["heights"] = base64.b64encode(zlib.compress(packed, 9)).decode()
    (OUT / "cinder.json").write_text(json.dumps(planet, separators=(",", ":")))
    pictures = atlas()
    save("cinder_base.jpg", pictures[..., COLOUR], 86)
    save("cinder_normal.jpg", pictures[..., NORMAL], 84, (2304, 1536))
    save("cinder_glow.jpg", pictures[..., GLOW], 80, (1536, 1024))
    save("strokes.jpg", close_up(), 88)
