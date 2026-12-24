"""The brushes, and how a stroke is laid: on the surface of a model, or on a flat picture."""

import cv2
import numba as nb
import numpy as np

F = np.float32


def _make_brushes(count=14, width=128, height=40, seed=1):
    """Pictures of single strokes: how much paint there is, and how light its streaks are."""
    random = np.random.default_rng(seed)
    x = np.linspace(-1, 1, width)[None]
    y = np.linspace(-1, 1, height)[:, None]

    def spread(v):
        return (v - v.min()) / np.ptp(v)

    out = []
    for _ in range(count):
        streaks = cv2.GaussianBlur(random.random((height, width + 80)).astype("f4"), (0, 0), sigmaX=22, sigmaY=0.9)
        streaks = spread(streaks[:, 40 : 40 + width])
        ragged = spread(cv2.GaussianBlur(random.random((height, 1)).astype("f4"), (0, 0), sigmaX=0.1, sigmaY=1.3))
        start, end = -1 + 0.28 * ragged, 1 - 0.55 * ragged**1.3
        paint = np.clip((x - start) / 0.10, 0, 1) * np.clip((end - x) / (0.16 + 0.2 * ragged), 0, 1)
        paint = paint * np.clip((1 - np.abs(y) - 0.05 * random.random((height, 1))) / 0.14, 0, 1)
        dry = np.clip((streaks - 0.22 - 0.34 * np.clip(x, 0, 1)) / 0.16, 0, 1)  # it runs dry towards the end
        out.append(np.stack([paint * (0.25 + 0.75 * dry), streaks], -1))
    even = np.full((height, width), 0.5)
    far = np.hypot(x, y)
    line = np.clip((1 - np.abs(y)) / 0.45, 0, 1) * np.clip((1 - np.abs(x)) / 0.12, 0, 1)
    for paint in (line, np.clip((1 - far) / 0.22, 0, 1), np.clip(1 - far, 0, 1) ** 1.2):
        out.append(np.stack([paint, even], -1))
    return np.array(out, F)


BRUSHES = _make_brushes()
"""The first `BRISTLES` are bristle brushes. The last three are a clean line, a round dab and a soft round glow."""
BRISTLES = len(BRUSHES) - 3
LINE, DAB, SOFT = BRISTLES, BRISTLES + 1, BRISTLES + 2

"""What a stroke on a surface is made of, as columns."""
STROKE = dict(
    at=slice(0, 3), normal=slice(3, 6), along=slice(6, 9), long=9, wide=10, colour=slice(11, 14),
    paint=14, streaks=15, relief=16, shine=17, bend=18, tilt=slice(19, 22),
)  # fmt: skip


@nb.njit(parallel=True, fastmath=True, cache=True)
def lay_on_surface(
    at, normal, region, order, cell_start, cells, corner, cell, part_cell,
    strokes, stroke_region, stroke_brush, part_stroke, colour, bumps, shine, brushes,
):  # fmt: skip
    """Lays strokes on texels, which are sorted into small cubes per part so that each stroke only visits a few. A stroke
    stays on its own part, on its own region (-1: anywhere), and near the plane it was laid in."""
    tall, wide = brushes.shape[1], brushes.shape[2]
    for q in nb.prange(len(part_stroke) - 1):
        nx, ny, nz = cells[q, 0], cells[q, 1], cells[q, 2]
        for s in range(part_stroke[q], part_stroke[q + 1]):
            c, n, t = strokes[s, 0:3], strokes[s, 3:6], strokes[s, 6:9]
            half_long, half_wide = strokes[s, 9], strokes[s, 10]
            paint, streaks, relief, gloss, curve = (
                strokes[s, 14],
                strokes[s, 15],
                strokes[s, 16],
                strokes[s, 17],
                strokes[s, 18],
            )
            bx, by, bz = n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]
            reach = np.sqrt(half_long * half_long + half_wide * half_wide)
            deep = max(0.45 * half_long, 0.010)
            b = stroke_brush[s]
            i0, i1 = (
                max(int((c[0] - reach - corner[q, 0]) / cell), 0),
                min(int((c[0] + reach - corner[q, 0]) / cell), nx - 1),
            )
            j0, j1 = (
                max(int((c[1] - reach - corner[q, 1]) / cell), 0),
                min(int((c[1] + reach - corner[q, 1]) / cell), ny - 1),
            )
            k0, k1 = (
                max(int((c[2] - reach - corner[q, 2]) / cell), 0),
                min(int((c[2] + reach - corner[q, 2]) / cell), nz - 1),
            )
            for i in range(i0, i1 + 1):
                for j in range(j0, j1 + 1):
                    for k in range(k0, k1 + 1):
                        box = part_cell[q] + (i * ny + j) * nz + k
                        for m in range(cell_start[box], cell_start[box + 1]):
                            if stroke_region[s] >= 0 and region[m] != stroke_region[s]:
                                continue
                            x, y, z = at[m, 0] - c[0], at[m, 1] - c[1], at[m, 2] - c[2]
                            u = (x * t[0] + y * t[1] + z * t[2]) / half_long
                            if u < -1 or u > 1:
                                continue
                            v = (x * bx + y * by + z * bz) / half_wide + curve * (u * u - 0.33)
                            if v < -1 or v > 1:
                                continue
                            off = x * n[0] + y * n[1] + z * n[2]
                            if off > deep or off < -deep:
                                continue
                            same_way = normal[m, 0] * n[0] + normal[m, 1] * n[1] + normal[m, 2] * n[2]
                            if same_way < 0.15:
                                continue
                            fu, fv = (u * 0.5 + 0.5) * (wide - 1.001), (v * 0.5 + 0.5) * (tall - 1.001)
                            iu, iv = int(fu), int(fv)
                            fu -= iu
                            fv -= iv
                            a = (brushes[b, iv, iu, 0] * (1 - fu) + brushes[b, iv, iu + 1, 0] * fu) * (1 - fv) + (
                                brushes[b, iv + 1, iu, 0] * (1 - fu) + brushes[b, iv + 1, iu + 1, 0] * fu
                            ) * fv
                            if a < 0.004:
                                continue
                            light = 1 + streaks * (brushes[b, iv, iu, 1] - 0.5)
                            a *= paint * min((same_way - 0.15) * 4, 1.0)
                            for e in range(3):
                                colour[m, e] += (strokes[s, 11 + e] * light - colour[m, e]) * a
                            shine[m] += (gloss - shine[m]) * a
                            if relief > 0:
                                for e in range(3):
                                    bumps[m, e] += (strokes[s, 19 + e] - bumps[m, e]) * a * relief


@nb.njit(fastmath=True, cache=True)
def lay_on_canvas(canvas, strokes, stroke_brush, brushes):
    """Strokes on a flat picture with any number of channels. Columns: x, y, angle, half length, half width, how much
    paint, streaks, bend, and then a value for every channel."""
    height, width, channels = canvas.shape
    tall, wide = brushes.shape[1], brushes.shape[2]
    for s in range(len(strokes)):
        x, y, angle, half_long, half_wide, paint, streaks, curve = strokes[s, :8]
        c, n, b = np.cos(angle), np.sin(angle), stroke_brush[s]
        reach = half_wide * (1 + abs(curve))
        across, down = abs(c) * half_long + abs(n) * reach, abs(n) * half_long + abs(c) * reach
        for j in range(max(int(y - down), 0), min(int(y + down) + 2, height)):
            for i in range(max(int(x - across), 0), min(int(x + across) + 2, width)):
                u = ((i - x) * c + (j - y) * n) / half_long
                v = (-(i - x) * n + (j - y) * c) / half_wide + curve * (u * u - 0.33)
                if abs(u) >= 1 or abs(v) >= 1:
                    continue
                fu, fv = (u * 0.5 + 0.5) * (wide - 1.001), (v * 0.5 + 0.5) * (tall - 1.001)
                iu, iv = int(fu), int(fv)
                fu -= iu
                fv -= iv
                a = (brushes[b, iv, iu, 0] * (1 - fu) + brushes[b, iv, iu + 1, 0] * fu) * (1 - fv) + (
                    brushes[b, iv + 1, iu, 0] * (1 - fu) + brushes[b, iv + 1, iu + 1, 0] * fu
                ) * fv
                light = 1 + streaks * (brushes[b, iv, iu, 1] * (1 - fu) + brushes[b, iv, iu + 1, 1] * fu - 0.5)
                for e in range(channels):
                    canvas[j, i, e] += (strokes[s, 8 + e] * light - canvas[j, i, e]) * a * paint


@nb.njit(fastmath=True, cache=True)
def spread_over_texture(uv, faces, owner, values, size):
    """For every texel: which part it is of (-1: none), which triangle, and the values of the points, blended."""
    part = np.full((size, size), -1, np.int16)
    face = np.full((size, size), -1, np.int32)
    out = np.zeros((size, size, values.shape[1]), np.float32)
    for t in range(len(faces)):
        a, b, c = faces[t]
        ax, ay = uv[a, 0] * size - 0.5, uv[a, 1] * size - 0.5
        bx, by = uv[b, 0] * size - 0.5, uv[b, 1] * size - 0.5
        cx, cy = uv[c, 0] * size - 0.5, uv[c, 1] * size - 0.5
        double = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
        if abs(double) < 1e-9:
            continue
        edge = 0.6 / np.sqrt(abs(double))
        for y in range(max(int(min(ay, by, cy)) - 1, 0), min(int(max(ay, by, cy)) + 2, size)):
            for x in range(max(int(min(ax, bx, cx)) - 1, 0), min(int(max(ax, bx, cx)) + 2, size)):
                w1 = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / double
                w2 = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / double
                w0 = 1 - w1 - w2
                least = min(w0, w1, w2)
                if least < -edge or (least < 0 and part[y, x] >= 0):
                    continue
                part[y, x], face[y, x] = owner[a], t
                for k in range(values.shape[1]):
                    out[y, x, k] = w0 * values[a, k] + w1 * values[b, k] + w2 * values[c, k]
    return part, face, out
