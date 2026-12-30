// The rock of the first world: slabs in layers, all painted from the same two sheets. Every slab lays them on in its own
// way, so that no two look alike. art/slabs.py makes their shapes and art/marble.py the paint.
import * as THREE from "three";
import { loadShape, loadTexture } from "../assets";
import { groundPaint, inked, inkMaterial, NOISE } from "./paint";

/** metres that a sheet covers, across and down: as in art/marble.py */
const TOP = [14, 14];
const SIDE = [12, 3];
/** as in art/slabs.py */
const FAR = 4;

/** Paint for rock. A point's `uv` says how far it is from the edge that a line is drawn along, and how light it is there. */
async function marbleMaterial() {
  const [top, side] = await Promise.all(
    ["marble", "marble_side"].map((name) => loadTexture(`planets/${name}.jpg`, true)),
  );
  for (const sheet of [top!, side!]) sheet.wrapS = sheet.wrapT = THREE.RepeatWrapping;
  const material = new THREE.MeshToonMaterial();
  material.onBeforeCompile = (shader) => {
    groundPaint(shader, 0.06);
    Object.assign(shader.uniforms, { top: { value: top }, side: { value: side } });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 at, out_; varying vec2 known; varying vec4 own;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        at=position; out_=normal; known=uv;
        vec3 middle=modelMatrix[3].xyz; own=fract(sin(vec4(dot(middle,vec3(12.99,78.23,37.72)),dot(middle,vec3(39.35,11.14,83.16)),dot(middle,vec3(73.16,52.23,9.15)),dot(middle,vec3(27.17,61.41,45.53))))*437.585);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform sampler2D top, side; varying vec3 at, out_; varying vec2 known; varying vec4 own; ${NOISE}`,
      )
      .replace(
        "#include <map_fragment>",
        `{ vec3 n=normalize(out_); float flat_=smoothstep(.45,.75,abs(n.y)), a=own.x*6.2832, c=cos(a), s=sin(a);
          vec2 q=mat2(c,s,-s,c)*at.xz+own.yz*40.;
          vec3 above=pow(texture2D(top,q/vec2(${TOP})).rgb,vec3(1.5));
          vec2 along=normalize(vec2(-n.z,n.x)+1e-5); float x=dot(at.xz,along)+dot(floor(n.xz*4.+.5),vec2(3.7,5.3));
          vec3 beside=texture2D(side,vec2(x,-at.y)/vec2(${SIDE})+own.zw).rgb;
          float edge=known.x*${FAR.toFixed(1)}, light=known.y, far=length(vViewPosition), wander=n3(at*2.3), fine=n3(at*9.);
          vec3 rock=mix(beside,above,flat_);
          // every slab and every layer of it is a little lighter or darker
          rock*=.74+.30*own.w+.07*(h3(vec3(floor(at.y*2.1+.5),own.xy*9.))-.5)*(1.-flat_);
          // hollows are deep and cold, and worn edges are light
          rock*=mix(vec3(.30,.33,.47),vec3(1.),smoothstep(.12,.86,light+.10*(wander-.5)));
          float worn=smoothstep(.93,.99,light)*smoothstep(.22,.5,fine+.3*wander);
          rock=mix(rock,vec3(.93,.96,.97),worn*.85);
          // the ink line under every sheet, as wide on screen as the others, that comes and goes
          float wide=max(.010,far*.0011)*(.5+1.7*wander);
          float ink=(1.-smoothstep(wide*.6,wide*1.2,edge))*(1.-flat_)*smoothstep(.22,.34,fine*.4+wander*.6)*(1.-smoothstep(60.,140.,far));
          diffuseColor.rgb=mix(rock,vec3(.020,.018,.045),ink*.9); }`,
      )
      // warm sun and purple shadows would turn white rock pink, so most of their colour is taken out, and the brightest
      // light is held back so that the strokes stay visible in it
      .replace(
        "#include <opaque_fragment>",
        `outgoingLight=mix(dot(outgoingLight,vec3(.2126,.7152,.0722))*vec3(.95,1.,1.07),outgoingLight,.34);
        outgoingLight=mix(outgoingLight,.5+.5*(1.-exp(1.-2.*outgoingLight)),step(.5,outgoingLight));
        #include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => "marble";
  return material;
}

let paint: ReturnType<typeof marbleMaterial> | undefined;
export const loadMarble = () => (paint ??= marbleMaterial());
/** A slab of rock, and its steps from the top down. */
export async function loadSlab(name: string) {
  const [{ parts, layers }, material] = await Promise.all([loadShape(name), loadMarble()]);
  const model = inked(parts[0]!.geometry, material, inkMaterial());
  model.name = name;
  return { model, layers: layers! };
}
