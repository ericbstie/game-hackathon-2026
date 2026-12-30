// The dial on the back of the tool, with how much you have on it. The ring around it is what is left after paying.
import * as THREE from "three";
import { CSS, type Resource } from "../resources";

const SIZE = 256;

export interface Reading {
  resource: Resource;
  count: number;
  /** what a click would do to it */
  by: number;
}

export class Gauge {
  readonly mesh;
  private readonly context;
  private readonly texture;
  private shown = "";

  constructor() {
    const canvas = Object.assign(document.createElement("canvas"), { width: SIZE, height: SIZE });
    this.context = canvas.getContext("2d")!;
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    const material = new THREE.MeshBasicMaterial({ map: this.texture, transparent: true });
    this.mesh = new THREE.Mesh(new THREE.CircleGeometry(0.172, 40), material);
    this.mesh.position.set(0, 0.365, -0.2);
    this.mesh.rotation.y = Math.PI;
    this.mesh.visible = false;
  }

  show(reading: Reading | null) {
    this.mesh.visible = !!reading;
    const state = JSON.stringify(reading);
    if (!reading || state === this.shown) return;
    this.shown = state;
    const { resource, count, by } = reading;
    const { context } = this;
    const half = SIZE / 2;
    const isShort = count + by < 0;
    context.clearRect(0, 0, SIZE, SIZE);
    const disc = (r: number, colour: string) => {
      context.fillStyle = colour;
      context.beginPath();
      context.arc(half, half, r, 0, 7);
      context.fill();
    };
    disc(half - 2, "#1d1430");
    disc(half - 8, "#c39a5a");
    disc(half - 20, "#120b20");
    const ring = (from: number, to: number, colour: string) => {
      context.strokeStyle = colour;
      context.lineWidth = 16;
      context.beginPath();
      context.arc(half, half, half - 32, (from - 0.25) * Math.PI * 2, (to - 0.25) * Math.PI * 2);
      context.stroke();
    };
    const whole = Math.max(count, -by, count + by, 1);
    ring(0, Math.min(count, count + Math.min(by, 0)) / whole, CSS[resource]);
    if (by < 0) ring(Math.max(0, count + by) / whole, isShort ? 1 : count / whole, isShort ? "#ff5a4a" : "#fbeedb");
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillStyle = isShort ? "#ff8b7c" : "#fbeedb";
    context.font = `900 ${count > 999 ? 74 : count > 99 ? 96 : 116}px "Londrina Solid"`;
    context.fillText(String(count), half, by ? half - 18 : half + 6);
    if (by) {
      context.font = '900 60px "Londrina Solid"';
      if (by > 0) context.fillStyle = "#8ff5e8";
      context.fillText(`${by > 0 ? "+" : "\u2212"}${Math.abs(by)}`, half, half + 56);
    }
    this.texture.needsUpdate = true;
  }
}
