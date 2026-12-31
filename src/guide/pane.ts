// Words made of light, that the builder tool projects into the air above it, with an arrow that says which way to turn.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { hologram } from "../look/hologram";
import { NOISE } from "../look/paint";
import { clamp, ease, TAU, vec } from "../math";

/** what everything that the guide lights up is made of */
export const LIGHT = "#7ff3ec";
/** the size of the picture in pixels, and how much of it a line of text is */
const CANVAS = { wide: 1024, high: 500 };
const FONT = 62;
const LEADING = 74;
/** the same for the small line under the words, and how often that can change, in seconds */
const SMALL = { font: 46, leading: 60, every: 0.2 };
/** how far the arrow is above the words, and how far beside it stands how far you have to go, in pixels */
const ARROW = { above: 67, beside: 84 };
/** a line that is longer than this goes in two, in pixels */
const LONGEST = 560;
/** how large a pixel of it is in the scene of the tool */
const PIXEL = 0.00052;
/** seconds in which it comes and goes */
const COMES = 0.4;
const GOES = 0.18;
/** where it hangs, from where the light starts */
const PLACE = vec(0.02, 0.2, 0.02);

/** how much larger it is there than above the tool */
const IN_CRAFT = 1.4;

/** into how many the light from the tool is divided */
const RAYS = 12;

const PAINT = "assets/ui/";
/** Something that art/ui.py painted in greys, in this colour. */
async function loadPaint(name: string, colour: string) {
  const image = new Image();
  image.src = `${PAINT}${name}.webp`;
  await image.decode();
  const canvas = document.createElement("canvas");
  const { width, height } = Object.assign(canvas, { width: image.width, height: image.height });
  const context = canvas.getContext("2d")!;
  context.fillStyle = colour;
  context.fillRect(0, 0, width, height);
  for (const how of ["hard-light", "destination-in"] as const) {
    context.globalCompositeOperation = how;
    context.drawImage(image, 0, 0);
  }
  return canvas;
}

export class Pane {
  readonly group = new THREE.Group();
  private readonly context: CanvasRenderingContext2D;
  private readonly glow = hologram();
  private readonly pane: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly cone: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  /** for when you have to turn, and for when you look at it */
  private readonly arrow = new THREE.Mesh(makeArrow(), this.glow);
  private readonly ring = new THREE.Mesh(makeRing(), this.glow);
  /** the arrow or the ring */
  readonly sign = new THREE.Group();
  private words = "";
  private note = "";
  private far = "";
  private next = { words: "", note: "", far: "" };
  private sinceNote = 0;
  private open = 0;
  private pointing = 0;
  private aimed = 0;
  private time = 0;

  private constructor(
    private readonly swipe: HTMLCanvasElement,
    private readonly key: HTMLCanvasElement,
  ) {
    const canvas = document.createElement("canvas");
    canvas.width = CANVAS.wide;
    canvas.height = CANVAS.high;
    this.context = canvas.getContext("2d")!;
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const light = (fragmentShader: string) =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          map: { value: map },
          color: { value: new THREE.Color(LIGHT) },
          time: { value: 0 },
          open: { value: 0 },
          aimed: { value: 0 },
        },
        vertexShader:
          "varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
        fragmentShader: `uniform sampler2D map; uniform vec3 color; uniform float time, open, aimed; varying vec2 u; ${NOISE}
          void main(){ ${fragmentShader}
            #include <colorspace_fragment>
          }`,
      });
    // it is uncovered from below, with a bright line where it is being drawn
    this.pane = new THREE.Mesh(
      new THREE.PlaneGeometry(CANVAS.wide * PIXEL, CANVAS.high * PIXEL),
      light(`vec4 c=texture2D(map,u); float s=n3(vec3(u.x*7.,u.y*34.-time*1.1,time*.3)), at=mix(.1,1.05,open);
        float line=smoothstep(.07,0.,abs(u.y-at))*(1.-open);
        gl_FragColor=vec4(c.rgb*(.9+.25*s+.35*aimed)+color*(line+.1*aimed), c.a*smoothstep(at+.02,at-.05,u.y)*(.88+.12*s)+line*c.a*.6);`),
    );
    this.pane.position.copy(PLACE);
    this.pane.rotation.set(-0.06, -0.2, 0.01);
    this.cone = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1, RAYS, 1),
      light(`float s=n3(vec3(u.x*9.,u.y*3.-time*1.6,2.));
        gl_FragColor=vec4(color,open*(.4*(1.-u.y)+.07)*(.55+.6*s)*smoothstep(0.,.25,u.x)*smoothstep(1.,.75,u.x));`),
    );
    this.sign.add(this.arrow, this.ring);
    this.glow.uniforms.color!.value.set(LIGHT);
    this.glow.side = THREE.DoubleSide;
    // its shape changes with the words
    this.cone.frustumCulled = false;
    // in front of the window of your spaceship
    this.cone.renderOrder = this.pane.renderOrder = 13;
    this.arrow.renderOrder = this.ring.renderOrder = 14;
    this.group.visible = false;
    this.group.add(this.cone, this.pane, this.sign);
  }
  static async load() {
    const [swipe, key] = await Promise.all([loadPaint("swipe", "#10243c"), loadPaint("key", "#fbeedb")]);
    await document.fonts.load(`900 ${FONT}px "Londrina Solid"`);
    return new Pane(swipe, key);
  }

  /** Where the light comes from: the tool, or the dashboard of your spaceship. */
  standOn(foot: THREE.Object3D, isInCraft: boolean) {
    foot.add(this.group);
    // the nose of the ship is at +z, and there you see it through wider eyes than the tool
    this.group.rotation.y = isInCraft ? Math.PI : 0;
    this.group.scale.setScalar(isInCraft ? IN_CRAFT / foot.getWorldScale(vec()).x : 1);
  }
  /** Shows this from now on, or nothing. The note stands small below it, and how far it is beside the arrow. Both can change all
   * the time. */
  say(words: string, note = "", far = "") {
    this.next = { words, note, far };
  }
  /** `way` is where the arrow points on the screen, when there is something to point at. `isAimed`: you look at it. `isOut`: the
   * tool is. */
  update(dt: number, way: THREE.Vector2 | null, isAimed: boolean, isOut: boolean, isStill: boolean) {
    this.time += dt;
    this.sinceNote += dt;
    const isLeaving = this.words !== this.next.words;
    const passed = isStill ? 1 : dt / (isLeaving ? GOES : COMES);
    this.open = clamp(this.open + (isLeaving ? -passed : passed), 0, 1);
    const isNew = this.note !== this.next.note || this.far !== this.next.far;
    if (isLeaving ? !this.open : isNew && this.sinceNote > SMALL.every) {
      ({ words: this.words, note: this.note, far: this.far } = this.next);
      this.sinceNote = 0;
      this.draw(this.words, this.note, this.far);
    }
    this.aimed += (Number(!!way && isAimed && !isLeaving) - this.aimed) * ease(8, dt);
    this.group.visible = !!this.words;
    this.cone.visible = isOut;
    for (const { material } of [this.pane, this.cone]) {
      material.uniforms.time!.value = this.time;
      material.uniforms.open!.value = this.open;
      material.uniforms.aimed!.value = this.aimed;
    }
    this.pointing += (Number(!!way && !isLeaving) - this.pointing) * ease(9, dt);
    this.sign.visible = this.pointing > 0.02;
    this.sign.scale.setScalar(this.pointing * (0.034 + 0.004 * this.aimed * Math.sin(this.time * 5)));
    this.arrow.scale.setScalar(Math.max(1e-3, 1 - this.aimed));
    this.ring.scale.setScalar(Math.max(1e-3, this.aimed));
    this.glow.uniforms.time!.value = this.time;
    this.glow.uniforms.strength!.value = 1.7;
    if (!way || isAimed) return;
    const turn = Math.atan2(-way.x, way.y) - this.arrow.rotation.z;
    this.arrow.rotation.z += Math.atan2(Math.sin(turn), Math.cos(turn)) * ease(12, dt);
  }

  /** Paints a stroke, and the words on it. */
  private draw(words: string, note: string, far: string) {
    const { context } = this;
    const { wide, high } = CANVAS;
    context.clearRect(0, 0, wide, high);
    if (!words) return;
    context.font = `900 ${FONT}px "Londrina Solid"`;
    context.textBaseline = "middle";
    const lines = this.split(words);
    const small = `900 ${SMALL.font}px "Londrina Solid"`;
    let widest = Math.max(...lines.map((line) => this.measure(line)));
    context.font = small;
    widest = Math.max(widest, context.measureText(note).width);
    context.font = `900 ${FONT}px "Londrina Solid"`;
    const below = note ? SMALL.leading : 0;
    const stroke = { wide: widest + 150, high: lines.length * LEADING + below + 56 };
    context.globalAlpha = 0.85;
    context.drawImage(this.swipe, (wide - stroke.wide) / 2, (high - stroke.high) / 2, stroke.wide, stroke.high);
    context.globalAlpha = 1;
    lines.forEach((line, i) =>
      this.write(line, (wide - this.measure(line)) / 2, (high - below) / 2 + (i - (lines.length - 1) / 2) * LEADING),
    );
    context.font = small;
    if (far) this.write(far, wide / 2 + ARROW.beside, (high - stroke.high) / 2 - ARROW.above);
    if (note) {
      context.globalAlpha = 0.8;
      const y = (high - below + lines.length * LEADING) / 2 + SMALL.font / 2 + 2;
      this.write(note, (wide - context.measureText(note).width) / 2, y);
      context.globalAlpha = 1;
    }
    (this.pane.material.uniforms.map!.value as THREE.Texture).needsUpdate = true;
    this.shape(stroke.wide * PIXEL, stroke.high * PIXEL);
  }
  /** Its parts: words, and keys with room around them. */
  private partsOf(line: string) {
    return line.split(/(\[.+?\])/).map((part) => {
      const key = part.startsWith("[") && part.slice(1, -1);
      const { width } = this.context.measureText(key || part);
      return { text: key || part, isKey: !!key, wide: key ? Math.max(width + 34, 60) : width };
    });
  }
  private measure(line: string) {
    return this.partsOf(line).reduce((sum, { wide }) => sum + wide, 0);
  }
  /** In two where both are about as long, when it is too long for one. */
  private split(words: string) {
    if (this.measure(words) < LONGEST) return [words];
    const parts = words.split(" ");
    const ways = parts.slice(1).map((_, i) => [parts.slice(0, i + 1).join(" "), parts.slice(i + 1).join(" ")]);
    const longest = (lines: string[]) => Math.max(...lines.map((line) => this.measure(line)));
    return ways.sort((a, b) => longest(a) - longest(b))[0]!;
  }
  private write(line: string, x: number, y: number) {
    const { context, key } = this;
    for (const { text, isKey, wide } of this.partsOf(line)) {
      if (isKey) context.drawImage(key, x + 2, y - 33, wide - 4, 62);
      context.fillStyle = isKey ? "#1d1430" : "#dcfffb";
      context.shadowColor = isKey ? "transparent" : "#4fe3da";
      context.shadowBlur = isKey ? 0 : 16;
      context.fillText(text, isKey ? x + (wide - context.measureText(text).width) / 2 : x, y);
      context.shadowBlur = 0;
      x += wide;
    }
  }
  /** The light from the tool to the lower edge, and the arrow above the upper one. */
  private shape(wide: number, high: number) {
    const { position } = this.cone.geometry.attributes;
    for (let i = 0; i <= RAYS; i++) {
      const x = i / RAYS - 0.5;
      const above = vec(x * wide * 0.88, -high * 0.36, 0)
        .applyEuler(this.pane.rotation)
        .add(PLACE);
      position!.setXYZ(i, above.x, above.y, above.z);
      position!.setXYZ(RAYS + 1 + i, x * 0.012, 0, 0);
    }
    position!.needsUpdate = true;
    this.sign.position.copy(PLACE).add(vec(0, high / 2 + ARROW.above * PIXEL, 0));
  }
}

const thicken = (shape: THREE.Shape) =>
  new THREE.ExtrudeGeometry(shape, { depth: 0.22, bevelEnabled: false, curveSegments: 24 }).translate(0, 0, -0.11);
/** Pointing up. */
const makeArrow = () =>
  thicken(
    new THREE.Shape(
      [
        [0, 1],
        [0.8, 0.05],
        [0.3, 0.12],
        [0.22, -0.85],
        [-0.22, -0.85],
        [-0.3, 0.12],
        [-0.8, 0.05],
      ].map(([x, y]) => new THREE.Vector2(x, y)),
    ),
  );
function makeRing() {
  const ring = new THREE.Shape().absarc(0, 0, 0.85, 0, TAU);
  ring.holes.push(new THREE.Path().absarc(0, 0, 0.58, 0, TAU));
  return mergeGeometries([thicken(ring), thicken(new THREE.Shape().absarc(0, 0, 0.24, 0, TAU))]);
}
