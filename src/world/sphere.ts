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
/**
 * How it is turned on, in seconds from when a flash leaves the station for the far side. That side falls shut first, then
 * the side you see from the station, and at last the hexagon in front of it, which stays open alone for a moment.
 */
const SHUT = { far: 1.5, near: 3.3, all: 7.2, last: 1.3 };
/** what you see of it from the station, as an angle from there */
const NEAR_SIDE = 0.85;

export class DysonSphere implements Obstacle {
  /** where the light of the projector comes from, while there is one */
  private lens: THREE.Vector3 | null = null;
  /** takes what the next hexagon is made of, and says whether that was there */
  private pay = () => true;
  /** the middle of the hexagon that was begun last, until all are there */
  newest: THREE.Vector3 | null = null;
  private readonly begun = new Set<Cell>();
  private readonly closed = new Set<Cell>();
  private readonly shut = new Set<Cell>();
  private wait = 0;
  /** seconds since it was turned on */
  private since: number | null = null;
  /** a hexagon fell shut; `share` is how many have */
  onShut = (_share: number) => {};

  constructor(
    private readonly tiles: Pick<Tiles, "build" | "isClosed" | "shut" | "shutness" | "flash" | "clear" | "update">,
  ) {}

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

  get isOn() {
    return this.since !== null;
  }
  /** Whether no light gets out any more. */
  get isShut() {
    return this.shut.size === CELLS.length && CELLS.every((cell) => this.tiles.shutness(cell) === 1);
  }
  /** How much of the sun still shines on a place, from 1 to 0. */
  sunAt(point: THREE.Vector3) {
    if (!this.shut.size && !CELLS.some((cell) => this.tiles.shutness(cell))) return 1;
    const from = vec().subVectors(point, SUN_AT);
    const to = vec();
    let [open, all] = [0, 0];
    for (const cell of CELLS) {
      to.copy(cell.middle).multiplyScalar(SPHERE_RADIUS).sub(from);
      const far = to.length();
      const facing = -to.dot(cell.middle) / far;
      // only what has the sun behind it
      if (facing <= 0 || vec().crossVectors(from, to).length() / far > SUN_RADIUS) continue;
      const size = facing / far ** 2;
      all += size;
      open += size * (1 - this.tiles.shutness(cell));
    }
    return all ? open / all : 1;
  }

  /** From now on a projector adds hexagons, one each time that `pay` says yes. `lens` is read again all the time, so it can move. */
  start(lens: THREE.Vector3, pay = () => true) {
    this.stop();
    this.lens = lens;
    this.pay = pay;
  }
  stop() {
    this.lens = this.newest = null;
    this.since = null;
    this.begun.clear();
    this.closed.clear();
    this.shut.clear();
    this.tiles.clear();
  }
  /** Blocks the sun, for good. */
  turnOn() {
    if (!this.lens || !this.isComplete || this.isOn) return;
    this.since = 0;
    this.wait = SHUT.last;
    this.tiles.flash(this.facing(this.lens));
  }
  private facing(lens: THREE.Vector3) {
    return vec().subVectors(lens, SUN_AT).normalize();
  }

  /** `guest` is where you are. */
  update(dt: number, guest: THREE.Vector3) {
    if (this.lens && this.since !== null) this.close((this.since += dt), dt, this.lens);
    else this.wait -= dt;
    if (this.lens && !this.isComplete && this.wait <= 0) {
      const cell = this.next(this.lens, guest);
      if (cell && this.pay()) {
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
  /** Darkness comes from the far side to the station, wherever that is by now. */
  private close(since: number, dt: number, lens: THREE.Vector3) {
    if (since < SHUT.far || this.shut.size === CELLS.length) return;
    const isFar = since < SHUT.near;
    const k = isFar
      ? (since - SHUT.far) / (SHUT.near - SHUT.far)
      : Math.min(1, (since - SHUT.near) / (SHUT.all - SHUT.near));
    const edge = isFar ? Math.PI + (NEAR_SIDE - Math.PI) * k : NEAR_SIDE * (1 - k);
    const facing = this.facing(lens);
    const open = CELLS.filter((cell) => !this.shut.has(cell))
      .map((cell) => ({ cell, angle: cell.middle.angleTo(facing) }))
      .sort((a, b) => b.angle - a.angle);
    const last = open.pop()!;
    if (!open.length && (this.wait -= dt) <= 0) this.shutOne(last.cell);
    for (const { cell, angle } of open) if (angle + 0.1 * jitter(cell.middle) > edge) this.shutOne(cell);
  }
  private shutOne(cell: Cell) {
    this.shut.add(cell);
    this.tiles.shut(cell);
    this.onShut(this.shut.size / CELLS.length);
  }
  /** The open cell that is nearest to the projector, so that the sphere is wound around the sun as the station goes around it.
   * Those behind the sun come last, but it doesn't wait for them, as that would take a minute or more. */
  private next(lens: THREE.Vector3, guest: THREE.Vector3) {
    // the last one stays open until you are out
    if (this.begun.size === CELLS.length - 1 && guest.distanceTo(SUN_AT) < SOLID.to + BODY) return null;
    const far = lens.distanceTo(SUN_AT);
    const facing = this.facing(lens);
    // beyond this angle the sun is in the way of the light
    const reach = Math.acos(SUN_RADIUS / far) + Math.acos(SUN_RADIUS / SPHERE_RADIUS);
    let best: Cell | null = null;
    let least = Infinity;
    for (const cell of CELLS) {
      if (this.begun.has(cell)) continue;
      const angle = cell.middle.angleTo(facing);
      const turn = angle + 0.3 * jitter(cell.middle) + (angle > reach ? Math.PI : 0);
      if (turn >= least) continue;
      least = turn;
      best = cell;
    }
    return best;
  }

  distanceTo(point: THREE.Vector3) {
    if (!this.closed.size) return Infinity;
    const far = point.distanceTo(SUN_AT);
    return Math.max(far - SOLID.to, SOLID.from - far);
  }
  push(point: THREE.Vector3, before: THREE.Vector3, wide = BODY) {
    if (this.distanceTo(point) >= wide) return null;
    const out = vec().subVectors(point, SUN_AT).normalize();
    if (!this.closed.has(cellAt(out))) return null;
    // back to the side you came from
    const isOutside = before.distanceTo(SUN_AT) > (SOLID.from + SOLID.to) / 2;
    point.copy(SUN_AT).addScaledVector(out, isOutside ? SOLID.to + wide : SOLID.from - wide);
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
