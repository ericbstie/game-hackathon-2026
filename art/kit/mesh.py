"""Turns the parts of a model into triangles, and lays them out on one texture."""

import importlib
import multiprocessing

import fast_simplification
import numpy as np
import trimesh
import xatlas
from skimage.measure import marching_cubes
from trimesh.ray.ray_pyembree import RayMeshIntersector

from .shapes import F, unit

COARSE = 0.03
BLOCK = 8


def triangulate(shape, low, high, detail, triangles):
    """Looks for the surface on a coarse grid first, then only fills in the blocks around it."""
    low, high = np.asarray(low, float), np.asarray(high, float)
    coarse = max(COARSE, (high - low).max() / 160)
    count = np.ceil((high - low) / coarse).astype(int) + 1
    axes = [low[i] + coarse * np.arange(count[i]) for i in range(3)]
    points = np.stack(np.meshgrid(*axes, indexing="ij"), -1).astype(F)
    near = np.argwhere(shape(points.reshape(-1, 3)).reshape(count) < coarse * 1.2)
    if not len(near):
        raise ValueError("nothing there: is the shape inside `low` and `high`?")
    low, high = low + near.min(0) * coarse - coarse, low + near.max(0) * coarse + coarse

    blocks = np.ceil((high - low) / (detail * BLOCK)).astype(int)
    middles = [low[i] + detail * BLOCK * (np.arange(blocks[i]) + 0.5) for i in range(3)]
    middles = np.stack(np.meshgrid(*middles, indexing="ij"), -1).astype(F)
    rough = shape(middles.reshape(-1, 3)).reshape(blocks)
    field = np.repeat(np.repeat(np.repeat(rough, BLOCK, 0), BLOCK, 1), BLOCK, 2).astype(F)
    field = np.pad(field, ((0, 1),) * 3, mode="edge")
    active = np.argwhere(np.abs(rough) < detail * BLOCK * 1.35)
    corners = np.stack(np.meshgrid(*[np.arange(BLOCK + 1)] * 3, indexing="ij"), -1).reshape(-1, 3)
    cells = (active[:, None] * BLOCK + corners[None]).reshape(-1, 3)
    field[cells[:, 0], cells[:, 1], cells[:, 2]] = shape((low + cells * detail).astype(F))

    points, faces, _, _ = marching_cubes(field, 0, spacing=(detail,) * 3)
    points, faces = points + low, faces[:, ::-1]
    for _ in range(6):  # on large flat sides it gives up early, but goes on when asked again
        if len(faces) <= triangles * 1.1:
            break
        points, faces = fast_simplification.simplify(
            points.astype(F), faces.astype(np.int32), target_count=int(triangles), agg=3
        )
    mesh = trimesh.Trimesh(points, faces, process=True)
    if mesh.volume < 0:
        mesh.invert()
    return mesh


def load(name):
    return importlib.import_module(f"models.{name}").model


def _one(job):
    import numba

    numba.set_num_threads(1)
    name, i = job
    model = load(name)
    part = model.parts[i]
    try:
        return i, triangulate(part.shape, model.low, model.high, part.detail, part.triangles)
    except Exception as error:
        raise RuntimeError(f"{name}, part {part.name}: {error}") from error


def drop_hidden(meshes, looks=110):
    """Drops triangles that can't be seen from anywhere, such as the inside of a joint."""
    rays = RayMeshIntersector(trimesh.util.concatenate(meshes))
    random = np.random.default_rng(1)
    dropped = 0
    for mesh in meshes:
        corners, normals, seen = mesh.triangles, mesh.face_normals, np.zeros(len(mesh.faces), bool)
        for _ in range(looks):
            weights = random.dirichlet((1, 1, 1), len(corners))
            away = random.normal(size=(len(corners), 3))
            away /= np.linalg.norm(away, axis=1)[:, None]
            away = away + normals * 1.001
            away /= np.linalg.norm(away, axis=1)[:, None]
            left = np.where(~seen)[0]
            if len(left):
                start = (corners * weights[..., None]).sum(1) + normals * 0.0015
                seen[left] = ~rays.intersects_any(start[left], away[left])
        touches = np.zeros(len(mesh.vertices), bool)
        touches[mesh.faces[seen]] = True
        keep = seen | touches[mesh.faces].any(1)
        if keep.sum() > 20:
            dropped += (~keep).sum()
            mesh.update_faces(keep)
            mesh.remove_unreferenced_vertices()
    return dropped


def build(name):
    """All parts as meshes, in the order of the model."""
    parts = load(name).parts
    slowest_first = sorted(range(len(parts)), key=lambda i: -parts[i].triangles / parts[i].detail ** 2)
    with multiprocessing.get_context("spawn").Pool(4) as pool:
        done = dict(pool.imap_unordered(_one, [(name, i) for i in slowest_first], 1))
    return [done[i] for i in range(len(parts))]


def crease(mesh, degrees=28):
    """Gives a point one copy for each side of an edge, so that the light doesn't bend around it. Also returns the normals."""
    mesh.update_faces(mesh.nondegenerate_faces())
    faces, normals = mesh.faces, mesh.face_normals
    around = mesh.vertex_faces[faces]  # for every corner of every triangle, the triangles that meet there
    near = (normals[around] * normals[:, None, None]).sum(-1) > np.cos(np.radians(degrees))
    weight = np.where((around >= 0) & near, mesh.area_faces[around], 0)
    corners = unit((normals[around] * weight[..., None]).sum(2)).reshape(-1, 3)
    keys = np.column_stack([faces.ravel(), np.round(corners * 24).astype(int)])
    _, first, place = np.unique(keys, axis=0, return_index=True, return_inverse=True)
    split = trimesh.Trimesh(mesh.vertices[faces.ravel()[first]], place.reshape(-1, 3), process=False)
    return split, corners[first]


def unwrap(parts, meshes):
    """One mesh with a place on the texture for every point: points, triangles, uv, which part each point is of, and the
    normals of crisp parts."""
    creased = [
        crease(mesh) if part.crisp else (mesh, np.full((len(mesh.vertices), 3), np.nan))
        for part, mesh in zip(parts, meshes)
    ]
    meshes = [mesh for mesh, _ in creased]
    atlas = xatlas.Atlas()
    for part, mesh in zip(parts, meshes):
        atlas.add_mesh(mesh.vertices.astype("f4") * part.sharp, mesh.faces.astype("u4"))
    chart, pack = xatlas.ChartOptions(), xatlas.PackOptions()
    chart.max_iterations, chart.normal_deviation_weight, chart.max_cost = 2, 1.6, 3.0
    pack.resolution, pack.padding, pack.bruteForce, pack.create_image = 2048, 5, False, False
    atlas.generate(chart, pack)
    points, faces, uvs, owner, normals, start = [], [], [], [], [], 0
    for i, mesh in enumerate(meshes):
        original, face, uv = atlas[i]
        points.append(mesh.vertices.astype("f4")[original])
        faces.append(face.astype("i4") + start)
        uvs.append(uv.astype("f4"))
        owner.append(np.full(len(original), i, "i4"))
        normals.append(creased[i][1][original].astype("f4"))
        start += len(original)
    return np.vstack(points), np.vstack(faces), np.vstack(uvs), np.concatenate(owner), np.vstack(normals)


__all__ = ["build", "drop_hidden", "load", "unit", "unwrap"]
