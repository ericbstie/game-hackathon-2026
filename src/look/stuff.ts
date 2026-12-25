// What resources look like on their own, for pictures.
import * as THREE from "three";
import { smoothstep } from "../math";
import { COLOURS } from "../resources";
import { GLINT, wetMaterial } from "./wet";

/** A drop of magma: a dark crust with fire in its cracks. */
export function magmaDrop() {
  const material = wetMaterial({
    key: "magma",
    declare: "varying vec3 vP;",
    shape: "vec3 objectNormal=normal, wetAt=position; vP=position;",
    head: "varying vec3 vP;",
    colour: `{ float a=vP.y*2.2, ca=cos(a), sa=sin(a); vec3 q=vec3(ca*vP.x-sa*vP.z,vP.y*1.3,sa*vP.x+ca*vP.z)*1.6; q+=.8*(vec3(n3(q*1.6),n3(q*1.6+9.),n3(q*1.6+17.))-.5);
      float heat=n3(q*1.5+4.); vec3 c=mix(vec3(.95,.18,.03),vec3(1.,.36,.06),smoothstep(.36,.40,heat)); c=mix(c,vec3(1.,.68,.18),smoothstep(.58,.62,heat)); c=mix(c,vec3(.16,.04,.08),smoothstep(.60,.63,n3(q*1.9+21.)));
      diffuseColor.rgb=c; }`,
    shine: GLINT(0.5, 0.955, 0.97),
  });
  const outline = Array.from({ length: 25 }, (_, i) => {
    const a = (i / 24) * Math.PI;
    const y = -Math.cos(a);
    const pointed = smoothstep(y, 0.1, 1);
    return new THREE.Vector2(Math.max(0, Math.sin(a) * (1 - 0.45 * pointed)), y + 0.55 * pointed * pointed);
  });
  return new THREE.Mesh(new THREE.LatheGeometry(outline, 40), material);
}

const PUFFS = [
  [0, 0, 0, 0.62],
  [-0.62, -0.16, 0.05, 0.42],
  [0.62, -0.12, -0.05, 0.46],
  [-0.26, 0.42, -0.05, 0.44],
  [0.36, 0.4, 0.08, 0.36],
  [0.05, -0.12, 0.42, 0.42],
] as const;
export function steamCloud() {
  const material = wetMaterial({ key: "drops", shine: GLINT(0.4, 0.94, 0.96) });
  material.color.copy(COLOURS.steam);
  const cloud = new THREE.Group();
  for (const [x, y, z, r] of PUFFS) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), material);
    puff.position.set(x, y, z);
    cloud.add(puff);
  }
  return cloud;
}
