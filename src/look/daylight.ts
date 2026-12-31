// How much sunlight there is, from 1 down to 0 when the Dyson sphere is shut. What gives light itself stays as bright as it was.
import * as THREE from "three";
import { vec } from "../math";
import { FOG, fog } from "./fog";

type Shader = Pick<THREE.WebGLProgramParametersWithUniforms, "uniforms" | "vertexShader" | "fragmentShader">;
interface Ball {
  centre: THREE.Vector3;
  radius: number;
}

/** how many planets there can be, and how far around one it is as light as on it, in times its size */
const MOST = 4;
const AROUND = 1.6;
/** how much of the sky is left when the sun is gone */
export const NIGHT_SKY = 0.04;

const places = Array.from({ length: MOST }, () => new THREE.Vector4());
/** for every planet, and last for where you are */
const days = Array.from({ length: MOST + 1 }, () => 1);
export const daylight = { places: { value: places }, days: { value: days } };

/** Call before drawing. Returns how light it is where you are. */
export function letIn(sunAt: (point: THREE.Vector3) => number, planets: Ball[], camera: THREE.Camera) {
  camera.updateMatrixWorld();
  planets.forEach(({ centre, radius }, i) => {
    const { x, y, z } = vec().copy(centre).applyMatrix4(camera.matrixWorldInverse);
    places[i]!.set(x, y, z, radius * AROUND);
    days[i] = sunAt(centre);
  });
  return (days[MOST] = sunAt(camera.getWorldPosition(vec())));
}

/** `dayAt` is how light it is at a place as the camera sees it, and `dim` what is left of light there: only that of the stars,
 * and `own`, which is what something gives by itself. */
export const DAYLIGHT = /* glsl */ `
uniform vec4 places[${MOST}]; uniform float days[${MOST + 1}];
float dayAt(vec3 seen){ for(int i=0;i<${MOST};i++) if(distance(seen,places[i].xyz)<places[i].w) return days[i]; return days[${MOST}]; }
vec3 dim(vec3 light, vec3 own, float day){ return mix(own+dot(max(light-own,0.),vec3(.3,.55,.15))*vec3(.050,.066,.115),light,day); }`;

/** Lets something go dark with the sun and fade into the fog, except for the light that `own` says it gives by itself. `grey`
 * is how much of its colour it loses in the gloom, from 0 to 1. */
export function dims(shader: Shader, own = "vec3(0.)", grey = 0.7) {
  Object.assign(shader.uniforms, daylight, fog);
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>\nvarying float day; varying vec3 seenAt; ${DAYLIGHT}`)
    .replace("#include <logdepthbuf_vertex>", "seenAt=mvPosition.xyz; day=dayAt(seenAt);\n$&");
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\nvarying float day; varying vec3 seenAt; ${DAYLIGHT} ${FOG}`)
    .replace(
      "#include <tonemapping_fragment>",
      `gl_FragColor.rgb=fogged(dim(gl_FragColor.rgb,${own},day),${own},${grey.toFixed(2)},seenAt);\n$&`,
    );
}
/** The same for something that is all light. */
export const shines = (shader: Shader) => dims(shader, "gl_FragColor.rgb", 0);
/** Paint for smoke and dust. */
export function hazeMaterial(parameters: THREE.SpriteMaterialParameters) {
  const material = new THREE.SpriteMaterial({ transparent: true, depthWrite: false, ...parameters });
  material.onBeforeCompile = (shader) => dims(shader);
  material.customProgramCacheKey = () => "haze";
  return material;
}
