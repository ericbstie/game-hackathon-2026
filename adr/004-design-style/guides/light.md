# Light, materials and movement

The painted textures are half of the look. The other half is in `src/look/`.

![What the light adds](../references/light.jpg)

1. A painted model in ordinary light. It looks soft and plastic.
2. The light in two hard steps, with a warm line where it turns to shadow.
3. Teal and coral edges, and glints on brass and glass.
4. The ink line.

## Use what is there

Nothing in the game uses a plain three.js material on something you can touch. Pick one of these:

**A painted model** comes with everything.

```ts
const { model } = await loadModel("lamp");
```

**A shape made in code** borrows its paint from a model, so that it belongs with it. `src/pipes/paint.ts` does this for pipes.

```ts
const pack = await loadPack("pipe");
const mesh = inked(geometry, paintMaterial(pack), inkMaterial(pack.map));
```

**A liquid, or anything that changes shape or colour**, is painted by its shader.

```ts
const jam = wetMaterial({
  key: "jam", // one name for each different shader
  uniforms: { time },
  head: "uniform float time;",
  // two flat colours with a hard border: never a smooth blend
  colour: `diffuseColor.rgb = mix(vec3(.55, .02, .10), vec3(.85, .10, .16), smoothstep(.50, .54, n3(vViewPosition * 2. + time)));`,
  shine: GLINT(0.5, 0.955, 0.97),
});
```

**Something that isn't there yet** is a hologram.

```ts
const ghost = hologram();
ghost.uniforms.color.value.set(FITS);
scene.add(toHologram(model, ghost));
```

**Smoke, dust and sparks** are dabs of paint on sprites.

```ts
const puff = new THREE.Sprite(
  new THREE.SpriteMaterial({ map: brushDab(["#ffffff", "#e4d4e4", "#c4b4cc"], 0.34), transparent: true, depthWrite: false }),
);
```

## Writing a new shader

- Turn every smooth value into two flat tones: `smoothstep(.42, .62, d)`, never `d` itself. The narrow slope keeps the border from flickering.
- Move those borders with noise (`n3` in `NOISE`), so that they look painted.
- Add the edge light: it makes things stand out from the ground in the shade.
- Give the material its own `customProgramCacheKey`. Without it three.js reuses the shader of another material.
- A `ShaderMaterial` has to end with `#include <colorspace_fragment>`, or its colours come out too dark.
- Light that things give themselves is flat and bright, without any shadow or ink.

## Movement

Things squash and spring back. This is how a building lands, in 0.7 seconds:

```ts
const tall = 1 - 0.85 * Math.exp(-7 * k) * Math.cos(15 * k); // k goes from 0 to 1
const wide = 1 + (1 - tall) * 0.45; // it keeps its volume
model.scale.set(wide, tall, wide).multiplyScalar(scale);
```

- Something that lands also throws up dust, and something that takes in a lump heaves.
- Large things move less than small ones: a drill heaves by 5%, a universe scrubber by 1%.
- The ink line is redrawn five times a second, not every frame. That is what makes it look drawn.
- Leave out swaying and shaking for people who ask for less motion (`prefers-reduced-motion`).
