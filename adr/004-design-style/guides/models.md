# Making a model

A model is one Python file in `art/models/` that describes shapes and what they are made of. The kit in `art/kit/` turns them into triangles and paints them, in about ten seconds, so try a lot. The example here is a lamp that isn't in the game.

```sh
mise run art lamp --clay   # only the shape: art/out/lamp-clay.jpg
mise run art lamp          # painted, into assets/models/
mise run dev               # then open /look?lamp=1.2&store
```

Up is y, the front faces +z and the ground is at y = 0. Go a little below the ground, because planets are round. Most models are 2 to 3 units tall, and the game scales them.

## 1. Look before you start

Find out how other games draw this thing. Then open the closest model that is already here and keep it next to yours:

- white and new: `mixer.py`, `store.py`, `filter.py`
- old and patched up: `drill.py`, `extractor.py`, `builder.py`
- from nature: `geyser.py`, `pad.py`, `outcrop.py`

## 2. Write it, from big to small

1. **The big shape.** You should know what it is from the outline alone. Two or three forms, one clearly the largest.
2. **What it is for.** The part you look at first gets the brass, the light or the colour.
3. **A few small things** that show how it is held together: a collar, a wheel, straps, rivets. Stop at three or four.
4. **Painted on**: bands, dust at the foot, a needle on a dial.

```python
from kit import *

model = Model((-0.9, -0.25, -0.9), (0.9, 2.75, 1.1))

FRONT = unit(vec(0, -0.42, 1))
MOUTH = vec(0, 2.05, 0.70)


def behind_mouth(p):
    return np.where(p[:, Y] > 1.5, (p - MOUTH) @ FRONT, -1)


# the big shape: a white neck that swells into a horn, on three feet
bends = [(0, -0.2, 0, 0.27), (0, 0.5, 0, 0.20), (0, 1.35, -0.06, 0.125), (0, 2.0, 0.02, 0.14), (0, 2.2, 0.36, 0.21)]
neck = wobble(tube([*bends, (0, 2.0, 0.82, 0.275)], 12), 0.010, 4, 1)
hollow = ellipsoid(MOUTH, (0.215, 0.215, 0.26), facing(FRONT))
model.part("neck", cut(overlap(neck, behind_mouth), hollow), "porcelain", 3000, 0.009, calm=True)
fins = union(*[facing_out(foot(0.42, 0.06, 0.12, 0.66, 0.10, -0.12, 0.54), a) for a in (0, 2.09, 4.19)])
model.part("feet", wobble(fins, 0.006, 5, 2), "porcelain", 1200, 0.009, calm=True)

# what it is for
model.part("lamp", ellipsoid(MOUTH - FRONT * 0.10, (0.17, 0.17, 0.12), facing(FRONT)), "ember", 500)
model.part("rim", wobble(ring(MOUTH, 0.255, 0.046, Z, turn=facing(FRONT)), 0.004, 6, 3), "brass", 1000, 0.007)

# a few small things that show how it was put together
model.part("collar", wobble(ring((0, 1.20, -0.05), 0.145, 0.034), 0.004, 6, 4), "brass", 740, 0.007, along="around y")
handle, spokes = wheel((0, 2.50, 0.16), 0.12)
model.part("handle", handle, "scarf", 600, 0.006)
model.part("spokes", union(spokes, tube([(0, 2.20, 0.16, 0.05), (0, 2.50, 0.16, 0.03)], 1)), "brass", 400, 0.006)

# painted on: a band, and dust from the ground
model.region("neck", lambda p, n: np.abs(p[:, Y] - 0.98 - 0.006 * noise(p, 4, 5)) - 0.028, "bottle")
for part in ("neck", "feet"):
    model.region(part, lambda p, n: p[:, Y] - 0.09 - 0.01 * noise(p, 5, 6), "slate")
```

Worth knowing:

- `wobble` goes on almost everything. Keep it well below the thickness of the part.
- `calm=True` is for large white surfaces. Without it they look dirty.
- `along` is the way the brush goes. Use `"around y"` for rings and barrels, and the long side for everything else.
- `sharp=2` gives a part more room on the texture, for what you see up close.
- Let parts sink into each other by at least 0.01. Two surfaces in the same place flicker.
- Add noise to the border of a region, so that it isn't a ruler line.
- White machines get their feet from `foot` and their cuts from `slanted`, so that all of them have the same 30 degrees.
- Take colours from `kit/palette.py`. A new one is a ramp of five, from plum or navy to cream.

## 3. Get the shape right in clay

Paint never saves a weak shape. Look at the clay from all four sides, and fix it before you paint.

![Three tries](../references/clay.jpg)

1. The horn ends in a ball in front of its ring, and the wheel sticks out like a tap.
2. The cut that made the end flat goes on forever, so it also took a piece out of the foot.
3. Right: `behind_mouth` only cuts near the top.

## 4. Paint

![How the paint is built up](../references/strokes.jpg)

The kit paints the way a painter does: big strokes in a few flat tones, then the form, then stray warm and cool strokes with the detail, and lines last. All of it depends on the shape: light goes on edges, ink in the folds and where parts meet. So if a surface looks empty, it is usually the shape that needs something, not the paint.

## 5. Put it in the game

Something you can build needs an entry in `src/building/structures.ts`, and a case in `makeMachine` if it does something. Anything else:

```ts
const { model, solid } = await loadModel("lamp");
const up = planet.upAt(position);
model.position.copy(planet.surface(position.clone().sub(planet.centre)));
model.quaternion.setFromUnitVectors(Y, up);
model.scale.setScalar(1.2);
scene.add(model);
planet.solids.push({ ...solid, at: model.position.clone().sub(planet.centre), up, scale: 1.2 }); // you bump into it
// every frame
const far = model.position.distanceTo(camera.position);
setLevel(model, far < 45 ? 0 : far < 160 ? 1 : 2);
```

Then go through the [checks](checks.md).
