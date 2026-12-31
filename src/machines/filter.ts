// The universe filter at work: what arrives lights up the holes in its blades, from the bottom to the tips, and it burns
// that down again.
import * as THREE from "three";
import { FILTERING } from "../balance";
import type { Dust } from "../effects";
import { shines } from "../look/daylight";
import { FOG, fog } from "../look/fog";
import { asExtra } from "../look/paint";
import { ease, smoothstep, vec } from "../math";
import { LIGHTS, noCounts, type Resource } from "../resources";
import { hum, playAt } from "../sound";
import { FULL, type Tank, TAKES } from "./machine";

// the string of holes along the cutting edge of each blade, as modelled in art/models/filter.py
const SLANT = Math.PI / 6;
const BLADES = [
  { z: -0.405, half: 0.465, top: 3.2 },
  { z: -0.135, half: 0.555, top: 3.64 },
  { z: 0.135, half: 0.555, top: 3.64 },
  { z: 0.405, half: 0.465, top: 3.2 },
];
const HOLES = BLADES.flatMap(({ z, half, top }) => {
  const x = -half + 0.13;
  const y = top - (2 * half) / Math.tan(SLANT) - 0.13 * Math.tan(SLANT / 2);
  const holes = [];
  // up along the slanted edge, and straight down from where it starts
  for (let i = 0; i < 8; i++)
    holes.push({
      x: x + Math.sin(SLANT) * i * 0.215,
      y: y + Math.cos(SLANT) * i * 0.215,
      z,
      top,
      r: 0.064 * 0.89 ** i,
    });
  for (let i = 1; i < 6; i++) holes.push({ x, y: y - i * 0.215, z, top, r: 0.064 * 0.89 ** i });
  return holes.filter((hole) => hole.y > 0.94);
});
const LOWEST = Math.min(...HOLES.map((hole) => hole.y));
/** how far up its blade a hole is, from 0 to 1 */
const heightOf = ({ y, top }: (typeof HOLES)[number]) => (y - LOWEST) / (top - 0.3 - LOWEST);

/** energy cubes it holds */
const ROOM = 12;
const GLOW = new THREE.Color("#5cf0dc");
const WHITE = new THREE.Color(1, 1, 1);

function lampStrokes() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#d8d8d8";
  context.fillRect(0, 0, 64, 64);
  context.globalAlpha = 0.3;
  for (let i = 0; i < 40; i++) {
    const r = 26 * (1 - i / 40);
    context.fillStyle = i % 3 ? "#ffffff" : "#c4c4c4";
    context.save();
    context.translate(32 + Math.cos(i * 2.4) * r, 32 + Math.sin(i * 2.4) * r);
    context.rotate(i * 1.9);
    context.beginPath();
    context.ellipse(0, 0, 13, 5, 0, 0, 7);
    context.fill();
    context.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
let paint: { lamp: THREE.Material; halo: THREE.Material } | undefined;
function makePaint() {
  const lamp = new THREE.MeshBasicMaterial({ map: lampStrokes(), side: THREE.DoubleSide });
  lamp.onBeforeCompile = shines;
  lamp.customProgramCacheKey = () => "lamp";
  const halo = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: fog,
    vertexShader:
      "varying vec2 u; varying vec3 c, seenAt; void main(){ u=uv*2.-1.; c=instanceColor; seenAt=(modelViewMatrix*instanceMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*vec4(seenAt,1.); }",
    fragmentShader: `varying vec2 u; varying vec3 c, seenAt; ${FOG} void main(){ float d=1.-smoothstep(.2,1.,length(u)); gl_FragColor=vec4(c,d*d*.55*(thick>0.?sqrt(through(seenAt,fogHere())):1.));
      #include <colorspace_fragment>
    }`,
  });
  return { lamp, halo };
}

export class Filter implements Tank {
  eaten = 0;
  isOpen = false;
  readonly counts = noCounts();
  readonly space = ROOM;
  /** how much of one of its cubes has burned, from 0 to 1 */
  burned = 0;
  private level = 0;
  /** how much harder than usual it runs, from 0 to 1 */
  drive = 0;
  private surge = 0;
  /** the colours of what came in, running up the blades: 0 at the bottom, 1 near the tips */
  private pulses: { up: number; colour: THREE.Color }[] = [];
  private breath = 0;
  private time = 0;
  private readonly lamps;
  private readonly halos;

  constructor(
    private readonly model: THREE.Object3D,
    private readonly dust: Dust,
  ) {
    paint ??= makePaint();
    this.lamps = asExtra(new THREE.InstancedMesh(new THREE.CircleGeometry(1, 20), paint.lamp, HOLES.length), "lamp");
    this.halos = asExtra(new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), paint.halo, HOLES.length * 2), "lamp");
    this.halos.renderOrder = 6;
    for (const mesh of [this.lamps, this.halos]) {
      for (let i = 0; i < mesh.count; i++) mesh.setColorAt(i, WHITE);
      mesh.frustumCulled = false;
      model.add(mesh);
    }
  }

  roomFor(resource: Resource, coming: Resource[]) {
    return resource === "cube" ? Math.max(0, ROOM - this.counts.cube - coming.length) : 0;
  }
  wants(resource: Resource, coming: Resource[]) {
    return this.roomFor(resource, coming) ? TAKES : FULL;
  }
  take(resource: Resource) {
    if (this.roomFor(resource, [])) this.counts[resource]++;
    this.eaten++;
    this.pulses.push({ up: 0, colour: LIGHTS[resource] });
  }
  handle(resource: Resource, by: number) {
    this.counts[resource] += by;
    playAt("gulp", this.model.getWorldPosition(vec()));
    if (by < 0) return;
    this.eaten += by;
    this.pulses.push({ up: 0, colour: LIGHTS[resource] });
  }
  get words() {
    if (!this.counts.cube) return this.eaten ? "Empty. It needs energy cubes" : "Needs energy cubes";
    if (this.level > 0.93) return "Running at full strength";
    return `Running at ${Math.max(5, Math.round(this.level * 20) * 5)}%`;
  }

  update(dt: number, eye: THREE.Vector3) {
    this.time += dt;
    this.burned = this.counts.cube && this.burned + dt / FILTERING;
    if (this.burned > 1) {
      this.burned--;
      this.counts.cube--;
    }
    this.level += (Math.min(1, ((this.counts.cube - this.burned) / ROOM) * 1.06) - this.level) * ease(3, dt);
    this.level = Math.max(this.level, this.drive);
    // light races up the blades, and air roars out of them
    this.surge += dt * this.drive * 5;
    if (this.surge > 1) {
      this.surge = 0;
      this.pulses.push({ up: 0, colour: WHITE });
      this.breathe(1 + 2.4 * this.drive, GLOW, 4 + 32 * this.drive);
    }
    for (const pulse of this.pulses) pulse.up += (dt / 1.25) * (1 + this.drive);
    if (this.pulses[0] && this.pulses[0].up > 1.25) this.breathe(1, this.pulses.shift()!.colour);
    this.breath += dt * this.level;
    hum("filter", this.model.position, this.level, 60);
    if (this.breath > 0.9) {
      this.breath = 0;
      this.breathe(0.6);
    }
    const isNear = this.model.getWorldPosition(vec()).distanceTo(eye) < 700;
    this.lamps.visible = this.halos.visible = isNear;
    if (isNear) this.light();
  }
  private light() {
    const matrix = new THREE.Matrix4();
    const colour = new THREE.Color();
    let count = 0;
    for (const hole of HOLES) {
      const { x, y, z, r } = hole;
      const up = heightOf(hole);
      let on = smoothstep(this.level * 1.14 - up, 0, 0.12) * (0.9 + 0.1 * Math.sin(this.time * 2.2 + up * 7 + z * 5));
      colour.copy(GLOW).multiplyScalar(on);
      for (const pulse of this.pulses) {
        const k = Math.exp(-(((up - pulse.up * 1.05) / 0.13) ** 2));
        on = Math.max(on, k);
        colour.lerp(pulse.colour, Math.min(1, k * 1.2));
      }
      if (on < 0.03) continue;
      const size = r * (0.55 + 0.45 * Math.min(1, on));
      for (const [k, side] of [-1, 1].entries()) {
        this.halos.setMatrixAt(count * 2 + k, matrix.makeScale(r * 3, r * 3, 1).setPosition(x, y, z + side * 0.058));
        this.halos.setColorAt(count * 2 + k, colour);
      }
      this.lamps.setMatrixAt(count, matrix.makeScale(size, size, 1).setPosition(x, y, z));
      this.lamps.setColorAt(count++, colour.multiplyScalar(1.25));
    }
    this.lamps.count = count;
    this.halos.count = count * 2;
    for (const mesh of [this.lamps, this.halos])
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = true;
  }
  /** Clean air leaves the tips. */
  private breathe(size: number, colour?: THREE.Color, speed = 2.6) {
    const tint = colour ? colour.clone().lerp(WHITE, 0.45) : "#eafffb";
    for (const { z, half, top } of BLADES) {
      const at = this.model.localToWorld(vec(half - 0.13, top - 0.1, z));
      const velocity = vec(0.25 + Math.random() * 0.3, 1, (Math.random() - 0.5) * 0.5)
        .applyQuaternion(this.model.quaternion)
        .multiplyScalar(speed + Math.random());
      this.dust.puff(at, velocity, 1.5 * size, 2.2, tint);
    }
  }
}
