// A STAND-IN: the model designer makes the real one.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { vec, Y } from "../math";
import type { Piece } from "../world/bolt";
import { inked, inkMaterial } from "./paint";

export function makeBolt(pieces: Piece[]) {
  const all = pieces.map(({ from, to, r }) => {
    const [a, b] = [vec(...from), vec(...to)];
    const way = b.clone().sub(a);
    const wide = 1 / Math.cos(Math.PI / 6);
    const geometry = new THREE.CylinderGeometry(r[1] * wide, r[0] * wide, way.length() * 1.02, 6);
    geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, way.clone().normalize()));
    return geometry.translate(...a.add(b).multiplyScalar(0.5).toArray()).toNonIndexed();
  });
  const geometry = mergeGeometries(all);
  geometry.computeVertexNormals();
  const paint = new THREE.MeshToonMaterial({ color: "#ffd21e", emissive: "#ffb400", emissiveIntensity: 0.45 });
  const model = new THREE.Group();
  model.add(inked(geometry, paint, inkMaterial()));
  return model;
}
export function updateBolts(_time: number) {}
