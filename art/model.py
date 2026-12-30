"""Models and paints something in models/:   mise run art drill
With --clay it stops before painting, which takes seconds: get the shape right first. Everything lands in art/out/."""

import argparse
import json
import subprocess
import time
from pathlib import Path

import cv2
import numpy as np

from kit.clay import clay
from kit.mesh import build, drop_hidden, load, unwrap
from kit.paint import Painter

HERE = Path(__file__).parent
OUT = HERE / "out"
ASSETS = HERE.parent / "assets" / "models"


def save(name, picture, size, quality):
    if size < picture.shape[0]:
        picture = cv2.resize(picture, (size, size), interpolation=cv2.INTER_AREA)
    options = [cv2.IMWRITE_JPEG_QUALITY, quality, cv2.IMWRITE_JPEG_PROGRESSIVE, 1]
    cv2.imwrite(str(ASSETS / f"{name}.jpg"), picture[..., ::-1] if picture.ndim == 3 else picture, options)


def main(name, only_clay):
    start = time.time()

    def say(what):
        print(f"{time.time() - start:5.1f}s  {what}", flush=True)

    OUT.mkdir(exist_ok=True)
    model = load(name)
    meshes = build(name)
    say(f"{sum(len(mesh.faces) for mesh in meshes)} triangles in {len(meshes)} parts")
    clay(model, meshes, OUT / f"{name}-clay.jpg")
    say(f"clay: art/out/{name}-clay.jpg")
    if only_clay:
        return
    say(f"{drop_hidden(meshes)} hidden triangles dropped")
    points, faces, uv, owner, crisp = unwrap(model.parts, meshes)
    say("unwrapped")
    painter = Painter(model, points, faces, uv, owner, crisp)
    pictures = painter.paint()
    say(f"painted with {sum(len(layer[0]) for layer in painter.layers)} strokes")
    save(f"{name}_base", pictures["base"], model.ships, 82)
    save(f"{name}_normal", pictures["normal"], min(model.ships, 1024), 80)
    save(f"{name}_gloss", pictures["gloss"], min(model.ships, 1024), 75)

    kinds = np.array(
        ["glow" if part.glows else "pearl" if part.paint == "obsidian" else "paint" for part in model.parts]
    )
    groups = []
    for kind in ("paint", "pearl", "glow"):
        chosen = faces[kinds[owner[faces[:, 0]]] == kind]
        if len(chosen):
            groups.append(dict(name=kind, index=chosen.ravel().tolist()))
    mesh = dict(position=points, normal=painter.normals, uv=uv)
    mesh = {key: value.ravel().astype(float).round(5).tolist() for key, value in mesh.items()}
    (OUT / f"{name}.json").write_text(json.dumps(mesh | dict(groups=groups, levels=model.levels)))
    subprocess.run(["bun", HERE / "pack.ts", name], check=True)


if __name__ == "__main__":
    arguments = argparse.ArgumentParser(description=__doc__)
    arguments.add_argument("name")
    arguments.add_argument("--clay", action="store_true")
    given = arguments.parse_args()
    main(given.name, given.clay)
