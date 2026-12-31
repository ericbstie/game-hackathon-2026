import * as THREE from "three";
import { loadCube } from "../assets";
import { clamp, ease, smoothstep, vec } from "../math";
import { clearness, isHidden } from "../look/fog";
import { Ending, SKYLIGHT } from "./ending";
import { Fog, type Glow } from "./fog";
import { Planet } from "./planet";
import { BODY, type Obstacle } from "./hitbox";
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
export const REACH = 120;

/** how brightly the place to go to next glows through the fog, and one where you have been */
const GLOW = { next: 1, visited: 0.2 };

export class World {
  readonly sphere: DysonSphere;
  /** what goes around the sun */
  readonly orbits = new Set<Orbit>();
  /** what is solid in open space */
  readonly obstacles = new Set<Obstacle>();

  readonly ending = new Ending();
  private readonly tiles: Tiles;
  /** what glows through the fog: every planet, and last the sun */
  private readonly glows: Glow[];
  private tears: Fog["holes"] = [];

  private constructor(
    scene: THREE.Scene,
    readonly planets: Planet[],
    readonly sun: Sun,
    readonly fog: Fog,
  ) {
    for (const planet of planets) scene.add(planet.group);
    this.tiles = new Tiles(scene, CELLS, SPHERE_RADIUS);
    this.sphere = new DysonSphere(this.tiles);
    this.glows = [
      ...planets.map(({ centre, radius, file }) => ({ at: centre, radius, colour: new THREE.Color(file.air) })),
      { at: SUN_AT, radius: SUN_RADIUS, colour: new THREE.Color("#ffb45e") },
    ].map((glow) => ({ ...glow, strength: 0, lead: 0 }));
    this.obstacles.add(this.sphere);
  }

  static async load(scene: THREE.Scene) {
    const [sky, sun, fog, ...planets] = await Promise.all([
      loadCube("sky"),
      Sun.load(scene),
      Fog.load(scene),
      ...PLANETS.map(({ name, centre, rocks }) => Planet.load(name, centre, rocks)),
    ]);
    scene.background = sky;
    return new World(scene, planets, sun, fog);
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

  /** How light it is somewhere, from 1 to 0. */
  dayAt(point: THREE.Vector3) {
    return Math.max(this.sphere.sunAt(point), this.ending.dawn);
  }
  /** Where the light comes from. */
  get lightAt() {
    return this.ending.dawn && this.sphere.isOn ? vec().copy(SKYLIGHT.way).multiplyScalar(1e5) : SUN_AT;
  }
  /** `filters` are the places of those that have run. */
  end(dt: number, filters: THREE.Vector3[], song: number | null) {
    const { ending, fog, sun, sphere, planets } = this;
    ending.update(dt, sphere.isShut, song);
    if (ending.isClear) fog.thick = 0;
    fog.gloom = ending.gloom;
    const from = filters.length ? filters : planets.map(({ centre }) => centre);
    this.tears = from.slice(0, 3).map((at, i) => ({ at, wide: ending.tear(i) }));
    sun.shineFrom(ending.dawn > 0 && sphere.isOn);
  }
  /** Paints the fog; call it before drawing the rest. */
  drawFog(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, time: number, day: number) {
    this.fog.day = day;
    this.fog.sunny = this.sphere.sunAt(camera.position);
    this.fog.holes = [...this.tears, ...this.glimpses(camera.position, time)];
    this.fog.draw(renderer, camera, time, SUN_AT, this.glows);
  }
  /** Small holes that are always there, but you only find them from close by. */
  private glimpses(eye: THREE.Vector3, time: number): Fog["holes"] {
    return this.planets.flatMap(({ thin }) => {
      if (!thin) return [];
      const shown = 1 - smoothstep(thin.distanceTo(eye), 85, 150);
      return [{ at: thin, wide: shown * (0.17 + 0.03 * Math.sin(time * 0.4)), rim: 0.35 * shown }];
    });
  }
  /** How far it is to the nearest thing in space that you can bump into. */
  roomAt(position: THREE.Vector3) {
    let room = position.distanceTo(SUN_AT) - SUN_RADIUS;
    for (const obstacle of this.obstacles) room = Math.min(room, obstacle.distanceTo(position));
    return Math.max(0, room);
  }
  /** Stops you, `wide` metres around your eyes, at whatever is solid in space, on your way here from `before`. */
  block(position: THREE.Vector3, before: THREE.Vector3, velocity: THREE.Vector3, wide?: number) {
    const way = vec().subVectors(position, before);
    const metres = way.length();
    if (this.roomAt(position) > metres + 1.5 + (wide ?? BODY)) return;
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
          const out = obstacle.push(position, last, wide);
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
  /** Shows the way through the fog: `next` is where to go, and `visited` where you have been. */
  guide(next: Planet | "sun" | null, visited: Set<Planet>, eye: THREE.Vector3, dt: number) {
    this.glows.forEach((glow, i) => {
      const planet = this.planets[i];
      const isNext = next === (planet ?? "sun");
      const wanted = isNext ? GLOW.next : planet && visited.has(planet) ? GLOW.visited : 0;
      glow.lead += (Number(isNext) - glow.lead) * ease(1, dt);
      // once you can see the place itself, it needs no glow
      const isNear = clearness(eye, vec().subVectors(eye, glow.at).setLength(glow.radius).add(glow.at), SUN_AT);
      glow.strength += (wanted * (1 - isNear) - glow.strength) * ease(isNear > 0.05 ? 3 : 0.5, dt);
    });
  }
  /** Whether you can see a planet or the sun, or at least its glow in the fog. */
  isInSight(centre: THREE.Vector3, eye: THREE.Vector3) {
    const glow = this.glows.find(({ at }) => at === centre);
    return (glow?.strength ?? 0) > 0.1 || clearness(eye, centre, SUN_AT) > 0.03;
  }
  update(time: number, eye: THREE.Vector3) {
    this.tiles.clearness = clearness(eye, SUN_AT, SUN_AT);
    this.sun.update(time, eye, this.sphere.sunAt(eye));
    for (const planet of this.planets) {
      const near = vec().subVectors(eye, planet.centre).setLength(planet.radius).add(planet.centre);
      planet.group.visible = !isHidden(eye, near, SUN_AT);
      if (planet.group.visible) planet.update(time, eye);
    }
  }
}
