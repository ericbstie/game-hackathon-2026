// The glowing rings on everything that a pipe can be joined to.
import * as THREE from "three";
import { ease, vec } from "../math";
import type { Node } from "./network";

const COLOURS = { input: "#7ff3e2", output: "#ffb04a", open: "#ffe9c4" };
const FORWARD = vec(0, 0, 1);
const SHAPE = new THREE.TorusGeometry(1, 0.085, 6, 40);

export class Rings {
  private readonly rings = new Map<
    Node,
    { mesh: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>; glow: number }
  >();
  private time = 0;

  constructor(private readonly scene: THREE.Scene) {}

  /** `glowOf` is how brightly each should glow. */
  update(dt: number, nodes: Set<Node>, eye: THREE.Vector3, glowOf: (node: Node) => number) {
    this.time += dt;
    for (const [node, { mesh }] of this.rings) {
      if (nodes.has(node)) continue;
      mesh.removeFromParent();
      this.rings.delete(node);
    }
    for (const node of nodes) {
      const far = node.at.distanceTo(eye);
      const wanted = far < 130 ? glowOf(node) : 0;
      const flash = node.role ? Math.min(node.pulse, 1) * 0.9 : 0;
      let ring = this.rings.get(node);
      if (!ring) {
        if (!wanted && flash < 0.02) continue;
        ring = { mesh: this.make(node), glow: 0 };
        this.rings.set(node, ring);
      }
      ring.glow += (wanted - ring.glow) * ease(9, dt);
      const strength = ring.glow * (0.62 + 0.3 * Math.sin(this.time * 3.4)) + flash;
      const { mesh } = ring;
      mesh.visible = strength > 0.01;
      mesh.material.opacity = Math.min(1, strength);
      const isHot = wanted > 1;
      const beat = isHot ? 0.05 * Math.sin(this.time * 9) : 0.02 * Math.sin(this.time * 5);
      mesh.scale.setScalar((isHot ? 0.85 : 0.8) * (1 + flash * 0.35 + beat) * Math.max(1, far / 34));
      mesh.position.copy(node.at).addScaledVector(node.out, 0.12 + far * 0.004);
      mesh.quaternion.setFromUnitVectors(FORWARD, node.out);
    }
  }
  private make({ role, hub }: Node) {
    const material = new THREE.MeshBasicMaterial({
      color: role === "in" ? COLOURS.input : hub ? COLOURS.output : COLOURS.open,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(SHAPE, material);
    mesh.renderOrder = 7;
    this.scene.add(mesh);
    return mesh;
  }
}
