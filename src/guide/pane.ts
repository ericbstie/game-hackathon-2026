// Words made of light, that the builder tool projects into the air above it, with an arrow to what they are about.
import * as THREE from "three";
import { hologram } from "../look/hologram";
import { NOISE } from "../look/paint";
import { clamp, ease, vec } from "../math";

/** what everything that the guide lights up is made of */
export const LIGHT = "#7ff3ec";
/** the size of the picture in pixels, and how much of it a line of text is */
const CANVAS = { wide: 1024, high: 320 };
const FONT = 62;
const LEADING = 74;
/** a line that is longer than this goes in two, in pixels */
const LONGEST = 560;
/** how large a pixel of it is in the scene of the tool */
const PIXEL = 0.00052;
/** seconds in which it comes and goes */
const COMES = 0.4;
const GOES = 0.18;
/** where it hangs, from where the light starts */
const PLACE = vec(0.02, 0.2, 0.02);

/** into how many the light from the tool is divided */
const RAYS = 12;
/** You look at the arrow a little from above, or it would be hard to see when it points straight ahead. */
const TILT = new THREE.Quaternion().setFromAxisAngle(vec(1, 0, 0), 1);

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
  private readonly pane: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly cone: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly arrow: THREE.Mesh;
  private readonly glow = hologram();
  private words = "";
  private next = "";
  private open = 0;
  private pointing = 0;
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
        },
        vertexShader:
          "varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
        fragmentShader: `uniform sampler2D map; uniform vec3 color; uniform float time, open; varying vec2 u; ${NOISE}
          void main(){ ${fragmentShader}
            #include <colorspace_fragment>
          }`,
      });
    // it is uncovered from below, with a bright line where it is being drawn
    this.pane = new THREE.Mesh(
      new THREE.PlaneGeometry(CANVAS.wide * PIXEL, CANVAS.high * PIXEL),
      light(`vec4 c=texture2D(map,u); float s=n3(vec3(u.x*7.,u.y*34.-time*1.1,time*.3)), at=mix(.1,.95,open);
        float line=smoothstep(.07,0.,abs(u.y-at))*(1.-open);
        gl_FragColor=vec4(c.rgb*(.9+.25*s)+color*line, c.a*smoothstep(at+.02,at-.05,u.y)*(.88+.12*s)+line*c.a*.6);`),
    );
    this.pane.position.copy(PLACE);
    this.pane.rotation.set(-0.06, -0.2, 0.01);
    this.cone = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1, RAYS, 1),
      light(`float s=n3(vec3(u.x*9.,u.y*3.-time*1.6,2.));
        gl_FragColor=vec4(color,open*(.4*(1.-u.y)+.07)*(.55+.6*s)*smoothstep(0.,.25,u.x)*smoothstep(1.,.75,u.x));`),
    );
    this.arrow = new THREE.Mesh(makeArrow(), this.glow);
    this.arrow.position.copy(PLACE);
    this.glow.uniforms.color!.value.set(LIGHT);
    this.glow.side = THREE.DoubleSide;
    // its shape changes with the words
    this.cone.frustumCulled = false;
    this.pane.renderOrder = 2;
    this.arrow.renderOrder = 3;
    this.group.add(this.cone, this.pane, this.arrow);
  }
  static async load() {
    const [swipe, key] = await Promise.all([loadPaint("swipe", "#10243c"), loadPaint("key", "#fbeedb")]);
    await document.fonts.load(`900 ${FONT}px "Londrina Solid"`);
    return new Pane(swipe, key);
  }

  /** Shows this from now on, or nothing. */
  say(words: string) {
    this.next = words;
  }
  /** `way` is where the thing is that it is about, as seen by the eye, when you can't see that by yourself. `isOut`: whether
   * the tool is. */
  update(dt: number, way: THREE.Vector3 | null, isOut: boolean, isStill: boolean) {
    this.time += dt;
    const isLeaving = this.words !== this.next;
    const passed = isStill ? 1 : dt / (isLeaving ? GOES : COMES);
    this.open = clamp(this.open + (isLeaving ? -passed : passed), 0, 1);
    if (isLeaving && !this.open) this.draw((this.words = this.next));
    this.group.visible = !!this.words;
    this.cone.visible = isOut;
    for (const { material } of [this.pane, this.cone]) {
      material.uniforms.time!.value = this.time;
      material.uniforms.open!.value = this.open;
    }
    this.pointing += (Number(!!way && !isLeaving) - this.pointing) * ease(9, dt);
    this.arrow.visible = this.pointing > 0.02;
    this.arrow.scale.setScalar(this.pointing * 0.05);
    this.glow.uniforms.time!.value = this.time;
    this.glow.uniforms.strength!.value = 1.7;
    if (!way) return;
    // its flat side stays towards you
    const back = way.clone().normalize().applyQuaternion(TILT).negate();
    const flat = vec(0, 0, 1).addScaledVector(back, -back.z);
    if (flat.lengthSq() < 1e-4) flat.set(0, 1, 0);
    flat.normalize();
    const turn = new THREE.Matrix4().makeBasis(vec().crossVectors(flat, back), flat, back);
    this.arrow.quaternion.slerp(new THREE.Quaternion().setFromRotationMatrix(turn), ease(12, dt));
  }

  /** Paints a stroke, and the words on it. */
  private draw(words: string) {
    const { context } = this;
    const { wide, high } = CANVAS;
    context.clearRect(0, 0, wide, high);
    if (!words) return;
    context.font = `900 ${FONT}px "Londrina Solid"`;
    context.textBaseline = "middle";
    const lines = this.split(words);
    const widest = Math.max(...lines.map((line) => this.measure(line)));
    const stroke = { wide: widest + 150, high: lines.length * LEADING + 56 };
    context.globalAlpha = 0.85;
    context.drawImage(this.swipe, (wide - stroke.wide) / 2, (high - stroke.high) / 2, stroke.wide, stroke.high);
    context.globalAlpha = 1;
    lines.forEach((line, i) =>
      this.write(line, (wide - this.measure(line)) / 2, high / 2 + (i - (lines.length - 1) / 2) * LEADING),
    );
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
    this.arrow.position.copy(PLACE).add(vec(0, high / 2 + 0.035, 0));
  }
}

/** Flat, thick, and pointing away from you. */
function makeArrow() {
  const shape = new THREE.Shape(
    [
      [0, 1],
      [0.75, 0],
      [0.27, 0.08],
      [0.2, -0.8],
      [-0.2, -0.8],
      [-0.27, 0.08],
      [-0.75, 0],
    ].map(([x, y]) => new THREE.Vector2(x, y)),
  );
  return new THREE.ExtrudeGeometry(shape, { depth: 0.4, bevelEnabled: false })
    .translate(0, 0, -0.2)
    .rotateX(-Math.PI / 2);
}
