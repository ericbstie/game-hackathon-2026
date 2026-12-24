# Planets and the sky

Both are painted by code: thousands of strokes on the six sides of a cube, big ones first. A stroke takes its colour from one function and its direction from another, so you never paint by hand. You change a function and look again.

```sh
mise run art-sky             # art/sky.py, in seconds
mise run art-planet cinder   # art/planets/cinder.py, in half a minute
```

What may be in the sky is decided in [universe background](../../001-universe-background/DECISION.md).

## The sky

`clouds` gives the colour and `flow` the way of the brush. Another galaxy is one more line in `LARGE`:

```python
# where it is, how large (from heart to edge, in radians), how much it leans, and its colours
Galaxy((0.82, 0.14, 0.55), 0.12, flat=0.6, roll=0.4, colours=COOL, seed=12),
```

- Keep the landmarks apart, and different in size, tilt and colour. People steer by them.
- Keep two thirds of the sky dark and quiet.

## A planet

A planet is one file in `art/planets/`. Everything on it comes from two functions, which take a direction and are used for the shape, the paint and the places to build:

- `height` is the height: a few rolls, one landmark, and old marks such as craters.
- `paint` is the colour: one ramp of five colours for each kind of ground, and noise to move between them.

A new kind of ground is a ramp and where it lies:

```python
moss = smooth(0.1, 0.4, layered_noise(p, 0.05, 61)) * (1 - smooth(0.2, 0.5, steep))  # patches, only where it is flat
colour = mix(colour, ramp("#16243a #1f4a48 #3f7a4c #86a850 #dcd48a", tone, soft=True), moss * 0.9)
```

- Two or three colours for each planet, and all shadows in the same plum or navy.
- Strokes go along the slope where it is flat and down it where it is steep. That is what makes the ground read as ground.
- The air has one colour, `AIR`, which should differ from the ground.
- Close to the ground a second layer of strokes shows, `strokes.jpg`, so that it never looks blurred. It is grey, because it only makes the paint lighter or darker.
