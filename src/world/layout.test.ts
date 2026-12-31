import { expect, test } from "bun:test";
import type { Layer } from "../assets";
import { TAU, vec } from "../math";
import { layOut, type Shapes } from "./layout";

const RADIUS = 60;
const shapes: Shapes = {};
for (const name of ["slab1", "slab2", "slab3", "slab4", "slab5", "slab6"]) {
  const { layers }: { layers: Layer[] } = await Bun.file(`assets/models/${name}.json`).json();
  shapes[name] = layers;
}
const { slabs, deposits, start } = layOut(shapes, RADIUS, () => RADIUS + 0.3);

test("every deposit lies on level rock, with room for a drill and its pipes", () => {
  expect(deposits.length).toBe(12);
  for (const { position, up } of deposits) {
    const side = vec(0.3, 0.5, 0.8).cross(up).normalize();
    for (let i = 0; i < 16; i++) {
      const point = side
        .clone()
        .applyAxisAngle(up, (i / 16) * TAU)
        .multiplyScalar(i % 2 ? 5 : 2)
        .add(position);
      expect(slabs.topAt(point.clone().normalize())!.far).toBeLessThan(point.length() + 0.05);
      expect(slabs.topAt(point.clone().normalize())!.far).toBeGreaterThan(point.length() - 1);
    }
  }
});

test("one piece of pipe reaches from the first deposit to the second", () => {
  expect(deposits[0]!.position.distanceTo(deposits[1]!.position)).toBeLessThan(36);
});

test("you start on the slab of the first deposit", () => {
  const { position, up } = deposits[0]!;
  const at = start.clone().normalize();
  const ground = at.multiplyScalar(slabs.topAt(at)!.far);
  expect(Math.abs(ground.sub(position).dot(up))).toBeLessThan(0.01);
});

test("you don't drop out of sight when you step back from the start", () => {
  const high = slabs.topAt(start.clone().normalize())!.far;
  const back = start.clone().sub(deposits[0]!.position).normalize();
  for (let far = 0; far < 18; far++) {
    const at = start.clone().addScaledVector(back, far).normalize();
    expect(slabs.topAt(at)!.far).toBeGreaterThan(high - 1);
  }
});

test("the core only shows in cracks", () => {
  let bare = 0;
  for (let i = 0; i < 4000; i++) {
    const y = 1 - (2 * i + 1) / 4000;
    const r = Math.sqrt(1 - y * y);
    if ((slabs.topAt(vec(Math.cos(i * 2.4) * r, y, Math.sin(i * 2.4) * r), RADIUS + 3.3)?.far ?? 0) < RADIUS - 2.5)
      bare++;
  }
  expect(bare / 4000).toBeLessThan(0.01);
});
