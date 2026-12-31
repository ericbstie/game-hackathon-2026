// What something looks like before it is built.
import * as THREE from "three";
import { asExtra, inkMaterial, isExtra, NOISE } from "./paint";

export type Hologram = ReturnType<typeof hologram>;
export function hologram() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { color: { value: new THREE.Color() }, time: { value: 0 }, strength: { value: 1 } },
    vertexShader: `varying vec3 n, v, w;
      void main(){ w=(modelMatrix*vec4(position,1.)).xyz; vec4 at=modelViewMatrix*vec4(position,1.); v=-at.xyz; n=normalize(normalMatrix*normal); gl_Position=projectionMatrix*at; }`,
    fragmentShader: `uniform vec3 color; uniform float time,strength; varying vec3 n, v, w; ${NOISE}
      void main(){ float turn=1.-abs(dot(normalize(n),normalize(v))), stroke=n3(vec3(w.x*3.,w.y*11.-time*2.,w.z*3.));
        gl_FragColor=vec4(color*(1.+.35*turn),(.22+.55*turn*turn+.14*smoothstep(.55,.75,stroke))*strength);
        #include <colorspace_fragment>
      }`,
  });
}
export const FITS = "#f4fbff";
/** the same in front of the sun, where white would not show */
export const FITS_SUN = "#1fb4c4";
export const SNAPPED = "#a5fff2";
export const REFUSED = "#ff2418";
export const REMOVING = "#ff7a2a";

/** Drawn just before the hologram, so only its front surface shows. */
const depthOnly = new THREE.MeshBasicMaterial({
  colorWrite: false,
  transparent: true,
  polygonOffset: true,
  polygonOffsetFactor: 1,
  polygonOffsetUnits: 2,
});
/** The ink line that everything painted has, or white would not show on white ground. */
const line = Object.assign(inkMaterial(), { transparent: true });
export function hologramMesh(geometry: THREE.BufferGeometry, material: Hologram) {
  return outline(new THREE.Mesh(geometry, material));
}
function outline(mesh: THREE.Mesh<THREE.BufferGeometry, Hologram>) {
  mesh.renderOrder = 12;
  for (const [i, material] of [depthOnly, line].entries()) {
    const extra = asExtra(new THREE.Mesh(mesh.geometry, material), "ink");
    extra.renderOrder = 10 + i;
    mesh.add(extra);
  }
  return mesh;
}

/** A copy of a model, all in hologram. */
export function toHologram(model: THREE.Object3D, material: Hologram) {
  const copy = model.clone();
  const meshes: THREE.Mesh[] = [];
  copy.traverse((o) => {
    if (o instanceof THREE.Mesh) meshes.push(o);
  });
  for (const mesh of meshes) {
    if (isExtra(mesh)) {
      mesh.removeFromParent();
      continue;
    }
    mesh.material = material;
    outline(mesh as THREE.Mesh<THREE.BufferGeometry, Hologram>);
  }
  return copy;
}

const removing = hologram();
removing.uniforms.color!.value.set(REMOVING);
removing.polygonOffset = true;
removing.polygonOffsetFactor = -2;
/** Lays an orange hologram over something that is about to be removed. */
export const markForRemoval = (object: THREE.Object3D) => overlay(object, removing);
/** Lays a hologram over something, until you call what it returns. */
export function overlay(object: THREE.Object3D, material: Hologram) {
  const meshes: THREE.Mesh[] = [];
  object.traverse((o) => {
    if (o instanceof THREE.Mesh && !isExtra(o)) meshes.push(o);
  });
  const marks = meshes.map((mesh) => {
    const mark = asExtra(new THREE.Mesh(mesh.geometry, material), "ink");
    mark.renderOrder = 8;
    mesh.add(mark);
    return mark;
  });
  return () => {
    for (const mark of marks) mark.removeFromParent();
  };
}
