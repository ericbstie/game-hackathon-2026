import * as THREE from "three";
import { loadCube } from "../assets";
import { clamp, vec } from "../math";
import { Planet } from "./planet";
import type { Obstacle } from "./hitbox";
import { Orbit, ORBIT } from "./orbit";
import { CELLS, DysonSphere, SPHERE_RADIUS } from "./sphere";
import { Sun, SUN_AT, SUN_RADIUS } from "./sun";
import { Tiles } from "./tiles";

/** The first is where you start. */
const PLANETS = [
  { name: "prism", centre: vec(), rocks: { isSlate: true } },
  { name: "cinder", centre: vec(185, 345, -165), rocks: { hasWhale: true } },
  { name: "tempest", centre: vec(-711, 939, -933), rocks: { hasStorm: true } },
];
/** You can put something in orbit from this far off, in metres. */
const REACH = 120;

export class World {
  readonly sphere: DysonSphere;
  /** what goes around the sun */
  readonly orbits = new Set<Orbit>();
  /** what is solid in open space */
  readonly obstacles = new Set<Obstacle>();

  private constructor(
    scene: THREE.Scene,
    readonly planets: Planet[],
    readonly sun: Sun,
  ) {
    for (const planet of planets) scene.add(planet.group);
    this.sphere = new DysonSphere(new Tiles(scene, CELLS, SPHERE_RADIUS));
    this.obstacles.add(this.sphere);
  }

  static async load(scene: THREE.Scene) {
    const [sky, sun, ...planets] = await Promise.all([
      loadCube("sky"),
      Sun.load(scene),
      ...PLANETS.map(({ name, centre, rocks }) => Planet.load(name, centre, rocks)),
    ]);
    scene.background = sky;
    return new World(scene, planets, sun);
  }

  /** What ships fly around. */
  get inTheWay() {
    return [
      new THREE.Sphere(SUN_AT, SPHERE_RADIUS + 32),
      ...this.planets.flatMap(({ centre, radius, file, clouds }) => [
        new THREE.Sphere(centre, radius + file.heightMax + 42),
        ...clouds,
      ]),
    ];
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
  /** The ground straight below a point; null in open space. */
  under(position: THREE.Vector3) {
    const planet = this.nearest(position);
    if (position.distanceTo(planet.centre) > planet.radius + 60) return null;
    const up = planet.upAt(position);
    const below = position.distanceTo(planet.centre) + 0.5;
    return { point: planet.surface(up, 0, below), up, normal: planet.normalAt(up, below) };
  }
  /** The orbit that a ray points at, about `near` metres off or further; null when that is too far away. */
  orbitAt(ray: THREE.Ray, near: number) {
    const from = vec().subVectors(ray.origin, SUN_AT);
    const along = from.dot(ray.direction);
    const inside = along * along - from.lengthSq() + ORBIT.far ** 2;
    const depth = Math.sqrt(Math.max(0, inside));
    // where the ray crosses it, or else comes closest
    const far = -along - depth > 0 ? -along - depth : -along + depth;
    const orbit = new Orbit(ray.at(clamp(far, near, REACH), vec()).sub(SUN_AT));
    return orbit.position.distanceTo(ray.origin) < REACH ? orbit : null;
  }

  /** How far it is to the nearest thing in space that you can bump into. */
  roomAt(position: THREE.Vector3) {
    let room = position.distanceTo(SUN_AT) - SUN_RADIUS;
    for (const obstacle of this.obstacles) room = Math.min(room, obstacle.distanceTo(position));
    return Math.max(0, room);
  }
  /** Stops you at whatever is solid in space, on your way here from `before`. */
  block(position: THREE.Vector3, before: THREE.Vector3, velocity: THREE.Vector3) {
    const way = vec().subVectors(position, before);
    const metres = way.length();
    if (this.roomAt(position) > metres + 2) return;
    // in small steps, so that you can't fly through something thin
    const steps = Math.ceil(metres / 0.3) || 1;
    way.divideScalar(steps);
    const last = before.clone();
    position.copy(before);
    for (let i = 0; i < steps; i++) {
      last.copy(position);
      position.add(way);
      for (const obstacle of this.obstacles) {
        // more than once, because out of one wall can be into the next
        for (let k = 0; k < 4; k++) {
          const out = obstacle.push(position, last);
          if (!out) break;
          for (const v of [way, velocity]) v.addScaledVector(out, Math.max(0, -v.dot(out)));
        }
      }
    }
  }

  /** Moves everything that is on its way around the sun. */
  move(dt: number) {
    for (const orbit of this.orbits) orbit.move(dt);
  }
  update(time: number, eye: THREE.Vector3) {
    this.sun.update(time, eye, this.sphere.sunAt(eye));
    for (const planet of this.planets) planet.update(time, eye);
  }
}
