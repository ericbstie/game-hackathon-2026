// The Dyson sphere: hexagons of light around the sun, which the solar station projects one by one.
import * as THREE from "three";
import { PACE } from "../balance";
import { vec } from "../math";
import { BODY, type Obstacle } from "./hitbox";
import { SUN_AT, SUN_RADIUS } from "./sun";
import type { Tiles } from "./tiles";

export interface Cell {
  /** where its middle is, as a direction, and its corners in order around that */
  middle: THREE.Vector3;
  corners: THREE.Vector3[];
}

/** A ball of hexagons: 10 n² + 2 cells, of which twelve have only five corners, because a ball can't be made of hexagons alone. */
export function honeycomb(n: number): Cell[] {
  const ico = new THREE.IcosahedronGeometry(1, 0).getAttribute("position");
  const cells = new Map<string, Cell>();
  const [a, b, c] = [vec(), vec(), vec()];
  for (let face = 0; face < 20; face++) {
    [a, b, c].forEach((v, k) => v.fromBufferAttribute(ico, face * 3 + k));
    // a triangle of points on every face; each point becomes a cell, and each small triangle a corner of three of them
    const point = (i: number, j: number) =>
      vec()
        .addScaledVector(a, n - i - j)
        .addScaledVector(b, i)
        .addScaledVector(c, j)
        .normalize();
    const corner = (points: THREE.Vector3[]) => {
      const middle = vec();
      for (const p of points) middle.add(p);
      middle.normalize();
      for (const p of points) {
        const key = p
          .toArray()
          .map((x) => Math.round(x * 1e4) + 0)
          .join();
        const cell = cells.get(key) ?? { middle: p, corners: [] };
        cells.set(key, cell);
        cell.corners.push(middle);
      }
    };
    for (let i = 0; i < n; i++)
      for (let j = 0; i + j < n; j++) {
        corner([point(i, j), point(i + 1, j), point(i, j + 1)]);
        if (i + j < n - 1) corner([point(i + 1, j), point(i + 1, j + 1), point(i, j + 1)]);
      }
  }
  for (const { middle, corners } of cells.values()) {
    const east = vec(0.31, 0.89, 0.33).cross(middle).normalize();
    const north = vec().crossVectors(middle, east);
    const angle = (p: THREE.Vector3) => Math.atan2(p.dot(north), p.dot(east));
    corners.sort((p, q) => angle(p) - angle(q));
  }
  return [...cells.values()];
}

export const SPHERE_RADIUS = 120;
export const CELLS = honeycomb(6);
/** Closed hexagons are solid from here to here, in metres from the middle of the sun, seams included. */
const SOLID = { from: 118.6, to: 120.6 };

export class DysonSphere implements Obstacle {
  /** where the light of the projector comes from, while there is one */
  private lens: THREE.Vector3 | null = null;
  /** the middle of the hexagon that was begun last, until all are there */
  newest: THREE.Vector3 | null = null;
  private readonly begun = new Set<Cell>();
  private readonly closed = new Set<Cell>();
  private wait = 0;

  constructor(private readonly tiles: Pick<Tiles, "build" | "isClosed" | "clear" | "update">) {}

  /** how many hexagons there are */
  get count() {
    return this.closed.size;
  }
  get share() {
    return this.closed.size / CELLS.length;
  }
  get isComplete() {
    return this.closed.size === CELLS.length;
  }

  /** From now on a projector adds hexagons. `lens` is read again all the time, so it can move. */
  start(lens: THREE.Vector3) {
    this.stop();
    this.lens = lens;
  }
  stop() {
    this.lens = this.newest = null;
    this.begun.clear();
    this.closed.clear();
    this.tiles.clear();
  }

  /** `guest` is where you are. */
  update(dt: number, guest: THREE.Vector3) {
    this.wait -= dt;
    if (this.lens && this.wait <= 0) {
      const cell = this.next(this.lens, guest);
      if (cell) {
        this.begun.add(cell);
        this.tiles.build(cell);
        this.newest = cell.middle.clone().multiplyScalar(SPHERE_RADIUS).add(SUN_AT);
        this.wait = Math.max(0, this.wait + 1 / PACE);
      }
    }
    this.tiles.update(dt, this.lens);
    for (const cell of this.begun) if (!this.closed.has(cell) && this.tiles.isClosed(cell)) this.closed.add(cell);
    if (this.isComplete) this.newest = null;
  }
  /** The open cell that is nearest to the projector, so that the sphere is wound around the sun as the station goes around it. */
  private next(lens: THREE.Vector3, guest: THREE.Vector3) {
    // the last one stays open until you are out
    if (this.begun.size === CELLS.length - 1 && guest.distanceTo(SUN_AT) < SOLID.to + BODY) return null;
    const far = lens.distanceTo(SUN_AT);
    const facing = vec().subVectors(lens, SUN_AT).normalize();
    // beyond this angle the sun is in the way of the light
    const reach = Math.acos(SUN_RADIUS / far) + Math.acos(SUN_RADIUS / SPHERE_RADIUS);
    let best: Cell | null = null;
    let least = Infinity;
    for (const cell of CELLS) {
      if (this.begun.has(cell)) continue;
      const angle = cell.middle.angleTo(facing);
      const turn = angle + 0.3 * jitter(cell.middle);
      if (angle > reach || turn >= least) continue;
      least = turn;
      best = cell;
    }
    return best;
  }

  /** How much sunlight still gets to a place, from 1 to 0. A stand-in until the sphere can shut. */
  sunAt(_point: THREE.Vector3) {
    return 1;
  }
  distanceTo(point: THREE.Vector3) {
    if (!this.closed.size) return Infinity;
    const far = point.distanceTo(SUN_AT);
    return Math.max(far - SOLID.to, SOLID.from - far);
  }
  push(point: THREE.Vector3, before: THREE.Vector3) {
    if (this.distanceTo(point) >= BODY) return null;
    const out = vec().subVectors(point, SUN_AT).normalize();
    if (!this.closed.has(cellAt(out))) return null;
    // back to the side you came from
    const isOutside = before.distanceTo(SUN_AT) > (SOLID.from + SOLID.to) / 2;
    point.copy(SUN_AT).addScaledVector(out, isOutside ? SOLID.to + BODY : SOLID.from - BODY);
    return isOutside ? out : out.negate();
  }
}
const cellAt = (direction: THREE.Vector3) =>
  CELLS.reduce((a, b) => (a.middle.dot(direction) > b.middle.dot(direction) ? a : b));
/** A number from 0 to 1 that belongs to a direction. */
export const jitter = ({ x, y, z }: THREE.Vector3) => {
  const k = Math.abs(Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5);
  return k - Math.floor(k);
};
