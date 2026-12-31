// How things fade into the gray fog that fills space. Around the sun it is clear. src/world/fog.ts paints the fog itself.
import * as THREE from "three";
import { vec } from "../math";

/** what is this far off, in metres, has lost two thirds of its colour to the fog */
const DEEP = 165;
/** how far around the sun it is clear, in metres from its middle */
export const CLEARING = 330;
/** What a material needs for `FOG`. */
export const fog = {
  plate: { value: null as THREE.Texture | null },
  screen: { value: new THREE.Vector2(1, 1) },
  /** the middle of the clearing as the camera sees it, and its size */
  clearing: { value: new THREE.Vector4(0, 0, 0, 1) },
  /** 1, and down to 0 when it is gone */
  thick: { value: 0 },
  /** the same for how dull the light is under it */
  gloom: { value: 1 },
  /** from how the camera sees a place to where that is, and how far the wisps have drifted */
  toWorld: { value: new THREE.Matrix4() },
  drift: { value: 0 },
  /** the colour of the wisps close by */
  pale: { value: new THREE.Color() },
};
/** For fragment shaders. `seen` is a place as the camera sees it, and `own` the light that something gives by itself. */
export const FOG = /* glsl */ `
uniform sampler2D plate; uniform vec2 screen; uniform vec4 clearing; uniform float thick, gloom, drift; uniform mat4 toWorld; uniform vec3 pale;
// how many metres of fog there are up to a place
float fogTo(vec3 seen){ float far=length(seen), b=dot(clearing.xyz,seen/far), h=b*b-dot(clearing.xyz,clearing.xyz)+clearing.w*clearing.w;
  if(h<=0.) return far; h=sqrt(h); return far-max(0.,min(far,b+h)-max(0.,b-h)); }
float puff(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f); vec4 n=vec4(i.x+i.y*57.+i.z*113.)+vec4(0.,57.,113.,170.);
  vec4 a=fract(sin(n)*43758.5), b=fract(sin(n+1.)*43758.5), c=mix(a,b,f.x); return mix(mix(c.x,c.y,f.y),mix(c.z,c.w,f.y),f.z); }
// how much still gets through it from there
float through(vec3 seen, vec4 fog){ float m=fogTo(seen)/${DEEP.toFixed(1)}; return exp(-m*m*fog.a*thick); }
// close by it hangs in wisps that drift past
float wisps(vec3 seen, vec4 fog){ vec3 at=(toWorld*vec4(seen,1.)).xyz+vec3(1.,.3,-.6)*drift; float wisp=puff(at*.07);
  return (.05+.27*smoothstep(.30,.80,wisp))*(1.-exp(-fogTo(seen)/26.))*fog.a*thick; }
vec4 fogHere(){ return texture2D(plate,gl_FragCoord.xy/screen); }
float clearTo(vec3 seen){ return thick>0.?through(seen,fogHere()):1.; }
// the light under the fog is weak and gray, and the more \`grey\` the less colour there is left
vec3 gloomy(vec3 light, vec3 own, float grey, vec3 seen){ float dullness=thick*gloom*smoothstep(.75,1.15,distance(seen,clearing.xyz)/clearing.w);
  vec3 lit=max(light-own,0.); float y=dot(lit,vec3(.3,.59,.11)); vec3 dull=mix(lit,y*vec3(.92,.98,1.10),grey)*mix(.62,.34,grey)/(1.+1.1*y)*pow(y+.001,-.2);
  return mix(light,own+dull,dullness); }
vec3 fogged(vec3 light, vec3 own, float grey, vec3 seen){ if(thick<=0.) return light;
  vec4 fog=fogHere(); float t=through(seen,fog); return mix(fog.rgb,mix(gloomy(light,own,grey,seen),pale,wisps(seen,fog)),t)+own*(sqrt(t)-t); }`;

/** How much of something still gets through the fog to your eye, from 1 to 0. */
export function clearness(eye: THREE.Vector3, at: THREE.Vector3, sun: THREE.Vector3) {
  const way = vec().subVectors(at, eye);
  const far = way.length();
  const to = vec().subVectors(sun, eye);
  const near = to.dot(way) / far;
  const half = Math.sqrt(Math.max(0, CLEARING ** 2 - to.lengthSq() + near ** 2));
  const metres = far - Math.max(0, Math.min(far, near + half) - Math.max(0, near - half));
  return Math.exp(-((metres / DEEP) ** 2) * fog.thick.value);
}
/** Whether the fog hides something altogether. */
export const isHidden = (eye: THREE.Vector3, at: THREE.Vector3, sun: THREE.Vector3) =>
  fog.thick.value === 1 && fog.gloom.value === 1 && clearness(eye, at, sun) < 0.012;
