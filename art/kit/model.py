"""What a model is made of. Files in art/models/ describe one `Model` each: parts, and what is painted on them."""

from dataclasses import dataclass

from .palette import GLOWS
from .shapes import F, unit, vec


@dataclass
class Part:
    name: str
    shape: object
    """function of points (N, 3) that gives the distance to the surface"""
    paint: str
    """a name from the palette"""
    triangles: int = 560
    detail: float = 0.008
    """size of the smallest thing that survives, in model units: smaller is slower"""
    along: object = (0, 1, 0)
    """the way the brush goes: a direction, or "around y" or "around z" for rings and barrels"""
    sharp: float = 1.0
    """how much more room it gets on the texture, for what you look at up close"""
    calm: bool = False
    """gentler swings of colour, for large white surfaces"""
    crisp: bool = False
    """flat sides stay flat right up to their edges, for what is built from plates"""

    @property
    def glows(self):
        return self.paint in GLOWS


class Model:
    """`low` and `high` are the corners of a box that everything fits in. `pixels` is the size it is painted at, and
    `ships` the size of the texture in the game. `levels` are how many triangles it has close by, further off and far
    away (None: as they are, for what is always close by). `crisp` is what its parts are unless they say otherwise."""

    def __init__(self, low, high, pixels=2048, ships=1024, levels=(9000, 2200, 500), crisp=False):
        self.crisp = crisp
        self.low, self.high, self.pixels, self.ships, self.levels = low, high, pixels, ships, levels
        self.parts: list[Part] = []
        self.regions: dict[str, list] = {}
        self.marks: list = []

    def part(self, name, shape, paint, triangles=560, detail=0.008, **more):
        self.parts.append(Part(name, shape, paint, triangles, detail, **{"crisp": self.crisp, **more}))
        return shape

    def region(self, part, where, paint):
        """Paints a piece of a part in another colour, with an ink line around it. `where(points, normals)` is a distance:
        less than 0 is inside. Add a little noise to it, so that the border isn't a ruler line."""
        self.regions.setdefault(part, []).append((where, paint))

    def line(self, part, points, towards, width, colour):
        """One stroke through points in front of a part, dropped onto it in the direction `towards`."""
        self.marks.append(("line", part, points, towards, width, colour))

    def dot(self, part, point, towards, radius, colour):
        self.marks.append(("dot", part, point, towards, radius, colour))


__all__ = ["F", "Model", "Part", "unit", "vec"]
