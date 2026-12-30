// STAND-IN until the model designer's slabs are here.
import * as THREE from "three";
import type { Layer } from "../world/slabs";
import { inked, inkMaterial } from "./paint";

const WIDE = [28, 24, 20, 16, 12, 8];
export async function loadSlab(name: string) {
  const k = Number(name.at(-1)) - 1;
  const r = WIDE[k]! / 2;
  const n = [7, 6, 8, 5, 6, 5][k]!;
  const corner = (i: number, grow: number): [number, number] => {
    const a = ((i + 0.3 * Math.sin(i * 5.1 + k * 3)) / n) * Math.PI * 2;
    const far = r * (0.82 + 0.18 * Math.sin(i * 3.7 + k)) + grow * (Math.cos(a) > 0 ? 1 : 0.15);
    return [Math.cos(a) * far, Math.sin(a) * far * 0.8];
  };
  const layers: Layer[] = [0, 1, 2].map((j) => ({
    outline: Array.from({ length: n }, (_, i) => corner(i, j * 0.9)),
    top: j ? -0.4 - (j - 1) * 0.4 : 0,
    bottom: j === 2 ? -Math.min(5, 1.2 + r / 4) : -0.4 * (j + 1),
  }));
  const model = new THREE.Group();
  const paper = new THREE.CanvasTexture(new OffscreenCanvas(1, 1));
  for (const [j, { outline, top, bottom }] of layers.entries()) {
    const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: top - bottom, bevelEnabled: false });
    geometry.rotateX(-Math.PI / 2).translate(0, bottom, 0);
    const color = ["#e9e8ee", "#cfcdd8", "#b7b4c4"][j]!;
    model.add(inked(geometry, new THREE.MeshToonMaterial({ color }), inkMaterial(paper)));
  }
  return { model, layers };
}
