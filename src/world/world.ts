import type * as THREE from "three";
import { loadCube } from "../assets";
import { vec } from "../math";
import { addSun } from "./light";
import { Planet } from "./planet";

const PLANETS = { cinder: vec(0, 0, 0) };

export class World {
  private constructor(
    readonly planets: Planet[],
    private readonly sun: ReturnType<typeof addSun>,
  ) {}

  static async load(scene: THREE.Scene) {
    const [sky, ...planets] = await Promise.all([
      loadCube("sky"),
      ...Object.entries(PLANETS).map(([name, centre]) => Planet.load(name, centre)),
    ]);
    scene.background = sky;
    for (const planet of planets) scene.add(planet.group);
    return new World(planets, addSun(scene));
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
    this.sun.follow(eye);
    for (const planet of this.planets) planet.update(time, eye);
  }
}
