// The tool in your hand. It has a scene of its own, drawn over the world, so it never sinks into a wall.
import * as THREE from "three";
import { addStudioLight, brushDab, loadModel, NOISE } from "../look/paint";
import { clamp, ease, vec } from "../math";

/** where the bead on its rod is, as in art/models/builder.py */
const BEAD = vec(0.11, 1.175, -0.272);
const HELD = vec(0, -0.3, 0.27);

export class Hand {
  /** the bead on top of the tool. It stays where it is when the tool is away. */
  readonly tip = new THREE.Group();
  /** goes to 1 when the tool does something */
  kick = 0;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(50, 1, 0.05, 20);
  private readonly rig = new THREE.Group();
  private readonly held = new THREE.Group();
  private readonly muzzle = new THREE.Object3D();
  private readonly beam = makeBeam();
  private readonly spark;
  private readonly sway = new THREE.Vector2();
  private raised = 0;
  private stride = 0;
  private time = 0;

  private constructor(...models: THREE.Object3D[]) {
    addStudioLight(this.scene);
    const { held } = this;
    for (const model of models) model.position.copy(HELD);
    held.add(...models, this.muzzle);
    held.rotation.set(0.04, Math.PI + 0.16, 0);
    held.scale.setScalar(0.32);
    this.muzzle.position.set(0, 0.34, 0.93);
    const dab = brushDab(["#baffff", "#5fe0e0"], 0.4);
    this.spark = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: dab, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    this.spark.scale.setScalar(0.42);
    this.spark.position.set(0, 0.34, 0.9);
    held.add(this.spark);
    this.tip.position.copy(BEAD).add(HELD).multiply(held.scale).applyEuler(held.rotation);
    this.rig.add(held, this.tip);
    this.scene.add(this.rig, this.beam);
  }
  static async load() {
    const [tool, glove] = await Promise.all([loadModel("builder"), loadModel("hand")]);
    return new Hand(tool.model, glove.model);
  }

  /** Where on the screen something is that it holds, from -1 to 1. */
  onScreen(object: THREE.Object3D) {
    return object.getWorldPosition(vec()).project(this.camera);
  }
  /** Takes out another tool. */
  raise() {
    this.raised = 0;
  }

  update(
    dt: number,
    {
      isOut,
      isAiming,
      isChoosing,
      moved,
      turned,
    }: { isOut: boolean; isAiming: boolean; isChoosing: boolean; moved: number; turned: THREE.Vector2 },
  ) {
    this.time += dt;
    this.raised = Math.min(this.raised + dt / 0.28, 1);
    this.kick *= Math.exp(-dt * 9);
    this.stride += moved * 2.1;
    this.sway.x += (clamp(-turned.x * 0.0012, -0.07, 0.07) - this.sway.x) * ease(10, dt);
    this.sway.y += (clamp(turned.y * 0.0012, -0.05, 0.05) - this.sway.y) * ease(10, dt);
    const { aspect } = this.camera;
    const isUpright = aspect < 1;
    const down = (1 - this.raised) ** 3;
    this.held.visible = isOut;
    this.rig.scale.setScalar(isUpright ? 0.72 : 1);
    this.rig.position.set(
      Math.min(0.44, 0.26 * aspect) + this.sway.x + Math.sin(this.stride) * 0.012,
      (isUpright ? -0.36 : -0.31) -
        down * 0.5 +
        this.sway.y +
        Math.abs(Math.cos(this.stride)) * 0.012 +
        Math.sin(this.time * 1.6) * 0.004,
      -0.98 + this.kick * 0.14,
    );
    this.rig.rotation.set(this.kick * 0.22 - down * 0.6, this.sway.x * 1.2, isChoosing ? 0.18 : 0);
    this.spark.material.opacity = isAiming ? 0.95 : 0.35 + 0.1 * Math.sin(this.time * 3);
    this.beam.visible = isOut && isAiming && !isChoosing;
    if (!this.beam.visible) return;
    this.scene.updateMatrixWorld();
    const from = this.muzzle.getWorldPosition(vec());
    const to = vec(0, 0, -5);
    this.beam.position.copy(from);
    this.beam.lookAt(to);
    this.beam.scale.set(1, 1, from.distanceTo(to));
    this.beam.material.uniforms.time!.value = this.time;
  }

  /** Draw it after the world, over the top of it. */
  render(renderer: THREE.WebGLRenderer) {
    const { x, y } = renderer.getSize(new THREE.Vector2());
    this.camera.aspect = x / y;
    this.camera.updateProjectionMatrix();
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
    renderer.autoClear = true;
  }
}

function makeBeam() {
  const geometry = new THREE.CylinderGeometry(0.05, 0.006, 1, 10, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { time: { value: 0 }, color: { value: new THREE.Color("#7ff3ec") } },
    vertexShader:
      "varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
    fragmentShader: `uniform float time; uniform vec3 color; varying vec2 u; ${NOISE}
      void main(){ gl_FragColor=vec4(color,.8*(1.-u.y)*(.22+.55*smoothstep(.45,.8,n3(vec3(u.x*9.,u.y*14.-time*9.,0.))))); }`,
  });
  return new THREE.Mesh(geometry, material);
}
