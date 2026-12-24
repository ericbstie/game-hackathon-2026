// What resources look like on their own, for pictures.
import * as THREE from "three";
import { smoothstep } from "../math";
import { blend, PURE, RESOURCES, type Resource } from "../resources";
import { GLINT, wetMaterial } from "./wet";

/** A drop of a mix, marbled with what is in it. */
export function mixedDrop(inside: Resource[]) {
  const material = wetMaterial({
    key: "marble",
    uniforms: {
      base: { value: blend(Object.fromEntries(inside.map((resource) => [resource, 1]))).colour },
      pures: { value: PURE },
      has: { value: RESOURCES.map((resource) => (inside.includes(resource) ? 1 : 0)) },
    },
    declare: "varying vec3 vP;",
    shape: "vec3 objectNormal=normal, wetAt=position; vP=position;",
    head: "uniform vec3 base, pures[3]; uniform float has[3]; varying vec3 vP;",
    colour: `{ float a=vP.y*2.6, ca=cos(a), sa=sin(a); vec3 q=vec3(ca*vP.x-sa*vP.z,vP.y*1.5,sa*vP.x+ca*vP.z)*1.5; q+=.8*(vec3(n3(q*1.6),n3(q*1.6+9.),n3(q*1.6+17.))-.5);
      vec3 c=base; for(int k=0;k<3;k++) c=mix(c,pures[k],has[k]*smoothstep(.55,.59,n3(q*1.7+float(k)*11.7))); diffuseColor.rgb=c; }`,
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
  material.color.set("#b9a2ff");
  const cloud = new THREE.Group();
  for (const [x, y, z, r] of PUFFS) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), material);
    puff.position.set(x, y, z);
    cloud.add(puff);
  }
  return cloud;
}
