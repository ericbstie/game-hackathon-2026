// A rock of any shape, with caves and overhangs: a box of points that each know how far they are from its surface.
import * as THREE from "three";
import { inflate, loadJson } from "../assets";
import { clamp, vec, type XYZ } from "../math";
import type { PlanetFile } from "./ground";
import { type Cut, GIRTH, type Rock } from "./rocks";

export interface CarvingFile {
  /** where it is on its planet, from the middle, and which way it is turned */
  position: XYZ;
  quaternion: [number, number, number, number];
  /** the first corner of the box, metres between two points, and how many there are along each side */
  low: XYZ;
  cell: number;
  size: XYZ;
  /** metres that 1 stands for in `distances`, which are less than 0 inside the rock; x goes fastest, then y */
  unit: number;
  distances: string;
  /** what grows on it, measured from where it is itself */
  spots: PlanetFile["spots"];
}

/** The furthest that a ray looks, in metres. */
const FAR = 150;
/** how far to either side to feel which way the surface faces, in metres */
const FEEL = 0.35;

export class Carving implements Rock {
  readonly position: THREE.Vector3;
  readonly turn: THREE.Quaternion;
  private readonly back: THREE.Quaternion;
  /** the middle of the box from the middle of the planet, and how far its corners are from there */
  private readonly middle: THREE.Vector3;
  readonly reach: number;
  private readonly spread: number;

  constructor(
    private readonly file: Omit<CarvingFile, "distances" | "spots">,
    private readonly distances: Int8Array,
  ) {
    const { position, quaternion, low, size, cell } = file;
    this.position = vec(...position);
    this.turn = new THREE.Quaternion(...quaternion);
    this.back = this.turn.clone().invert();
    const half = vec(...size)
      .subScalar(1)
      .multiplyScalar(cell / 2);
    this.reach = half.length();
    this.middle = half
      .add(vec(...low))
      .applyQuaternion(this.turn)
      .add(this.position);
    this.spread = Math.sqrt(Math.max(0, 1 - (this.reach / this.middle.length()) ** 2));
  }
  static async load(name: string) {
    const file = await loadJson<CarvingFile>(`planets/${name}.json`);
    const rock = new Carving(file, new Int8Array(await inflate(file.distances)));
    const spots = file.spots.map(({ position, up, ...spot }) => ({
      ...spot,
      position: vec(...position)
        .applyQuaternion(rock.turn)
        .add(rock.position)
        .toArray(),
      up: vec(...up)
        .applyQuaternion(rock.turn)
        .toArray(),
    }));
    return { rock, spots };
  }

  /** How far a point is from the surface, or less when it is further than a few metres. Less than 0 is inside. */
  distanceTo(point: THREE.Vector3) {
    const { low, cell, size, unit } = this.file;
    const p = LOCAL.copy(point).sub(this.position).applyQuaternion(this.back);
    const gx = (p.x - low[0]) / cell;
    const gy = (p.y - low[1]) / cell;
    const gz = (p.z - low[2]) / cell;
    const x = clamp(gx, 0, size[0] - 1.001);
    const y = clamp(gy, 0, size[1] - 1.001);
    const z = clamp(gz, 0, size[2] - 1.001);
    const beside = Math.hypot(gx - x, gy - y, gz - z) * cell;
    if (beside > 3) return beside;
    const i = Math.floor(x);
    const j = Math.floor(y);
    const k = Math.floor(z);
    const u = x - i;
    const v = y - j;
    const w = z - k;
    const row = size[0];
    const sheet = row * size[1];
    const at = (k * size[1] + j) * row + i;
    const d = this.distances;
    const across = (n: number) => d[n]! * (1 - u) + d[n + 1]! * u;
    const flat = (n: number) => across(n) * (1 - v) + across(n + row) * v;
    return Math.max(beside, (flat(at) * (1 - w) + flat(at + sheet) * w) * unit - beside);
  }
  /** The way out of it from here. */
  private normalAt(point: THREE.Vector3) {
    const normal = vec();
    const p = vec();
    for (const axis of ["x", "y", "z"] as const) {
      p.copy(point)[axis] += FEEL;
      const more = this.distanceTo(p);
      p[axis] -= 2 * FEEL;
      normal[axis] = more - this.distanceTo(p);
    }
    return normal.lengthSq() > 1e-8 ? normal.normalize() : normal.copy(point).normalize();
  }

  isTowards(direction: THREE.Vector3) {
    return this.middle.dot(direction) > this.middle.length() * this.spread;
  }
  exit(direction: THREE.Vector3, below: number) {
    const lowest = this.middle.length() - this.reach;
    let far = Math.min(below, this.middle.length() + this.reach);
    const point = vec();
    const distance = () => this.distanceTo(point.copy(direction).multiplyScalar(far));
    // what is above that height as well doesn't count
    for (let d = distance(); d < 0; d = distance()) if ((far -= Math.max(0.05, -d)) < lowest) return null;
    let d = distance();
    for (; d > 0.01; d = distance()) if ((far -= Math.max(0.02, d * 0.9)) < lowest) return null;
    far -= d;
    return { far, normal: this.normalAt(point.copy(direction).multiplyScalar(far)) };
  }
  enter(from: THREE.Vector3, direction: THREE.Vector3) {
    const point = vec();
    let isOut = false;
    for (let far = 0; far < FAR;) {
      const d = this.distanceTo(point.copy(from).addScaledVector(direction, far));
      if (isOut && d < 0.01) return { far, normal: this.normalAt(point) } satisfies Cut;
      isOut ||= d > 0;
      far += Math.max(0.02, Math.abs(d) * 0.9);
    }
    return null;
  }
  holds(point: THREE.Vector3) {
    return this.distanceTo(point) < GIRTH / 4;
  }
  push(point: THREE.Vector3) {
    const d = this.distanceTo(point);
    if (d >= GIRTH - 1e-3) return null;
    const normal = this.normalAt(point);
    point.addScaledVector(normal, GIRTH - d);
    return normal;
  }
}
const LOCAL = vec();
