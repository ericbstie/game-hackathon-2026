// The sun: a real ball of fire that you can fly to. It lights everything, from wherever it stands as you see it.
import * as THREE from "three";
import { loadTexture } from "../assets";
import { FOG, fog, isHidden } from "../look/fog";
import { FIRE, NOISE } from "../look/paint";
import { smoothstep, vec } from "../math";
import { SKYLIGHT } from "./ending";

/** the way to the sun from the planet where you start, which lies in the middle of everything */
export const SUN = vec(-0.45, 0.62, 0.65).normalize();
export const SUN_AT = SUN.clone().multiplyScalar(950);
export const SUN_RADIUS = 95;
/** how close you can get, in metres above its surface, and where you start to feel that */
const HOT = { closest: 5, from: 18 };
/** how far its light reaches around it, in times its own size */
const HALO = 2.1;

export class Sun {
  private readonly light = new THREE.DirectionalLight("#ffe6c2", 2.6);
  private readonly around = new THREE.AmbientLight("#9c86c4", 1.7);
  private isSky = false;
  private readonly group = new THREE.Group();
  private readonly time = { value: 0 };
  private readonly halo;

  private constructor(scene: THREE.Scene, strokes: THREE.Texture) {
    const { light } = this;
    light.castShadow = true;
    light.shadow.mapSize.set(3072, 3072);
    light.shadow.normalBias = 0.12;
    light.shadow.bias = -0.0005;
    Object.assign(light.shadow.camera, { left: -68, right: 68, top: 68, bottom: -68, near: 1, far: 320 });
    this.halo = this.makeHalo();
    this.group.position.copy(SUN_AT);
    this.group.add(this.makeBall(strokes), this.halo);
    scene.add(light, light.target, this.around, this.group);
  }
  static async load(scene: THREE.Scene) {
    const strokes = await loadTexture("planets/strokes.jpg");
    strokes.wrapS = strokes.wrapT = THREE.RepeatWrapping;
    return new Sun(scene, strokes);
  }

  /** Strokes that drift around slowly, pale in the middle and deep orange at the edge. */
  private makeBall(strokes: THREE.Texture) {
    const material = new THREE.ShaderMaterial({
      uniforms: { ...fog, time: this.time, strokes: { value: strokes } },
      vertexShader: `varying vec3 o, w, seenAt;
        void main(){ o=normalize(position); vec4 at=modelMatrix*vec4(position,1.); w=at.xyz; seenAt=(viewMatrix*at).xyz; gl_Position=projectionMatrix*vec4(seenAt,1.); }`,
      fragmentShader: `uniform sampler2D strokes; uniform float time; varying vec3 o, w, seenAt; ${NOISE} ${FIRE} ${FOG}
        void main(){ vec3 n=normalize(o); float ahead=dot(n,normalize(cameraPosition-w));
          vec3 swirl=vec3(n3(n*3.+time*.03),n3(n*3.+7.-time*.02),n3(n*3.+13.+time*.025))-.5;
          vec3 p=n*.62+swirl*.30, k=pow(abs(n),vec3(6.)); k/=k.x+k.y+k.z;
          float s=dot(k,vec3(texture2D(strokes,p.zy,.8).g,texture2D(strokes,p.xz,.8).g,texture2D(strokes,p.xy,.8).g))-.5;
          float t=.08+.70*ahead+.50*(n3(n*4.5+swirl*2.+time*.04)-.5)+2.1*s;
          vec3 c=fire(t); gl_FragColor=vec4(fogged(c,c,0.,seenAt),1.);
          #include <colorspace_fragment>
        }`,
    });
    return new THREE.Mesh(new THREE.SphereGeometry(SUN_RADIUS, 96, 64), material);
  }
  /** Rings of short strokes around it, that turn past each other. They shrink back to it as `glow` goes from 1 to 0. */
  private makeHalo() {
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { ...fog, time: this.time, edge: { value: 1 }, glow: { value: 1 } },
      vertexShader:
        "varying vec2 u; varying vec3 seenAt; void main(){ u=position.xy; seenAt=(modelViewMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*vec4(seenAt,1.); }",
      // three layers of strokes, each in rows around the sun: how wide a row is, how long its strokes are, how many there are
      fragmentShader: `uniform float time, edge, glow; varying vec2 u; varying vec3 seenAt; ${NOISE} ${FIRE} ${FOG}
        vec4 strokes(float r, float a, float ragged, float wide, float long_, float many, float seed){
          float ring=(r-1.)/wide+(ragged-.5)*1.6+seed, row=floor(ring), count=floor(6.2832*(1.+max(0.,row-seed)*wide)/long_);
          float pace=(.10+.16*h3(vec3(row,3.,seed)))*(h3(vec3(row,8.,seed))<.5?-1.:1.);
          float turn=(a/6.2832+.5)*count+time*pace+h3(vec3(row,1.,seed))*9., cell=mod(floor(turn),count), along=fract(turn);
          float luck=h3(vec3(row,cell,5.+seed)), light=h3(vec3(cell,row,9.+seed)), high=h3(vec3(cell,3.+seed,row));
          float from=.02+.18*light, to=.98-.22*high, k=(along-from)/(to-from); if(k<0.||k>1.) return vec4(0.);
          float bend_=(high-.5)*.5*sin(k*3.1416)+(luck-.5)*.24, thick=.34*pow(4.*k*(1.-k),.42)*(.7+.3*light);
          float across=fract(ring)-.5-bend_, bristle=n3(vec3(k*2.5+cell*7.,across*16.,row+seed));
          if(abs(across)>thick*(.72+.5*bristle)) return vec4(0.);
          float out_=(r-1.)/${(HALO - 1).toFixed(2)}; if(luck>many*(1.-out_)) return vec4(0.);
          float t=.98-1.0*out_+.44*(light-.5)+.16*(bristle-.5);
          return vec4(mix(vec3(.62,.13,.20),fire(t),smoothstep(-.04,.0,t)),.92-.62*out_); }
        void main(){ float r=length(u)/${SUN_RADIUS.toFixed(1)}/edge, a=atan(u.y,u.x); if(r<.98||glow<=0.) discard; r=1.+(r-1.)/max(glow,.01);
          float ragged=n3(vec3(u/length(u)*3.,time*.12)), out_=(r-1.)/${(HALO - 1).toFixed(2)};
          float veil=.40*smoothstep(1.22,1.19,r+.10*(ragged-.5))+.20*smoothstep(1.48,1.45,r+.16*(ragged-.5))+.10*smoothstep(1.84,1.81,r+.2*(ragged-.5));
          vec4 c=vec4(fire(.66-.55*out_),veil);
          for(int i=0;i<3;i++){ float k=float(i);
            vec4 s=strokes(r,a,ragged,.15-.035*k,.62-.14*k,1.15-.15*k,11.*k); c=vec4(mix(c.rgb,s.rgb,s.a/max(s.a+c.a*(1.-s.a),.001)),s.a+c.a*(1.-s.a)); }
          c.a*=smoothstep(0.,.35,glow)*(thick>0.?through(seenAt,fogHere()):1.); gl_FragColor=c;
          #include <colorspace_fragment>
        }`,
    });
    const size = SUN_RADIUS * HALO * 2.3;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), material);
    mesh.renderOrder = -2;
    return mesh;
  }

  /** Lets the sky light everything instead of the sun, or the other way around. */
  shineFrom(isSky: boolean) {
    if (isSky === this.isSky) return;
    this.isSky = isSky;
    this.light.color.set(isSky ? SKYLIGHT.colour : "#ffe6c2");
    this.around.color.set(isSky ? SKYLIGHT.around : "#9c86c4");
  }
  /** `glow` is how much of its light gets to `eye`, from 1 to 0. */
  update(time: number, eye: THREE.Vector3, glow = 1) {
    this.time.value = time;
    this.halo.material.uniforms.glow!.value = glow;
    const way = vec().subVectors(SUN_AT, eye);
    const far = way.length();
    this.group.visible = !isHidden(
      eye,
      vec()
        .copy(SUN_AT)
        .addScaledVector(way, -SUN_RADIUS / far),
      SUN_AT,
    );
    // the light and its shadows stay around whoever is looking
    this.light.target.position.copy(eye);
    if (this.isSky) this.light.position.copy(eye).addScaledVector(SKYLIGHT.way, 190);
    else this.light.position.copy(eye).addScaledVector(way, 190 / far);
    // from close by you see less than half of a ball, and its edge moves outwards
    this.halo.material.uniforms.edge!.value = 1 / Math.sqrt(1 - Math.min(0.98, SUN_RADIUS / far) ** 2);
    this.halo.lookAt(eye);
  }

  isTooHotAt(position: THREE.Vector3) {
    return position.distanceTo(SUN_AT) - SUN_RADIUS < HOT.from / 2;
  }
  /** Slows you down as you get close, and pushes you away. */
  repel(position: THREE.Vector3, velocity: THREE.Vector3, dt: number) {
    const out = vec().subVectors(position, SUN_AT);
    const high = out.length() - SUN_RADIUS;
    if (high > HOT.from) return;
    out.normalize();
    const heat = 1 - smoothstep(high, HOT.closest, HOT.from);
    velocity.addScaledVector(out, Math.max(0, -velocity.dot(out)) * Math.min(1, heat * 9 * dt) + heat * 60 * dt);
    if (high < HOT.closest) position.addScaledVector(out, HOT.closest - high);
  }
}
