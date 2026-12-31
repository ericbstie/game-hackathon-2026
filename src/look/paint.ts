// The painted look: light in two hard steps, a warm line where it turns to shadow, coloured edges, and an ink line
// around everything. Which look is wanted and why: adr/004-design-style.
import * as THREE from "three";
import { loadPack, type Pack } from "../assets";
import { dims, shines } from "./daylight";

type Shader = THREE.WebGLProgramParametersWithUniforms;

/** `h3` is a random number per cell, `n3` is smooth noise from 0 to 1. */
export const NOISE = /* glsl */ `
float h3(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float n3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }`;
/** Fire in four flat colours with ragged borders between them. */
export const FIRE = /* glsl */ `
vec3 fire(float t){ vec3 c=mix(vec3(.93,.30,.13),vec3(1.,.55,.16),smoothstep(.20,.24,t));
  c=mix(c,vec3(1.,.80,.33),smoothstep(.46,.50,t)); c=mix(c,vec3(1.,.95,.78),smoothstep(.76,.80,t)); return c*c; }`;

const sunlight = { value: new THREE.Vector4() };
/** Call before drawing: everything is lit from where the sun is, and not only what is close by. Null: as the lights say. */
export function lightFrom(sun: THREE.Vector3 | null, camera: THREE.Camera) {
  if (!sun) return void sunlight.value.set(0, 0, 0, 0);
  camera.updateMatrixWorld();
  sunlight.value.set(sun.x, sun.y, sun.z, 1).applyMatrix4(camera.matrixWorldInverse);
}
const TOWARDS_SUN = THREE.ShaderChunk.lights_fragment_begin.replace(
  "getDirectionalLightInfo( directionalLight, directLight );",
  "$& if(sunlight.w>.5) directLight.direction=normalize(sunlight.xyz-geometryPosition);",
);

/** Where the light steps from one band to the next (as the cosine of its angle), and how strong the coloured edges are. */
interface Bands {
  shade: [number, number];
  light: [number, number];
  warm: [number, number];
  teal: number;
  coral: number;
  rim: [number, number];
  /** how gray it gets in the fog: what you build stays easier to see than the ground */
  grey: number;
}
const MODEL: Bands = {
  shade: [0.02, 0.16],
  light: [0.42, 0.62],
  warm: [-0.1, 0.06],
  teal: 0.95,
  coral: 0.62,
  rim: [0.56, 0.74],
  grey: 0.3,
};
const GROUND: Bands = {
  shade: [0, 0.2],
  light: [0.4, 0.66],
  warm: [-0.14, 0.04],
  teal: 0.7,
  coral: 0.45,
  rim: [0.62, 0.82],
  grey: 0.72,
};

function toon(shader: Shader, bands: Bands, edge: number, gloss?: THREE.Texture) {
  const step = ([from, to]: [number, number], of: string) => `smoothstep(${from.toFixed(3)},${to.toFixed(3)},${of})`;
  if (gloss) shader.uniforms.gloss = { value: gloss };
  shader.uniforms.sunlight = sunlight;
  dims(shader, "totalEmissiveRadiance*1.3", bands.grey);
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nuniform vec4 sunlight;")
    .replace("#include <lights_fragment_begin>", TOWARDS_SUN)
    .replace(
      "#include <gradientmap_pars_fragment>",
      `${gloss ? "uniform sampler2D gloss;" : ""}
      vec3 getGradientIrradiance(vec3 n, vec3 l){ float d=dot(n,l), shade=${step(bands.shade, "d")}, light=${step(bands.light, "d")};
        vec3 warm=vec3(.62,.20,.24)*(${step(bands.warm, "d")}-shade)*.55;
        return vec3(shade*.62+light*.38)+warm; }`,
    )
    .replace(
      "#include <opaque_fragment>",
      `vec3 toEye=normalize(vViewPosition), soft=normalize(mix(normalize(vNormal),normal,.75));
      float turn=1.-saturate(dot(soft,toEye));
      float left=smoothstep(.15,.55,-soft.x+.25*soft.y), right=smoothstep(.15,.55,soft.x+.35*soft.y);
      vec3 tint=sqrt(diffuseColor.rgb+.02);
      outgoingLight+=tint*(vec3(.20,.78,.92)*left*${bands.teal.toFixed(2)}+vec3(1.,.46,.40)*right*${bands.coral.toFixed(2)})*${step(bands.rim, "turn")}*${edge.toFixed(2)};
      ${
        gloss
          ? `vec3 halfway=normalize(toEye+normalize(vec3(-.45,.75,.62)));
      float shine=dot(soft,halfway);
      outgoingLight+=mix(tint,vec3(1.,.93,.80),.55)*texture2D(gloss,vMapUv).g*(.55*smoothstep(.955,.975,shine)+.16*smoothstep(.80,.88,shine));`
          : ""
      }
      #include <opaque_fragment>`,
    );
}

/** The light on the ground, for materials that bring their own colour. */
export const groundPaint = (shader: Shader, edge = 0.25) => toon(shader, GROUND, edge);

/** Paint for models. */
export function paintMaterial({ map, normalMap, gloss }: Pack, edge = 0.55) {
  const material = new THREE.MeshToonMaterial({ map, normalMap });
  material.onBeforeCompile = (shader) => toon(shader, MODEL, edge, gloss);
  material.customProgramCacheKey = () => `paint ${edge}`;
  return material;
}

/** Obsidian: nearly black, until the light catches pale colours that lie in layers inside it, like in a black pearl. They
 * turn into each other as you walk around it. `at` is a place in it, `soft` and `normal` are the way it faces. */
export const PEARL = /* glsl */ `
vec3 pearl(float t){ const vec3 rose=vec3(.90,.42,.62), lilac=vec3(.46,.34,1.), mint=vec3(.26,.78,.66), night=vec3(.22,.20,.80);
  t=fract(t)*4.; vec3 c=mix(rose,lilac,smoothstep(.2,.7,t)); c=mix(c,mint,smoothstep(1.2,1.7,t)); c=mix(c,night,smoothstep(2.2,2.7,t));
  return mix(c,rose,smoothstep(3.3,3.8,t)); }
void shimmer(inout vec3 light, float edge, vec3 at, vec3 soft, vec3 normal, vec3 toEye){
  const vec3 lamp=vec3(-.420,.700,.578); vec3 n=normalize(mix(soft,normal,.45)); float grain=1.-smoothstep(.35,1.1,26.*length(fwidth(at))), rough=grain*(n3(at*vec3(26.,7.,26.))-.5);
  float s=dot(n,normalize(toEye+lamp))+.05*rough, facing=saturate(dot(n,toEye)), layers=dot(at,vec3(.35,.8,.25))+.55*n3(at*1.7);
  vec3 shown=pearl(.95*s+.5*soft.y-.45*soft.x+.36*layers+.05*rough);
  // in steps: black, then deep violet, and pale colours only where it faces the light
  vec3 deep=vec3(.030,.014,.075)+shown*vec3(.055,.05,.09);
  light=dot(light,vec3(.4))*vec3(.50,.36,.85)+deep*(.25*smoothstep(.40,.46,s)+.75*smoothstep(.68,.72,s));
  light=mix(light,shown*vec3(.56,.52,.70),smoothstep(.815,.84,s)); light=mix(light,mix(shown,vec3(1.),.22),smoothstep(.905,.925,s));
  light+=shown*smoothstep(.46,.24,facing+.2*rough)*(.04+.42*smoothstep(-.2,.6,dot(soft,lamp)));
  light=mix(light,mix(shown,vec3(1.05,.95,.90),.6),smoothstep(.25,.55,edge)*(.25+.65*smoothstep(-.1,.5,s)));
  light=mix(light,vec3(1.05,.98,.92),smoothstep(.976,.984,s)*.94); }`;
export function pearlMaterial(pack: Pack) {
  const material = paintMaterial(pack, 0.12);
  const { onBeforeCompile } = material;
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 inside;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\ninside=position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 inside; ${NOISE} ${PEARL}`)
      .replace(
        "#include <opaque_fragment>",
        "shimmer(outgoingLight,diffuseColor.g,inside,normalize(vNormal),normal,toEye);\n$&",
      );
  };
  material.customProgramCacheKey = () => "pearl";
  return material;
}

/** Paint for the ground. `strokes` is a tiling sheet of brush strokes, laid on from three sides, that shows close by. The
 * sheets of a planet are painted from straight above, so what is steep gets bands of `rock` of its own instead. */
export function groundMaterial(
  parameters: THREE.MeshToonMaterialParameters,
  strokes: THREE.Texture,
  rock = ["#191229", "#302240", "#4d354d", "#7c5259"],
) {
  const material = new THREE.MeshToonMaterial(parameters);
  material.onBeforeCompile = (shader) => {
    groundPaint(shader);
    shader.uniforms.strokes = { value: strokes };
    shader.uniforms.rock = { value: rock.map((colour) => new THREE.Color(colour)) };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 at;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nat=position;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform sampler2D strokes; uniform vec3 rock[4]; varying vec3 at; ${NOISE}
        vec3 sheet(vec3 p, vec3 n, float size){ vec3 k=pow(abs(n),vec3(6.)); k/=k.x+k.y+k.z;
          return texture2D(strokes,p.zy/size).rgb*k.x+texture2D(strokes,p.xz/size).rgb*k.y+texture2D(strokes,p.xy/size).rgb*k.z-.5; }`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        { vec3 up=normalize(at), n=normalize(cross(dFdx(at),dFdy(at))); n*=sign(dot(n,up));
          float far=length(vViewPosition), level=dot(n,up), rough=n3(at*.55);
          vec3 fine=sheet(at,n,4.3)*(1.-smoothstep(14.,55.,far)), broad=sheet(at+7.,n,17.);
          float wall=smoothstep(.80,.62,level+.18*(rough-.5)+broad.r*.4);
          // lava runs on down a slope, but not down a cliff
          wall=mix(wall,smoothstep(.55,.40,level),smoothstep(.10,.30,texture2D(emissiveMap,vEmissiveMapUv).r));
          float blotch=n3(at*.12), bands=n3(vec3(length(at)*1.7+1.5*rough,blotch*3.,2.));
          float tone=.10+.50*blotch+.35*bands+.25*(rough-.5)+broad.g*1.1;
          vec3 side=mix(rock[0],rock[1],smoothstep(0.,.3,tone));
          side=mix(mix(side,rock[2],smoothstep(.3,.6,tone)),rock[3],smoothstep(.6,.95,tone));
          diffuseColor.rgb=mix(diffuseColor.rgb*(1.+fine*1.3),side*(1.+fine*1.2+broad*.9),wall);
          totalEmissiveRadiance*=1.-wall; }`,
      );
  };
  material.customProgramCacheKey = () => "ground";
  return material;
}

/** For parts that give light themselves: lava, crystals, lamps. */
export function glowMaterial({ map }: Pack) {
  const material = new THREE.MeshBasicMaterial({ map });
  material.color.setScalar(1.35);
  material.onBeforeCompile = shines;
  material.customProgramCacheKey = () => "glow";
  return material;
}

const ink = { boil: { value: 0 }, width: { value: 0.004 } };
/** Call once a frame: keeps the ink line equally wide on screen, and redraws it five times a second so it seems to boil. */
export function updateInk(time: number, camera: THREE.PerspectiveCamera, pixels: number) {
  ink.boil.value = Math.floor(time * 5) % 3;
  ink.width.value = ((2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / pixels) * 1.5;
}

/** The ink line: the back of the model pushed outwards. Its width wanders, and it breaks here and there. */
export function inkMaterial(map?: THREE.Texture) {
  const material = new THREE.MeshBasicMaterial({ side: THREE.BackSide, ...(map ? { map } : { color: "#4a5068" }) });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, ink);
    dims(shader);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nuniform float boil,width; varying float wander; ${NOISE}`)
      .replace(
        "#include <begin_vertex>",
        `float w=n3(position*8.+boil*7.3); w=.35+1.9*w*w+.35*n3(position*31.+boil*3.1); wander=w;
        float far=-(modelViewMatrix*vec4(position,1.)).z, size=length(modelMatrix[0].xyz);
        vec3 transformed=position+normal*width*w*clamp(far,.3,14.)/size;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float wander;")
      .replace(
        "#include <opaque_fragment>",
        "if(wander<.50) discard; outgoingLight=diffuseColor.rgb*.10+vec3(.013,.006,.022);\n#include <opaque_fragment>",
      );
  };
  material.customProgramCacheKey = () => (map ? "ink" : "plain ink");
  return material;
}

/** Marks what belongs to a model without being its body: its ink line, the liquid in it, lamps that go on. */
export function asExtra<T extends THREE.Object3D>(o: T, kind: "ink" | "liquid" | "lamp") {
  o.userData.extra = kind;
  return o;
}
export const isExtra = (o: THREE.Object3D) => !!o.userData.extra;

/** A mesh with its ink line around it. */
export function inked(geometry: THREE.BufferGeometry, paint: THREE.Material, line: THREE.Material) {
  const mesh = new THREE.Mesh(geometry, paint);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.add(asExtra(new THREE.Mesh(geometry, line), "ink"));
  return mesh;
}

/** A painted model, ready to add to a scene. */
export async function loadModel(name: string) {
  const pack = await loadPack(name);
  const model = new THREE.Group();
  model.name = name;
  for (const part of pack.parts) {
    model.add(
      part.name === "glow"
        ? new THREE.Mesh(part.geometry, glowMaterial(pack))
        : inked(
            part.geometry,
            part.name === "pearl" ? pearlMaterial(pack) : paintMaterial(pack),
            inkMaterial(pack.map),
          ),
    );
  }
  return { model, solid: pack.solid };
}

/** Light for models that are drawn on their own: the tool in your hand, and pictures of things. */
export function addStudioLight(scene: THREE.Scene) {
  const sun = new THREE.DirectionalLight("#ffe6c2", 2.75);
  sun.position.set(-2.6, 4.6, 4.2);
  scene.add(sun, new THREE.HemisphereLight("#c9b8f0", "#6d4a78", 1.75));
}

/** Draws a picture of each object, looking slightly down at it, and returns them as data URLs. */
export function takePictures<K extends string>(
  objects: Record<K, THREE.Object3D>,
  size: number,
  /** nothing lower than `low` shows */
  view: { turn: number; high: number; near: number; low?: number },
) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(size, size);
  const { low = -Infinity } = view;
  if (view.low !== undefined) renderer.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 1, 0), -low)];
  const pictures = {} as Record<K, string>;
  for (const key in objects) {
    const object = objects[key];
    const scene = new THREE.Scene();
    addStudioLight(scene);
    scene.add(object);
    object.traverse((o) => {
      if (o.userData.extra === "ink") o.visible = false;
    });
    const box = new THREE.Box3().setFromObject(object);
    box.min.y = Math.max(box.min.y, low);
    const centre = box.getCenter(new THREE.Vector3());
    const far = (box.getSize(new THREE.Vector3()).length() / 2 / Math.sin(Math.PI / 12)) * view.near;
    const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 60);
    camera.position
      .set(Math.sin(view.turn) * 0.9, view.high, Math.cos(view.turn) * 0.9)
      .multiplyScalar(far)
      .add(centre);
    camera.lookAt(centre);
    renderer.render(scene, camera);
    pictures[key] = renderer.domElement.toDataURL();
  }
  renderer.dispose();
  renderer.forceContextLoss();
  return pictures;
}

/** A round dab of brush strokes in these colours, for dust, smoke and sparks. */
export function brushDab(colours: string[], opacity: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d")!;
  context.globalAlpha = opacity;
  for (let i = 0; i < 46; i++) {
    const angle = i * 2.4;
    const r = 40 * Math.sqrt(i / 46);
    context.fillStyle = colours[i % colours.length]!;
    context.save();
    context.translate(64 + Math.cos(angle) * r, 64 + Math.sin(angle) * r * 0.8);
    context.rotate(i * i * 1.7);
    context.beginPath();
    context.ellipse(0, 0, 18, 10, 0, 0, 7);
    context.fill();
    context.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
