// What you carry, for the pictures of it.
import * as THREE from "three";
import type { Resource } from "../resources";
import { makeCharge } from "./charge";
import { loadLump } from "./glass";
import { JAG, LEMON } from "./lemon";
import { asExtra, loadModel, NOISE } from "./paint";

/** Two charges that are locked up between blue glass: yellow through blue is green. */
function core() {
  const material = new THREE.ShaderMaterial({
    vertexShader:
      "varying vec3 at, eye, n; void main(){ at=position; n=normal; eye=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
    fragmentShader: `varying vec3 at, eye, n; ${NOISE} ${LEMON} ${JAG}
      vec3 green(float t){ vec3 c=mix(vec3(.004,.13,.075),vec3(.02,.46,.14),smoothstep(.22,.28,t)); c=mix(c,vec3(.10,.86,.24),smoothstep(.46,.52,t)); return mix(c,vec3(.72,1.,.52),smoothstep(.78,.84,t)); }
      void main(){ vec3 v=normalize(at-eye), d=refract(v,n,1./1.25), way=vec3(0.,1.,0.), across=normalize(cross(d,way));
        float b=d.y, s=(at+d*((b*at.y-dot(at,d))/max(1.-b*b,.05))).y, off=dot(at,across), hot=0., near=9.;
        for(int i=0;i<3;i++){ float who=float(i)*7.+2., open=sqrt(max(0.,1.-s*s*2.2)), far=abs(off-.30*open*dot(.8*corners(s+3.,.23,1.,who)+.35*corners(s+5.,.08,1.,who+4.),across));
          near=min(near,far); hot=max(hot,smoothstep(.034,.018,far)); }
        float t=.16+.62*exp(-near*5.5)+.30*(n3(at*3.4+2.)-.5)+.16*n.y; vec3 c=green(t); c=mix(c,vec3(1.3,1.28,.85),hot);
        vec3 q=abs(at); float rim=max(min(q.x,q.y),min(max(q.x,q.y),q.z)); c=mix(c,vec3(.75,1.,.62),smoothstep(.455,.47,rim)*.6);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
  return asExtra(new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.98, 0.98), material), "lamp");
}

/** One lump of something. */
export async function loadItem(resource: Resource): Promise<THREE.Object3D> {
  switch (resource) {
    case "ore":
    case "dense":
      return loadLump(resource);
    case "charge":
      return makeCharge();
    case "coil":
      return loadSpool();
    case "cube": {
      const cube = (await loadLump("cube")).add(core());
      cube.rotation.y = 0.98;
      return new THREE.Group().add(cube);
    }
    default:
      return (await loadModel(resource)).model;
  }
}
/** An obsidian coil. */
async function loadSpool() {
  const [rod, { model }] = await Promise.all([loadLump("spool"), loadModel("winding")]);
  const spool = new THREE.Group().add(rod, model);
  spool.rotation.set(0.25, 0, -0.5);
  spool.scale.setScalar(1.3);
  return new THREE.Group().add(spool);
}
