"""Things made of clear glass: the ore deposit, and lumps of ore and dense ore:   mise run art-glass
They are painted by the light that goes through them, in src/look/glass.ts, so only their shape is made here. A piece of
glass is convex, and is also written down as the planes around it, which is what the light needs to find its way."""

import json
import subprocess
from pathlib import Path

import numpy as np
from scipy.spatial import HalfspaceIntersection

from slabs import Layer, Skin, flat_normals

HERE = Path(__file__).parent
TAU = 2 * np.pi
"""How many planes every piece has, some of them twice. src/look/glass.ts counts on it."""
SIDES = 12


def unit(v):
    return np.asarray(v, float) / np.linalg.norm(v)


def upright(up):
    """The three ways of something that stands along `up`."""
    up = unit(up)
    x = unit(np.cross(up, (0.31, 0.12, 0.94)))
    return np.stack([x, up, np.cross(x, up)])


def shard(foot, up, long, wide, seed, tips=4, deep=0.25):
    """A crystal that stands on `foot`: six uneven sides, and an uneven point. It goes on for `deep` under its foot."""
    random = np.random.default_rng(seed)
    turn = random.uniform(0, TAU)
    planes = []
    for k in range(6):
        a = turn + (k + random.uniform(-0.16, 0.16)) * TAU / 6
        planes.append([np.cos(a), random.uniform(-0.03, 0.05), np.sin(a), wide * random.uniform(0.82, 1.05)])
    for k in range(tips):
        a = turn + (k + random.uniform(-0.25, 0.25)) * TAU / tips + 0.4
        steep = random.uniform(0.75, 1.25)
        planes.append([np.cos(a), steep, np.sin(a), steep * (long - wide * random.uniform(0, 0.45))])
    planes.append([0, -1, 0, deep])
    return placed(planes, foot, up)


def placed(planes, foot, up):
    """Planes as given for something that stands upright at the origin, moved to where it is."""
    planes = np.array(planes, float)
    planes /= np.linalg.norm(planes[:, :3], axis=1, keepdims=True)
    normals = planes[:, :3] @ upright(up)
    return np.column_stack([normals, planes[:, 3] + normals @ foot])


def cut(planes, inside):
    """The flat faces between these planes, each as its corners in order."""
    corners = HalfspaceIntersection(
        np.column_stack([planes[:, :3], -planes[:, 3]]), np.array(inside, float)
    ).intersections
    for k, plane in enumerate(planes):
        here = corners[np.abs(corners @ plane[:3] - plane[3]) < 1e-6]
        here = here[np.unique(here.round(6), axis=0, return_index=True)[1]]
        if len(here) < 3:
            continue
        x = unit(here[0] - here.mean(0))
        around = np.arctan2((here - here.mean(0)) @ np.cross(plane[:3], x), (here - here.mean(0)) @ x)
        yield k, here[np.argsort(around)]


def rubble(plates, scale):
    """Broken plates of the marble that slabs are made of: where each lies, which way it is up, its size and thickness in
    metres, and a seed. For a model that is shown at this scale. They are made as large as slabs, and then made small."""
    LARGER = 4
    points, normals, known, faces, count = [], [], [], [], 0
    for foot, up, wide, thick, seed in plates:
        random, skin = np.random.default_rng(seed), Skin()
        n = random.integers(4, 7)
        sides = [
            ((k + random.uniform(-0.25, 0.25)) * TAU / n, LARGER * wide / 2 * random.uniform(0.7, 1.15))
            for k in range(n)
        ]
        Layer(sides, 0, -thick * LARGER, random).build(skin, 0, [], [], random)
        here, copied, facing = flat_normals(np.vstack(skin.points), np.array(skin.faces))
        turned = upright(up)
        points.append(np.vstack(skin.points)[copied] @ turned / scale / LARGER + foot)
        normals.append(facing @ turned)
        known.append(np.vstack(skin.known)[copied] / (LARGER, 1))
        faces.append(here + count)
        count += len(copied)
    return tuple(np.vstack(part) for part in (points, normals, known, faces))


def build(name, pieces, rock=None):
    position, normal, uv, index, all_planes = [], [], [], [], []
    for number, (planes, inside) in enumerate(pieces):
        assert len(planes) <= SIDES
        all_planes += [planes[k % len(planes)] for k in range(SIDES)]
        for k, face in cut(planes, inside):
            first = len(position)
            position += list(face)
            normal += [planes[k, :3]] * len(face)
            uv += [((number + 0.5) / 64, (k + 0.5) / 64)] * len(face)
            index += [first + i for j in range(1, len(face) - 1) for i in (0, j, j + 1)]
    groups = [dict(name="glass", index=index)]
    if rock:
        groups.append(dict(name="rock", index=(rock[3] + len(position)).ravel().tolist()))
        position, normal, uv = (np.vstack(both) for both in zip((position, normal, uv), rock))
    flat = {
        key: np.ravel(value).round(5).tolist() for key, value in dict(position=position, normal=normal, uv=uv).items()
    }
    model = flat | dict(groups=groups, levels=None, planes=np.ravel(all_planes).round(5).tolist())
    (HERE / "out" / f"{name}.json").write_text(json.dumps(model))
    subprocess.run(["bun", "pack.ts", name], cwd=HERE, check=True)


def standing(foot, up, long, wide, seed, **more):
    foot = np.array(foot, float)
    return shard(foot, up, long, wide, seed, **more), foot + unit(up) * long * 0.3


def deposit():
    """The drill stands over it with its legs 0.92 from the middle, and its bit goes into the largest one."""
    yield standing((0, 0, 0), (0.05, 1, 0.04), 0.92, 0.20, 3)
    for k, (way, far, long, wide, lean) in enumerate(
        [
            (0.3, 0.24, 0.66, 0.150, 0.50),
            (1.5, 0.27, 0.50, 0.135, 0.75),
            (2.7, 0.25, 0.70, 0.140, 0.42),
            (3.9, 0.28, 0.44, 0.125, 0.85),
            (5.2, 0.24, 0.58, 0.155, 0.62),
            (0.95, 1.12, 0.34, 0.085, 0.62),
            (2.2, 1.17, 0.46, 0.100, 0.45),
            (3.35, 1.13, 0.28, 0.080, 0.80),
            (4.55, 1.16, 0.40, 0.095, 0.55),
            (5.8, 1.12, 0.30, 0.080, 0.70),
        ]
    ):
        out = np.array([np.cos(way), 0, np.sin(way)])
        yield standing(out * far, out * lean + (0, 1, 0), long, wide, 20 + k)


def broken():
    """What the crystals pushed aside when they came up."""
    random = np.random.default_rng(4)
    for k in range(8):
        way, far = (k + random.uniform(-0.2, 0.2)) * TAU / 8, random.uniform(0.44, 0.56)
        out = np.array([np.cos(way), 0, np.sin(way)])
        foot = out * far + (0, random.uniform(0.07, 0.13), 0)
        yield (
            foot,
            out * random.uniform(0.22, 0.5) + (0, 1, 0),
            random.uniform(0.75, 1.1),
            random.uniform(0.12, 0.22),
            60 + k,
        )
    for k in range(11):
        way, far = random.uniform(0, TAU), random.uniform(1.08, 1.5)
        out = np.array([np.cos(way), 0, np.sin(way)])
        up = (random.uniform(-0.3, 0.3), 1, random.uniform(-0.3, 0.3))
        yield out * far + (0, random.uniform(0.02, 0.06), 0), up, random.uniform(0.22, 0.48), 0.16, 80 + k


def ore():
    """A light, spiky lump."""
    yield standing((0, -0.35, 0), (0.12, 1, 0.05), 1.15, 0.24, 41, deep=0.12)
    for k, (way, lean, long, wide) in enumerate(
        [
            (0.2, 0.75, 0.86, 0.20),
            (1.5, 1.1, 0.66, 0.17),
            (2.8, 0.62, 0.84, 0.19),
            (4.0, 1.1, 0.56, 0.16),
            (5.2, 0.6, 0.74, 0.18),
        ]
    ):
        out = np.array([np.cos(way), 0, np.sin(way)])
        yield standing(out * 0.1 - (0, 0.3, 0), out * lean + (0, 1, 0), long, wide, 50 + k, deep=0.1)


def dense():
    """Two of those pressed into one heavy block, cut on all sides."""
    random = np.random.default_rng(12)
    ways = [
        (x, y, z)
        for x, y, z in np.stack(np.meshgrid([-1, 0, 1], [-1, 0, 1], [-1, 0, 1]), -1).reshape(-1, 3)
        if abs(x) + abs(y) + abs(z) == 2
    ]
    planes = [[*(unit(way) + random.normal(0, 0.10, 3)), random.uniform(0.50, 0.60)] for way in ways]
    block = placed(planes, np.zeros(3), (0.25, 1, 0.12))
    turn = 1.1  # so that many of its sides show in the picture
    block[:, :3] @= [[np.cos(turn), 0, -np.sin(turn)], [0, 1, 0], [np.sin(turn), 0, np.cos(turn)]]
    yield block, np.zeros(3)


def cube():
    """The corners of an energy cube: the four dense ores that went into it, cut to size. The game draws what is inside."""
    for x, z in ((1, 1), (1, -1), (-1, -1), (-1, 1)):
        middle = np.array([x * 0.42, 0, z * 0.42])
        planes = [[1, 0, 0, 0.15], [-1, 0, 0, 0.15], [0, 0, 1, 0.15], [0, 0, -1, 0.15], [0, 1, 0, 0.535], [0, -1, 0, 0.535]]
        out = unit((x, 0, z))
        planes += [[*out, 0.15], [*unit(out + (0, 0.62, 0)), 0.38], [*unit(out - (0, 0.62, 0)), 0.38]]
        planes = np.array(planes, float)
        yield np.column_stack([planes[:, :3], planes[:, 3] + planes[:, :3] @ middle]), middle


def spool():
    """What obsidian is wound around: a rod of dense ore with six sides."""
    turns = np.arange(6) * TAU / 6 + 0.2
    planes = [[np.cos(a), 0, np.sin(a), 0.40] for a in turns]
    planes += [[*unit((np.cos(a), 0.9, np.sin(a))), 0.87] for a in turns[::2]]
    planes += [[*unit((np.cos(a), -0.9, np.sin(a))), 0.87] for a in turns[1::2]]
    return [(np.array(planes, float), np.zeros(3))]


if __name__ == "__main__":
    (HERE / "out").mkdir(exist_ok=True)
    build("ore", ore())
    build("dense", dense())
    build("cube", cube())
    build("spool", spool())
    build("deposit", deposit(), rubble(broken(), 1.6))
