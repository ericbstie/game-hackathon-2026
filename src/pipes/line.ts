// The line a pipe follows.
import * as THREE from "three";
import { clamp, flatten, vec } from "../math";

/** metres between two points */
const STEP = 0.23;

/** A place on a line: where it is, the way the line goes there, and which side of the pipe is up. */
export interface Frame {
  at: THREE.Vector3;
  way: THREE.Vector3;
  up: THREE.Vector3;
}
export const frame = (): Frame => ({ at: vec(), way: vec(), up: vec() });

export interface Line {
  /** evenly spaced, from 0 up to and including `last` */
  frames: Frame[];
  last: number;
  length: number;
}

/** A line through these points; `upAt` tells which way is up somewhere. */
export function lineThrough(points: THREE.Vector3[], upAt: (point: THREE.Vector3) => THREE.Vector3): Line {
  const far = [0];
  for (let i = 1; i < points.length; i++) far.push(far[i - 1]! + points[i]!.distanceTo(points[i - 1]!));
  const length = far.at(-1)!;
  const last = Math.max(3, Math.ceil(length / STEP));
  const frames: Frame[] = [];
  for (let i = 0, k = 0; i <= last; i++) {
    const d = (length * i) / last;
    while (k < far.length - 2 && far[k + 1]! < d) k++;
    const part = Math.min(1, (d - far[k]!) / Math.max(1e-6, far[k + 1]! - far[k]!));
    frames.push({ at: vec().lerpVectors(points[k]!, points[k + 1]!, part), way: vec(), up: vec() });
  }
  frames.forEach(({ at, way, up }, i) => {
    way.subVectors(frames[Math.min(last, i + 1)]!.at, frames[Math.max(0, i - 1)]!.at).normalize();
    flatten(up.copy(upAt(at)), way);
    if (i && up.length() < 0.3) flatten(up.copy(frames[i - 1]!.up), way); // straight up or down: keep the side it had
    up.normalize();
  });
  return { frames, last, length };
}

/** The place `d` metres along the line. */
export function along({ frames, last, length }: Line, d: number, out = frame()): Frame {
  const x = clamp(d / length, 0, 1) * last;
  const i = Math.min(Math.floor(x), last - 1);
  const from = frames[i]!;
  const to = frames[i + 1]!;
  out.at.lerpVectors(from.at, to.at, x - i);
  out.way.lerpVectors(from.way, to.way, x - i).normalize();
  out.up.lerpVectors(from.up, to.up, x - i).normalize();
  return out;
}
