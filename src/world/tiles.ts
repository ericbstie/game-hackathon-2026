// How the hexagons of the Dyson sphere look, and how they are made: a ray of light draws each, and it springs open.
import * as THREE from "three";
import { loadTexture } from "../assets";
import { TAU, vec } from "../math";
import { type Cell, jitter } from "./sphere";
import { SUN_AT } from "./sun";

/** seconds until a hexagon is there, and until all of them have gone out */
const GROW = 1 / 3;
const FADE = 1.4;
const NEVER = 1e9;

export class Tiles {
  private readonly born = new Map<Cell, number>();
  private readonly firsts = new Map<Cell, number>();
  private latest: Cell | null = null;
  private isGoing = false;
  private readonly panes;
  private readonly ray;
  private readonly uniforms = {
    show: { value: 0 },
    time: { value: 0 },
    strokes: { value: null as THREE.Texture | null },
  };

  constructor(
    scene: THREE.Scene,
    private readonly cells: Cell[],
    private readonly radius: number,
  ) {
    void loadTexture("planets/strokes.jpg").then((strokes) => (this.uniforms.strokes.value = strokes));
    this.panes = new THREE.Mesh(this.makeCells(), this.makeGlass());
    this.panes.position.copy(SUN_AT);
    this.panes.scale.setScalar(radius);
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

  build(cell: Cell) {
    if (this.isGoing) this.empty();
    this.setBorn(cell, this.uniforms.time.value);
    this.latest = cell;
    this.uniforms.show.value = 1;
  }
  /** Whether it is far enough along to be solid. */
  isClosed(cell: Cell) {
    return this.age(cell) >= GROW;
  }
  /** Lets them all go out. */
  clear() {
    this.isGoing = true;
  }
  private empty() {
    this.isGoing = false;
    this.latest = null;
    for (const cell of this.cells) this.setBorn(cell, NEVER);
    this.born.clear();
  }
  private age(cell: Cell) {
    return this.uniforms.time.value - (this.born.get(cell) ?? NEVER);
  }
  private setBorn(cell: Cell, time: number) {
    const born = this.panes.geometry.getAttribute("born");
    const first = this.firsts.get(cell)!;
    for (let i = 0; i <= cell.corners.length; i++) born.setX(first + i, time);
    born.needsUpdate = true;
    this.born.set(cell, time);
  }

  /** `lens` is where the light comes from. */
  update(dt: number, lens: THREE.Vector3 | null) {
    const { time, show } = this.uniforms;
    time.value += dt;
    if (this.isGoing) show.value = Math.max(0, show.value - dt / FADE);
    this.panes.visible = show.value > 0;
    this.ray.visible = !!lens && !!this.latest && !this.isClosed(this.latest);
    if (this.ray.visible) this.point(lens!, this.latest!);
  }
  /** Shines the ray at a hexagon. */
  private point(lens: THREE.Vector3, { corners, middle }: Cell) {
    const position = this.ray.geometry.getAttribute("position");
    const at = (corner: THREE.Vector3) =>
      vec().lerpVectors(middle, corner, 0.94).multiplyScalar(this.radius).add(SUN_AT);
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
    for (const cell of this.cells) {
      const { middle, corners } = cell;
      const first = position.length / 3;
      this.firsts.set(cell, first);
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
    geometry.setAttribute(
      "born",
      new THREE.Float32BufferAttribute(new Float32Array(position.length / 3).fill(NEVER), 1),
    );
    geometry.setIndex(index);
    geometry.boundingSphere = new THREE.Sphere(vec(), 1.1);
    return geometry;
  }

  private makeGlass() {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: false,
      uniforms: this.uniforms,
      vertexShader: `attribute vec3 middle, inside; attribute float born; uniform float time; varying vec3 v; varying float age, luck;
        void main(){ v=inside; age=(time-born)*3.; luck=fract(born*1.854);
          float k=clamp(age,0.,1.), size=.95*(1.-exp(-5.5*k)*cos(8.*k)); if(k>=1.) size=.95;
          vec4 at=viewMatrix*modelMatrix*vec4(mix(middle,position,size)*(1.+.05*(1.-k)*(1.-k)),1.);
          gl_Position=age>0.?projectionMatrix*at:vec4(2.,2.,2.,1.); }`,
      fragmentShader: `uniform sampler2D strokes; uniform float show; varying vec3 v; varying float age, luck;
        void main(){ float s=texture2D(strokes,v.xy*1.7+luck*7.).g-.5;
          float rim=smoothstep(.86,.89,v.z+.10*s), young=exp(-max(age-.6,0.)*.45);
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
