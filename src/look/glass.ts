// Clear glass that splits light, for ore. It follows the light through every piece of glass, once per colour, and bends
// the colours much further apart than real glass does. art/glass.py makes the pieces.
import * as THREE from "three";
import { loadCube, loadShape } from "../assets";
import { DAYLIGHT, daylight, NIGHT_SKY } from "./daylight";
import { FOG, fog } from "./fog";
import { inked, inkMaterial, loadModel, NOISE } from "./paint";
import { loadMarble } from "./slab";
import { clamp } from "../math";
import { SUN } from "../world/sun";

/** how many planes each piece has: as in art/glass.py */
const SIDES = 12;
/** how many colours the light is split into, and how often each can bounce inside before it comes out */
const COLOURS = 8;
const BOUNCES = 3;

/** What was drawn before the glass, to look at through it. */
export const seen = { behind: { value: null as THREE.Texture | null }, size: { value: new THREE.Vector2() } };

const VERTEX = /* glsl */ `
varying vec3 at, eye, seenAt; varying vec2 which; varying float day; ${DAYLIGHT}
void main(){ day=dayAt(modelViewMatrix[3].xyz); seenAt=(modelViewMatrix*vec4(position,1.)).xyz; at=position; which=uv*64.; eye=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;

/** The colours of light from red... to violet, for `t` from 0 to 1. */
export const RAINBOW = /* glsl */ `
vec3 rainbow(float t){ vec3 c=clamp(1.5-abs(4.*t-vec3(1.,2.,3.)),0.,1.); c.r+=.45*smoothstep(.82,1.,t); return c; }`;

const FRAGMENT = (pieces: number) => /* glsl */ `
uniform vec4 planes[${pieces * SIDES}]; uniform samplerCube sky; uniform sampler2D behind; uniform vec2 size;
uniform mat4 modelMatrix, modelViewMatrix, projectionMatrix; uniform vec3 sun, body, core; uniform vec2 bend; uniform float rough, film, line;
varying vec3 at, eye, seenAt; varying vec2 which; varying float day; ${NOISE} ${RAINBOW} ${DAYLIGHT} ${FOG}

// where a ray leaves the piece that it is in, and through which side
float leave(int piece, vec3 o, vec3 d, out int side){ float far=1e9; side=0;
  for(int i=0;i<${SIDES};i++){ vec4 p=planes[piece*${SIDES}+i]; float v=dot(p.xyz,d);
    if(v>1e-4){ float t=(p.w-dot(p.xyz,o))/v; if(t<far){ far=t; side=i; } } }
  return max(far,0.); }
// how far a point on a side is from the nearest edge of it, and which way the side beyond that faces
float edge(int piece, int side, vec3 p, out vec3 beyond){ vec3 n=planes[piece*${SIDES}+side].xyz; float near=9.;
  for(int i=0;i<${SIDES};i++){ vec4 q=planes[piece*${SIDES}+i]; float c=dot(q.xyz,n);
    if(c<.9999){ float t=(q.w-dot(q.xyz,p))/sqrt(1.-c*c); if(t<near){ near=t; beyond=q.xyz; } } }
  return near; }
// the first other piece that a ray gets to
float meet(int piece, vec3 o, vec3 d, out int other, out int side){ float first=1e9; other=-1; side=0;
  for(int k=0;k<${pieces};k++){ if(k==piece) continue; float near=0., far=1e9; int s=-1;
    for(int i=0;i<${SIDES};i++){ vec4 p=planes[k*${SIDES}+i]; float v=dot(p.xyz,d), t=(p.w-dot(p.xyz,o))/v;
      if(v<0.){ if(t>near){ near=t; s=i; } } else far=min(far,t); }
    if(s>=0&&near<far&&near<first){ first=near; other=k; side=s; } }
  return first; }

float ring(float s, float at_, float wide){ return smoothstep(wide,wide*.45,abs(s-at_)); }
vec4 bow(float s, float at_, float wide){ float t=(s-at_)/wide+.5; return vec4(rainbow(clamp(t,0.,1.)),1.)*smoothstep(.5,.3,abs(t-.5)); }
// the sun, and bands of light around it, as wide as a painter would make them
float lamps(vec3 w){ float s=dot(w,sun);
  return day*(3.4*smoothstep(.91,.97,s)+2.4*ring(s,.66,.05)+1.5*ring(s,.28,.045)+1.9*ring(s,-.12,.04)+1.3*ring(s,-.55,.05)); }
vec3 around(vec3 o, vec3 d){
  vec3 w=normalize(mat3(modelMatrix)*d); vec3 c=textureLod(sky,w,0.).rgb*1.15*mix(${NIGHT_SKY},1.,day);
  // on its own, for a picture of it, there is only soft light around it
  if(size.x==0.) c=mix(c*1.3,mix(vec3(.10,.16,.30),vec3(.80,.90,.98),smoothstep(-.6,.8,w.y)),.62); else {
    // what is behind it: the ground, or what stands there
    float far=d.y<-.02?min(o.y/-d.y,9.):9.; c=mix(c,vec3(.62,.64,.69)*mix(.05,1.,day),smoothstep(.02,-.04,d.y));
    vec4 p=projectionMatrix*modelViewMatrix*vec4(o+d*max(far,.02),1.); vec2 q=p.xy/p.w*.5+.5, rim=smoothstep(0.,.06,q)*smoothstep(1.,.94,q);
    if(p.w>0.) c=mix(c,pow(textureLod(behind,q,0.).rgb,vec3(2.2)),rim.x*rim.y); }
  // whoever looks at it stands in the light, so what comes back to them is dark
  return c*.86*(1.-.75*smoothstep(.70,.92,dot(d,normalize(eye-o))))+lamps(w); }

void main(){
  int piece=int(which.x), face=int(which.y); vec3 n=planes[piece*${SIDES}+face].xyz, v=normalize(at-eye), beyond;
  // brush strokes along the glass make its sides a little uneven
  vec3 q=at*vec3(26.,7.,26.); float stroke=(n3(q)-.5)*rough, grain=(n3(q.zxy*1.7+9.)-.5)*rough, patch_=n3(at*3.1+float(face)*7.3+float(piece));
  vec3 m=normalize(n+.05*vec3(stroke,grain,-stroke)); float facing=clamp(-dot(m,v),0.,1.);

  // what the middle of the light meets on its way: the sides at the back, and other pieces
  float usual=mix(bend.x,bend.y,.4); int side, other, there;
  vec3 mid=refract(v,m,1./usual), out_=at+mid*leave(piece,at,mid,side);
  float back=edge(piece,side,out_,beyond), deep=distance(at,out_); vec3 through=refract(mid,-planes[piece*${SIDES}+side].xyz,usual);
  if(dot(through,through)<.5) through=v;
  float far=meet(piece,out_,through,other,there); vec3 turn=vec3(0.); float lined=0.;
  if(other>=0){ turn=-planes[other*${SIDES}+there].xyz; lined=1.-smoothstep(.006,.014,edge(other,there,out_+through*far,beyond)); }

  vec3 light=vec3(0.), all=vec3(0.);
  for(int k=0;k<${COLOURS};k++){
    float t=(float(k)+.5+.9*stroke)/${COLOURS.toFixed(1)}, glass=mix(bend.x,bend.y,t); vec3 colour=rainbow(clamp(t,0.,1.)); all+=colour;
    vec3 o=at, d=refract(v,m,1./glass); int s;
    for(int j=0;j<${BOUNCES};j++){ o+=d*leave(piece,o,d,s); vec3 w=planes[piece*${SIDES}+s].xyz, e=refract(d,-w,glass);
      if(dot(e,e)>.5){ d=e; break; } d=reflect(d,w); }
    if(other>=0) d=normalize(d+turn*(.18+.5*t));
    light+=colour*around(o,d);
  }
  light/=all; float grey=dot(light,vec3(.3,.55,.15)); light=max(mix(vec3(grey),light,2.1),0.);
  // what shines from inside is brightest up and to the left, with two streaks of light over the side in front
  float lit=dot(n,vec3(-.24,.70,.60))+.55*dot(at,vec3(-.5,.8,.2)), band=dot(at,vec3(.80,.58,-.1))+.03*stroke;
  light=light*exp(-body*deep)+core*(.12+1.35*smoothstep(-.35,.85,lit))+vec3(.04,.50,.22)*core.b*smoothstep(.45,1.05,lit);
  light=mix(light,vec3(.80,.95,1.),step(.01,core.b)*step(.5,facing)*.8*mix(.3,1.,day)*(ring(band,.15,.075)+ring(band,.31,.03)));
  // every side has a film on it that lets another colour through from every angle, sometimes only faintly
  vec3 lean=vec3(h3(vec3(piece,face,1.)),h3(vec3(piece,face,2.)),h3(vec3(piece,face,3.)))*2.-1.+n*.5, u=v+.25*(m-n);
  float hue=dot(u,lean)*2.6+lean.x*3., much=mix(.3,1.,smoothstep(.25,.75,.5+.5*cos(6.2832*(dot(u,lean.yzx)*1.6+lean.y*3.))));
  hue+=.11*sin(6.2832*(hue-.33)); // little green
  light*=mix(vec3(1.),(.5+.5*cos(6.2832*(hue-vec3(0.,.33,.67))))*1.8,much*film);
  // lines where sides meet, at the back and on what stands behind it
  light*=1.-.6*(1.-smoothstep(.003,.010,back)); light=mix(light,vec3(.75,.8,.85),lined*.45);
  // what it mirrors, and rainbows around the sun that sweep over its sides
  light=mix(light,around(at,reflect(v,m)),.04+.70*pow(1.-facing,3.));
  float s=dot(normalize(mat3(modelMatrix)*reflect(v,normalize(n+.4*(m-n)))),sun);
  vec4 swept=bow(s,.93,.09)+bow(s,.60,.22)+bow(s,.05,.18)+bow(s,-.48,.18);
  light=mix(light,swept.rgb*1.25,swept.a*.8*film*day); light=mix(light,vec3(1.2),smoothstep(.968,.984,s)*.85*film*day);
  float most=max(light.r,max(light.g,light.b)); light*=mix(1.,1.2/max(1.2,most),.65); // bright, but not burnt out
  // its edges: light where they face the sun, with a rainbow beside them that comes and goes
  float near=edge(piece,face,at,beyond), sunny=smoothstep(-.1,.75,dot(normalize(n+beyond),normalize(sun*mat3(modelMatrix)))), wide=max(.0028+.004*patch_,line*fwidth(near));
  float fringe=.022+.06*patch_; light+=rainbow(clamp((near-wide)/fringe,0.,1.))*smoothstep(1.,.75,(near-wide)/fringe)*step(wide,near)*(.10+.55*smoothstep(.45,.75,patch_))*day;
  light=mix(light,vec3(1.,.98,.92),smoothstep(wide,wide*.6,near)*mix(.30,1.,sunny)*mix(.12,1.,day));
  gl_FragColor=vec4(size.x==0.?light:fogged(light,light*.35,.15,seenAt),1.);
  #include <colorspace_fragment>
}`;

/** How far around it the light falls that it lets through, in model units, and how finely that is worked out. */
const REACH = 2.1;
const FINE = 512;
const CAST = /* glsl */ `
uniform sampler2D found; uniform vec2 away; varying vec2 at; varying vec3 eye, seenAt; varying float day; ${NOISE} ${RAINBOW} ${FOG}
void main(){
  float far=length(at)/${REACH.toFixed(2)}, stroke=n3(vec3(at*vec2(9.,22.),3.))-.5, turn=dot(normalize(eye-vec3(at.x,0.,at.y)),vec3(away.x,.6,away.y))*.4;
  vec3 light=vec3(0.), all=vec3(0.); float shade=0.;
  for(int k=0;k<${COLOURS};k++){ float t=(float(k)+.5+1.2*stroke)/${COLOURS.toFixed(1)}; vec3 colour=rainbow(fract(t+turn)); all+=colour;
    // the further it falls, the further apart the colours are
    vec4 here=textureLod(found,at/${(REACH * 2).toFixed(2)}+.5,0.); vec2 q=at-away*(t-.3)*(.16+.55*here.b);
    vec4 c=textureLod(found,q/${(REACH * 2).toFixed(2)}+.5,0.); light+=colour*c.r; shade+=c.g; }
  light=light/all*2.6; float grey=dot(light,vec3(.3,.55,.15)); light=max(mix(vec3(grey),light,2.4),0.); light=1.-exp(-light*1.3);
  float fade=smoothstep(1.,.6,far); shade=shade/${COLOURS.toFixed(1)}*fade;
  gl_FragColor=vec4(light*fade,1.); 
  #include <colorspace_fragment>
  gl_FragColor=vec4(gl_FragColor.rgb*.75,clamp(shade*.42+.5*max(light.r,max(light.g,light.b))*fade,0.,1.))*day*(thick>0.?through(seenAt,fogHere())*mix(1.,.45,thick*gloom):1.);
}`;

/** Follows the sun back from the ground through the glass. Red: how much light comes together there, green: whether there
 * is glass in between, blue: how far it is from there. */
function castLight(geometry: THREE.BufferGeometry, planes: number[], sun: THREE.Vector3) {
  const data = new Uint8Array(FINE * FINE * 4);
  const cell = (2 * REACH) / FINE;
  for (const [piece, points] of pointsOf(geometry)) {
    const shadow = new THREE.Box3().setFromPoints(points.map((p) => p.addScaledVector(sun, -p.y / sun.y)));
    const cells = (from: number, to: number) =>
      [from, to].map((v) => clamp(Math.round((v + REACH) / cell), 0, FINE)) as [number, number];
    const [left, right] = cells(shadow.min.x, shadow.max.x);
    const [back, front] = cells(shadow.min.z, shadow.max.z);
    for (let k = back; k < front; k++)
      for (let i = left; i < right; i++) {
        const x = (i + 0.5) * cell - REACH;
        const z = (k + 0.5) * cell - REACH;
        let [near, second, far] = [-1e9, -1e9, 1e9];
        for (let p = piece * SIDES * 4; p < (piece + 1) * SIDES * 4; p += 4) {
          const v = planes[p]! * sun.x + planes[p + 1]! * sun.y + planes[p + 2]! * sun.z;
          const t = (planes[p + 3]! - planes[p]! * x - planes[p + 2]! * z) / v;
          if (v > 0) far = Math.min(far, t);
          else if (t > near + 1e-6) [near, second] = [t, near];
          else if (t < near - 1e-6) second = Math.max(second, t);
        }
        const deep = far - Math.max(near, 0);
        if (deep <= 0) continue;
        // light gathers where it goes in or out close to an edge
        const bright = Math.exp((second - near) * 28) + 0.9 * Math.exp(-deep * 30) + 0.05;
        const at = (k * FINE + i) * 4;
        const soft = Math.min(1, deep * 25);
        data[at] = Math.max(data[at]!, Math.min(255, bright * soft * 210));
        data[at + 1] = Math.max(data[at + 1]!, 255 * soft);
        data[at + 2] = Math.max(data[at + 2]!, clamp(near * 110, 0, 255));
      }
  }
  const texture = new THREE.DataTexture(data, FINE, FINE);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** The corners of each piece of glass, by its number. */
function pointsOf(geometry: THREE.BufferGeometry) {
  const { position, uv } = geometry.attributes as Record<"position" | "uv", THREE.BufferAttribute>;
  const pieces = new Map<number, THREE.Vector3[]>();
  for (let i = 0; i < position.count; i++) {
    const piece = Math.floor(uv.getX(i) * 64);
    if (!pieces.has(piece)) pieces.set(piece, []);
    pieces.get(piece)!.push(new THREE.Vector3().fromBufferAttribute(position, i));
  }
  return pieces;
}

/** The colours that it throws on the ground, away from the sun. */
function castMesh(geometry: THREE.BufferGeometry, planes: number[]) {
  const uniforms = {
    ...daylight,
    ...fog,
    found: { value: null as THREE.Texture | null },
    away: { value: new THREE.Vector2() },
  };
  const material = new THREE.ShaderMaterial({
    vertexShader: `varying vec2 at; varying vec3 eye, seenAt; varying float day; ${DAYLIGHT}
      void main(){ seenAt=modelViewMatrix[3].xyz; day=dayAt(seenAt); at=position.xz; eye=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: CAST,
    uniforms,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(REACH, 24).rotateX(-Math.PI / 2).translate(0, 0.006, 0),
    material,
  );
  mesh.onBeforeRender = () => {
    if (uniforms.found.value) return;
    const sun = SUN.clone().transformDirection(mesh.matrixWorld.clone().invert());
    // no light gets here at night, and hardly any when the sun is low
    sun.y < 0.12 ? (mesh.visible = false) : (uniforms.found.value = castLight(geometry, planes, sun));
    uniforms.away.value.set(-sun.x, -sun.z).normalize();
  };
  return mesh;
}

/** Stars that a brush put on some of the corners. */
const GLINT = {
  vertex: /* glsl */ `
attribute vec4 luck; uniform bool always; varying vec2 at; varying vec3 own, seenAt; ${DAYLIGHT}
void main(){ vec3 eye=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz, lean=normalize(luck.xyz*2.-1.);
  float bright=always?1.:dayAt(modelViewMatrix[3].xyz)*pow(max(0.,cos(dot(normalize(eye-position),lean)*4.5+luck.w*6.2832)),9.);
  at=uv*2.-1.; own=vec3(luck.w,bright,luck.x); seenAt=modelViewMatrix[3].xyz;
  vec4 p=modelViewMatrix*vec4(position,1.); float wide=length(modelMatrix[0].xyz)*bright*(.10+.16*luck.y*luck.y);
  wide=max(wide,-p.z*.012*bright);
  // in front of the glass around its corner
  vec4 nearer=projectionMatrix*(p+vec4(0.,0.,wide+.05,0.)); p.xy+=at*wide; gl_Position=projectionMatrix*p; gl_Position.z=nearer.z/nearer.w*gl_Position.w; }`,
  fragment: /* glsl */ `
varying vec2 at; varying vec3 own, seenAt; ${NOISE} ${RAINBOW} ${FOG}
void main(){ float turn=(own.x-.5)*.5; vec2 q=mat2(cos(turn),-sin(turn),sin(turn),cos(turn))*at;
  // two strokes that cross, thin at their ends
  vec2 far=abs(q)/vec2(.70+.25*own.z,.98), wide=.055*pow(max(vec2(0.),1.-far.yx),vec2(1.3))+.006;
  vec2 off=abs(q)+(n3(vec3(q*9.,own.x*40.))-.5)*.02, line=smoothstep(wide*1.25,wide*.75,off)*step(far.yx,vec2(1.));
  float r=length(q), star=max(max(line.x,line.y),smoothstep(.10,.07,r)), t=clamp((r-.30)/.6,0.,1.);
  vec3 light=mix(vec3(1.,.96,.86),rainbow(1.-t),.75*smoothstep(.0,.3,t));
  float glow=.35*pow(max(0.,1.-r/.4),2.); star*=smoothstep(.02,.2,own.y);
  gl_FragColor=vec4(light,1.);
  #include <colorspace_fragment>
  gl_FragColor=vec4(gl_FragColor.rgb*star+vec3(1.,.97,.9)*glow*own.y,star)*(thick>0.?through(seenAt,fogHere()):1.); }`,
};
/** Each only shows from a few sides, so they come and go as you pass, unless they shine `always`. */
function glints(corners: THREE.Vector3[], always = false) {
  const [position, uv, luck, index] = [[], [], [], []] as number[][] as [number[], number[], number[], number[]];
  corners.forEach((p, i) => {
    const random = (k: number) => Math.abs((Math.sin(i * 12.9 + k * 78.2) * 43758.5) % 1);
    const own = always ? [0, 1.2 - i * 0.4, 0, 0.8 * i] : [1, 2, 3, 4].map(random);
    for (const [x, y] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      position.push(...p);
      uv.push(x!, y!);
      luck.push(...own);
    }
    index.push(...[0, 1, 2, 0, 2, 3].map((k) => i * 4 + k));
  });
  const stars = new THREE.BufferGeometry()
    .setAttribute("position", new THREE.Float32BufferAttribute(position, 3))
    .setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2))
    .setAttribute("luck", new THREE.Float32BufferAttribute(luck, 4))
    .setIndex(index);
  const material = new THREE.ShaderMaterial({
    vertexShader: GLINT.vertex,
    fragmentShader: GLINT.fragment,
    uniforms: { ...daylight, ...fog, always: { value: always } },
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.Mesh(stars, material);
  mesh.renderOrder = 3;
  return mesh;
}

const COPY = new THREE.Vector2();
/** Keeps what has been drawn so far, for the glass to look through. */
export function lookThrough(renderer: THREE.WebGLRenderer) {
  renderer.getDrawingBufferSize(COPY);
  const old = seen.behind.value;
  if (!old || !seen.size.value.equals(COPY)) {
    old?.dispose();
    seen.behind.value = new THREE.FramebufferTexture(COPY.x, COPY.y);
    seen.size.value.copy(COPY);
  }
  renderer.copyFramebufferToTexture(seen.behind.value!);
}

const CLEAR = new THREE.Vector3(0.12, 0.02, 0);
/** `body` is how much red, green and blue it swallows. */
async function loadGlass(name: string, body: THREE.Vector3, uniforms: object) {
  const [{ parts, planes, solid }, sky] = await Promise.all([loadShape(name), loadCube("sky")]);
  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT(planes!.length / 4 / SIDES),
    uniforms: {
      ...daylight,
      ...fog,
      sky: { value: sky },
      sun: { value: SUN },
      planes: { value: planes },
      body: { value: body },
      core: { value: new THREE.Vector3() },
      bend: { value: new THREE.Vector2(1.16, 1.6) },
      rough: { value: 1 },
      film: { value: 0.9 },
      line: { value: 0.9 },
      ...uniforms,
    },
    transparent: true,
  });
  const line = inkMaterial();
  line.transparent = true;
  const mesh = inked(parts[0]!.geometry, material, line);
  mesh.castShadow = false;
  mesh.renderOrder = 1;
  mesh.children[0]!.renderOrder = 2;
  const model = new THREE.Group().add(mesh);
  model.name = name;
  return { model, mesh, planes: planes!, rock: parts[1]?.geometry, solid };
}

/** A lump to carry, for a picture of it. */
export const loadLump = async (name: "ore" | "dense" | "cube" | "spool") => {
  const isOre = name === "ore";
  const { model, mesh } = await loadGlass(name, isOre ? CLEAR : new THREE.Vector3(2.6, 0.9, 0), {
    core: { value: isOre ? new THREE.Vector3() : new THREE.Vector3(0, 0.23, 0.8) },
    behind: { value: null },
    size: { value: new THREE.Vector2() },
    rough: { value: 0.2 },
    film: { value: 0.3 },
    line: { value: isOre ? 0.9 : 2 },
  });
  if (name === "dense") {
    const corners = [...pointsOf(mesh.geometry).values()].flat();
    const furthest = (...way: [number, number, number]) =>
      corners.reduce((a, b) => (b.dot(new THREE.Vector3(...way)) > a.dot(new THREE.Vector3(...way)) ? b : a));
    model.add(glints([furthest(0.5, 0.35, 0.8), furthest(-0.8, 0.6, 0.2)], true));
  }
  return model;
};

/** Where ore grows: out of broken marble, or out of a mound of darker rock. */
export async function loadDeposit(foot: "marble" | "mound") {
  const { model, mesh, planes, rock, solid } = await loadGlass("deposit", CLEAR, seen);
  mesh.onBeforeRender = (renderer) => lookThrough(renderer as THREE.WebGLRenderer);
  model.add(
    castMesh(mesh.geometry, planes),
    glints([...pointsOf(mesh.geometry).values()].flatMap(outermost)),
    foot === "marble" ? inked(rock!, await loadMarble(), inkMaterial()) : (await loadModel("outcrop")).model,
  );
  return { model, bodies: [{ x: 0, z: 0, ...solid }, ...loners(mesh.geometry)] };
}
/** The top of a piece, and the corner high up that is furthest from there. */
function outermost(points: THREE.Vector3[]) {
  const top = points.reduce((a, b) => (b.y > a.y ? b : a));
  const high = points.filter(({ y }) => y > top.y * 0.45);
  return [top, high.reduce((a, b) => (b.distanceTo(top) > a.distanceTo(top) ? b : a))];
}
/** The crystals that stand apart, each as something to bump into. */
function loners(geometry: THREE.BufferGeometry) {
  return [...pointsOf(geometry).values()].flatMap((points) => {
    const box = new THREE.Box3().setFromPoints(points.filter(({ y }) => y > 0));
    const { x, z } = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    return Math.hypot(x, z) > 0.9 ? [{ x, z, r: [(size.x + size.z) / 4], top: box.max.y }] : [];
  });
}
