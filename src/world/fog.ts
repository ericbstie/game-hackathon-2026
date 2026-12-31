// The gray fog that fills space. Every frame it is painted once, on a plate that is half as sharp as the picture, and
// whatever has fog in front of it fades into that plate.
import * as THREE from "three";
import { loadTexture } from "../assets";
import { CLEARING, FOG, fog } from "../look/fog";
import { NOISE } from "../look/paint";
import { lerp, TAU, vec } from "../math";

/** Something that glows through the fog: where it is, how large, and in what colour. */
export interface Glow {
  at: THREE.Vector3;
  radius: number;
  colour: THREE.Color;
  /** from 0 to 1 */
  strength: number;
  /** whether this is where to go, from 0 to 1: then it pulses and colours the fog far around it */
  lead: number;
}

/** the most glows and holes that there can be at once */
const MOST = 4;
/** how small a glow gets at most, as an angle, so that you can find what is far off: one where you have been, and where to go */
const SMALLEST = [0.032, 0.1] as const;
/** the size of one where you have been, compared to what is there */
const PAST = 0.72;
/** seconds from one pulse to the next */
const PULSE = 3.2;

const TRIANGLE = new THREE.BufferGeometry().setAttribute(
  "position",
  new THREE.Float32BufferAttribute([-1, -1, 1, 3, -1, 1, -1, 3, 1], 3),
);
const vec4s = () => Array.from({ length: MOST }, () => new THREE.Vector4());

export class Fog {
  /** how light it is where you are, and how much of that is from the sun, both from 1 to 0 */
  day = 1;
  sunny = 1;
  /** Tears in the fog: where from, how wide, as an angle, and how bright their edge is. */
  holes: { at: THREE.Vector3; wide: number; rim?: number }[] = [];
  private readonly target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  private readonly scene = new THREE.Scene();
  private readonly plate;

  private constructor(scene: THREE.Scene, strokes: THREE.Texture) {
    fog.plate.value = this.target.texture;
    this.plate = this.makePlate(strokes);
    const quad = new THREE.Mesh(TRIANGLE, this.plate);
    quad.frustumCulled = false;
    this.scene.add(quad);
    const cover = new THREE.Mesh(
      TRIANGLE,
      new THREE.ShaderMaterial({
        uniforms: fog,
        transparent: true,
        depthWrite: false,
        vertexShader: "void main(){ gl_Position=vec4(position.xy,1.,1.); }",
        fragmentShader: `${FOG}
          void main(){ vec4 fog=fogHere(); gl_FragColor=vec4(fog.rgb,fog.a*thick);
            #include <colorspace_fragment>
          }`,
      }),
    );
    cover.frustumCulled = false;
    // behind everything that you can see through
    cover.renderOrder = -10;
    scene.add(cover);
  }
  static async load(scene: THREE.Scene) {
    const strokes = await loadTexture("planets/strokes.jpg");
    strokes.wrapS = strokes.wrapT = THREE.RepeatWrapping;
    return new Fog(scene, strokes);
  }

  get gloom() {
    return fog.gloom.value;
  }
  set gloom(gloom: number) {
    fog.gloom.value = gloom;
  }
  get thick() {
    return fog.thick.value;
  }
  set thick(thick: number) {
    fog.thick.value = thick;
  }

  private makePlate(strokes: THREE.Texture) {
    return new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        strokes: { value: strokes },
        time: { value: 0 },
        day: { value: 1 },
        lens: { value: new THREE.Vector2() },
        toWorld: { value: new THREE.Matrix4() },
        eye: { value: vec() },
        sun: { value: new THREE.Vector4() },
        glows: { value: vec4s() },
        colours: { value: vec4s() },
        leads: { value: Array.from({ length: MOST }, () => 0) },
        holes: { value: vec4s() },
        rims: { value: Array.from({ length: MOST }, () => 1) },
      },
      vertexShader: `uniform vec2 lens; uniform mat4 toWorld; varying vec3 way;
        void main(){ way=mat3(toWorld)*vec3(position.xy*lens,-1.); gl_Position=vec4(position.xy,0.,1.); }`,
      // it is painted in three sheets, each further off, so that it moves past you as you fly
      fragmentShader: `uniform sampler2D strokes; uniform float time, day, rims[${MOST}], leads[${MOST}]; uniform vec3 eye; uniform vec4 sun, glows[${MOST}], colours[${MOST}], holes[${MOST}]; varying vec3 way; ${NOISE}
        vec3 hex(int c){ return pow(vec3(c>>16&255,c>>8&255,c&255)/255.,vec3(2.2)); }
        float sheet(vec3 p, vec3 k, float soft){ return dot(k,vec3(texture2D(strokes,p.zy,soft).g,texture2D(strokes,p.xz,soft).g,texture2D(strokes,p.xy,soft).g))-.5; }
        void main(){ vec3 d=normalize(way), k=pow(abs(d),vec3(5.)); k/=k.x+k.y+k.z;
          vec3 drift=vec3(1.,.3,-.6)*time;
          // long strokes, the way it drifts
          vec3 wind=vec3(.82,.25,-.51), l=d-wind*dot(d,wind)*.72; float warp=n3(d*2.3+time*.01)-.5;
          float s=sheet(l*.50+warp*.10,k,2.2), fine=sheet(l*1.3+.3+warp*.2,k,1.2), tone=.38;
          tone+=.55*(n3((eye+d*70.+drift*1.4)/34.+s*1.2)-.5);
          tone+=.75*(n3((eye+d*190.+drift)/80.+s)-.5);
          tone+=.70*(n3((eye+d*520.)/230.+s*.6)-.5);
          tone+=.62*s+.26*fine;
          // paler towards the sun
          float ahead=dot(d,sun.xyz); tone+=.34*ahead*abs(ahead);
          vec3 c=mix(hex(0x1d1f25),hex(0x2c2f37),smoothstep(.08,.34,tone));
          c=mix(c,hex(0x42464f),smoothstep(.36,.62,tone)); c=mix(c,hex(0x666a72),smoothstep(.66,1.02,tone));
          c+=hex(0x8a8478)*.5*sun.w*smoothstep(.55,1.,ahead)*(.7+.6*tone);
          c*=mix(.05,1.,day);
          // whatever glows in it, blurred by the fog in between
          float ragged=1.1*s+.6*fine;
          for(int i=0;i<${MOST};i++){ float r=glows[i].w; if(colours[i].w<=0.) continue;
            float lead=leads[i], beat=lead*pow(.5+.5*cos(time*${(TAU / PULSE).toFixed(4)}),2.); r*=1.+.10*beat;
            float off=acos(clamp(dot(d,glows[i].xyz),-1.,1.)), far=off/r, edge=far+ragged*mix(.55,.30,lead);
            float disc=1.-smoothstep(mix(.45,.50,lead),mix(1.30,1.25,lead),edge), heart=1.-smoothstep(0.,.9,edge), halo=exp(-far*.75);
            c+=colours[i].rgb*colours[i].w*day*((.62*disc+.30*heart)*(1.+lead*(.10+.60*beat))+.20*halo*(1.+lead*beat)+lead*(.05+.03*beat)*exp(-off*1.8)*(.6+tone)); }
          float left=1.;
          for(int i=0;i<${MOST};i++){ float wide=holes[i].w; if(wide<=0.) continue;
            float far=acos(clamp(dot(d,holes[i].xyz),-1.,1.))+(.30*s+.16*fine+.35*(n3(d*3.+time*.05)-.5))*min(1.,wide*2.);
            float shut=smoothstep(wide*.80,wide,far); left*=shut;
            // the clean air pushes a bright edge ahead of it
            float ahead_=(far-wide*.9)/(.05+.07*min(wide,1.5)), light=(1.-smoothstep(.2,1.,ahead_+1.6*fine))*smoothstep(3.6,1.,wide)*rims[i];
            c=mix(c,mix(vec3(.03,.13,.15),mix(vec3(.10,.42,.40),vec3(.62,.86,.74),smoothstep(.55,.95,light+fine)),smoothstep(.25,.7,light+.8*s)),light*.9); }
          gl_FragColor=vec4(c,left); }`,
    });
  }

  /** Paints the plate; call it before the world is drawn. */
  draw(
    renderer: THREE.WebGLRenderer,
    camera: THREE.PerspectiveCamera,
    time: number,
    sun: THREE.Vector3,
    glows: Glow[],
  ) {
    if (!this.thick) return;
    camera.updateMatrixWorld();
    const { x, y } = renderer.getDrawingBufferSize(fog.screen.value);
    if (this.target.width !== Math.ceil(x / 2) || this.target.height !== Math.ceil(y / 2))
      this.target.setSize(Math.ceil(x / 2), Math.ceil(y / 2));
    fog.toWorld.value.copy(camera.matrixWorld);
    fog.drift.value = time * 1.4;
    fog.pale.value.set("#6f737b").multiplyScalar(lerp(0.05, 1, this.day));
    fog.clearing.value.set(sun.x, sun.y, sun.z, 1).applyMatrix4(camera.matrixWorldInverse).w = CLEARING;

    const plate = this.plate.uniforms;
    const eye = camera.getWorldPosition(plate.eye!.value as THREE.Vector3);
    const tall = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    plate.time!.value = time;
    plate.day!.value = this.day;
    plate.lens!.value.set(tall * camera.aspect, tall);
    plate.toWorld!.value.copy(camera.matrixWorld);
    const way = vec().subVectors(sun, eye);
    const far = way.length();
    // from inside the clearing the sun shines on the fog around it
    plate.sun!.value.set(...way.divideScalar(far).toArray(), Math.min(1, CLEARING / far) * this.sunny);
    for (let i = 0; i < MOST; i++) {
      const glow = glows[i];
      const colour = (plate.colours!.value as THREE.Vector4[])[i]!;
      colour.w = glow?.strength ?? 0;
      if (glow) {
        const to = vec().subVectors(glow.at, eye);
        const near = to.length();
        const size = Math.max(
          lerp(...SMALLEST, glow.lead),
          Math.asin(Math.min(0.99, glow.radius / near)) * lerp(PAST, 1, glow.lead),
        );
        plate.leads!.value[i] = glow.lead;
        plate.glows!.value[i].set(...to.divideScalar(near).toArray(), size);
        colour.set(glow.colour.r, glow.colour.g, glow.colour.b, glow.strength);
      }
      const hole = this.holes[i];
      const there = hole ? vec().subVectors(hole.at, eye).normalize() : vec();
      plate.holes!.value[i].set(...there.toArray(), hole?.wide ?? 0);
      plate.rims!.value[i] = hole?.rim ?? 1;
    }
    const old = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, camera);
    renderer.setRenderTarget(old);
  }
}
