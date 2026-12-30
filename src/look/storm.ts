// The thunderclouds of Tempest and the fog on its ground. art/storm.py makes the shapes of the clouds.
import * as THREE from "three";
import { loadShape, loadTexture } from "../assets";
import { groundPaint, inked, inkMaterial, NOISE } from "./paint";

const VERTEX = /* glsl */ `varying vec3 at, out_; varying vec2 known;`;
const HEAD = /* glsl */ `
varying vec3 at, out_; varying vec2 known; uniform sampler2D strokes; ${NOISE}
vec3 sheet(vec3 p, float size){ vec3 k=pow(abs(normalize(out_)),vec3(6.)); k/=k.x+k.y+k.z;
  return texture2D(strokes,p.zy/size).rgb*k.x+texture2D(strokes,p.xz/size).rgb*k.y+texture2D(strokes,p.xy/size).rgb*k.z-.5; }
vec3 hex(int c){ return pow(vec3(c>>16&255,c>>8&255,c&255)/255.,vec3(2.2)); }
vec3 blend(int a, int b, int c, int d, float t){
  return mix(mix(hex(a),hex(b),smoothstep(0.,.30,t)),mix(hex(c),hex(d),smoothstep(.66,.98,t)),smoothstep(.30,.66,t)); }
// the light of a bolt, from a dull violet where there is little of it to lemon yellow
vec3 warm(float t){ return mix(mix(hex(0xa84a96),hex(0xf6808a),smoothstep(.16,.42,t)),
  mix(hex(0xffc468),hex(0xffec6e),smoothstep(.70,.84,t)),smoothstep(.44,.62,t)); }
void warmed(inout vec3 light, inout vec3 own, float t){ float k=smoothstep(.04,.40,t)*.9; light=mix(light,vec3(0.),k); own+=warm(t)*k; }`;

function painted(key: string, strokes: THREE.Texture, more: string, colour: string, last: string) {
  const material = new THREE.MeshToonMaterial();
  material.onBeforeCompile = (shader) => {
    groundPaint(shader, 0.12);
    shader.uniforms.strokes = { value: strokes };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX} ${key === "fog" ? "attribute vec2 deep;" : ""}`)
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>\nat=position; out_=normal; known=${key === "fog" ? "deep" : "uv"};`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${HEAD} ${more}`)
      .replace("#include <map_fragment>", colour)
      .replace(
        "#include <opaque_fragment>",
        `{ ${last} outgoingLight+=totalEmissiveRadiance; }\n#include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => key;
  return material;
}

async function loadStrokes() {
  const strokes = await loadTexture("planets/strokes.jpg");
  strokes.wrapS = strokes.wrapT = THREE.RepeatWrapping;
  return strokes;
}

/** One of the clouds. `uv` is how open a place is, and how much of the light of the bolt can be seen from there. */
export async function loadCloud(name: string) {
  const [{ parts, lamps }, strokes] = await Promise.all([loadShape(name), loadStrokes()]);
  const lamp = ([x, y, z, strong, far]: number[]) =>
    `lamp(vec3(${[x, y, z].map((v) => v!.toFixed(2)).join()}),${strong!.toFixed(2)},${far!.toFixed(2)})`;
  const { max } = parts[0]!.geometry.boundingBox!;
  const paint = painted(
    `cloud ${name}`,
    strokes,
    `float lamp(vec3 from, float strong, float far){ vec3 to=from-at; float d=length(to);
      return strong*(.35+.65*saturate(dot(to/d,normalize(out_))))/(1.+d*d/(far*far)); }`,
    `{ vec3 s=sheet(at,5.), big=sheet(at+7.,15.), huge=sheet(at+3.,40.);
      float tone=.24+.62*smoothstep(0.,.75,at.y/${max.y.toFixed(1)})+.35*(n3(at*.11)-.5)+big.g+huge.g*.7+s.g*.4+.22*dot(normalize(out_),vec3(.3,.8,.5));
      diffuseColor.rgb=blend(0x3a307a,0x7e62b2,0xe4acce,0xffecd6,tone)*(1.+s*.5)*mix(vec3(.50,.44,.80),vec3(1.1),smoothstep(.15,.85,known.x)); }`,
    `float hot=(${lamps!.map(lamp).join("+")})*known.y, edge=n3(at*.22)*.6+n3(at*.8)*.2+sheet(at,8.).g*.8;
      warmed(outgoingLight,totalEmissiveRadiance,hot*(.68+1.1*(edge-.42)));`,
  );
  const line = inkMaterial();
  return () => {
    const model = new THREE.Group();
    model.name = name;
    for (const { geometry } of parts) model.add(inked(geometry, paint, line));
    return model;
  };
}

/** What a mesh of fog is painted with. `deep` is how much of it there is over the ground, and how warm it is there. */
export async function fogMaterial() {
  const material = painted(
    "fog",
    await loadStrokes(),
    "",
    `{ vec3 s=sheet(at,9.), big=sheet(at+7.,26.);
      float t=.50+.7*(n3(at*.10+big)-.5)+big.g+s.g*.22+.22*known.x;
      diffuseColor.rgb=blend(0x9480c4,0xbea4d6,0xe6c8e0,0xfff0ec,t);
      float ragged=known.x+.9*(n3(at*.45)-.5)+s.g*1.5;
      diffuseColor.a=smoothstep(.05,1.05,ragged)*.94*smoothstep(.8,3.2,length(vViewPosition)); }`,
    `warmed(outgoingLight,totalEmissiveRadiance,known.y*(.62+.8*(n3(at*.3)-.5)+sheet(at,12.).g*.8));`,
  );
  material.transparent = true;
  material.depthWrite = false;
  return material;
}
