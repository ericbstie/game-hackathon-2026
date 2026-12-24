// A soft painted glow on the free places that the chosen structure fits, so they can be found from a distance.
import * as THREE from "three";
import { NOISE } from "../look/paint";
import { ease } from "../math";
import type { Spot } from "../world/planet";

const SHAPE = new THREE.CylinderGeometry(1, 1, 1, 40, 1, true).translate(0, 0.5, 0);

export class Marks {
  private readonly marks = new Map<
    Spot,
    { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; glow: number }
  >();
  private time = 0;

  constructor(private readonly scene: THREE.Scene) {}

  /** `glowOf` is how brightly each should glow, `highOf` how far above its place it starts. */
  update(
    dt: number,
    spots: Spot[],
    eye: THREE.Vector3,
    glowOf: (spot: Spot) => number,
    highOf: (spot: Spot) => number,
  ) {
    this.time += dt;
    for (const spot of spots) {
      const far = spot.position.distanceTo(eye);
      const wanted = far < 130 ? glowOf(spot) : 0;
      let mark = this.marks.get(spot);
      if (!mark) {
        if (!wanted) continue;
        mark = { mesh: this.make(), glow: 0 };
        this.marks.set(spot, mark);
      }
      mark.glow += (wanted - mark.glow) * ease(7, dt);
      const { mesh, glow } = mark;
      mesh.visible = glow > 0.01;
      mesh.position.copy(spot.position).addScaledVector(spot.up, highOf(spot));
      mesh.quaternion.copy(spot.turn);
      mesh.scale.set(spot.scale * 1.12, 2.2 + far * 0.14, spot.scale * 1.12);
      mesh.material.uniforms.time!.value = this.time;
      mesh.material.uniforms.strength!.value = glow * (0.75 + 0.25 * Math.sin(this.time * 2.4));
    }
  }
  private make() {
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { time: { value: 0 }, strength: { value: 0 } },
      vertexShader:
        "varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: `uniform float time,strength; varying vec2 u; ${NOISE}
        void main(){ float s=n3(vec3(u.x*46.,u.y*2.-time*.5,1.)), low=1.-u.y; gl_FragColor=vec4(1.,.95,.82,strength*low*low*(.16+.5*smoothstep(.45,.8,s)));
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(SHAPE, material);
    mesh.renderOrder = 7;
    this.scene.add(mesh);
    return mesh;
  }
}
