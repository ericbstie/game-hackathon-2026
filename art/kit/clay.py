"""A quick look at the shape, before any paint: the parts in flat colours from a few sides, next to the player."""

import cv2
import numpy as np
import trimesh
from trimesh.ray.ray_pyembree import RayMeshIntersector

from .palette import RAMPS
from .shapes import unit


def clay(model, meshes, path, turns=(0, 40, 90, 180), tall=760):
    whole = trimesh.util.concatenate(meshes)
    owner = np.concatenate([np.full(len(mesh.faces), i) for i, mesh in enumerate(meshes)])
    colours = np.array([RAMPS[part.paint][2] for part in model.parts])
    rays, corners = RayMeshIntersector(whole), whole.vertex_normals[whole.faces].copy()
    crisp = np.array([part.crisp for part in model.parts])[owner]
    corners[crisp] = whole.face_normals[crisp][:, None]
    low, high = whole.bounds
    middle, height = (low + high) / 2, (high[1] - low[1]) * 1.04
    width = np.hypot(high[0] - low[0], high[2] - low[2])
    columns = int(tall * width / height)
    views = []
    for turn in np.radians(turns):
        look = -np.array([np.sin(turn), 0.25, np.cos(turn)]) / np.hypot(1, 0.25)
        right = np.array([np.cos(turn), 0, -np.sin(turn)])
        up = np.cross(right, look)
        x, y = np.meshgrid((np.arange(columns) + 0.5) / columns - 0.5, 0.5 - (np.arange(tall) + 0.5) / tall)
        start = middle + x.reshape(-1, 1) * width * right + y.reshape(-1, 1) * height * 1.05 * up - look * 10
        at, ray, face = rays.intersects_location(start, np.repeat(look[None], len(start), 0), multiple_hits=False)
        weights = trimesh.triangles.points_to_barycentric(whole.triangles[face], at)[..., None]
        normal = unit((corners[face] * weights).sum(1))
        normal[(normal @ look) > 0] *= -1
        sun = unit(right * -0.5 + up * 0.8 - look * 0.6)
        shadow = rays.intersects_any(at + normal * 2e-3, np.repeat(sun[None], len(at), 0))
        light = 0.28 + 0.72 * np.clip(normal @ sun, 0, 1) * (1 - 0.75 * shadow)
        view = np.full((tall * columns, 3), 0.93)
        view[ray] = colours[owner[face]] * light[:, None]
        views.append(view.reshape(tall, columns, 3))
    cv2.imwrite(str(path), (np.clip(np.hstack(views), 0, 1) * 255).astype(np.uint8)[..., ::-1])
