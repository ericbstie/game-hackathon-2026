"""Rocks as large as a hill: what the shader wants to know about their surface, and what you bump into on them."""

import base64
import json
import subprocess
import zlib
from pathlib import Path

import fast_simplification
import numpy as np
import trimesh
from scipy.spatial import cKDTree
from scipy.spatial.transform import Rotation

from .mesh import crease, triangulate
from .shapes import F, unit

HERE = Path(__file__).parent.parent
FAR = 12.75  # the furthest that an edge can be, in metres


def mesh_of(shape, low, high, detail, triangles):
    """Coarser than machines are, with large flat sides: `agg` is how willingly it lets go of small ones."""
    mesh = triangulate(shape, low, high, detail, triangles * 3)
    for agg in (5, 7, 7, 7, 7):
        if len(mesh.faces) <= triangles:
            break
        points, faces = fast_simplification.simplify(
            mesh.vertices.astype(F), mesh.faces.astype(np.int32), target_count=triangles, agg=agg
        )
        mesh = trimesh.Trimesh(points, faces, process=True)
    parts = [part for part in mesh.split(only_watertight=False) if np.ptp(part.vertices, axis=0).max() > 0.6]
    return trimesh.util.concatenate(parts)


def split(mesh, longest):
    """The same shape without sides that are longer than this, so that light can change along them."""
    points, faces = mesh.vertices, mesh.faces
    while True:
        sides = np.sort(faces[:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2), axis=1)
        sides, place = np.unique(sides, axis=0, return_inverse=True)
        long = np.linalg.norm(points[sides[:, 0]] - points[sides[:, 1]], axis=1) > longest
        if not long.any():
            return trimesh.Trimesh(points, faces, process=False)
        middle = np.where(long, len(points) + np.cumsum(long) - 1, -1)[place.reshape(-1, 3)]
        points = np.vstack([points, points[sides[long]].mean(1)])
        out = []
        for corners, cut in zip(faces.tolist(), middle.tolist()):
            count = sum(m >= 0 for m in cut)
            first = next((k for k in range(3) if (cut[k] >= 0) and (count != 2 or cut[(k + 1) % 3] >= 0)), 0)
            (a, b, c), (x, y, z) = (v[first:] + v[:first] for v in (corners, cut))
            if count == 0:
                out.append((a, b, c))
            elif count == 1:
                out += [(a, x, c), (x, b, c)]
            elif count == 2:
                out += [(x, b, y), (a, x, y), (a, y, c)]
            else:
                out += [(a, x, z), (x, b, y), (z, y, c), (x, y, z)]
        faces = np.array(out)


def edges(mesh, sharp=22):
    """Of every corner of every triangle, how far the three sides are that lie along an outer edge of the shape, and the
    three along an inner one. This way no triangle ever looks as if it were all edge."""
    corners = mesh.triangles
    kind = np.zeros((len(corners), 3), int)
    hard = np.degrees(mesh.face_adjacency_angles) > sharp
    for side in (0, 1):
        face, shared = mesh.face_adjacency[hard, side], mesh.face_adjacency_edges[hard]
        across = ((mesh.faces[face] != shared[:, :1]) & (mesh.faces[face] != shared[:, 1:])).argmax(1)
        kind[face, across] = np.where(mesh.face_adjacency_convex[hard], 1, 2)
    out = np.full((len(corners), 3, 6), FAR)
    double = np.linalg.norm(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]), axis=1)
    for k in range(3):
        high = double / np.maximum(np.linalg.norm(corners[:, k - 2] - corners[:, k - 1], axis=1), 1e-6)
        for which in (1, 2):
            here = kind[:, k] == which
            out[here, :, k + 3 * which - 3] = 0
            out[here, k, k + 3 * which - 3] = high[here]
    return out


def light(points, normals, around, lamps, looks=48, far=9.0):
    """How open it is everywhere, and how much of the nearest lamp can be seen from there. Of a lamp: where it is, how
    strong, and how many metres it is until half of it is left."""
    random, start = np.random.default_rng(3), points + normals * 0.06

    def sight(ways, reach, rows=slice(None)):
        hit = around.ray.intersects_first(start[rows], ways)
        corner, facing = around.triangles[hit, 0], around.face_normals[hit]
        along = (ways * facing).sum(1)
        found = ((corner - start[rows]) * facing).sum(1) / np.where(np.abs(along) < 1e-6, 1e-6, along)
        return np.where(hit >= 0, np.minimum(found, reach), reach)

    def scatter():
        return unit(random.normal(size=points.shape))

    ways = (unit(scatter() + normals * 1.001) for _ in range(looks))
    openness = np.mean([(sight(way, far) / far) ** 0.6 for way in ways], axis=0)
    seen, best = np.zeros(len(points)), np.zeros(len(points))
    for *place, strong, reach in lamps:
        there = np.array(place)
        near = strong / (1 + (np.linalg.norm(there - points, axis=1) / reach) ** 2)
        views = []
        for _ in range(12):
            to = there + scatter() - start
            long = np.linalg.norm(to, axis=1)
            views.append(sight(to / long[:, None], 99) > long - 1.7)
        seen, best = np.where(near > best, np.mean(views, axis=0), seen), np.maximum(best, near)
    return openness, seen


def finish(name, levels, around, lamps, soft=30, far=9.0):
    """One part of the model, with a mesh for each level of detail."""
    rows, lods, count = [], [], 0
    for mesh in levels:
        creased, normals = crease(mesh, soft)
        openness, seen = light(creased.vertices, normals, around, lamps, far=far)
        known = np.column_stack([creased.vertices, normals, openness, seen])[creased.faces]
        every = np.concatenate([known, np.round(edges(mesh) / FAR * 255)], axis=2).reshape(-1, 14).round(4)
        every, place = np.unique(every, axis=0, return_inverse=True)
        rows.append(every)
        lods.append((place.ravel() + count).tolist())
        count += len(every)
    return np.vstack(rows), dict(name=name, index=lods[0], lods=lods)


def pack(name, parts, lamps):
    points, groups, count = [], [], 0
    for rows, group in parts:
        points.append(rows)
        group["lods"] = [[i + count for i in lod] for lod in group["lods"]]
        groups.append(group | dict(index=group["lods"][0]))
        count += len(rows)
    points = np.vstack(points)
    columns = dict(position=points[:, :3], normal=points[:, 3:6], uv=points[:, 6:8], edges=points[:, 8:])
    model = {key: value.ravel().tolist() for key, value in columns.items()}
    model |= dict(groups=groups, levels=None, lamps=np.round(lamps, 3).tolist())
    (HERE / "out").mkdir(exist_ok=True)
    (HERE / "out" / f"{name}.json").write_text(json.dumps(model))
    subprocess.run(["bun", "pack.ts", name], cwd=HERE, check=True)


def solid(name, shape, mesh, position, turn, cell=0.5, unit_=0.02):
    """How far it is to the rock on a grid of points, below 0 inside it, x running fastest and z slowest. Also where it
    is, measured from the middle of its planet, and how it is turned."""
    low = np.floor(mesh.bounds[0]) - 1
    count = np.ceil((mesh.bounds[1] + 1 - low) / cell).astype(int) + 1
    z, y, x = np.meshgrid(*(low[k] + cell * np.arange(count[k]) for k in (2, 1, 0)), indexing="ij")
    points = np.stack([x, y, z], -1).reshape(-1, 3).astype(F)
    dots, face = trimesh.sample.sample_surface(mesh, int(mesh.area * 100), seed=1)
    far, near = cKDTree(dots).query(points, distance_upper_bound=127 * unit_, workers=-1)
    found = near < len(dots)
    outside = np.where(shape(points) < 0, -1.0, 1.0)
    # close to the rock, what you see counts, and not the shape that it was made from
    close = np.where(found & (far < 0.35))[0]
    outside[close] = np.sign(((points[close] - dots[near[close]]) * mesh.face_normals[face[near[close]]]).sum(1) + 1e-9)
    steps = np.round(np.minimum(far, 127 * unit_) / unit_ * outside).astype(np.int8)
    x, y, z, w = Rotation.from_matrix(turn).as_quat().round(6).tolist()
    file = dict(position=np.round(np.asarray(position, float), 3).tolist(), quaternion=[x, y, z, w])
    file |= dict(low=low.tolist(), cell=cell, size=count.tolist(), unit=unit_)
    file["distances"] = base64.b64encode(zlib.compress(steps.tobytes(), 9)).decode()
    (HERE.parent / "assets" / "planets" / f"{name}.json").write_text(json.dumps(file, separators=(",", ":")))
