// The Dyson sphere: hexagons of light around the sun, which the solar station projects one by one.
import * as THREE from "three";
import { loadTexture } from "../assets";
import { TAU, vec } from "../math";
import { SUN_AT, SUN_RADIUS } from "./sun";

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

export const SPHERE_RADIUS = SUN_RADIUS * 1.72;
const CELLS = honeycomb(6);
/** hexagons a second, and how fast they go out again, all together, in seconds */
const PACE = 3;
const FADE = 1.4;

export class DysonSphere {
  /** hexagons there are now; the last one is still growing */
  grown = 0;
  private lens: THREE.Vector3 | null = null;
  private readonly order: Cell[] = [];
  private readonly panes;
  private readonly ray;
  private readonly uniforms = {
    grown: { value: 0 },
    fresh: { value: 0 },
    show: { value: 0 },
    time: { value: 0 },
    strokes: { value: null as THREE.Texture | null },
  };
  private drawn = -1;

  constructor(scene: THREE.Scene) {
    void loadTexture("planets/strokes.jpg").then((strokes) => (this.uniforms.strokes.value = strokes));
    this.panes = new THREE.Mesh(this.makeCells(), this.makeGlass());
    this.panes.position.copy(SUN_AT);
    this.panes.scale.setScalar(SPHERE_RADIUS);
    this.panes.renderOrder = -1;
    this.ray = new THREE.Mesh(
      new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(18 * 3), 3)),
      this.makeLight(),
    );
    this.ray.geometry.setAttribute(
      "far",
      new THREE.BufferAttribute(
        Float32Array.from({ length: 18 }, (_, i) => (i % 3 ? 1 : 0)),
        1,
      ),
    );
    this.ray.frustumCulled = false;
    this.ray.renderOrder = 6;
    scene.add(this.panes, this.ray);
  }
  get share() {
    return Math.min(1, this.grown / CELLS.length);
  }
  get isShown() {
    return !!this.lens;
  }
  get isComplete() {
    return this.grown >= CELLS.length;
  }

  /** From now on a projector at this place adds hexagons, starting on its own side of the sun. */
  start(lens: THREE.Vector3) {
    this.lens = lens.clone();
    const facing = vec().subVectors(lens, SUN_AT).normalize();
    const turn = (cell: Cell) => cell.middle.angleTo(facing) + 0.3 * jitter(cell.middle);
    this.order.splice(0, Infinity, ...[...CELLS].sort((a, b) => turn(a) - turn(b)));
    this.grown = 0;
    this.drawn = -1;
    this.sort();
  }
  stop() {
    this.lens = null;
  }

  update(dt: number) {
    const { uniforms, lens } = this;
    uniforms.time.value += dt;
    const isGrowing = !!lens && !this.isComplete;
    if (isGrowing) this.grown = Math.min(CELLS.length, this.grown + PACE * dt);
    uniforms.grown.value = this.grown;
    uniforms.fresh.value += ((isGrowing ? 1 : 0) - uniforms.fresh.value) * Math.min(1, dt * 1.5);
    uniforms.show.value = lens ? 1 : Math.max(0, uniforms.show.value - dt / FADE);
    this.panes.visible = uniforms.show.value > 0 && this.grown > 0;
    this.ray.visible = isGrowing;
    if (isGrowing) this.point(lens);
  }

  /** Shines the ray at the hexagon that is growing. */
  private point(lens: THREE.Vector3) {
    const now = Math.floor(this.grown);
    if (now === this.drawn) return;
    this.drawn = now;
    const { corners, middle } = this.order[Math.min(now, CELLS.length - 1)]!;
    const position = this.ray.geometry.getAttribute("position");
    const at = (corner: THREE.Vector3) =>
      vec().lerpVectors(middle, corner, 0.94).multiplyScalar(SPHERE_RADIUS).add(SUN_AT);
    for (let i = 0; i < 6; i++) {
      const [a, b] = [corners[i % corners.length]!, corners[(i + 1) % corners.length]!].map(at);
      position.setXYZ(i * 3, lens.x, lens.y, lens.z);
      position.setXYZ(i * 3 + 1, a!.x, a!.y, a!.z);
      position.setXYZ(i * 3 + 2, b!.x, b!.y, b!.z);
    }
    position.needsUpdate = true;
  }

  /** Every cell is a fan of triangles around its middle. */
  private makeCells() {
    const geometry = new THREE.BufferGeometry();
    const position: number[] = [];
    const middles: number[] = [];
    const inside: number[] = [];
    const index: number[] = [];
    for (const { middle, corners } of CELLS) {
      const first = position.length / 3;
      const east = vec(0.31, 0.89, 0.33)
        .cross(middle)
        .normalize()
        .applyAxisAngle(middle, jitter(middle) * TAU);
      const north = vec().crossVectors(middle, east);
      const add = (p: THREE.Vector3, rim: number) => {
        position.push(...p.toArray());
        middles.push(...middle.toArray());
        inside.push(p.dot(east), p.dot(north), rim);
      };
      add(middle, 0);
      for (const corner of corners) add(corner, 1);
      corners.forEach((_, i) => index.push(first, first + 1 + i, first + 1 + ((i + 1) % corners.length)));
    }
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute("middle", new THREE.Float32BufferAttribute(middles, 3));
    geometry.setAttribute("inside", new THREE.Float32BufferAttribute(inside, 3));
    geometry.setAttribute("turn", new THREE.Float32BufferAttribute(new Float32Array(position.length / 3), 1));
    geometry.setIndex(index);
    geometry.boundingSphere = new THREE.Sphere(vec(), 1.1);
    return geometry;
  }
  /** Tells every cell when it is its turn. */
  private sort() {
    const turns = new Map(this.order.map((cell, i) => [cell, i]));
    const turn = this.panes.geometry.getAttribute("turn");
    let at = 0;
    for (const cell of CELLS) for (let i = 0; i <= cell.corners.length; i++) turn.setX(at++, turns.get(cell)!);
    turn.needsUpdate = true;
  }

  private makeGlass() {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: false,
      uniforms: this.uniforms,
      vertexShader: `attribute vec3 middle, inside; attribute float turn; uniform float grown; varying vec3 v; varying float age, luck;
        void main(){ v=inside; age=grown-turn; luck=fract(turn*.618);
          float k=clamp(age,0.,1.), size=.95*(1.-exp(-5.5*k)*cos(8.*k)); if(k>=1.) size=.95;
          vec4 at=viewMatrix*modelMatrix*vec4(mix(middle,position,size)*(1.+.05*(1.-k)*(1.-k)),1.);
          gl_Position=age>0.?projectionMatrix*at:vec4(2.,2.,2.,1.); }`,
      fragmentShader: `uniform sampler2D strokes; uniform float show, fresh; varying vec3 v; varying float age, luck;
        void main(){ float s=texture2D(strokes,v.xy*1.7+luck*7.).g-.5;
          float rim=smoothstep(.86,.89,v.z+.10*s), young=fresh*exp(-max(age-.6,0.)*.45);
          float t=.42+1.2*s+.35*(luck-.5);
          vec3 c=mix(vec3(.05,.33,.44),vec3(.12,.56,.62),smoothstep(.36,.42,t)); c=mix(c,vec3(.36,.82,.78),smoothstep(.66,.72,t));
          c=mix(c,vec3(.72,1.,.92),rim); c=mix(c,vec3(.93,1.,.95),young);
          gl_FragColor=vec4(c*c,mix(.40,.72,max(rim,young))*show);
          #include <colorspace_fragment>
        }`,
    });
  }
  private makeLight() {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: this.uniforms,
      vertexShader:
        "attribute float far; varying float f; void main(){ f=far; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }",
      fragmentShader: `uniform float time; varying float f;
        void main(){ float run=smoothstep(.55,.8,fract(f*3.-time*2.4)); gl_FragColor=vec4(mix(vec3(.30,.80,.76),vec3(.72,1.,.92),run),(.26+.16*run)*(1.-.45*f));
          #include <colorspace_fragment>
        }`,
    });
  }
}
/** A number from 0 to 1 that belongs to a direction. */
const jitter = ({ x, y, z }: THREE.Vector3) => {
  const k = Math.abs(Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5);
  return k - Math.floor(k);
};
