// Paint for liquids: the same two steps of light and coloured edges as everything else, on something that moves and shines.
import * as THREE from "three";
import { dims } from "./daylight";
import { NOISE } from "./paint";

interface Options {
  key: string;
  uniforms?: Record<string, THREE.IUniform>;
  /** added to the vertex shader: declarations, and a block that sets `objectNormal` and `wetAt` */
  declare?: string;
  shape?: string;
  /** added to the fragment shader: declarations, a block that sets `diffuseColor`, and one that adds to `outgoingLight` */
  head?: string;
  colour?: string;
  shine?: string;
}
/** The glint of the light on a wet surface, for `shine`. `e` is the way to the eye. */
export const GLINT = (strength: number, from: number, to: number) =>
  `outgoingLight+=vec3(1.,.95,.85)*${strength.toFixed(2)}*smoothstep(${from},${to},dot(normal,normalize(e+normalize(vec3(-.45,.75,.62)))));`;

export function wetMaterial({
  key,
  uniforms = {},
  declare = "",
  shape = "",
  head = "",
  colour = "",
  shine = "",
}: Options) {
  const material = new THREE.MeshToonMaterial();
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    dims(shader, "diffuseColor.rgb*.45");
    shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>\n${declare}`);
    if (shape)
      shader.vertexShader = shader.vertexShader
        .replace("#include <beginnormal_vertex>", shape)
        .replace("#include <begin_vertex>", "vec3 transformed=wetAt;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${NOISE}\n${head}`)
      .replace("#include <map_fragment>", colour)
      .replace(
        "#include <gradientmap_pars_fragment>",
        "vec3 getGradientIrradiance(vec3 n, vec3 l){ float d=dot(n,l); return vec3(smoothstep(.0,.14,d)*.6+smoothstep(.42,.62,d)*.4); }",
      )
      .replace(
        "#include <opaque_fragment>",
        `outgoingLight+=diffuseColor.rgb*.34;
        { vec3 e=normalize(vViewPosition); float turn=1.-saturate(dot(normal,e));
          outgoingLight+=sqrt(diffuseColor.rgb+.02)*vec3(.75,.9,1.)*smoothstep(.62,.82,turn)*.28;
          ${shine} }
        #include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => key;
  return material;
}
