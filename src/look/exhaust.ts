// What comes out of the engines of a ship: fire, a glow that you still see from another planet, and a trail that hangs in space.
import * as THREE from "three";
import { TAU, vec, type XYZ } from "../math";
import { FOG, fog } from "./fog";
import { asExtra, FIRE, NOISE } from "./paint";

/** as a layer of light with some cover of its own */
const LIGHT = {
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
} as const;

const FLAME = new THREE.CylinderGeometry(0.02, 0.2, 1, 14, 16, true).rotateX(-TAU / 4).translate(0, 0, -0.5);
/** Fire out of a nozzle that is 0.2 wide, towards -z, and as long as `push`, from 0 to 1, makes it. */
export class Flames {
  private readonly uniforms = { ...fog, time: { value: Math.random() * 9 }, push: { value: 0 } };
  private readonly meshes: THREE.Mesh[];

  constructor(ship: THREE.Object3D, nozzles: { at: XYZ; turn?: THREE.Quaternion; wide?: number; long?: number }[]) {
    const material = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: this.uniforms,
      vertexShader: `uniform float time, push; varying vec3 at, out_, w; ${NOISE}
        void main(){ float k=-position.z, wild=n3(vec3(k*4.+time*9.,time*3.,modelMatrix[3].x))-.5;
          vec3 p=vec3(position.xy*(1.+.7*sin(k*3.1416)*push+.5*wild*k)+wild*.12*k,position.z*(.35+1.9*push)*(1.+.12*sin(time*31.)+.12*sin(time*47.)));
          at=vec3(position.xy*5.,k); out_=normalize(mat3(modelMatrix)*vec3(position.xy,0.));
          vec4 world=modelMatrix*vec4(p,1.); w=world.xyz; gl_Position=projectionMatrix*viewMatrix*world; }`,
      fragmentShader: `uniform float time, push; varying vec3 at, out_, w; ${NOISE} ${FIRE} ${FOG}
        void main(){ float streak=n3(vec3(at.xy*3.5,at.z*2.6+time*7.)), ahead=abs(dot(normalize(out_),normalize(cameraPosition-w)));
          if(at.z>.45+.75*streak) discard;
          // hottest right behind the nozzle, with bright knots further down as in a jet
          float knots=.30*push*smoothstep(.2,1.,cos(at.z*21.))*(1.-at.z);
          vec3 c=fire(.30+.95*ahead*(1.-at.z)+.7*(streak-.5)+knots)*(1.+.5*push); gl_FragColor=vec4(fogged(c,c,0.,(viewMatrix*vec4(w,1.)).xyz),1.);
          #include <colorspace_fragment>
        }`,
    });
    this.meshes = nozzles.map(({ at, turn, wide = 1, long = 1 }) => {
      const mesh = asExtra(new THREE.Mesh(FLAME, material), "lamp");
      mesh.position.set(...at);
      if (turn) mesh.quaternion.copy(turn);
      mesh.scale.set(wide, wide, long);
      mesh.frustumCulled = false;
      ship.add(mesh);
      return mesh;
    });
    this.burn(0, 0);
  }
  burn(dt: number, push: number) {
    this.uniforms.time.value += dt;
    this.uniforms.push.value = push;
    for (const mesh of this.meshes) mesh.visible = push > 0.02;
  }
}

const SQUARE = new THREE.PlaneGeometry(2, 2);
/** A glow around a nozzle, never smaller than a star. */
export class Glow {
  private readonly uniforms = { power: { value: 0 }, time: { value: Math.random() * 9 } };
  private readonly mesh: THREE.Mesh;

  constructor(ship: THREE.Object3D, at: XYZ, size: number) {
    const material = new THREE.ShaderMaterial({
      ...LIGHT,
      uniforms: { ...fog, ...this.uniforms, size: { value: size } },
      vertexShader: `uniform float size, power; varying vec2 u; varying vec3 seenAt;
        void main(){ u=position.xy; vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.); float wide=size*length(modelMatrix[0].xyz)*(.4+.6*power);
          p.xy+=u*max(wide,-p.z*.011*min(power*4.,1.)); p.z+=min(wide*.5,-p.z*.5); seenAt=p.xyz; gl_Position=projectionMatrix*p; }`,
      fragmentShader: `uniform float power, time; varying vec2 u; varying vec3 seenAt; ${FIRE} ${FOG}
        void main(){ float r=length(u), star=max(1.-abs(u.x*u.y)*90.,0.)*max(1.-r,0.);
          float a=pow(max(1.-r,0.),2.4)*(.92+.08*sin(time*37.))+.30*star*star;
          gl_FragColor=vec4((fire(.35+a)*a*.85+vec3(1.,.9,.7)*smoothstep(.72,1.,a))*min(power*3.,1.)*sqrt(clearTo(seenAt)),0.);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = asExtra(new THREE.Mesh(SQUARE, material), "lamp");
    this.mesh.position.set(...at);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    ship.add(this.mesh);
  }
  shine(dt: number, power: number) {
    this.uniforms.time.value += dt;
    this.uniforms.power.value = power;
    this.mesh.visible = power > 0.02;
  }
}

/** how many places a trail remembers, how far they are apart in seconds, and how long it stays */
const PLACES = 72;
const APART = 0.07;
const STAYS = PLACES * APART;
const ends = Array.from({ length: PLACES }, () => [-1, 1]).flat();
const joints = Array.from({ length: PLACES - 1 }, (_, i) => [0, 1, 2, 2, 1, 3].map((k) => i * 2 + k)).flat();

/** What an engine leaves behind: a stroke of paint that starts as fire, and widens and pales until it is gone. */
export class Trail {
  private readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly places: { at: THREE.Vector3; age: number; power: number }[] = [];
  private readonly lists;
  private since = 0;

  constructor(
    private readonly ship: THREE.Object3D,
    private readonly from: THREE.Vector3,
    wide: number,
  ) {
    const geometry = new THREE.BufferGeometry().setIndex(joints);
    const list = (name: string, size: number) => {
      const attribute = new THREE.BufferAttribute(new Float32Array(PLACES * 2 * size), size);
      attribute.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute(name, attribute);
      return attribute;
    };
    this.lists = { at: list("position", 3), way: list("way", 3), life: list("life", 2) };
    geometry.setAttribute("side", new THREE.Float32BufferAttribute(ends, 1));
    const material = new THREE.ShaderMaterial({
      ...LIGHT,
      uniforms: { ...fog, wide: { value: wide }, time: { value: 0 } },
      vertexShader: `attribute vec3 way; attribute vec2 life; attribute float side; uniform float wide; varying vec3 u, seenAt; varying vec2 l;
        void main(){ l=life; vec4 p=viewMatrix*vec4(position,1.); vec3 across=normalize(cross((viewMatrix*vec4(way,0.)).xyz,p.xyz)+vec3(1e-6));
          float real=wide*(.4+1.7*sqrt(life.x))*step(.001,life.y), least=-p.z*.0016; p.xyz+=across*side*max(real,least*life.y);
          u=vec3(side,life.x,real/max(least,.0001)); seenAt=p.xyz; gl_Position=projectionMatrix*p; }`,
      fragmentShader: `uniform float time; varying vec3 u, seenAt; varying vec2 l; ${NOISE} ${FIRE} ${FOG}
        void main(){ float t=u.y, x=abs(u.x), streak=n3(vec3(u.x*2.6,(t*${STAYS.toFixed(2)}-time)*5.,3.)), fine=n3(vec3(u.x*7.,(t*${STAYS.toFixed(2)}-time)*13.,8.));
          float cover=smoothstep(1.,.5,x+(.5+.9*t)*(streak-.35)+.45*(fine-.5))*smoothstep(1.,.35,t+.35*(streak-.5))*l.y;
          vec3 hot=fire(1.05-7.*t+.5*(streak-.5)-.35*x), cool=mix(vec3(.80,.42,.50),vec3(.40,.30,.62),smoothstep(.15,.7,t+.2*(fine-.5)));
          vec3 c=mix(hot*1.2,cool,smoothstep(.05,.16,t+.05*(streak-.5))); float a=cover*mix(.95,.42,smoothstep(.03,.3,t));
          gl_FragColor=vec4(c*a,a*mix(.35,.8,smoothstep(.02,.2,t)))*clearTo(seenAt);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = asExtra(new THREE.Mesh(geometry, material), "lamp");
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    ship.add(this.mesh);
  }
  /** Call every frame, after the ship has moved. */
  update(dt: number, power: number) {
    const { places, lists } = this;
    this.mesh.material.uniforms.time!.value += dt;
    for (const place of places) place.age += dt / STAYS;
    this.since += dt;
    const at = this.ship.localToWorld(this.from.clone());
    // the first place is always right at the nozzle
    if (!places.length || this.since > APART) {
      this.since = 0;
      places.unshift({ at, age: 0, power });
      if (places.length > PLACES) places.pop();
    } else Object.assign(places[0]!, { at, age: 0, power });
    this.mesh.visible = places.some((place) => place.power > 0.02);
    if (!this.mesh.visible) return;
    const way = vec();
    for (let i = 0; i < PLACES; i++) {
      const last = places.length - 1;
      const place = places[Math.min(i, last)]!;
      way.copy(places[Math.max(0, Math.min(i, last) - 1)]!.at).sub(places[Math.min(i + 1, last)]!.at);
      for (const k of [i * 2, i * 2 + 1]) {
        lists.at.setXYZ(k, place.at.x, place.at.y, place.at.z);
        lists.way.setXYZ(k, way.x, way.y, way.z);
        lists.life.setXY(k, Math.min(1, place.age), i > last ? 0 : place.power);
      }
    }
    for (const list of Object.values(lists)) list.needsUpdate = true;
  }
  /** When the ship is suddenly somewhere else. */
  forget() {
    this.places.length = 0;
  }
}
