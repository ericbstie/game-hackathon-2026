"""The pipe kit, in the units of the universe filter (1 = 5.5 m): a straight tube with its rings, an open end, the ball
where pipes branch, and a foot. They stand next to each other here, and the game puts them where they belong. The game
also bends the tube itself, so the layout of its texture is made by hand here. Run it with: mise run art-pipe"""

import base64
import json
import zlib

import xatlas

from kit import *
from kit.mesh import triangulate

model = Model((-1.6, -0.2, -1.2), (1.6, 0.6, 1.2), ships=2048)

TAU = 2 * np.pi
PIPE, MIDDLE, SPACING = 0.109, 0.20, 0.582  # its radius, the height of its middle, how far apart its rings are
RING, THICK, FLAT = 0.111, 0.024, 1.25
RIM, RIM_THICK = 0.134, 0.031  # the same as the ports of the filter
END, FOOT, BALL, BALL_SIZE = 1.1, -1.1, 0.55, 0.143  # where the open end, the foot and the ball stand
RINGS = [(i - 1.5) * SPACING for i in range(4)]
KNEE, WIDE = 0.082, 0.186


def from_end(p):
    return np.hypot(p[:, X] - END, p[:, Y] - MIDDLE)


def saddle(p):
    x, y, z = np.abs(p[:, X] - FOOT), p[:, Y], np.abs(p[:, Z])
    side = smooth_max(np.maximum(slanted(x - WIDE, y - KNEE), x - WIDE), z - 0.040, 0.018)
    side = smooth_max(side, np.maximum(y - MIDDLE - 0.028, -0.125 - y), 0.014)
    return smooth_max(side, -(np.hypot(p[:, X] - FOOT, y - MIDDLE) - PIPE - 0.001), 0.004)


model.part("tube", lambda p: np.hypot(p[:, X], p[:, Y] - MIDDLE) - PIPE, "porcelain", along=(0, 0, 1), calm=True)
for i, z in enumerate(RINGS):
    model.part(f"joint{i}", ring((0, MIDDLE, z), RING, THICK, Z, FLAT), "brass", along="around z")
model.part("rim", ring((END, MIDDLE, 0), RIM, RIM_THICK, Z, 0.9), "brass", along="around z")
sleeve = lambda p: np.maximum(0.104 - from_end(p), from_end(p) - 0.112)
model.part("sleeve", sleeve, "porcelain", along=(0, 0, 1), calm=True)
model.part("throat", lambda p: np.abs(p[:, Z] + 0.10) - 0.004, "dark")
model.part("ball", ellipsoid((BALL, MIDDLE, 0), (BALL_SIZE,) * 3), "porcelain", along="around z", calm=True)
model.part("foot", wobble(saddle, 0.004, 6, 2), "porcelain", 420, 0.0065, calm=True)


def bands(p, n):
    """A thin line on either side of every ring."""
    lines = [np.abs(np.abs(p[:, Z] - z) - 0.062 - 0.003 * noise(p, 4, 4)) for z in RINGS]
    return np.minimum.reduce(lines) - 0.0115


model.region("tube", bands, "bottle")
model.region("foot", lambda p, n: p[:, Y] - 0.050 - 0.006 * noise(p, 5, 2), "slate")
model.region("sleeve", lambda p, n: p[:, Z] + 0.035, "dark")


# ---------- a tidy grid for each part, instead of what xatlas makes of it ----------
def place(*pixels):
    return [x / 2048 for x in pixels]


PLACES = dict(
    tube=place(4, 4, 2044, 800),
    rim=place(900, 812, 1880, 1040),
    sleeve=place(900, 1052, 1620, 1150),
    throat=place(1640, 1052, 1760, 1172),
    ball=place(4, 1500, 884, 1960),
    foot=place(900, 1190, 2040, 2040),
) | {f"joint{i}": place(4, 812 + i * 170, 884, 972 + i * 170) for i in range(4)}


def donut(x, z, radius, thick, flat):
    def at(a, b):
        out = radius - np.cos(b * TAU) * thick
        return x - np.sin(a * TAU) * out, MIDDLE - np.cos(a * TAU) * out, z + np.sin(b * TAU) * thick * flat

    return at


# it starts underneath, so that the seam is out of sight
GRIDS = dict(
    tube=(96, 40, lambda a, b: (-np.sin(b * TAU) * PIPE, MIDDLE - np.cos(b * TAU) * PIPE, (a - 0.5) * 3 * SPACING)),
    rim=(48, 16, donut(END, 0, RIM, RIM_THICK, 0.9)),
    sleeve=(40, 8, lambda a, b: (END - np.sin(a * TAU) * 0.104, MIDDLE - np.cos(a * TAU) * 0.104, b * 0.10 - 0.10)),
    ball=(
        32,
        16,
        lambda a, b: (
            BALL - np.sin(a * TAU) * np.sin(b * np.pi) * BALL_SIZE,
            MIDDLE - np.cos(a * TAU) * np.sin(b * np.pi) * BALL_SIZE,
            -np.cos(b * np.pi) * BALL_SIZE,
        ),
    ),
) | {f"joint{i}": (32, 12, donut(0, z, RING, THICK, FLAT)) for i, z in enumerate(RINGS)}


def grid_faces(n, m, skip=1):
    rows, columns = np.meshgrid(np.arange(0, n, skip), np.arange(0, m, skip), indexing="ij")
    k, down, right = (rows * (m + 1) + columns).ravel(), skip * (m + 1), skip
    return np.concatenate([np.stack([k, k + down, k + right], 1), np.stack([k + right, k + down, k + down + right], 1)])


def lay_out(part):
    """The points, the texture places and the triangles of one part."""
    left, top, right, bottom = PLACES[part.name]
    if part.name in GRIDS:
        n, m, at = GRIDS[part.name]
        a, b = (x.ravel() for x in np.meshgrid(np.linspace(0, 1, n + 1), np.linspace(0, 1, m + 1), indexing="ij"))
        points = np.stack(np.broadcast_arrays(*at(a, b)), 1)
        return points, np.stack([left + a * (right - left), top + b * (bottom - top)], 1), grid_faces(n, m)
    if part.name == "throat":
        a = np.arange(32) / 32 * TAU
        disc = np.vstack([[[0, 0]], np.stack([np.cos(a), np.sin(a)], 1)])
        points = np.hstack([[END, MIDDLE] + disc * 0.106, np.full((33, 1), -0.096)])
        uv = [(left + right) / 2, (top + bottom) / 2] + disc * [(right - left) * 0.48, (bottom - top) * 0.48]
        return points, uv, np.array([[0, i + 1, (i + 1) % 32 + 1] for i in range(32)])
    mesh = triangulate(part.shape, (-1.4, -0.2, -0.3), (-0.8, 0.5, 0.3), part.detail, part.triangles)
    points, faces, uv = xatlas.parametrize(mesh.vertices.astype("f4"), mesh.faces.astype("u4"))
    return mesh.vertices[points], uv * min(right - left, bottom - top) / uv.max() + [left, top], faces.astype(int)


def outwards(part, points):
    if part.name == "throat":
        return np.tile([0.0, 0.0, 1.0], (len(points), 1))
    if part.name == "sleeve":  # you see its inside
        return unit(np.stack([END - points[:, X], MIDDLE - points[:, Y], 0 * points[:, Z]], 1))
    return slope_of(part.shape, points.astype(F), 0.002)


def turn_out(faces, points, part):
    """The same triangles, facing outwards."""
    a, b, c = (points[faces[:, k]] for k in range(3))
    inwards = (np.cross(b - a, c - a) * outwards(part, (a + b + c) / 3)).sum(1) < 0
    return faces[:, ::-1] if inwards.mean() > 0.5 else faces


if __name__ == "__main__":
    from kit.paint import Painter, slope_of
    from model import ASSETS, save

    laid = []
    for part in model.parts:
        points, uv, faces = lay_out(part)
        laid.append((points.astype(F), uv.astype(F), turn_out(faces, points, part).astype(np.int32)))
    starts = np.cumsum([0] + [len(points) for points, _, _ in laid])
    painter = Painter(
        model,
        np.vstack([points for points, _, _ in laid]),
        np.vstack([faces + start for (_, _, faces), start in zip(laid, starts)]).astype(np.int32),
        np.vstack([uv for _, uv, _ in laid]),
        np.concatenate([np.full(len(points), i, np.int32) for i, (points, _, _) in enumerate(laid)]),
    )
    pictures = painter.paint()
    save("pipe_base", pictures["base"], 2048, 84)
    save("pipe_normal", pictures["normal"], 1024, 82)
    save("pipe_gloss", pictures["gloss"], 1024, 75)

    # every part around its own middle, with levels that skip rows of the grid
    middles = dict(
        rim=(END, MIDDLE, 0),
        sleeve=(END, MIDDLE, 0),
        throat=(END, MIDDLE, 0),
        foot=(FOOT, 0, 0),
        ball=(BALL, MIDDLE, 0),
    )
    middles |= {f"joint{i}": (0, MIDDLE, z) for i, z in enumerate(RINGS)}
    head, chunks = [], []

    def add(values, kind):
        data = np.round(values).astype(kind).tobytes()
        chunks.append(data + b"\0" * (len(data) % 2))

    for part, (points, uv, faces) in zip(model.parts, laid):
        if part.name == "tube":
            continue
        levels = [faces] * 3
        if part.name in GRIDS:
            n, m, _ = GRIDS[part.name]
            levels = [turn_out(grid_faces(n, m, skip), points, part) for skip in (1, 2, 4)]
        moved = points - np.array(middles[part.name])
        low, high = moved.min(0), np.maximum(moved.max(0), moved.min(0) + 1e-6)
        add((moved - low) / (high - low) * 65535, "<u2")
        add(np.clip(uv, 0, 1) * 65535, "<u2")
        for level in levels:
            add(level, "<u2")
        add(outwards(part, points) * 127, "i1")
        head.append(
            dict(
                name=part.name, v=len(points), lo=low.tolist(), hi=high.tolist(), lods=[level.size for level in levels]
            )
        )
    data = base64.b64encode(zlib.compress(b"".join(chunks), 9)).decode()
    file = dict(parts=head, solid=dict(top=0.31, r=[0.1]), tube=PLACES["tube"], data=data)
    (ASSETS / "pipe.json").write_text(json.dumps(file))
    print({part["name"]: [size // 3 for size in part["lods"]] for part in head})
