import * as THREE from "three";

export const { clamp, lerp, smoothstep } = THREE.MathUtils;
export const TAU = Math.PI * 2;
export const Y = new THREE.Vector3(0, 1, 0);
export type XYZ = [number, number, number];
export const vec = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** How much of the way to go this frame, to approach something at the same pace on any frame rate. */
export const ease = (rate: number, dt: number) => 1 - Math.exp(-dt * rate);
/** The part of `v` that lies flat on the ground. Changes `v`. */
export const flatten = (v: THREE.Vector3, up: THREE.Vector3) => v.addScaledVector(up, -v.dot(up));
