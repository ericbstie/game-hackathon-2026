"""Paints something in planets/ into assets/planets/:   mise run art-planet cinder"""

import argparse
import base64
import importlib
import json
import zlib
from pathlib import Path

import cv2
import numpy as np

from kit.planet import COLOUR, GLOW, GUTTER, NORMAL, atlas, close_up
from kit.sphere import face_directions

OUT = Path(__file__).parent.parent / "assets" / "planets"


def save(name, picture, quality, size=None):
    picture = (np.clip(picture, 0, 1) * 255).astype(np.uint8)[..., ::-1]
    if size:
        picture = cv2.resize(picture, size, interpolation=cv2.INTER_AREA)
    cv2.imwrite(str(OUT / name), picture, [cv2.IMWRITE_JPEG_QUALITY, quality, cv2.IMWRITE_JPEG_PROGRESSIVE, 1])


def grid(planet, height):
    """The lowest and the highest, and all of them in between, packed."""
    steps = np.linspace(-1, 1, planet.GRID + 1)
    heights = np.stack([height(face_directions(face, steps, True).reshape(-1, 3)) for face in range(6)])
    low, high = float(heights.min()), float(heights.max())
    packed = np.round((heights - low) / (high - low) * 65535).astype("<u2").tobytes()
    return low, high, base64.b64encode(zlib.compress(packed, 9)).decode()


def main(name):
    planet = importlib.import_module(f"planets.{name}")
    low, high, heights = grid(planet, planet.height)
    file = dict(label=planet.LABEL, radius=planet.RADIUS, air=planet.AIR)
    if hasattr(planet, "ROCK"):
        file["rock"] = planet.ROCK
    file |= dict(grid=planet.GRID, tile=planet.TILE, gutter=GUTTER, heightMin=low, heightMax=high)
    file["spots"] = [
        dict(
            kind=kind,
            position=(d.astype(float) * (planet.RADIUS + float(lift))).round(3).tolist(),
            up=d.astype(float).round(4).tolist(),
            scale=scale,
        )
        for kind, d, scale, lift in planet.spots()
    ]
    file["heights"] = heights
    if hasattr(planet, "fog"):
        low, high, heights = grid(planet, planet.fog)
        file["fog"] = dict(heightMin=low, heightMax=high, heights=heights)
    (OUT / f"{name}.json").write_text(json.dumps(file, separators=(",", ":")))
    if hasattr(planet, "paint"):
        pictures, tile = atlas(planet), planet.TILE
        save(f"{name}_base.jpg", pictures[..., COLOUR], 86)
        save(f"{name}_normal.jpg", pictures[..., NORMAL], 84, (tile * 9 // 4, tile * 3 // 2))
        save(f"{name}_glow.jpg", pictures[..., GLOW], 80, (tile * 3 // 2, tile))
    save("strokes.jpg", close_up(), 88)


if __name__ == "__main__":
    arguments = argparse.ArgumentParser(description=__doc__)
    arguments.add_argument("name")
    main(arguments.parse_args().name)
