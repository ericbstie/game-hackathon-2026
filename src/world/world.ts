import type * as THREE from "three";
import { loadCube } from "../assets";
import { vec } from "../math";
import { Planet } from "./planet";
import { DysonSphere } from "./sphere";
import { Sun, SUN_AT } from "./sun";

/** Flint lies beside the sun, and a little behind it as you see it from Cinder. art/planets/flint.py depends on where. */
const PLANETS = { cinder: vec(), flint: vec(-0.9514, -0.2774, 0.1342).multiplyScalar(285).add(SUN_AT) };

export class World {
  readonly sphere: DysonSphere;

  private constructor(
    scene: THREE.Scene,
    readonly planets: Planet[],
    readonly sun: Sun,
  ) {
    for (const planet of planets) scene.add(planet.group);
    this.sphere = new DysonSphere(scene);
  }

  static async load(scene: THREE.Scene) {
    const [sky, sun, ...planets] = await Promise.all([
      loadCube("sky"),
      Sun.load(scene),
      ...Object.entries(PLANETS).map(([name, centre]) => Planet.load(name, centre)),
    ]);
    scene.background = sky;
    return new World(scene, planets, sun);
  }

  nearest(position: THREE.Vector3) {
    const far = (planet: Planet) => position.distanceTo(planet.centre) - planet.radius;
    return this.planets.reduce((a, b) => (far(a) < far(b) ? a : b));
  }
  /** Where an aim ray meets the ground. */
  aimAt(ray: THREE.Ray) {
    const planet = this.nearest(ray.origin);
    return ray.origin.distanceTo(planet.centre) > planet.radius + 90 ? null : planet.raycast(ray);
  }
  /** The ground straight below (or above) a point; null in open space. */
  under(position: THREE.Vector3) {
    const planet = this.nearest(position);
    if (position.distanceTo(planet.centre) > planet.radius + 40) return null;
    const up = planet.upAt(position);
    const point = planet.surface(up);
    return { point, up, normal: planet.ground.normalAt(point.clone().sub(planet.centre)) };
  }
  update(time: number, eye: THREE.Vector3) {
    this.sun.update(time, eye);
    for (const planet of this.planets) planet.update(time, eye);
  }
}
