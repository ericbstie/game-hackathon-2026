// The hexagons of the Dyson sphere: panes of glass with a thick rim. A ray of light draws the rim, petals grow from its sides,
// and once those snap shut it is solid.
import * as THREE from "three";
import { loadTexture } from "../assets";
import { NOISE } from "../look/paint";
import { clamp, TAU, vec, type XYZ } from "../math";
import type { Cell } from "./sphere";
import { SUN_AT } from "./sun";

/** seconds after its start at which the rim is there, and at which the petals are shut */
const DRAWN = 0.35;
const SHUT = 0.8;
/** seconds until all of them have gone out */
const FADE = 1.4;
const NEVER = 1e9;
/** How much red, green and blue the glass lets through. Less of the green, or the sun turns to mud behind it. */
const TINT = new THREE.Color().setRGB(0.76, 0.5, 0.68, THREE.LinearSRGBColorSpace);

/** Across the rim: metres from the seam between two tiles, and metres up from the glass. */
const RIM: [number, number][] = [
  [0.16, -0.42],
  [0.16, 0.42],
  [1.05, 0.42],
  [1.4, 0],
  [1.05, -0.42],
];
const PANE = 1.2;
/** how many tiles can be drawn at once, how many shivers can run through the sphere at once, and the last, large one */
const RAYS = 6;
const WAVES = 5;

export class Tiles {
  /** For every cell: which way its middle is, and when it was begun. */
  private readonly states: THREE.DataTexture;
  private readonly places: Map<Cell, number>;
  private readonly open = new Set<Cell>();
  private count = 0;
  private isGoing = false;
  private nextWave = 0;
  private readonly tint: THREE.Color;
  private readonly glass;
  private readonly rays;
  private readonly uniforms;

  constructor(
    scene: THREE.Scene,
    private readonly cells: Cell[],
    private readonly radius: number,
  ) {
    this.places = new Map(cells.map((cell, i) => [cell, i]));
    const states = Float32Array.from(cells.flatMap(({ middle }) => [...middle.toArray(), NEVER]));
    this.states = new THREE.DataTexture(states, cells.length, 1, THREE.RGBAFormat, THREE.FloatType);
    this.states.needsUpdate = true;
    this.uniforms = {
      states: { value: this.states },
      strokes: { value: null as THREE.Texture | null },
      show: { value: 0 },
      time: { value: 0 },
      /** where a shiver starts, and when */
      waves: { value: Array.from({ length: WAVES }, () => new THREE.Vector4(0, 1, 0, -NEVER)) },
      last: { value: new THREE.Vector4(0, 1, 0, NEVER) },
    };
    void loadTexture("planets/strokes.jpg").then((strokes) => (this.uniforms.strokes.value = strokes));
    const clear = this.makeGlass(false);
    this.tint = clear.blendColor;
    this.glass = new THREE.Group().add(
      new THREE.Mesh(this.makePanes(), clear),
      new THREE.Mesh(this.makeRims(), this.makeGlass(true)),
    );
    this.glass.position.copy(SUN_AT);
    this.glass.children.forEach((mesh, i) => (mesh.renderOrder = i - 1.5));
    const ray = new THREE.BufferGeometry();
    ray.setAttribute("position", new THREE.BufferAttribute(new Float32Array(RAYS * 36 * 3), 3));
    ray.setAttribute("light", new THREE.BufferAttribute(new Float32Array(RAYS * 36 * 2), 2));
    this.rays = new THREE.Mesh(ray, this.makeLight());
    this.rays.frustumCulled = false;
    this.rays.renderOrder = 6;
    scene.add(this.glass, this.rays);
  }

  build(cell: Cell) {
    if (this.isGoing) this.empty();
    this.setBegun(cell, this.uniforms.time.value);
    this.open.add(cell);
    this.count++;
    this.uniforms.show.value = 1;
  }
  /** Whether it is far enough along to be solid. */
  isClosed(cell: Cell) {
    return this.age(cell) >= SHUT;
  }
  /** Lets them all go out. */
  clear() {
    this.isGoing = true;
  }
  private empty() {
    this.isGoing = false;
    this.count = 0;
    this.open.clear();
    this.uniforms.last.value.w = NEVER;
    for (const cell of this.cells) this.setBegun(cell, NEVER);
  }
  private age(cell: Cell) {
    return this.uniforms.time.value - (this.states.image.data as Float32Array)[this.places.get(cell)! * 4 + 3]!;
  }
  private setBegun(cell: Cell, time: number) {
    (this.states.image.data as Float32Array)[this.places.get(cell)! * 4 + 3] = time;
    this.states.needsUpdate = true;
  }

  /** `lens` is where the light comes from. */
  update(dt: number, lens: THREE.Vector3 | null) {
    const { time, show, waves, last } = this.uniforms;
    time.value += dt;
    if (this.isGoing) show.value = Math.max(0, show.value - dt / FADE);
    this.glass.visible = show.value > 0;
    this.tint.setRGB(1, 1, 1).lerp(TINT, show.value);
    this.rays.visible = !!lens && !this.isGoing && this.open.size > 0;
    if (this.rays.visible) this.shine(lens!);
    for (const cell of this.open) {
      if (!this.isClosed(cell)) continue;
      this.open.delete(cell);
      const isLast = this.count === this.cells.length && !this.open.size;
      const wave = isLast ? last.value : waves.value[this.nextWave++ % WAVES]!;
      wave.set(...cell.middle.toArray(), time.value);
    }
  }

  /** The rays go around with the rim that they draw, and then shine on the whole hexagon until it is shut. */
  private shine(lens: THREE.Vector3) {
    const position = this.rays.geometry.getAttribute("position");
    const light = this.rays.geometry.getAttribute("light");
    let at = 0;
    const face = (a: THREE.Vector3, b: THREE.Vector3, bright: number) => {
      for (const [k, p] of [lens, a, b].entries()) {
        position.setXYZ(at, p.x, p.y, p.z);
        light.setXY(at++, k ? 1 : 0, bright);
      }
    };
    for (const cell of [...this.open].slice(-RAYS)) {
      const age = this.age(cell);
      const corners = this.ring(cell, 0.6).map((p) => p.add(SUN_AT));
      const n = corners.length;
      const drawn = clamp(age / DRAWN, 0, 1) * n;
      const glow = 1 - clamp((age - DRAWN) / (SHUT - DRAWN), 0, 1);
      let tip = corners[0]!;
      corners.forEach((corner, i) => {
        if (drawn <= i) return;
        const to = vec().lerpVectors(corner, corners[(i + 1) % n]!, Math.min(1, drawn - i));
        face(corner, to, 0.7 * glow);
        tip = to;
      });
      if (drawn >= n) continue;
      // the ray itself: thin, with three sides
      const aside = vec().subVectors(tip, lens).cross(cell.middle).normalize();
      const ends = [0, 1, 2].map((k) =>
        aside
          .clone()
          .applyAxisAngle(cell.middle, (k * TAU) / 3)
          .multiplyScalar(0.45)
          .add(tip),
      );
      ends.forEach((end, k) => face(end, ends[(k + 1) % 3]!, 2));
    }
    this.rays.geometry.setDrawRange(0, at);
    position.needsUpdate = light.needsUpdate = true;
  }

  /** The corners of a tile, `inset` metres in from the seams around it, from the middle of the sun. */
  private ring({ middle, corners }: Cell, inset: number, high = 0) {
    const centre = this.centre(corners);
    const across = corners.reduce((sum, corner, i) => {
      const next = corners[(i + 1) % corners.length]!;
      return (
        sum +
        vec()
          .addVectors(corner, next)
          .multiplyScalar(this.radius / 2)
          .distanceTo(centre) /
          corners.length
      );
    }, 0);
    return corners.map((corner) =>
      vec()
        .copy(corner)
        .multiplyScalar(this.radius)
        .lerp(centre, inset / across)
        .addScaledVector(middle, high),
    );
  }
  private centre(corners: THREE.Vector3[]) {
    return corners.reduce((sum, corner) => sum.addScaledVector(corner, this.radius / corners.length), vec());
  }

  /**
   * position: for a petal, the middle of the side that it turns around; for a rim, the middle of the bar
   * lever: from there to where the point is, when it is shut
   * inside: metres along and across what it is part of; for a petal, across is how far it is from the rim
   * part: which cell, how wide the petal is for its length, and how far around the rim it is
   */
  private makeGeometry(
    add: (
      cell: Cell,
      point: (at: THREE.Vector3, lever: THREE.Vector3, inside: XYZ, part: [number, number]) => void,
    ) => void,
  ) {
    const position: number[] = [];
    const lever: number[] = [];
    const inside: number[] = [];
    const part: number[] = [];
    this.cells.forEach((cell, i) =>
      add(cell, (at, to, where, [slant, around]) => {
        position.push(...at.toArray());
        lever.push(...to.toArray());
        inside.push(...where);
        part.push(i, slant, around);
      }),
    );
    const geometry = new THREE.BufferGeometry();
    for (const [name, values] of Object.entries({ position, lever, inside, part }))
      geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, 3));
    geometry.boundingSphere = new THREE.Sphere(vec(), this.radius * 1.2);
    return geometry;
  }
  private makePanes() {
    return this.makeGeometry((cell, point) => {
      const ring = this.ring(cell, PANE);
      const tip = this.centre(cell.corners);
      const n = ring.length;
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % n]!;
        const hinge = vec().addVectors(a, b).multiplyScalar(0.5);
        const [wide, deep] = [a.distanceTo(b) / 2, hinge.distanceTo(tip)];
        const none = vec();
        point(a, none, [-wide, 0, deep], [wide / deep, i / n]);
        point(b, none, [wide, 0, deep], [wide / deep, i / n]);
        point(hinge, vec().subVectors(tip, hinge), [0, deep, deep], [wide / deep, i / n]);
      });
    });
  }
  private makeRims() {
    return this.makeGeometry((cell, point) => {
      const rings = RIM.map(([inset, high]) => this.ring(cell, inset, high));
      const core = this.ring(cell, 0.75);
      const n = core.length;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const long = core[i]!.distanceTo(core[j]!);
        RIM.forEach((from, s) => {
          const t = (s + 1) % RIM.length;
          const across = Math.hypot(RIM[t]![0] - from[0], RIM[t]![1] - from[1]);
          const corner = (end: number, side: number) => {
            const k = end ? j : i;
            const at = core[k]!;
            const p = rings[side ? t : s]![k]!;
            point(at, vec().subVectors(p, at), [end * long, side * across, across], [0, (i + end) / n]);
          };
          for (const [end, side] of [
            [0, 0],
            [1, 0],
            [0, 1],
            [0, 1],
            [1, 0],
            [1, 1],
          ] as const)
            corner(end, side);
        });
      }
    });
  }

  private makeGlass(isRim: boolean) {
    return new THREE.ShaderMaterial({
      ...(!isRim && {
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.ConstantColorFactor,
      }),
      transparent: true,
      depthWrite: isRim,
      side: isRim ? THREE.FrontSide : THREE.DoubleSide,
      forceSinglePass: true,
      uniforms: this.uniforms,
      defines: isRim ? { RIM: "" } : {},
      vertexShader: `attribute vec3 lever, inside, part; uniform sampler2D states; uniform float time; uniform vec4 waves[${WAVES}], last;
        varying vec3 at, w; varying float age, around, luck, flash, slant; varying vec3 mid, way;
        float bump(float x){ return exp(-x*x); }
        void main(){
          vec4 state=texelFetch(states,ivec2(int(part.x+.5),0),0); vec3 up=state.xyz; age=time-state.w;
          at=inside; around=part.z; slant=part.y; luck=fract(part.x*.6180340); mid=up;
          vec3 p=position;
          #ifdef RIM
            float k=clamp((age-${(DRAWN * 0.6).toFixed(3)})/.5,0.,1.); p+=lever*(1.-.65*exp(-6.*k)*cos(11.*k)*(1.-k));
          #else
            // the petals stand up, grow and fall shut, with a bounce
            float grow=smoothstep(${(DRAWN * 0.7).toFixed(3)},${(DRAWN + 0.2).toFixed(3)},age-.05*part.z), fall=clamp((age-${DRAWN})/${(SHUT - DRAWN).toFixed(3)},0.,1.), after=max(age-${SHUT},0.);
            float turn=2.1*(1.-fall*fall*fall)-.16*exp(-9.*after)*sin(26.*after);
            p+=(lever*cos(turn)+up*length(lever)*sin(turn))*grow;
          #endif
          // every tile that shuts sends a shiver through the others
          flash=0.;
          for(int i=0;i<${WAVES};i++){ float since=time-waves[i].w, far=acos(clamp(dot(up,waves[i].xyz),-1.,1.))*${this.radius.toFixed(1)};
            float ring=bump((far-since*75.)/9.)*exp(-since*2.6); p+=up*ring*.8; flash+=ring*.8; }
          float since=time-last.w; if(since>0.){ float far=acos(clamp(dot(up,last.xyz),-1.,1.));
            float ring=bump((far-since*1.15)/.16); p+=up*ring*2.2; flash+=ring*2.; }
          vec4 world=modelMatrix*vec4(p,1.); w=world.xyz; way=w-cameraPosition;
          gl_Position=age>0.&&age<1e6?projectionMatrix*viewMatrix*world:vec4(2.,2.,2.,1.); }`,
      fragmentShader: `uniform sampler2D strokes; uniform float show, time; varying vec3 at, w, mid, way; varying float age, around, luck, flash, slant; ${NOISE}
        const vec3 SUN=vec3(${SUN_AT.toArray()
          .map((x) => x.toFixed(3))
          .join()});
        // a line of ink of so many metres, that never gets thinner than a pixel, and goes away far off
        float ink(float d, float wide){ float px=fwidth(d); return (1.-smoothstep(wide,wide+px,d))*(1.-smoothstep(.1,.5,px)); }
        void main(){
          vec3 look=-normalize(way), n=normalize(cross(dFdx(way),dFdy(way)));
          float ahead=abs(dot(n,look)), young=exp(-max(age-${SHUT},0.)*1.6), lit=min(1.,flash);
          #ifdef RIM
            float drawn=age/${DRAWN}; if(around>drawn) discard;
            float tip=drawn<1.3?exp(-(drawn-around)*9.):0.;
            float s=texture2D(strokes,vec2(at.x*.05+luck*7.,at.y*.11+luck*3.)).g-.5;
            // the side of the sun is lit
            float sunny=step(.12,dot(n,normalize(SUN-w))+.35*s);
            vec3 c=mix(vec3(.28,.74,.80),vec3(.72,1.,.92),step(.42,ahead+.9*s)); c=mix(c,vec3(1.,.97,.86),sunny*.6);
            float edge=min(at.y,at.z-at.y)+.05*(n3(w*1.7)-.5);
            c=mix(c,vec3(.10,.30,.42),.8*ink(edge,.045));
            c=mix(c,vec3(1.),min(1.,young*.6+lit*.8+tip));
            gl_FragColor=vec4(c*c,mix(.66,.95,min(1.,tip+young*.6+lit*.5))*show);
            #include <colorspace_fragment>
          #else
            float s=texture2D(strokes,vec2(at.x,at.y)*.05+luck*7.+around*3.,1.5).g-.5;
            float t=.5+1.6*s+.3*(luck-.5), rim=1.-smoothstep(.30,.62,ahead+.35*s);
            // light that the glass adds to what shines through
            vec3 c=mix(vec3(.0,.035,.13),vec3(.01,.08,.18),smoothstep(.44,.48,t)); c=mix(c,vec3(.03,.28,.40),rim);
            // two glints that slide over it as you move
            vec3 slope=normalize(cross(mid,vec3(.5,.2,.84))); float slide=dot(w-SUN,slope)-26.*dot(look,slope)+4.*(luck-.5)+.9*s;
            c+=vec3(.13,.19,.19)*max(step(abs(slide),1.5),step(abs(slide-3.1),.45));
            float side=1.-at.y/at.z, crease=(at.z*side*slant-abs(at.x))/sqrt(1.+slant*slant);
            c+=vec3(.16,.26,.24)*ink(crease,.04)*(.25+2.*young)*step(.02,side);
            float snap=max(age-${SHUT},0.), ring=step(.001,snap)*step(abs(at.z-at.y-snap*26.),1.2+2.6*s);
            c+=vec3(.42,.62,.56)*min(1.,max(ring,max(lit*.7,age<${SHUT}?.7:young*.35)));
            gl_FragColor=vec4(c*show,1.);
          #endif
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
        "attribute vec2 light; varying vec2 f; void main(){ f=light; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }",
      fragmentShader: `uniform float time; varying vec2 f;
        void main(){ float run=smoothstep(.55,.8,fract(f.x*3.-time*2.4)), beam=step(1.,f.y);
          gl_FragColor=vec4(mix(mix(vec3(.30,.80,.76),vec3(.72,1.,.92),run),vec3(.95,1.,.97),beam),mix((.24+.14*run)*f.y*(1.-.45*f.x),.9,beam));
          #include <colorspace_fragment>
        }`,
    });
  }
}
