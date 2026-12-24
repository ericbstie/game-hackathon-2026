import * as THREE from "three";

const SHARPEST = 1.75;
const COARSEST = 0.7;
/** a frame that takes longer than this is slow, in seconds */
const SLOW = 0.024;

/** Draws to the canvas, with fewer pixels when the machine can't keep up. */
export class Screen {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(70, 1, 0.1, 5000);
  private sharpness = Math.min(devicePixelRatio, SHARPEST);
  private seen = 0;
  private slow = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    addEventListener("resize", () => this.resize());
    this.resize();
  }
  private resize() {
    this.renderer.setPixelRatio(this.sharpness);
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }
  /** Call every frame with the seconds since the last. */
  pace(seconds: number) {
    this.seen += seconds;
    if (seconds > SLOW) this.slow += seconds;
    if (this.seen < 2.5) return;
    const isTooSlow = this.slow / this.seen > 0.5;
    this.seen = this.slow = 0;
    if (!isTooSlow || this.sharpness <= COARSEST) return;
    this.sharpness = Math.max(COARSEST, this.sharpness * 0.82);
    this.resize();
  }
}
