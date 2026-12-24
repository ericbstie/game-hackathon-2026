// The shape of a pipe: bends painted pieces (assets/models/pipe) along a line.
import * as THREE from "three";
import { levelOf, loadPack, type Pack } from "../assets";
import { TAU, vec } from "../math";
import { along, frame, type Frame, type Line } from "./line";

/** The kit is painted in the units of the universe filter. */
const UNIT = 5.5;
// in metres: thickness, height of its middle above the ground, distance between two brass rings
export const RADIUS = 0.109 * UNIT;
export const CLEAR = 0.2 * UNIT;
const JOINT = 3.2;
/** corners around the tube, and metres between two rows of them */
const ROUND = 18;
const STEP = 0.23;

type Name = "foot" | "ball" | "rim" | "sleeve" | "throat" | "joint0" | "joint1" | "joint2" | "joint3";
interface Piece {
  position: Float32Array;
  normal: Float32Array;
  uv: Float32Array;
  index: ArrayLike<number>;
  count: number;
}
export let kit: Pack;
let pieces: Record<Name, Piece[]>;

export async function loadPipeKit() {
  kit = await loadPack("pipe");
  const unpack = (geometry: THREE.BufferGeometry): Piece => {
    const { position, normal, uv } = geometry.attributes as Record<string, THREE.BufferAttribute>;
    const read = (attribute: THREE.BufferAttribute, size: number, scale = 1) =>
      Float32Array.from(
        { length: attribute.count * size },
        (_, i) => attribute.getComponent(Math.floor(i / size), i % size) * scale,
      );
    return {
      position: read(position!, 3, UNIT),
      normal: read(normal!, 3),
      uv: read(uv!, 2),
      index: geometry.index!.array,
      count: position!.count,
    };
  };
  pieces = Object.fromEntries(
    kit.parts.map(({ name, geometry }) => [name, [0, 1].map((level) => unpack(levelOf(geometry, level)))]),
  ) as typeof pieces;
}

const SIZES = { position: 3, normal: 3, uv: 2, core: 4, run: 4 };
type Buffers = { [K in keyof typeof SIZES]: Float32Array<ArrayBuffer> } & {
  index: Uint16Array<ArrayBuffer>;
  grown: boolean;
};
export const buffers = (): Buffers => ({
  position: new Float32Array(),
  normal: new Float32Array(),
  uv: new Float32Array(),
  core: new Float32Array(),
  run: new Float32Array(),
  index: new Uint16Array(),
  grown: true,
});

interface Options {
  /** how far along the pipe it is, for what travels through */
  d?: number;
  level?: number;
  /** 1 for what swells when something passes, 0 for what stands still */
  soft?: number;
  wide?: number;
  tall?: number;
  lift?: number;
}

/**
 * Collects painted pieces into one geometry, measured from `origin`. Two extra attributes make it move (see paint.ts):
 * `core` is the way from the middle of the pipe and how much it swells, `run` is the way along it and how far.
 */
export class Shape {
  private points = 0;
  private corners = 0;
  private readonly side = vec();

  constructor(
    private readonly origin: THREE.Vector3,
    private readonly data = buffers(),
  ) {}

  private makeRoom(points: number, corners: number) {
    const { data } = this;
    for (const key of Object.keys(SIZES) as (keyof typeof SIZES)[]) {
      const need = (this.points + points) * SIZES[key];
      if (data[key].length >= need) continue;
      const bigger = new Float32Array(Math.ceil(need * 1.5));
      bigger.set(data[key]);
      data[key] = bigger;
      data.grown = true;
    }
    if (data.index.length < this.corners + corners) {
      const bigger = new Uint16Array(Math.ceil((this.corners + corners) * 1.5));
      bigger.set(data.index);
      data.index = bigger;
      data.grown = true;
    }
  }

  /** x, y, z: the point from the middle of the pipe, to the side, up and forward. */
  private point(
    { at, way, up }: Frame,
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    u: number,
    v: number,
    d: number,
    soft: number,
  ) {
    const { data, side, origin } = this;
    const i = this.points++;
    for (let k = 0; k < 3; k++) {
      const s = side.getComponent(k);
      const t = up.getComponent(k);
      const w = way.getComponent(k);
      const out = s * x + t * y;
      data.position[i * 3 + k] = at.getComponent(k) - origin.getComponent(k) + out + w * z;
      data.normal[i * 3 + k] = s * nx + t * ny + w * nz;
      data.core[i * 4 + k] = out;
      data.run[i * 4 + k] = w;
    }
    data.core[i * 4 + 3] = soft;
    data.run[i * 4 + 3] = d;
    data.uv[i * 2] = u;
    data.uv[i * 2 + 1] = v;
  }

  /** One painted piece at a place on the line. */
  add(name: Name, place: Frame, { d = 0, level = 0, soft = 1, wide = 1, tall = 1, lift = 0 }: Options = {}) {
    const { position, normal, uv, index, count } = pieces[name][level]!;
    this.makeRoom(count, index.length);
    const base = this.points;
    this.side.crossVectors(place.up, place.way).normalize();
    for (let i = 0; i < count; i++) {
      const a = i * 3;
      this.point(
        place,
        position[a]! * wide,
        position[a + 1]! * tall + lift,
        position[a + 2]!,
        normal[a]!,
        normal[a + 1]!,
        normal[a + 2]!,
        uv[i * 2]!,
        uv[i * 2 + 1]!,
        d,
        soft,
      );
    }
    for (let i = 0; i < index.length; i++) this.data.index[this.corners++] = base + index[i]!;
  }

  /** The white tube itself, from ring to ring. */
  tube(
    line: Line,
    {
      radius = () => RADIUS,
      seed = 0,
      coarse = 1,
    }: { radius?: (d: number) => number; seed?: number; coarse?: number } = {},
  ) {
    const [x0, y0, x1, y1] = kit.tube!;
    const joints = Math.max(1, Math.round(line.length / JOINT));
    const size = line.length / joints;
    const rows = Math.max(3, Math.round(size / (STEP * coarse)));
    const round = Math.round(ROUND / Math.sqrt(coarse));
    const place = frame();
    this.makeRoom(joints * (rows + 1) * (round + 1), joints * rows * round * 6);
    for (let j = 0; j < joints; j++) {
      // which of the three painted stretches, and which way round
      const random = Math.abs(Math.sin((j + seed) * 91.7) * 1e4);
      const stretch = Math.floor(random) % 3;
      const reversed = Math.floor(random * 7) % 2;
      const base = this.points;
      for (let i = 0; i <= rows; i++) {
        const part = i / rows;
        const d = (j + part) * size;
        const r = radius(d);
        along(line, d, place);
        this.side.crossVectors(place.up, place.way).normalize();
        const u = x0 + ((x1 - x0) * (stretch + (reversed ? 1 - part : part))) / 3;
        for (let k = 0; k <= round; k++) {
          const x = -Math.sin((k / round) * TAU);
          const y = -Math.cos((k / round) * TAU);
          this.point(place, x * r, y * r, 0, x, y, 0, u, y0 + ((y1 - y0) * k) / round, d, 1);
        }
      }
      for (let i = 0; i < rows; i++) {
        for (let k = 0; k < round; k++) {
          const a = base + i * (round + 1) + k;
          const b = a + round + 1;
          for (const corner of [a, b, a + 1, b, b + 1, a + 1]) this.data.index[this.corners++] = corner;
        }
      }
    }
    return { joints, size };
  }

  /** Refills a geometry that changes every frame. */
  into(geometry: THREE.BufferGeometry) {
    const { data } = this;
    if (data.grown || !geometry.index) {
      geometry.dispose();
      for (const key of Object.keys(SIZES) as (keyof typeof SIZES)[])
        geometry.setAttribute(key, new THREE.BufferAttribute(data[key], SIZES[key]));
      geometry.setIndex(new THREE.BufferAttribute(data.index, 1));
      data.grown = false;
    } else {
      for (const attribute of Object.values(geometry.attributes)) attribute.needsUpdate = true;
      geometry.index.needsUpdate = true;
    }
    geometry.setDrawRange(0, this.corners);
  }
  /** A geometry of its own, for something that stays. */
  keep() {
    const geometry = new THREE.BufferGeometry();
    for (const key of Object.keys(SIZES) as (keyof typeof SIZES)[])
      geometry.setAttribute(
        key,
        new THREE.BufferAttribute(this.data[key].slice(0, this.points * SIZES[key]), SIZES[key]),
      );
    geometry.setIndex(new THREE.BufferAttribute(this.data.index.slice(0, this.corners), 1));
    geometry.computeBoundingSphere();
    return geometry;
  }
}
