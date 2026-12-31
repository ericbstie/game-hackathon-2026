// The numbers on the dials of your spaceship, in ink on their faces.
import * as THREE from "three";

const INK = "#1d1430";
const EDGE = "#d9bd92";
const CANVAS = { wide: 256, high: 144 };
/** how wide it is on the dial, and where, from its middle, in units of the ship */
const WIDE = 0.074;
const PLACE = [0, -0.0295, -0.0025] as const;
/** seconds between two numbers, so that you can read them */
const EVERY = 0.12;

export class Readout {
  private readonly context: CanvasRenderingContext2D;
  private readonly map: THREE.CanvasTexture;
  private shown = "";
  private since = 0;

  /** `dial` is the middle of it, with +z out of it and +y up. */
  constructor(
    dial: THREE.Object3D,
    private readonly unit: string,
  ) {
    const canvas = Object.assign(document.createElement("canvas"), { width: CANVAS.wide, height: CANVAS.high });
    this.context = canvas.getContext("2d")!;
    this.map = new THREE.CanvasTexture(canvas);
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.map.anisotropy = 8;
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(WIDE, (WIDE * CANVAS.high) / CANVAS.wide),
      new THREE.MeshBasicMaterial({ map: this.map, transparent: true, depthWrite: false }),
    );
    face.position.set(...PLACE);
    dial.add(face);
  }
  show(dt: number, value: number) {
    this.since += dt;
    const words = `${Math.round(value)}`;
    if (words === this.shown || this.since < EVERY) return;
    this.shown = words;
    this.since = 0;
    const { context, map } = this;
    const { wide, high } = CANVAS;
    context.clearRect(0, 0, wide, high);
    // an edge as light as the face of the dial, for where that is in the shade
    Object.assign(context, {
      fillStyle: INK,
      strokeStyle: EDGE,
      lineWidth: 16,
      lineJoin: "round",
    });
    // the unit stands beside it: below it, the edge of the screen cuts it off
    const parts = [
      [words, 92],
      [` ${this.unit}`, 46],
    ] as const;
    const font = (size: number) => `900 ${size}px "Londrina Solid"`;
    const widths = parts.map(([text, size]) => {
      context.font = font(size);
      return context.measureText(text).width;
    });
    let x = (wide - widths[0] - widths[1]) / 2;
    parts.forEach(([text, size], i) => {
      context.font = font(size);
      context.strokeText(text, x, 84);
      context.fillText(text, x, 84);
      x += widths[i];
    });
    map.needsUpdate = true;
  }
}
