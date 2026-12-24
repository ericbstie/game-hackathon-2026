import * as THREE from "three";
import { brushDab } from "./look/paint";
import { ease, flatten, smoothstep, TAU, vec } from "./math";

/** A stock of dust puffs. */
export class Dust {
  private readonly puffs;
  private next = 0;

  constructor(scene: THREE.Scene, count = 90) {
    const map = brushDab(["#fff3e2", "#e6d2d2", "#c7b2c4", "#fbe6cf"], 0.34);
    this.puffs = Array.from({ length: count }, () => {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
      sprite.visible = false;
      sprite.renderOrder = 5;
      scene.add(sprite);
      return { sprite, velocity: vec(), age: 1, life: 1, size: 1 };
    });
  }
  puff(
    at: THREE.Vector3,
    velocity: THREE.Vector3,
    size: number,
    life: number,
    colour: THREE.ColorRepresentation = "#ffffff",
  ) {
    const puff = this.puffs[this.next++ % this.puffs.length]!;
    puff.sprite.material.color.set(colour);
    puff.sprite.material.rotation = Math.random() * TAU;
    puff.sprite.position.copy(at);
    puff.sprite.visible = true;
    puff.velocity.copy(velocity);
    Object.assign(puff, { age: 0, life, size });
  }
  /** Around your feet when you land. */
  ring(at: THREE.Vector3, up: THREE.Vector3, strength: number) {
    const side = flatten(vec(up.y, up.z, up.x), up).normalize();
    for (let i = 0; i < 12; i++) {
      const velocity = side
        .clone()
        .applyAxisAngle(up, (i / 12) * TAU + Math.random() * 0.4)
        .multiplyScalar(2.4 + 4 * strength)
        .addScaledVector(up, 0.5);
      this.puff(at.clone().addScaledVector(velocity, 0.16), velocity, 0.5 + 0.8 * strength, 0.7 + 0.4 * strength);
    }
  }
  update(dt: number) {
    for (const puff of this.puffs) {
      const { sprite, velocity } = puff;
      if (!sprite.visible) continue;
      puff.age += dt / puff.life;
      sprite.visible = puff.age < 1;
      sprite.position.addScaledVector(velocity, dt);
      velocity.multiplyScalar(1 - ease(3, dt));
      sprite.scale.setScalar(puff.size * (0.5 + puff.age * 1.2));
      sprite.material.opacity = (1 - puff.age) * 0.7 * Math.min(1, puff.age * 8);
    }
  }
}

/** Brush strokes of stardust that stream past, so you can see how fast you fly. They wrap around you, so there are always some. */
export class Stardust {
  private readonly mesh;

  constructor(scene: THREE.Scene, count = 520, box = 70) {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
    geometry.setAttribute(
      "seed",
      new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, Math.random), 4),
    );
    geometry.setIndex([0, 1, 2, 2, 1, 3]);
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { eye: { value: vec() }, velocity: { value: vec() }, box: { value: box }, show: { value: 0 } },
      vertexShader: `attribute vec4 seed; uniform vec3 eye, velocity; uniform float box, show; varying vec2 u; varying vec3 c; varying float a;
        void main(){ vec3 p=mod(seed.xyz*box-eye,box)-box*.5; float d=length(p);
          vec3 tail=velocity*(.012+.022*seed.w); if(length(tail)<.12) tail=vec3(0.,.12,0.);
          vec4 A=viewMatrix*vec4(p+eye,1.), B=viewMatrix*vec4(p+eye+tail,1.);
          vec2 way=normalize(B.xy/max(-B.z,.1)-A.xy/max(-A.z,.1)+1e-5); vec4 v=mix(A,B,position.y);
          v.xy+=vec2(-way.y,way.x)*position.x*(.014+.03*seed.w)*(1.+d*.07); gl_Position=projectionMatrix*v; if(max(A.z,B.z)>-.4) gl_Position=vec4(2.,2.,2.,1.);
          u=position.xy; c=seed.w<.4?vec3(1.,.93,.8):seed.w<.7?vec3(.62,.93,.95):vec3(1.,.72,.72);
          a=show*(1.-smoothstep(box*.32,box*.5,d))*smoothstep(1.,5.,d); }`,
      fragmentShader: `varying vec2 u; varying vec3 c; varying float a;
        void main(){ gl_FragColor=vec4(c*c,a*.8*(1.-u.x*u.x)*(.62+.38*sin(u.x*11.+c.x*40.+u.y*5.))*smoothstep(0.,.25,u.y)*smoothstep(1.,.5,u.y));
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
    scene.add(this.mesh);
  }
  update(eye: THREE.Vector3, velocity: THREE.Vector3, high: number, isStill: boolean) {
    const show = smoothstep(high, 14, 60) * (0.35 + 0.65 * smoothstep(velocity.length(), 10, 60)) * (isStill ? 0.4 : 1);
    const { uniforms } = this.mesh.material;
    uniforms.eye!.value.copy(eye);
    uniforms.velocity!.value.copy(velocity);
    uniforms.show!.value = show;
    this.mesh.visible = show > 0.01;
  }
}
