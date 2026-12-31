// The energy harvester. A coil pulls the charge out of a bolt, and it runs down a wire of raw ore into the compressor.
// There a press squeezes it in three strokes, until it is a ball that shoots out through the pipe.
import * as THREE from "three";
import { FOG, fog } from "../look/fog";
import { CHARGING } from "../balance";
import type { Dust } from "../effects";
import { Arcs } from "../look/arcs";
import type { Bolt } from "../look/bolt";
import { Ball } from "../look/charge";
import { daylight, DAYLIGHT } from "../look/daylight";
import { LEMON } from "../look/lemon";
import { asExtra, loadModel, NOISE } from "../look/paint";
import { Beads, loadRaw, makeRaw, updateRaw } from "../look/raw";
import { clamp, ease, lerp, smoothstep, TAU, vec, type XYZ } from "../math";
import { playAt } from "../sound";
import { FULL, type Machine } from "./machine";

/** Where the wire leaves the compressor and the coil, in model units, and how many metres one unit of the coil is. */
export const WIRE_OUT: XYZ = [0, 2.84, 0];
export const COIL_OUT: XYZ = [0, 0.8, 0.97];
export const COIL_SCALE = 0.8;
/** how thick the wire is, in metres */
const WIRE = 0.05;

// the compressor in model units, as in art/models/harvester.py
const GLASS = { r: 0.74, from: 0.37, to: 1.84 };
const CUP = vec(0, 0.62, 0);
const DIAL = { at: vec(0, 1.985, 1.062), tilt: -0.21, long: 0.095 };
/** where the press hangs, and where it goes at each stroke */
const REST = 1.6;
const STROKES = [1.24, 0.96, 0.72];
/** how far it is with one charge when each stroke comes, from 0 to 1 */
const WHEN = [0.6, 0.74, 0.88];
const SMALL = 0.12;
const LARGE = 0.2;
const ARCS = 12;

// what comes from the bolt for one charge: how many beads of light, and how fast they are in metres a second
const BEADS = 5;
const FAST = 20;
/** seconds that the coil takes to close */
const CLOSING = 0.85;

// the coil in its own units, as in art/models/coil.py
const WINDING = { r: 0.58, climb: 0.29, turns: 5, thick: 0.068, start: 0.4 + Math.PI };
const JAWS = [-0.8, 0.8].flatMap((y) => [0.5, 2.6, 4.7].map((a) => ({ y, a: a + (y > 0 ? 0.55 : 0) })));
/** how far the jaws stand back before they close */
const BACK = 0.16;

const wired = () => {
  const uniforms = { heat: { value: 0 }, time: { value: 0 }, press: { value: REST }, ...daylight, ...fog };
  const side = (side: THREE.Side) =>
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side,
      defines: { IS_FAR: side === THREE.BackSide ? 1 : 0 },
      uniforms,
      vertexShader: `varying vec3 n,v,p; varying float day; ${DAYLIGHT} void main(){ day=dayAt(modelViewMatrix[3].xyz); p=position; vec4 q=modelViewMatrix*vec4(position,1.); v=-q.xyz; n=normalMatrix*normal; gl_Position=projectionMatrix*q; }`,
      // thick panes with a net of wire inside
      fragmentShader: `uniform float heat, time, press; varying vec3 n,v,p; varying float day; ${NOISE} ${LEMON} ${DAYLIGHT} ${FOG}
        void main(){ float f=1.-abs(dot(normalize(n),normalize(v))), a=atan(p.x,p.z)*${GLASS.r.toFixed(2)}, rough=n3(p*vec3(6.,2.,6.));
          vec2 g=vec2(a+p.y,a-p.y)/.155+.05*(rough-.5), k=abs(fract(g)-.5), w=fwidth(g); float far=smoothstep(.55,.2,max(w.x,w.y)), net=1.-min(smoothstep(.035,.035+w.x*1.2,.5-k.x),smoothstep(.035,.035+w.y*1.2,.5-k.y));
          float streak=smoothstep(.62,.66,n3(vec3(a*3.4+p.y*1.1,p.y*.35,2.)))*.5, rim=smoothstep(.62,.95,f+.06*(rough-.5));
          // the light of what is inside, which falls on the panes and the wire
          float near=heat*smoothstep(press+.25,press-.15,p.y)*exp(-1.6*abs(p.y-.62)); vec4 all;
          bool isFar=IS_FAR==1; if(!isFar){ vec3 c=mix(vec3(.30,.46,.62),vec3(.86,.94,1.),streak); float alpha=.03+.34*rim+.16*streak;
            all=vec4(gloomy(dim(c,vec3(0.),day),vec3(0.),.3,-v)*alpha+lemon(.24+.3*rim)*near*(.05+.35*rim+.12*streak),alpha); }
          // the far side is dark, or you wouldn't see the lightning in front of it
          else all=vec4(vec3(.010,.006,.024)*.72+lemon(.16+.3*rough)*near*.16,.72);
          vec3 wire=mix(vec3(.10,.12,.22),vec3(1.,.72,.22),clamp(near*1.1,0.,1.)); all=mix(all,vec4(dim(wire,wire*near,day),1.)*.60,net*far*(isFar?.45:.75)); gl_FragColor=all*clearTo(-v);
          #include <colorspace_fragment>
        }`,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
  return { uniforms, back: side(THREE.BackSide), front: side(THREE.FrontSide) };
};

/** Adds the press, the glass, the crystal that the wire ends in and the needle of the dial. */
export async function fitHarvester(model: THREE.Object3D) {
  const [{ model: press }] = await Promise.all([loadModel("press"), loadRaw()]);
  press.name = "press";
  press.position.y = REST;
  const pane = new THREE.CylinderGeometry(GLASS.r, GLASS.r, GLASS.to - GLASS.from, 48, 1, true);
  pane.translate(0, (GLASS.to + GLASS.from) / 2, 0);
  const { back, front } = wired();
  for (const [name, material, order] of [
    ["back", back, 1.5],
    ["front", front, 4],
  ] as const) {
    const mesh = asExtra(new THREE.Mesh(pane, material), "lamp");
    mesh.name = name;
    mesh.renderOrder = order;
    model.add(mesh);
  }
  const crystal = makeRaw(
    [2.58, 2.66, 2.74, 2.82, 2.9, 2.97].map((y) => vec(0, y, 0)),
    (far) => [0.05, 0.1, 0.125, 0.115, 0.07, 0.012][Math.round(far / 0.08)] ?? 0.012,
  );
  const needle = new THREE.Mesh(
    new THREE.BoxGeometry(0.016, DIAL.long, 0.008).translate(0, DIAL.long / 2 - 0.02, 0),
    new THREE.MeshBasicMaterial({ color: "#b3261f" }),
  );
  needle.name = "needle";
  needle.position.copy(DIAL.at);
  needle.rotation.set(DIAL.tilt, 0, 2.2, "XYZ");
  model.add(press, crystal, needle);
}

/** The coil with its windings of raw ore, closed. */
export async function loadCoil() {
  const [{ model }, jaw] = await Promise.all([loadModel("coil"), loadModel("jaw"), loadRaw()]);
  const { r, climb, turns, thick, start } = WINDING;
  const body = new THREE.Group();
  body.name = "body";
  body.add(...model.children);
  const steps = turns * 18;
  const round = Array.from({ length: steps + 1 }, (_, i) => {
    const a = start + (i / steps) * turns * TAU;
    return vec(Math.sin(a) * r, (i / steps - 0.5) * climb * turns, Math.cos(a) * r);
  });
  const winding = makeRaw(round, () => thick);
  winding.name = "winding";
  body.add(winding);
  model.add(body);
  for (const { y, a } of JAWS) {
    const one = jaw.model.clone();
    one.name = "jaw";
    one.position.y = y;
    one.rotation.y = a;
    model.add(one);
  }
  return model;
}

/** The wire of raw ore along a curve in the world, from the compressor to the coil. */
export function makeWire(curve: THREE.Curve<THREE.Vector3>) {
  const points = curve.getSpacedPoints(Math.max(8, Math.round(curve.getLength() / 0.26)));
  return makeRaw(
    points,
    // a little thicker where it is held
    (far, long) => WIRE * (1 + 0.3 * Math.exp(-Math.min(far, long - far) * 5)),
    curve.getTangent(0),
  );
}

export class Harvester implements Machine {
  eaten = 0;
  private time = 0;
  /** seconds since the last charge left */
  private since = 0;
  private hasLeft = false;
  private strokes = 0;
  private readonly press;
  private readonly glass = wired();
  private readonly needle;
  private readonly arcs = new Arcs(ARCS, 0.06);
  private readonly left = Array.from({ length: ARCS }, () => 0);
  private readonly ball = new Ball();
  /** how fast the press goes, and the height that it is on its way to */
  private speed = 0;
  private goal = REST;
  /** how bright it is inside; a flash fades away */
  private flash = 0;
  private shaking = 0;
  /** how far each bead of light has come, in metres along the winding and the wire */
  private beads: number[] = [];
  private pulled = 0;
  private readonly winding: Beads;
  private readonly wire: Beads;
  private readonly body;
  private readonly jaws;
  private closed = 0;

  /** `slot` is the piece of the bolt that the coil is on. */
  constructor(
    private readonly model: THREE.Object3D,
    private readonly coil: THREE.Object3D,
    wire: THREE.Mesh,
    private readonly rod: { bolt: Bolt; slot: number },
    private readonly dust: Dust,
  ) {
    this.press = model.getObjectByName("press")!;
    this.needle = model.getObjectByName("needle")!;
    for (const name of ["back", "front"] as const)
      (model.getObjectByName(name) as THREE.Mesh).material = this.glass[name];
    this.body = coil.getObjectByName("body")!;
    this.jaws = coil.children.filter(({ name }) => name === "jaw");
    this.winding = new Beads(coil.getObjectByName("winding") as ReturnType<typeof makeRaw>);
    this.wire = new Beads(wire as ReturnType<typeof makeRaw>);
    model.add(this.arcs.mesh, this.ball.mesh);
    this.close(0);
  }

  wants() {
    return FULL;
  }
  take() {}

  /** A charge leaves. */
  stroke() {
    this.since = 0;
    this.strokes = 0;
    this.pulled = 0;
    this.hasLeft = true;
    this.flash = 1.4;
    this.shaking = 1;
    this.speed = 0;
    playAt("discharge", this.at());
    const front = this.model.localToWorld(vec(0, CUP.y, 1.3));
    const way = vec(0, 0.35, 1).transformDirection(this.model.matrixWorld);
    for (let i = 0; i < 4; i++)
      this.dust.puff(
        front,
        way
          .clone()
          .multiplyScalar(1.5 + i * 0.7)
          .add(vec().randomDirection()),
        0.7,
        0.7,
        "#fff0a8",
      );
  }

  update(dt: number, eye: THREE.Vector3) {
    this.time += dt;
    updateRaw(this.time);
    this.closed += dt;
    if (this.closed < CLOSING + dt) this.close(this.closed);
    if (this.closed < CLOSING) return;
    this.since += dt;
    if (this.at().distanceTo(eye) > 150) return;
    const done = clamp(this.since / CHARGING, 0, 1);
    this.pull(dt, done);
    this.squeeze(dt, done);
    this.crackle(dt, done);
  }
  private at() {
    return this.model.getWorldPosition(vec());
  }

  /** The coil snaps shut around the bolt, and then the wire shoots out to the compressor. */
  private close(t: number) {
    const shut = smoothstep(t, 0, 0.26);
    const bounce = Math.exp(-Math.max(t - 0.26, 0) * 16) * Math.sin(Math.max(t - 0.26, 0) * 40) * 0.07;
    const wide = lerp(1.55, 1, shut * shut) - bounce;
    this.body.scale.set(wide, 1, wide);
    this.body.rotation.y = (1 - shut) * 1.3;
    this.jaws.forEach((jaw, i) => {
      const slid = smoothstep(t, 0.24 + i * 0.035, 0.32 + i * 0.035);
      const back = BACK * (1 - slid * slid);
      jaw.position.x = Math.sin(jaw.rotation.y) * back;
      jaw.position.z = Math.cos(jaw.rotation.y) * back;
      if (slid === 1 && !jaw.userData.isShut) playAt("clunk", this.coil.getWorldPosition(vec()), 0.4 + 0.1 * i);
      jaw.userData.isShut = slid === 1;
    });
    this.wire.grow(this.wire.long * (1 - smoothstep(t, 0.46, CLOSING)));
    this.wire.show(0, this.wire.long * (1 - smoothstep(t, 0.46, CLOSING)), t < CLOSING ? 1.2 : 0);
  }

  /** Beads of light are drawn out of the bolt, one after the other, as long as there is room for them. */
  private pull(dt: number, done: number) {
    const whole = this.winding.long + this.wire.long;
    if (this.pulled < BEADS && done > (this.pulled / BEADS) * 0.62) {
      this.pulled++;
      this.beads.push(-0.5 * FAST);
      this.rod.bolt.pull(this.rod.slot);
      playAt("zap", this.coil.getWorldPosition(vec()), 0.5);
    }
    this.beads = this.beads.map((far) => far + FAST * dt);
    if (this.beads[0]! > whole) {
      this.beads.shift();
      this.flash = Math.max(this.flash, 0.8);
      playAt("zap", this.at(), 0.7);
    }
    for (let i = 0; i < BEADS; i++) {
      const far = this.beads[i] ?? -99;
      this.winding.show(i, far, 1);
      // the wire starts at the compressor
      this.wire.show(i, whole - far, far > this.winding.long - 3 && far < whole ? 1.1 : 0);
    }
  }

  /** The press comes down in strokes, each of which stops dead. */
  private squeeze(dt: number, done: number) {
    const { press } = this;
    if (done >= WHEN[this.strokes]!) this.goal = STROKES[this.strokes++]!;
    else if (!this.strokes && this.since > 0.14) this.goal = REST;
    const isDown = press.position.y > this.goal;
    this.speed += dt * (isDown ? -34 : 16);
    let y = press.position.y + this.speed * dt;
    if (isDown ? y <= this.goal : y >= this.goal) {
      if (Math.abs(this.speed) > 1) {
        this.shaking = Math.max(this.shaking, isDown ? 0.8 : 0.35);
        if (isDown) {
          this.flash = Math.max(this.flash, 1);
          playAt("press", this.at(), 0.5 + 0.17 * this.strokes);
        }
      }
      y = this.goal;
      this.speed = 0;
    }
    press.position.y = y;
    this.shaking *= Math.exp(-dt * 9);
    const shake = this.shaking * 0.012 * Math.sin(this.time * 95);
    press.position.x = shake;
    // it trembles when it is full and can't get rid of the charge
    const full = done === 1 ? 0.004 : 0;
    const pressed = (REST - y) / (REST - STROKES[2]!);
    this.needle.rotation.z =
      lerp(2.2, -2.2, pressed * 0.96) + 0.09 * Math.sin(this.time * 31) * (0.15 + pressed + shake);
    // the ball grows as the room gets smaller, and leaves through the pipe
    const { ball } = this;
    const out = this.hasLeft ? this.since / 0.2 : 1;
    if (out < 1) {
      ball.mesh.position.set(0, CUP.y, 1.5 * out * out);
      ball.mesh.scale.setScalar(LARGE * (1 + 0.25 * out));
    } else {
      ball.mesh.position.copy(CUP).addScaledVector(vec().randomDirection(), full);
      const size = lerp(SMALL * smoothstep(done, 0.03, 0.2), LARGE, smoothstep(pressed, 0.1, 1));
      ball.mesh.scale.setScalar(Math.max(size, 1e-3) * (1 + 0.05 * Math.sin(this.time * 23)));
    }
    ball.update(dt, out < 1 ? 1 : 0.25 + 0.75 * pressed);
  }

  /** Lightning jumps between the press and the ball; the less room it has, the more there is of it. */
  private crackle(dt: number, done: number) {
    const { arcs, left } = this;
    this.flash *= Math.exp(-dt * 5);
    const low = this.press.position.y;
    const room = clamp((low - CUP.y) / (REST - CUP.y), 0, 1);
    const much = this.hasLeft && this.since < 0.25 ? 0.1 : 0.25 + 0.55 * smoothstep(done, 0, 0.6);
    arcs.update(dt);
    for (let i = 0; i < ARCS; i++) {
      left[i]! -= dt;
      arcs.fade(i, Math.exp(-dt * 3.5));
      if (left[i]! > 0) continue;
      left[i] = 0.07 + Math.random() * 0.22;
      const a = Math.random() * TAU;
      const at = (r: number, y: number) => vec(Math.sin(a) * r, y, Math.cos(a) * r);
      const isOut = i % 4 === 3;
      const from = isOut ? at(GLASS.r - 0.03, lerp(0.55, low, Math.random())) : at(0.2 + 0.42 * Math.random(), low);
      const power = Math.random() < much + this.flash * 0.5 ? 0.45 + 0.5 * Math.random() + 0.3 * this.flash : 0;
      arcs.set(
        i,
        power,
        from,
        CUP.clone().addScaledVector(at(1, 0.4), 0.05),
        0.05 + 0.14 * room,
        at(0.38 * room * Math.random(), 0),
      );
    }
    const { heat, time, press } = this.glass.uniforms;
    heat.value += (Math.min(1, 0.22 + 0.5 * done + this.flash * 0.6) - heat.value) * ease(18, dt);
    time.value = this.time;
    press.value = low;
  }

  remove() {
    this.arcs.dispose();
    this.ball.dispose();
    this.winding.dispose();
    this.wire.dispose();
    this.glass.back.dispose();
    this.glass.front.dispose();
  }
}
