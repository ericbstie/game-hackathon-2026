// The electric drill: an energy cube turns between three prongs, and lightning goes from it through the coil to the claws and
// into the ore. Every lump that leaves is a flash.
import * as THREE from "three";
import type { Dust } from "../effects";
import { FOG, fog } from "../look/fog";
import { Arcs } from "../look/arcs";
import { LEMON } from "../look/lemon";
import { asExtra } from "../look/paint";
import { ease, TAU, vec, Y } from "../math";
import { Engine } from "./engine";

// all in model units, as in art/models/electricdrill.py and rotor.py
const CUBE = { y: 2.53, size: 0.36 };
const CUPS = [60, 180, 300].map((a) => vec(0, 2.45, 0.44).applyAxisAngle(Y, (a / 360) * TAU));
/** where the claws are widest, above the rim of the deposit */
const CLAW = { r: 0.67, y: 0.46, turn: 0.23 };
const CLAWS = 4;
const NEEDLE = vec(0, 0.86, 0);
/** the first ones go from the cups to the cube, then one from every claw to the next, and the others from the needle */
const ARCS = CUPS.length + CLAWS + 3;

/** Puts the energy cube in, on one of its corners. */
export function fitElectric(model: THREE.Object3D, cube: THREE.Object3D) {
  cube.quaternion.setFromUnitVectors(vec(1, 1, 1).normalize(), Y);
  const turning = new THREE.Group().add(cube);
  turning.name = "power";
  turning.position.y = CUBE.y;
  turning.scale.setScalar(CUBE.size);
  model.add(turning);
}

/** The light that the claws leave behind when they go round fast. */
function makeSwoosh() {
  const geometry = new THREE.RingGeometry(CLAW.r - 0.07, CLAW.r + 0.09, 72, 1).rotateX(-TAU / 4);
  const material = new THREE.ShaderMaterial({
    uniforms: { ...fog, power: { value: 0 } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader:
      "varying vec3 at, seenAt; void main(){ at=position; vec4 seen=modelViewMatrix*vec4(position,1.); seenAt=seen.xyz; gl_Position=projectionMatrix*seen; }",
    fragmentShader: `uniform float power; varying vec3 at, seenAt; ${LEMON} ${FOG}
      void main(){ float behind=fract((${CLAW.turn}-atan(at.x,at.z))/${(TAU / CLAWS).toFixed(5)}), r=(length(at.xz)-${CLAW.r.toFixed(3)})/.08;
        float a=pow(1.-behind,1.8)*smoothstep(1.,.2,abs(r)+.6*behind)*power; gl_FragColor=vec4(lemon(.25+.75*a)*a*clearTo(seenAt),1.);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = asExtra(new THREE.Mesh(geometry, material), "lamp");
  mesh.position.y = CLAW.y;
  mesh.renderOrder = 3;
  return mesh;
}

export class Electric extends Engine {
  private readonly arcs = new Arcs(ARCS, 0.075);
  private readonly left = Array.from({ length: ARCS }, () => 0);
  private readonly swoosh = makeSwoosh();
  private readonly cube: THREE.Object3D;
  /** how hard it works, and the flash of the last lump, which fades away */
  private work = 0;
  private flash = 0;

  constructor(model: THREE.Object3D, dust: Dust) {
    super(model, dust, "electricdrill");
    this.cube = model.getObjectByName("power")!;
    model.add(this.arcs.mesh);
    this.digger.add(this.swoosh);
  }

  override stroke() {
    super.stroke();
    this.flash = 1;
  }

  override update(dt: number, eye: THREE.Vector3) {
    super.update(dt, eye);
    this.work += ((this.isDigging ? 1 : 0) - this.work) * ease(3, dt);
    this.flash *= Math.exp(-dt * 7);
    if (this.model.position.distanceTo(eye) > 160) return;
    this.cube.rotation.y += dt * (0.5 + 3 * this.work);
    this.swoosh.material.uniforms.power!.value = this.work * 0.9;
    this.crackle(dt);
  }

  private crackle(dt: number) {
    const { arcs, left, work, flash } = this;
    arcs.update(dt);
    for (let i = 0; i < ARCS; i++) {
      left[i]! -= dt;
      arcs.fade(i, Math.exp(-dt * 5));
      if (left[i]! > 0) continue;
      left[i] = 0.05 + Math.random() * (0.35 - 0.2 * work);
      const power = Math.random() < 0.15 + 0.6 * work + 0.4 * flash ? 0.5 + 0.4 * Math.random() + 0.3 * flash : 0;
      const a = Math.random() * TAU;
      const ore = vec(Math.sin(a) * 0.28, 0.3 + 0.35 * Math.random(), Math.cos(a) * 0.28);
      if (i < CUPS.length) {
        const cup = CUPS[i]!;
        const cube = vec(0, CUBE.y, 0).lerp(cup, 0.45).add(vec().randomDirection().multiplyScalar(0.1));
        arcs.set(i, power, cup, cube, 0.07);
      } else if (i < CUPS.length + CLAWS) {
        // from one claw to the next, around the outside
        const [from, to] = [0, 1].map((k) => {
          const turn = this.digger.rotation.y + CLAW.turn + ((i + k) / CLAWS) * TAU;
          return vec(Math.sin(turn) * CLAW.r, CLAW.y, Math.cos(turn) * CLAW.r);
        }) as [THREE.Vector3, THREE.Vector3];
        arcs.set(i, work > 0.1 ? power : 0, from, to, 0.12, from.clone().add(to).multiplyScalar(0.36).setY(0));
      } else arcs.set(i, work > 0.1 ? power : 0, NEEDLE, ore.setY(0.35), 0.16);
    }
  }

  remove() {
    this.arcs.dispose();
    this.swoosh.geometry.dispose();
    this.swoosh.material.dispose();
  }
}
