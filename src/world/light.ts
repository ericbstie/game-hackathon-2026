import * as THREE from "three";

export const SUN = new THREE.Vector3(-0.45, 0.62, 0.65).normalize();

export function addSun(scene: THREE.Scene) {
  const sun = new THREE.DirectionalLight("#ffe6c2", 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.12;
  sun.shadow.bias = -0.0005;
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 200 });
  scene.add(sun, sun.target, new THREE.AmbientLight("#9c86c4", 1.7));
  return {
    /** Keeps the shadows around whoever is looking. */
    follow(position: THREE.Vector3) {
      sun.target.position.copy(position);
      sun.position.copy(SUN).multiplyScalar(90).add(position);
    },
  };
}
