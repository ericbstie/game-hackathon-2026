// A rock of any shape, with caves and overhangs: a box of points that each know how far they are from its surface.
import * as THREE from "three";
import { inflate, loadJson } from "../assets";
import { clamp, vec, type XYZ } from "../math";
import { Mass } from "./mass";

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
}
/** Where a copy of a rock goes, in place of what its file says. */
export interface Copied extends Pick<CarvingFile, "position" | "quaternion"> {
  scale: number;
}

export class Carving extends Mass {
  readonly position: THREE.Vector3;
  readonly turn: THREE.Quaternion;
  private readonly back: THREE.Quaternion;
  protected readonly middle: THREE.Vector3;
  readonly reach: number;
  protected readonly spread: number;

  constructor(
    private readonly file: Omit<CarvingFile, "distances">,
    private readonly distances: Int8Array,
  ) {
    super();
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
  static async load(name: string, copied?: Copied) {
    const file = await loadJson<CarvingFile>(`planets/${name}.json`);
    const { scale = 1, ...place } = copied ?? {};
    const low = file.low.map((metres) => metres * scale) as CarvingFile["low"];
    const placed = { ...file, ...place, low, cell: file.cell * scale, unit: file.unit * scale };
    return new Carving(placed, new Int8Array(await inflate(file.distances)));
  }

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
    const inBox = (flat(at) * (1 - w) + flat(at + sheet) * w) * unit;
    return beside ? Math.max(beside, inBox - beside) : inBox;
  }
}
const LOCAL = vec();
