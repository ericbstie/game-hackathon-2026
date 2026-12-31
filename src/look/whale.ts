// The frozen whale of Cinder: obsidian as large as a hill, with a heart in it that still beats. art/whale.py makes its shape.
import * as THREE from "three";
import { loadShape, loadTexture } from "../assets";
import { shines } from "./daylight";
import { FIRE, groundPaint, inked, inkMaterial, NOISE, PEARL } from "./paint";

/** as in art/kit/rock.py */
const FAR = 12.75;
const RADIUS = "56.";
/** how many seconds there are between two beats of its heart */
const PULSE = 3.6;

const pulse = { value: 0 };
/** Two thumps and a pause, from 0 to 1, a little later the further you are from the heart. */
const BEAT = (heart: string) => /* glsl */ `
float beat(vec3 at){ float t=fract(pulse-length(at-${heart})*.011);
  return exp(-pow((t-.16)/.045,2.))+.65*exp(-pow((t-.33)/.06,2.)); }`;

const VERTEX = /* glsl */ `
attribute vec4 outer, inner; varying vec3 at, out_, vOuter, vInner; varying vec2 known;`;
const START = /* glsl */ `#include <begin_vertex>
at=position; out_=normal; vOuter=outer.xyz*${FAR}; vInner=inner.xyz*${FAR}; known=uv;`;
const HEAD = /* glsl */ `
varying vec3 at, out_, vOuter, vInner; varying vec2 known; uniform sampler2D strokes; uniform float pulse; ${NOISE}
float nearest(vec3 e){ return min(e.x,min(e.y,e.z)); }
// where the middle of a stone is
vec2 stoneAt(vec2 c){ return c+.5+.5*vec2(h3(vec3(c,1.))-.5,h3(vec3(c,5.))-.5)+vec2(.5*mod(c.y,2.),0.); }
// stones that fit together, as basalt breaks: how far the nearest crack is, and a number for each stone
vec2 stones(vec2 p){ vec2 cell=floor(p), own, to; float near=9., edge=9.;
  for(int i=0;i<9;i++){ vec2 c=cell+vec2(i%3-1,i/3-1), d=stoneAt(c)-p; if(dot(d,d)<near){ near=dot(d,d); own=c; to=d; } }
  for(int i=0;i<25;i++){ vec2 c=own+vec2(i%5-2,i/5-2), d=stoneAt(c)-p; if(c!=own) edge=min(edge,dot((d+to)*.5,normalize(d-to))); }
  return vec2(edge,h3(vec3(own,3.))); }
vec3 sheet(vec3 p, float size){ vec3 k=pow(abs(normalize(out_)),vec3(6.)); k/=k.x+k.y+k.z;
  return texture2D(strokes,p.zy/size).rgb*k.x+texture2D(strokes,p.xz/size).rgb*k.y+texture2D(strokes,p.xy/size).rgb*k.z-.5; }`;

type Lamps = NonNullable<Awaited<ReturnType<typeof loadShape>>["lamps"]>;
const vec3 = (numbers: number[]) => `vec3(${numbers.slice(0, 3).map((value) => value.toFixed(3))})`;

/** The material that all obsidian is made of, on sides of many metres: they are lit by the sun outside, and by the heart
 * inside. `uv` is how open a place is, and how much of the nearest lamp can be seen from there. */
function stoneMaterial(strokes: THREE.Texture, lamps: Lamps) {
  const material = new THREE.MeshToonMaterial();
  material.onBeforeCompile = (shader) => {
    groundPaint(shader, 0.1);
    Object.assign(shader.uniforms, { strokes: { value: strokes }, pulse });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX}`)
      .replace("#include <begin_vertex>", START);
    const lamp = (one: Lamps[number]) => `lamp(${vec3(one)},${one[3].toFixed(2)},${one[4].toFixed(2)})`;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>\n${HEAD} ${PEARL} ${BEAT(vec3(lamps[0]!))}
        float lamp(vec3 from, float strong, float far){ vec3 to=from-at; float d=length(to);
          return strong*(.80+.45*beat(from))*(.30+.70*saturate(dot(to/d,normalize(out_))))/(1.+d*d/(far*far)); }`,
      )
      .replace("#include <map_fragment>", "diffuseColor.rgb=vec3(.010,.006,.020)*(1.+sheet(at,4.3)*1.4);")
      .replace(
        "#include <opaque_fragment>",
        `{ float far=length(vViewPosition), wander=n3(at*.9), grain=n3(at*1.9), open_=smoothstep(.22,.80,known.x);
          vec3 s=sheet(at,6.);
          // worn edges, as wide on screen as other lines, that come and go
          float wide=max(.022,far*.0011)*(.2+2.*wander);
          float worn=(1.-smoothstep(wide*.6,wide,nearest(vOuter)))*smoothstep(.3,.5,grain)*(1.-smoothstep(45.,110.,far));
          float sunny=smoothstep(.05,.5,dot(reflectedLight.directDiffuse,vec3(40.)));
          shimmer(outgoingLight,worn*.7,at/5.,normalize(normalize(vNormal)+.10*s),normalize(normal+.16*s),toEye);
          outgoingLight*=mix(.10,1.,open_)*mix(.30,1.,sunny)*.78;
          outgoingLight+=vec3(.012,.006,.030)*(1.+s.g*2.);
          float fold=1.-smoothstep(wide*.5,wide,nearest(vInner)); outgoingLight*=1.-.75*fold;
          // what is level is made of stones that fit together
          float level=smoothstep(.985,.995,dot(normalize(out_),normalize(at+vec3(0.,${RADIUS},0.)))), crack=0.;
          if(level>0.&&far<70.){ vec2 stone=stones((at.xz+.3*vec2(n3(at*1.3),n3(at*1.3+9.)))/1.8);
            level*=1.-smoothstep(35.,70.,far); crack=level*(1.-smoothstep(.012,.012+max(.022,far*.0011),stone.x));
            outgoingLight*=(1.+level*(stone.y-.5)*.7)*(1.-.85*crack);
            outgoingLight*=1.+1.1*level*smoothstep(.030,.018,abs(stone.x-.048))*smoothstep(.45,.62,n3(at*2.6)); }
          // the light of the heart: it lies on the stone in patches, with a deep red around them
          float hot=(${lamps.map(lamp).join("+")})*known.y;
          float edge=n3(at*1.1)*.55+n3(at*3.1)*.20+s.g*.45, glow=smoothstep(.05,.5,hot);
          vec3 red=mix(vec3(.42,.02,.07),vec3(1.,.17,.03),smoothstep(.12,.55,hot));
          float patch_=smoothstep(.60,.66,edge+hot*.55), bright=smoothstep(.86,.91,edge+hot*.55);
          outgoingLight=mix(outgoingLight,outgoingLight*vec3(.55,.30,.34),glow);
          vec3 warmth=red*glow*(.05+.42*patch_)+vec3(1.,.42,.10)*glow*bright*.5+vec3(1.,.55,.22)*worn*glow*.5+vec3(1.,.25,.05)*crack*smoothstep(.02,.35,hot)*.55;
          outgoingLight+=warmth; totalEmissiveRadiance+=warmth; }
        #include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => "whale";
  return material;
}

/** Its heart, its eyes, and what is still hot in the tail. */
function emberMaterial(strokes: THREE.Texture, heart: string) {
  const material = new THREE.MeshBasicMaterial();
  material.onBeforeCompile = (shader) => {
    shines(shader);
    Object.assign(shader.uniforms, { strokes: { value: strokes }, pulse });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX} uniform float pulse; ${BEAT(heart)}`)
      .replace(
        "#include <begin_vertex>",
        `${START}
        { vec3 from=position-${heart}; transformed+=from*beat(position)*.09*(1.-smoothstep(1.6,3.,length(from))); }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${HEAD} ${FIRE} ${BEAT(heart)}`)
      .replace(
        "#include <map_fragment>",
        `{ float now=beat(at), t=.42+.75*(n3(at*.7)-.5)+.45*(n3(at*2.3)-.5)+sheet(at,3.1).g*1.1+.24*now;
          float seam=smoothstep(.10,.03,nearest(vInner)); diffuseColor.rgb=fire(t+.25*seam)*(1.12+.4*now); }`,
      );
  };
  material.customProgramCacheKey = () => "whale embers";
  return material;
}

export async function loadWhale() {
  const [{ parts, lamps }, strokes] = await Promise.all([loadShape("whale"), loadTexture("planets/strokes.jpg")]);
  strokes.wrapS = strokes.wrapT = THREE.RepeatWrapping;
  const model = new THREE.Group();
  model.name = "whale";
  const [stone, embers, line] = [
    stoneMaterial(strokes, lamps!),
    emberMaterial(strokes, vec3(lamps![0]!)),
    inkMaterial(),
  ];
  for (const { name, geometry } of parts)
    model.add(name === "glow" ? new THREE.Mesh(geometry, embers) : inked(geometry, stone, line));
  return { model, update: (time: number) => void (pulse.value = (time / PULSE) % 1) };
}
