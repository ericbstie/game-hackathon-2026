"""Shapes to model with. A shape is a function that takes points (N, 3) and says how far each is from its surface: less
than 0 is inside. Shapes are easy to join, cut and wobble, and that is where the soft, handmade look comes from."""

import numba as nb
import numpy as np

F = np.float32
X, Y, Z = 0, 1, 2


def vec(*v):
    return np.array(v, F)


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


# ---------- noise ----------
@nb.njit(fastmath=True, cache=True)
def _random(i, j, k, seed):
    n = (i * 374761393 + j * 668265263 + k * 2147483647 + seed * 1274126177) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0 * 2 - 1


@nb.njit(parallel=True, fastmath=True, cache=True)
def noise(p, frequency, seed=0):
    """Smooth noise from -1 to 1."""
    out = np.empty(len(p), np.float32)
    for q in nb.prange(len(p)):
        x, y, z = p[q, 0] * frequency + 91.3, p[q, 1] * frequency + 47.1, p[q, 2] * frequency + 13.7
        i, j, k = int(np.floor(x)), int(np.floor(y)), int(np.floor(z))
        x -= i
        y -= j
        z -= k
        u, v, w = x * x * (3 - 2 * x), y * y * (3 - 2 * y), z * z * (3 - 2 * z)
        total = 0.0
        for a in range(2):
            for b in range(2):
                for c in range(2):
                    near = (u if a else 1 - u) * (v if b else 1 - v) * (w if c else 1 - w)
                    total += _random(i + a, j + b, k + c, seed) * near
        out[q] = total
    return out


def layered_noise(p, frequency, seed=0, layers=3):
    """Noise with finer noise on top."""
    return sum(noise(p, frequency * 2**i, seed + i * 7) * 0.5**i for i in range(layers)) / 1.75


def bend(p, amount, frequency, seed=0):
    return p + amount * np.stack([noise(p, frequency, seed + i) for i in range(3)], 1)


@nb.njit(fastmath=True, cache=True)
def _middle(i, j, k, seed):
    """Where the middle of the piece in this cell is."""
    x, y, z = _random(i, j, k, seed), _random(i, j, k, seed + 1), _random(i, j, k, seed + 2)
    return i + 0.5 + 0.5 * x, j + 0.5 + 0.5 * y, k + 0.5 + 0.5 * z


@nb.njit(fastmath=True, cache=True)
def _piece(x, y, z, seed, cracks):
    i, j, k = int(np.floor(x)), int(np.floor(y)), int(np.floor(z))
    best, own, mx, my, mz, lean = 1e9, 0.0, 0.0, 0.0, 0.0, 0.0
    for a in range(i - 1, i + 2):
        for b in range(j - 1, j + 2):
            for c in range(k - 1, k + 2):
                u, v, w = _middle(a, b, c, seed)
                d = (u - x) ** 2 + (v - y) ** 2 + (w - z) ** 2
                if d < best:
                    best, own, mx, my, mz = d, _random(a, b, c, seed + 5), u, v, w
                    lean = (x - u) * _random(a, b, c, seed + 6) + (y - v) * _random(a, b, c, seed + 7)
                    lean += (z - w) * _random(a, b, c, seed + 8)
    near = 1e9
    if cracks:
        for a in range(i - 2, i + 3):
            for b in range(j - 2, j + 3):
                for c in range(k - 2, k + 3):
                    u, v, w = _middle(a, b, c, seed)
                    ex, ey, ez = u - mx, v - my, w - mz
                    apart = np.sqrt(ex * ex + ey * ey + ez * ez)
                    if apart > 1e-5:
                        to = (u + mx - 2 * x) * ex + (v + my - 2 * y) * ey + (w + mz - 2 * z) * ez
                        near = min(near, to / 2 / apart)
    return near, own, lean


@nb.njit(parallel=True, fastmath=True, cache=True)
def _pieces(p, size, seed, cracks):
    edge, own, tilt = np.empty(len(p), np.float32), np.empty(len(p), np.float32), np.empty(len(p), np.float32)
    for q in nb.prange(len(p)):
        near, mine, lean = _piece(p[q, 0] / size, p[q, 1] / size, p[q, 2] / size, seed, cracks)
        edge[q], own[q], tilt[q] = near * size, mine, lean * size
    return edge, own, tilt


def pieces(p, size, seed=0, cracks=True):
    """Broken into pieces about this large. How far it is to the nearest crack, a number from -1 to 1 for every piece, and
    how much you are on the high side of it if every piece leans its own way."""
    return _pieces(p.astype(F), size, seed, cracks)


def chipped(p, size, deep, seed=0):
    """Add this to a distance for flat chips with ledges between them, the way glass and basalt break."""
    _, own, tilt = pieces(p, size, seed, cracks=False)
    return tilt * deep + own * size * deep * 0.25


# ---------- putting shapes together ----------
def smooth_min(*distances, by=0.03):
    out = distances[0]
    for d in distances[1:]:
        h = np.maximum(by - np.abs(out - d), 0) / by
        out = np.minimum(out, d) - h * h * by * 0.25
    return out


def smooth_max(a, b, by=0.01):
    return -smooth_min(-a, -b, by=by)


def union(*shapes):
    return lambda p: np.minimum.reduce([shape(p) for shape in shapes])


def blend(*shapes, by=0.03):
    """A union where the shapes flow into each other."""
    return lambda p: smooth_min(*[shape(p) for shape in shapes], by=by)


def overlap(a, b, by=0.01):
    """What is in both, with its edge rounded off."""
    return lambda p: smooth_max(a(p), b(p), by)


def cut(a, b, by=0.004):
    """`a` without `b`."""
    return lambda p: smooth_max(a(p), -b(p), by)


def wobble(shape, amount=0.010, frequency=7, seed=0):
    """Makes it look made by hand. Nothing should be perfectly straight or round: put this on almost everything."""
    return lambda p: shape(bend(p, amount, frequency, seed))


def above(height):
    return lambda p: height - p[:, Y]


def below(height):
    return lambda p: p[:, Y] - height


# ---------- shapes ----------
def length(q):
    return np.sqrt((q * q).sum(1))


def turned(axis, degrees):
    """How to turn a shape around an axis."""
    a, t = unit(np.asarray(axis, F)), np.radians(degrees)
    k = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return (np.eye(3) + np.sin(t) * k + (1 - np.cos(t)) * k @ k).astype(F)


def facing(direction, up=(0, 1, 0)):
    """How to turn a shape so that its z axis points in a direction."""
    z = unit(np.asarray(direction, F))
    x = unit(np.cross(up, z))
    return np.stack([x, np.cross(z, x), z], 1).astype(F)


def _from(p, centre, turn):
    q = p - np.asarray(centre, F)
    return q if turn is None else q @ turn


def _around(q, axis):
    a, b = (i for i in range(3) if i != axis)
    return np.hypot(q[:, a], q[:, b])


def ellipsoid(centre, radii, turn=None):
    radii = np.asarray(radii, F)

    def shape(p):
        q = _from(p, centre, turn)
        a, b = length(q / radii), length(q / (radii * radii))
        return a * (a - 1) / np.maximum(b, 1e-6)

    return shape


def box(centre, half, round=0.01, turn=None):
    def shape(p):
        q = np.abs(_from(p, centre, turn)) - (np.asarray(half, F) - round)
        return length(np.maximum(q, 0)) + np.minimum(q.max(1), 0) - round

    return shape


def plates(*sides, round=0.012):
    """A block with flat sides and crisp edges. Each side is a point on it and the way it faces."""
    sides = [(np.asarray(at, F), unit(np.asarray(way, F))) for at, way in sides]

    def shape(p):
        out = (p - sides[0][0]) @ sides[0][1]
        for at, way in sides[1:]:
            out = smooth_max(out, (p - at) @ way, round)
        return out

    return shape


def beam(start, end, wide, tall=None, round=0.012, up=(0, 1, 0)):
    """A straight bar with four sides from one point to another; `wide` and `tall` are half of how thick it is."""
    start, end = np.asarray(start, F), np.asarray(end, F)
    half = (wide, wide if tall is None else tall, np.linalg.norm(end - start) / 2)
    return box((start + end) / 2, half, round, facing(end - start, up))


def hexagon(x, y, size, on_top=False):
    """How far outside a six-sided shape, `size` from its middle to a side. Its sides face x, or y with `on_top`."""
    x, y = (np.abs(y), np.abs(x)) if on_top else (np.abs(x), np.abs(y))
    return np.maximum(x, x * 0.5 + y * np.sqrt(3) / 2) - size


def cylinder(centre, radius, half, round=0.012, axis=Y):
    def shape(p):
        q = _from(p, centre, None)
        a, b = _around(q, axis) - (radius - round), np.abs(q[:, axis]) - (half - round)
        return np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - round

    return shape


def ring(centre, radius, thickness, axis=Y, flat=1.0, turn=None):
    """`flat` above 1 makes the band wider along its axis."""

    def shape(p):
        q = _from(p, centre, turn)
        return np.hypot(_around(q, axis) - radius, q[:, axis] / flat) - thickness

    return shape


def through(points, steps):
    """A smooth curve through the points, which may have extra columns such as a radius."""
    points = np.asarray(points, float)
    points = np.vstack([2 * points[0] - points[1], points, 2 * points[-1] - points[-2]])
    out = []
    for i in range(1, len(points) - 2):
        for t in np.linspace(0, 1, steps, endpoint=False):
            a, b, c, d = points[i - 1 : i + 3]
            out.append(
                0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t**3)
            )
    return np.vstack([out, points[-2]]).astype(F)


@nb.njit(parallel=True, fastmath=True, cache=True)
def _tube(p, line, radius):
    n = len(line)
    distance, along = np.empty(len(p), np.float32), np.empty(len(p), np.float32)
    start = np.zeros(n)
    for i in range(1, n):
        start[i] = start[i - 1] + np.sqrt(((line[i] - line[i - 1]) ** 2).sum())
    for q in nb.prange(len(p)):
        best, best_along = 1e9, 0.0
        for i in range(n - 1):
            dx, dy, dz = line[i + 1, 0] - line[i, 0], line[i + 1, 1] - line[i, 1], line[i + 1, 2] - line[i, 2]
            x, y, z = p[q, 0] - line[i, 0], p[q, 1] - line[i, 1], p[q, 2] - line[i, 2]
            t = min(max((x * dx + y * dy + z * dz) / (dx * dx + dy * dy + dz * dz), 0.0), 1.0)
            thick = radius[i] + (radius[i + 1] - radius[i]) * t
            d = np.sqrt((x - t * dx) ** 2 + (y - t * dy) ** 2 + (z - t * dz) ** 2) - thick
            if d < best:
                best = d
                best_along = start[i] + (start[i + 1] - start[i]) * t
        distance[q], along[q] = best, best_along
    return distance, along


def tube(points, steps=8):
    """A tube through points of (x, y, z, radius). More steps make smoother bends."""
    line = through(points, steps) if steps > 1 else np.asarray(points, F)
    return lambda p: _tube(p, line[:, :3].copy(), np.maximum(line[:, 3], 1e-4))[0]


def ribbed_tube(points, every, depth, shift=0.0, bias=0.5, fade=0.0):
    """A tube with soft ribs, for hoses, sleeves and grips. `fade`: over how much of the start the ribs grow in."""
    line = through(points, 8)

    def shape(p):
        d, along = _tube(p, line[:, :3].copy(), np.maximum(line[:, 3], 1e-4))
        grow = np.clip(along / fade, 0, 1) if fade else 1
        return d - depth * grow * (np.abs(np.sin(np.pi * along / every + shift)) - bias)

    return shape


def tubes(paths, steps=5):
    return union(*[tube(path, steps) for path in paths])


@nb.njit(parallel=True, fastmath=True, cache=True)
def _balls(p, centres, radius):
    out = np.empty(len(p), np.float32)
    for q in nb.prange(len(p)):
        best = 1e9
        for i in range(len(centres)):
            best = min(
                best, (p[q, 0] - centres[i, 0]) ** 2 + (p[q, 1] - centres[i, 1]) ** 2 + (p[q, 2] - centres[i, 2]) ** 2
            )
        out[q] = np.sqrt(best) - radius
    return out


def balls(centres, radius):
    """Many equal balls at once: rivets, knobs, screws."""
    centres = np.asarray(centres, F).reshape(-1, 3)
    return lambda p: _balls(p, centres, radius)


def crystal(centre, half, radius, direction):
    """A six-sided crystal with a slanted tip."""
    turn = facing(direction, (0, 0, 1))

    def shape(p):
        q = _from(p, centre, turn)
        around, out = np.arctan2(q[:, 1], q[:, 0]), np.hypot(q[:, 0], q[:, 1])
        sixth = 2 * np.pi / 6
        side = out * np.cos((around + 10 * np.pi) % sixth - sixth / 2) - radius
        tip = (side + (np.abs(q[:, 2]) - half + radius * 1.2)) * 0.75
        return np.maximum(np.maximum(side, tip), -q[:, 2] - half * 0.8)

    return shape


def crystals(each):
    return union(*[crystal(*one) for one in each])


def cluster(seed, count, height, radius, spread, lean=0.55):
    """Crystals that grow from one spot: a tall one with smaller ones leaning away around it."""
    random = np.random.default_rng(seed)

    def prism(at, high, wide, direction):
        turn = facing(direction, (0, 0, 1))

        def shape(p):
            q = _from(p, at, turn)
            around, out = np.arctan2(q[:, 1], q[:, 0]), np.hypot(q[:, 0], q[:, 1])
            sixth = 2 * np.pi / 6
            taper = wide * (1 - 0.18 * np.clip(q[:, 2] / high, 0, 1))
            side = out * np.cos((around + 10 * np.pi) % sixth - sixth / 2) - taper
            return np.maximum(np.maximum(side, (side + (q[:, 2] - high + wide * 1.6)) * 0.62), -q[:, 2] - 0.12)

        return shape

    out = [prism((0, 0, 0), height, radius, (0.08, 1, 0.04))]
    for i in range(count - 1):
        a = i * 2 * np.pi / (count - 1) + random.uniform(-0.3, 0.3)
        far, high = random.uniform(0.6, 1.0) * spread, height * random.uniform(0.35, 0.7)
        at, direction = (np.cos(a) * far, 0, np.sin(a) * far), (np.cos(a) * lean, 1, np.sin(a) * lean)
        out.append(prism(at, high, radius * random.uniform(0.5, 0.75), direction))
    return union(*out)


def rock(seed, radii, centre, facets=8, chip=0.035):
    """A boulder with flat, chipped sides."""

    def shape(p):
        q = bend(p, 0.16 * min(radii), 2.0 / max(radii), seed)
        d = ellipsoid(centre, radii)(q)
        d = (
            d
            + chip * np.abs(noise(p, 3.1 / max(radii), seed + 9))
            + chip * 0.6 * np.abs(noise(p, 7 / max(radii), seed + 2))
        )
        random = np.random.default_rng(seed)
        for _ in range(facets):
            side = unit(np.asarray(random.normal(size=3), F))
            far = np.sqrt(((side * vec(*radii)) ** 2).sum()) * random.uniform(0.72, 0.95)
            d = smooth_max(d, (p - vec(*centre)) @ side - far, 0.02 * max(radii) / 0.5)
        return d

    return shape


def circle(count, radius, height, start=0.0):
    """Evenly spaced points around the y axis."""
    return [(np.cos(a) * radius, height, np.sin(a) * radius) for a in np.arange(count) * 2 * np.pi / count + start]


def facing_out(shape, angle):
    """A shape made around the z axis, turned around the y axis until it faces `angle` (from +z towards +x)."""
    c, s = np.cos(angle), np.sin(angle)
    turn = np.stack([vec(c, 0, -s), vec(0, 1, 0), vec(s, 0, c)], 1)
    return lambda p: shape(p @ turn)


# ---------- the cut that all white machines share ----------
SLANT = np.radians(30)
"""How far it leans away from upright."""


def slanted(out, up):
    """The distance to a slanted cut through out = 0, up = 0."""
    return (out + up * np.tan(SLANT)) * np.cos(SLANT)


def foot(reach, wide, knee, top, inner, bottom, end):
    """A foot like a small blade, facing +z: slanted from the knee up, then straight down. `reach` is where the slant
    would meet the knee, `end` how far it goes at most."""

    def shape(p):
        side = smooth_max(
            np.maximum(slanted(p[:, Z] - reach, p[:, Y] - knee), p[:, Z] - end), np.abs(p[:, X]) - wide, 0.035
        )
        return smooth_max(side, np.maximum(np.maximum(p[:, Y] - top, inner - p[:, Z]), bottom - p[:, Y]), 0.02)

    return shape


def wheel(centre, radius=0.13, start=0.3):
    """The rim and the spokes of a small valve wheel lying flat."""
    x, y, z = centre
    turns = [start + i * np.pi / 3 for i in range(3)]
    spokes = [
        [(x + k * np.cos(a) * radius, y, z + k * np.sin(a) * radius, radius * 0.1) for k in (1, -1)] for a in turns
    ]
    return wobble(ring(centre, radius + 0.005, 0.025), 0.004), tubes(spokes, 1)
