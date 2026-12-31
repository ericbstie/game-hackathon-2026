// The shape of a planet: a cube blown up into a ball, with a height at every corner of its grid.
import * as THREE from "three";
import { inflate, loadJson } from "../assets";
import { clamp, vec, Y } from "../math";

export interface PlanetFile {
  label: string;
  radius: number;
  /** colour of the air, and of rock that is steep */
  air: string;
  rock?: string[];
  /** squares along the edge of a face; size of a face on the texture; border around it */
  grid: number;
  tile: number;
  gutter: number;
  heightMin: number;
  heightMax: number;
  heights: string;
  /** what lies over the ground on Tempest */
  fog?: Pick<PlanetFile, "heightMin" | "heightMax" | "heights">;
  spots: { kind: SpotKind; position: [number, number, number]; up: [number, number, number]; scale: number }[];
}
/** The places in the world that something can be built on. */
export type SpotKind = "volcano" | "outcrop" | "geyser" | "bolt";

/** what lies deeper in the ground than this stays there, in metres */
const DEEPEST = 3;
// normal, then the directions of u and v
const FACES = [
  [vec(1, 0, 0), vec(0, 0, -1), vec(0, -1, 0)],
  [vec(-1, 0, 0), vec(0, 0, 1), vec(0, -1, 0)],
  [vec(0, 1, 0), vec(1, 0, 0), vec(0, 0, 1)],
  [vec(0, -1, 0), vec(1, 0, 0), vec(0, 0, -1)],
  [vec(0, 0, 1), vec(1, 0, 0), vec(0, -1, 0)],
  [vec(0, 0, -1), vec(-1, 0, 0), vec(0, -1, 0)],
] as const;

export class Ground {
  private constructor(
    readonly file: PlanetFile,
    private readonly heights: Float32Array,
  ) {}

  static async load(name: string) {
    return Ground.from(await loadJson<PlanetFile>(`planets/${name}.json`));
  }
  private static async from(file: PlanetFile) {
    const packed = new Uint16Array(await inflate(file.heights));
    const { radius, heightMin, heightMax } = file;
    return new Ground(
      file,
      Float32Array.from(packed, (h) => radius + heightMin + (h / 65535) * (heightMax - heightMin)),
    );
  }

  /** The fog that lies over it, if there is any. `deep` is how many metres of it there are at each point, and how warm it
   * is there as `warmAt` says. */
  async fog(warmAt: (at: THREE.Vector3) => number) {
    if (!this.file.fog) return [];
    const fog = await Ground.from({ ...this.file, ...this.file.fog });
    const n = this.file.grid + 1;
    return fog.pieces().map(({ geometry, levels }, face) => {
      const { position, normal } = geometry.attributes as Record<string, THREE.BufferAttribute>;
      const deep = new Float32Array(n * n * 2);
      const at = vec();
      geometry.setIndex(levels[0]!);
      geometry.computeVertexNormals();
      for (let i = 0; i < n * n; i++) {
        at.fromBufferAttribute(position!, i);
        deep[i * 2] = fog.heights[face * n * n + i]! - this.heights[face * n * n + i]!;
        deep[i * 2 + 1] = warmAt(at);
        // the same on both sides of a seam
        const isEdge = i < n || i >= n * n - n || i % n === 0 || i % n === n - 1;
        if (isEdge) normal!.setXYZ(i, ...fog.normalAt(at).toArray());
      }
      geometry.setAttribute("deep", new THREE.BufferAttribute(deep, 2));
      // nothing to draw where the ground sticks out
      const isSeen = (i: number) => deep[i * 2]! > -0.6;
      const seen = levels.map(({ array }) => {
        const index: number[] = [];
        for (let i = 0; i < array.length; i += 3) {
          const three = [array[i]!, array[i + 1]!, array[i + 2]!];
          if (three.some(isSeen)) index.push(...three);
        }
        return new THREE.BufferAttribute(new Uint16Array(index), 1);
      });
      return { geometry, levels: seen };
    });
  }

  /** Sinks the ground into what lies on it, where it would come through. `topAt` is how far from the middle that ends. */
  sinkInto(topAt: (direction: THREE.Vector3, below: number) => number) {
    const n = this.file.grid + 1;
    for (let i = 0; i < this.heights.length; i++) {
      const top = topAt(this.directionTo(Math.floor(i / (n * n)), i % n, Math.floor(i / n) % n), this.heights[i]! + 3);
      if (top > this.heights[i]! - DEEPEST) this.heights[i] = Math.min(this.heights[i]!, top - 0.5);
    }
  }
  private directionTo(face: number, column: number, row: number, out = vec()) {
    const [normal, u, v] = FACES[face]!;
    const { grid } = this.file;
    return out
      .copy(normal)
      .addScaledVector(u, Math.tan((((column / grid) * 2 - 1) * Math.PI) / 4))
      .addScaledVector(v, Math.tan((((row / grid) * 2 - 1) * Math.PI) / 4))
      .normalize();
  }

  /** One piece per face, so the far side can be skipped. The textures lie three by two on their sheet. */
  pieces() {
    const { grid, tile, gutter } = this.file;
    const n = grid + 1;
    const at = vec();
    const onSheet = (side: number, s: number, count: number) =>
      (side * tile + gutter + ((s + 1) / 2) * (tile - 2 * gutter)) / (count * tile);
    return FACES.map((_, face) => {
      const positions = new Float32Array(n * n * 3);
      const normals = new Float32Array(n * n * 3);
      const uvs = new Float32Array(n * n * 2);
      for (let row = 0, k = 0; row < n; row++) {
        for (let column = 0; column < n; column++, k++) {
          const a = (column / grid) * 2 - 1;
          const b = (row / grid) * 2 - 1;
          this.directionTo(face, column, row, at).toArray(normals, k * 3);
          at.multiplyScalar(this.heights[(face * n + row) * n + column]!).toArray(positions, k * 3);
          uvs[k * 2] = onSheet(face % 3, a, 3);
          uvs[k * 2 + 1] = onSheet(Math.floor(face / 3), b, 2);
        }
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
      geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
      geometry.computeBoundingSphere();
      // the same points, skipping some from further away
      const levels = [1, 2, 4].map((step) => {
        const index: number[] = [];
        for (let row = 0; row < grid; row += step) {
          for (let column = 0; column < grid; column += step) {
            const a = row * n + column;
            const b = a + step * n;
            index.push(a, b, a + step, a + step, b, b + step);
          }
        }
        return new THREE.BufferAttribute(new Uint16Array(index), 1);
      });
      geometry.setIndex(levels[2]!);
      return { geometry, levels };
    });
  }

  /** How far the ground is from the middle of the planet in a direction. */
  radiusAt(direction: THREE.Vector3) {
    const d = probe.copy(direction).normalize();
    const x = Math.abs(d.x);
    const y = Math.abs(d.y);
    const z = Math.abs(d.z);
    const face = x >= y && x >= z ? (d.x > 0 ? 0 : 1) : y >= z ? (d.y > 0 ? 2 : 3) : d.z > 0 ? 4 : 5;
    const [normal, u, v] = FACES[face]!;
    const depth = d.dot(normal);
    const grid = this.file.grid;
    const n = grid + 1;
    const place = (along: THREE.Vector3) =>
      clamp((((Math.atan(d.dot(along) / depth) * 4) / Math.PI + 1) / 2) * grid, 0, grid - 1e-4);
    const across = place(u);
    const down = place(v);
    const column = Math.floor(across);
    const row = Math.floor(down);
    const fx = across - column;
    const fy = down - row;
    const o = (face * n + row) * n + column;
    const H = this.heights;
    return (H[o]! * (1 - fx) + H[o + 1]! * fx) * (1 - fy) + (H[o + n]! * (1 - fx) + H[o + n + 1]! * fx) * fy;
  }

  /** Where a ray from the planet's point of view first meets the ground. */
  raycast(ray: THREE.Ray, far = 60) {
    const at = vec();
    const above = (t: number) => ray.at(t, at).length() - this.radiusAt(at) > 0;
    for (let t = 0, before = 0; t <= far; before = t, t += 0.5) {
      if (above(t)) continue;
      let low = before;
      let high = t;
      for (let i = 0; i < 8; i++) {
        const middle = (low + high) / 2;
        if (above(middle)) low = middle;
        else high = middle;
      }
      const point = ray.at(high, vec());
      return { point, normal: this.normalAt(point) };
    }
    return null;
  }

  normalAt(point: THREE.Vector3) {
    const out = point.clone().normalize();
    const a = vec()
      .crossVectors(out, Math.abs(out.y) < 0.9 ? Y : SIDE)
      .normalize();
    const b = vec().crossVectors(out, a);
    const beside = (v: THREE.Vector3, k: number) => {
      const p = point.clone().addScaledVector(v, k).normalize();
      return p.multiplyScalar(this.radiusAt(p));
    };
    const normal = beside(a, 0.5)
      .sub(beside(a, -0.5))
      .cross(beside(b, 0.5).sub(beside(b, -0.5)))
      .normalize();
    return normal.dot(out) < 0 ? normal.negate() : normal;
  }
}
const probe = vec();
const SIDE = vec(0.7, 0.1, 0.7);
