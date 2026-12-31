// The spaceship that you fly yourself, as in art/models/craft.py and cockpit.py: its glass, its legs, its fire, and everything that
// moves on its dashboard. +x is on the left of whoever sits in it. Places are in units, unless they say metres.
import * as THREE from "three";
import type { Body } from "../building/structures";
import type { Dust } from "../effects";
import { Flames } from "../look/exhaust";
import { FOG, fog } from "../look/fog";
import { asExtra, loadModel, NOISE } from "../look/paint";
import { clamp, ease, lerp, smoothstep, TAU, vec, type XYZ, Y } from "../math";

/** its size in metres to a unit */
export const CRAFT = 2;
/** where your eyes are in it, and where you stand when you get out, in metres from the ground between its feet */
export const SEAT: XYZ = [0, 3.15, 0.9];
export const DOOR: XYZ = [3.2, 0, 1.2];
/** Its legs, and what hangs so high that you can walk under it. */
export const CRAFT_BODIES: Body[] = [
  ...[
    [0.76, 0.2],
    [-0.76, 0.2],
    [0, -1.32],
  ].map(([x, z]) => ({ x: x!, z: z!, r: [0.13, 0.08, 0.08], top: 1 })),
  ...[
    [0, -1.15, 0.42],
    [0, -0.35, 0.66],
    [0, 0.3, 0.64],
    [0, 0.95, 0.54],
    [0.98, -0.26, 0.24],
    [-0.98, -0.26, 0.24],
  ].map(([x, z, r]) => ({ x: x!, z: z!, r: [0, 0, 0, 0, r!, r!, r!, r!], top: 1.92 })),
];

const MIDDLE = 1.5;
/** the window from its hoop to the pane in front: how far along, half as wide, up, down, and how much of a corner is cut */
const PANES = [
  [0.32, 0.62, 0.56, 0.55, 0.26],
  [1.38, 0.52, 0.4, 0.38, 0.17],
] as const;

const DOWN = new THREE.Quaternion().setFromAxisAngle(vec(1, 0, 0), -TAU / 4);
const POD: XYZ = [0.98, MIDDLE + 0.1, -0.26];
const HATCH: XYZ = [0, MIDDLE - 0.52, -0.35];

/** The hip of a leg as in art/models/strut.py, and where they are on the ship: every leg leans out on its own side. */
const HIP = vec(-0.3, 1.04, 0);
const LEGS = [
  { hip: vec(0.46, HIP.y, 0.1), out: vec(1, 0, 0.35), folded: vec(0.14, -0.02, -1) },
  { hip: vec(-0.46, HIP.y, 0.1), out: vec(-1, 0, 0.35), folded: vec(-0.14, -0.02, -1) },
  { hip: vec(0, HIP.y, -1.02), out: vec(0, 0, -1), folded: vec(0, -0.05, 1) },
];

// the dashboard, as in art/models/cockpit.py: the middle of its face, and the way up it and out of it
const CENTRE = vec(0, 1.3325, 0.855);
const ALONG = vec(0, 0.125, 0.14).normalize();
const OUT = vec(0, ALONG.z, -ALONG.y);
const [HALF, TURN, BROW] = [0.285, TAU / 12, 0.925];
/** Something on its face: `x` along all of it, `up` from its middle and `out` of it. Its +z faces you and its +y is up. */
function onFace(x: number, up: number, out: number) {
  const at = CENTRE.clone().addScaledVector(ALONG, up).addScaledVector(OUT, out);
  const turn = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(OUT, vec(), Y));
  const spot = new THREE.Object3D();
  if (Math.abs(x) <= HALF) at.x = x;
  else {
    const side = Math.sign(x);
    const [a, b] = [Math.abs(x) - HALF, at.z - BROW];
    at.x = side * (HALF + a * Math.cos(TURN) + b * Math.sin(TURN));
    at.z = BROW - a * Math.sin(TURN) + b * Math.cos(TURN);
    turn.premultiply(new THREE.Quaternion().setFromAxisAngle(Y, side * TURN));
  }
  spot.position.copy(at);
  spot.quaternion.copy(turn);
  return spot;
}
const DIAL = 0.066;
const STICK: XYZ = [-0.25, 1.068, 0.68];

/** What the needles are for. The far end of a dial is at `most`, and the first half of it is for what is slow or low. */
const SPEED = { x: 0.165, most: 125 };
const HEIGHT = { x: -0.165, most: 2500 };
const LAMPS = [
  { x: -0.355, colour: "#ffd062" },
  { x: -0.417, colour: "#62ecdc" },
  { x: -0.479, colour: "#ff7a4a" },
];

export async function loadCraft() {
  const [hull, room, leg, stick, glove] = await Promise.all(
    ["craft", "cockpit", "strut", "stick", "hand"].map(async (name) => (await loadModel(name)).model),
  );
  const ship = new THREE.Group();
  hull!.name = "hull";
  hull!.add(makeGlass());
  for (const { hip, out } of LEGS) {
    const pivot = new THREE.Group();
    pivot.name = "leg";
    pivot.position.copy(hip);
    const one = leg!.clone();
    one.position.copy(HIP).negate();
    const turned = new THREE.Group().add(one);
    turned.rotation.y = Math.atan2(-out.z, out.x);
    pivot.add(turned);
    ship.add(pivot);
  }

  const cockpit = new THREE.Group();
  cockpit.name = "cockpit";
  const grip = new THREE.Group().add(stick!);
  grip.name = "stick";
  grip.position.set(...STICK);
  grip.scale.setScalar(0.88);
  glove!.name = "glove";
  glove!.scale.setScalar(0.235);
  glove!.position.set(0.004, 0.232, 0.05);
  grip.add(glove!);
  const projector = new THREE.Object3D();
  projector.name = "projector";
  projector.position.set(-0.155, 1.41, 0.985);
  cockpit.add(room!, grip, projector, ...makeDials());
  cockpit.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.receiveShadow = false;
    if (o.material instanceof THREE.MeshToonMaterial) o.material = lampLit(o.material);
  });
  hull!.add(cockpit);
  hull!.add(makeLight());
  return ship.add(hull!);
}

/** What moves on it by itself while something else flies it. */
export class Craft {
  /** whether someone sits in it */
  isManned = false;
  private readonly hull: THREE.Object3D;
  private readonly legs: THREE.Object3D[];
  private readonly stick: THREE.Object3D;
  private readonly glove: THREE.Object3D;
  private readonly ball: THREE.Object3D;
  private readonly lamps: THREE.Object3D[];
  private readonly light: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly needles: Record<"speed" | "height", THREE.Object3D>;
  private readonly puck: THREE.Object3D;
  private readonly back: Flames;
  private readonly under: Flames;
  private readonly before: Flames;
  private time = Math.random() * 9;
  private landing = 1;
  /** how far it has sunk through its legs, and how fast that goes */
  private sunk = 0;
  private sinking = 0;
  private readonly wanted = new THREE.Vector2();
  private readonly lean = new THREE.Vector2();
  /** where it was, how fast it went a moment ago, and which way it is pushed since then, as seen from the seat */
  private readonly was = vec();
  private readonly pace = vec();
  private readonly push = vec();
  private high = 0;
  private readonly up = vec(0, 1, 0);

  constructor(
    readonly model: THREE.Object3D,
    private readonly dust?: Dust,
  ) {
    const find = (name: string) => model.getObjectByName(name)!;
    this.hull = find("hull");
    this.legs = model.children.filter((child) => child.name === "leg");
    this.stick = find("stick");
    this.glove = find("glove");
    this.ball = find("ball");
    this.light = find("light") as typeof this.light;
    this.needles = { speed: find("speed"), height: find("height") };
    this.puck = find("puck");
    this.lamps = LAMPS.map((_, i) => find(`lamp${i}`));
    const pods = [1, -1].map((side): XYZ => [side * POD[0], POD[1], POD[2]]);
    this.back = new Flames(this.hull, [
      { at: [0, MIDDLE, -1.7], wide: 1.2 },
      ...pods.map(([x, y, z]) => ({ at: [x, y, z - 0.55] as XYZ, wide: 0.6, long: 0.6 })),
    ]);
    this.under = new Flames(
      this.hull,
      pods.map(([x, y, z]) => ({ at: [x, y - 0.32, z] as XYZ, turn: DOWN, wide: 0.6, long: 0.5 })),
    );
    this.before = new Flames(
      this.hull,
      pods.map(([x, y, z]) => ({
        at: [x, y, z + 0.48] as XYZ,
        turn: new THREE.Quaternion().setFromAxisAngle(Y, TAU / 2),
        wide: 0.45,
        long: 0.4,
      })),
    );
    this.was.copy(model.position);
  }

  /** Moves the stick, from -1 to 1: to the right and down. */
  steer(x: number, y: number) {
    this.wanted.set(x, y);
  }
  /** What its instruments show: how many metres it is above the ground, and which way is up. */
  tell(high: number, up: THREE.Vector3) {
    this.high = high;
    this.up.copy(up);
  }
  /** Call every frame, after moving the model. `thrust` goes from 0 to 1, and `landing` from 0, in flight, to 1 on the ground. */
  fly(dt: number, thrust: number, landing: number) {
    this.time += dt;
    const speed = this.feel(dt);
    const { time, hull, push } = this;
    this.back.burn(dt, clamp(push.z, 0, 1));
    this.before.burn(dt, clamp(-push.z, 0, 1));
    this.under.burn(dt, landing === 1 ? 0 : clamp(Math.max(push.y, thrust * smoothstep(landing, 0.1, 0.75)), 0, 1));

    // the legs take the weight when it comes down
    if (landing === 1 && this.landing < 1) this.sinking = 0.5;
    this.landing = landing;
    this.sinking += (-this.sunk * 95 - this.sinking * 9) * dt;
    this.sunk = clamp(this.sunk + this.sinking * dt, -0.05, 0.1);
    const folded = 1 - smoothstep(landing, 0.3, 0.75);
    for (const [i, leg] of this.legs.entries()) {
      const { out, folded: way } = LEGS[i]!;
      const down = out.clone().normalize().multiplyScalar(-HIP.x).setY(-HIP.y).normalize();
      const fold = new THREE.Quaternion().setFromUnitVectors(down, way.clone().normalize());
      leg.quaternion.identity().slerp(fold, folded);
    }
    const shake = 0.0014 * thrust;
    hull.position.set(shake * Math.sin(time * 71), shake * Math.sin(time * 83) - this.sunk, 0);

    this.showOnDials(dt, speed, landing);
    this.lean.lerp(this.wanted, ease(9, dt));
    this.stick.rotation.set(-0.3 * this.lean.y, 0, 0.3 * this.lean.x);
    this.glove.visible = this.isManned;
    const { power } = this.light.material.uniforms;
    power!.value += ((landing === 1 && !this.isManned ? 1 : 0) - power!.value) * ease(4, dt);
    this.light.material.uniforms.time!.value = time;
    this.light.visible = power!.value > 0.01;
    if (!this.dust) return;
    if (landing < 1 && landing > 0.3 && thrust > 0.05 && Math.random() < dt * 55 * thrust) this.blow(landing);
    if (landing === 1 && !this.isManned && Math.random() < dt * 1.6) this.smoke();
  }
  /** Finds out how fast it goes and which way its engines push. */
  private feel(dt: number) {
    const { model, was, pace, push } = this;
    const now = vec().subVectors(model.position, was).divideScalar(Math.max(dt, 1e-3));
    was.copy(model.position);
    const speed = now.length();
    if (speed > 400) return 0;
    const change = now.clone().sub(pace);
    pace.lerp(now, ease(2.5, dt));
    push.lerp(change.multiplyScalar(0.12).applyQuaternion(model.quaternion.clone().invert()), ease(9, dt));
    return speed;
  }
  private showOnDials(dt: number, speed: number, landing: number) {
    const { needles, puck, push, ball, model, lamps, up } = this;
    // clockwise from the bottom left, with more room for what is slow or low
    const turn = (needle: THREE.Object3D, value: number, most: number) => {
      const share = clamp(Math.log1p((9 * value) / most) / Math.log(10), 0, 1);
      needle.rotation.z = lerp(needle.rotation.z, lerp(2.27, -2.27, share), ease(8, dt));
    };
    turn(needles.speed, speed, SPEED.most);
    turn(needles.height, this.high, HEIGHT.most);
    puck.position.set(-clamp(push.x, -1, 1) * 0.036, clamp(push.z, -1, 1) * 0.036, 0);
    const level = new THREE.Quaternion().setFromUnitVectors(
      Y,
      up.clone().applyQuaternion(model.quaternion.clone().invert()),
    );
    ball.quaternion.slerp(level, ease(8, dt));
    const isOn = [landing > 0.3, landing === 1, push.length() > 0.7];
    for (const [i, lamp] of lamps.entries()) lamp.visible = this.isManned && isOn[i]!;
  }

  private place(at: THREE.Vector3) {
    return this.model.localToWorld(at);
  }
  /** The fire under it blows dust away over the ground. */
  private blow(landing: number) {
    const a = Math.random() * TAU;
    const way = vec(Math.sin(a), 0, Math.cos(a));
    const at = this.place(way.clone().setY(0.04 - this.high / CRAFT));
    const velocity = way.multiplyScalar(3 + 5 * landing).setY(0.7);
    this.dust!.puff(at, velocity.applyQuaternion(this.model.quaternion), 0.9 + landing * 0.6, 0.8);
  }
  /** The stove is on while it waits for you. */
  private smoke() {
    const up = vec(0, 1, 0).applyQuaternion(this.model.quaternion);
    this.dust!.puff(this.place(vec(-0.22, 2.42, -0.34)), up.multiplyScalar(0.9), 0.55, 2.4, "#b9aec9");
  }
}

/** The corners of the window where it is a row of PANES, counterclockwise from the front. */
const cornersOf = ([z, wide, up, down, cut]: (typeof PANES)[number]) =>
  (
    [
      [wide, up - cut],
      [wide - cut, up],
      [cut - wide, up],
      [-wide, up - cut],
      [-wide, cut - down],
      [cut - wide, -down],
      [wide - cut, -down],
      [wide, cut - down],
    ] as const
  ).map(([x, y]) => vec(x, MIDDLE + y, z));

/** Clear from the seat, and dark with painted strokes of light from outside. */
function makeGlass() {
  const [hoop, front] = PANES.map(cornersOf) as [THREE.Vector3[], THREE.Vector3[]];
  const at: number[] = [];
  const side: number[] = [];
  const triangle = (pane: number, ...corners: THREE.Vector3[]) => {
    for (const { x, y, z } of corners) {
      at.push(x, y, z);
      side.push(pane);
    }
  };
  for (let i = 0; i < 8; i++) {
    const k = (i + 1) % 8;
    triangle(i, hoop[i]!, front[k]!, front[i]!);
    triangle(i, hoop[i]!, hoop[k]!, front[k]!);
    if (i > 1) triangle(8, front[0]!, front[i - 1]!, front[i]!);
  }
  const geometry = new THREE.BufferGeometry()
    .setAttribute("position", new THREE.Float32BufferAttribute(at, 3))
    .setAttribute("pane", new THREE.Float32BufferAttribute(side, 1));
  geometry.computeVertexNormals();
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    uniforms: fog,
    vertexShader: `attribute float pane; varying vec3 at, w, n, seenAt; varying float which;
      void main(){ at=position; which=pane; n=mat3(modelMatrix)*normal; vec4 world=modelMatrix*vec4(position,1.); w=world.xyz; vec4 seen=viewMatrix*world; seenAt=seen.xyz; gl_Position=projectionMatrix*seen; }`,
    fragmentShader: `varying vec3 at, w, n, seenAt; varying float which; ${NOISE} ${FOG}
      void main(){ vec3 e=normalize(cameraPosition-w); float facing=dot(normalize(n),e), turn=1.-abs(facing);
        // strokes that slant over every pane, and slide a little as you move
        float x=at.x*.9+at.y*.75+at.z*.55+which*.37+dot(e,vec3(.3,.2,.1)), rough=n3(vec3(at.x*21.,at.y*21.,at.z*9.+which))*.05;
        float t=fract(x*1.15)+rough, stroke=smoothstep(.10,.13,t)*smoothstep(.27,.24,t)+.7*smoothstep(.32,.34,t)*smoothstep(.39,.37,t);
        if(facing<0.){ float aside=which<7.5?1.:.25; gl_FragColor=vec4(fogged(vec3(.80,.95,1.),vec3(0.),.4,seenAt),aside*(.050*stroke+.030*turn)); }
        else { vec3 c=mix(vec3(.055,.13,.17),vec3(.60,.88,.90),clamp(.75*stroke+.55*turn*turn,0.,1.)); gl_FragColor=vec4(fogged(c,vec3(0.),.4,seenAt),.16+.34*stroke+.30*turn); }
        #include <colorspace_fragment>
      }`,
  });
  const glass = asExtra(new THREE.Mesh(geometry, material), "liquid");
  glass.renderOrder = 5;
  return glass;
}

/** The pale blue light out of its hatch, which lifts you in. */
function makeLight() {
  const long = 1.35;
  const geometry = new THREE.CylinderGeometry(0.2, 0.3, long, 6, 1, true).translate(0, -long / 2, 0);
  const material = new THREE.ShaderMaterial({
    uniforms: { ...fog, power: { value: 0 }, time: { value: 0 } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `varying vec3 at, w, n;
      void main(){ at=position; n=mat3(modelMatrix)*normal; vec4 world=modelMatrix*vec4(position,1.); w=world.xyz; gl_Position=projectionMatrix*viewMatrix*world; }`,
    fragmentShader: `uniform float power, time; varying vec3 at, w, n; ${NOISE} ${FOG}
      void main(){ float ahead=abs(dot(normalize(n),normalize(cameraPosition-w))), a=atan(at.x,at.z);
        float rise=n3(vec3(sin(a)*3.,at.y*5.-time*2.2,cos(a)*3.)), k=-at.y/${long.toFixed(2)};
        gl_FragColor=vec4(vec3(.36,.86,1.)*power*(.03+.09*ahead+.12*smoothstep(.62,.70,rise))*pow(1.-.75*k,1.3)*clearTo((viewMatrix*vec4(w,1.)).xyz),1.);
        #include <colorspace_fragment>
      }`,
  });
  const light = asExtra(new THREE.Mesh(geometry, material), "lamp");
  light.name = "light";
  light.position.set(...HATCH);
  light.renderOrder = 4;
  light.visible = false;
  return light;
}

function makeDials() {
  const red = new THREE.MeshBasicMaterial({ color: "#c4302e" });
  const brass = new THREE.MeshToonMaterial({ color: "#bd8c38" });
  const needle = (name: string, x: number) => {
    const spot = onFace(x, 0.004, 0.0185);
    const hand = new THREE.Mesh(new THREE.ConeGeometry(0.0055, DIAL * 0.95, 4).translate(0, DIAL * 0.32, 0), red);
    hand.scale.z = 0.35;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.006, 8).rotateX(TAU / 4), brass);
    const turning = new THREE.Group().add(hand, cap);
    turning.name = name;
    turning.rotation.z = 2.27;
    return spot.add(turning);
  };
  const cross = onFace(0.415, 0.004, 0.018);
  const puck = new THREE.Mesh(new THREE.CylinderGeometry(0.0105, 0.0105, 0.005, 10).rotateX(TAU / 4), red);
  puck.name = "puck";
  cross.add(puck);
  const lamps = LAMPS.map(({ x, colour }, i) => {
    const spot = onFace(x, 0.03, 0.016);
    const lamp = asExtra(
      new THREE.Mesh(new THREE.SphereGeometry(0.0168, 10, 8), new THREE.MeshBasicMaterial({ color: colour })),
      "lamp",
    );
    lamp.name = `lamp${i}`;
    lamp.visible = false;
    return spot.add(lamp);
  });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.057, 28, 20), ballMaterial());
  ball.name = "ball";
  const cup = new THREE.Group().add(ball);
  cup.position.copy(onFace(0, 0.004, -0.004).position);
  return [needle("speed", SPEED.x), needle("height", HEIGHT.x), cross, ...lamps, cup];
}

/** Sky above and ground below, with a line between them and rings that count the angle. */
function ballMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: `varying vec3 at, n; void main(){ at=normalize(position); n=normalize(normalMatrix*normal); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec3 at, n; ${NOISE}
      void main(){ float y=at.y+.03*(n3(at*7.)-.5), rough=n3(at*16.);
        vec3 c=y>0.?mix(vec3(.25,.53,.52),vec3(.56,.78,.70),smoothstep(.45,.55,rough*.5+y*.5)):mix(vec3(.45,.17,.15),vec3(.70,.33,.20),smoothstep(.45,.55,rough*.6-y*.3));
        float a=asin(clamp(at.y,-1.,1.))*57.3, m=abs(fract(a/30.+.5)-.5)*30.;
        c=mix(vec3(.95,.90,.72),c,smoothstep(1.2,2.,m+step(20.,abs(a))*step(.5,fract(atan(at.x,at.z)*2.55))*9.));
        c=mix(vec3(.97,.93,.78),c,smoothstep(2.2,3.2,abs(a)));
        float light=dot(n,normalize(vec3(-.4,.7,.6))); c*=.55+.30*smoothstep(-.05,.05,light)+.25*smoothstep(.45,.55,light);
        c+=.5*smoothstep(.93,.95,dot(n,normalize(vec3(-.35,.55,.75)))); gl_FragColor=vec4(pow(c,vec3(1.6)),1.);
        #include <colorspace_fragment>
      }`,
  });
}

/** The same paint in the light of the dashboard, which the gloom outside doesn't reach. */
function lampLit(material: THREE.MeshToonMaterial) {
  const lit = material.clone();
  lit.onBeforeCompile = (shader, renderer) => {
    material.onBeforeCompile(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      /gl_FragColor\.rgb=fogged\(.*\);/,
      "vec3 indoors=gl_FragColor.rgb*vec3(1.05,.93,.80); $& gl_FragColor.rgb=mix(gl_FragColor.rgb,indoors,.62);",
    );
  };
  lit.customProgramCacheKey = () => `${material.customProgramCacheKey()} in lamplight`;
  return lit;
}
