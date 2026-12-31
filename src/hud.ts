// The small words on screen: the name of a planet or the sun when you look at it from far away, where your spaceship is, and
// what you need to fly it.
import type * as THREE from "three";
import type { Game } from "./game";
import type { Building } from "./building/building";
import { flatten, vec } from "./math";
import { Readout } from "./ships/readout";
import type { Spaceship } from "./ships/spaceship";
import { ORBIT } from "./world/orbit";
import type { Planet } from "./world/planet";
import { SPHERE_RADIUS } from "./world/sphere";
import { SUN_AT, SUN_RADIUS } from "./world/sun";

/** how far off your spaceship is before you see where, in metres */
const LOST = 45;
/** how far from the edge of the screen that stays, in pixels: at the bottom it stands above the tools */
const EDGE = { side: 64, bottom: 170 };
/** for how long it says what the keys do in the air, in seconds */
const LEARNT = 90;
/** the ring is this much wider than what it is around, and at least this wide on the screen, in pixels. When it would reach
 * further than this part of its height, it goes. */
const RING = { wider: 1.3, least: 46, most: 0.42 };
const paint = (keys: Record<string, string>) =>
  Object.entries(keys)
    .map(([some, word]) => `<dt>${some.replace(/\w+/g, "<kbd>$&</kbd>")}</dt><dd>${word}</dd>`)
    .join("");
/** What the keys do in the air, and on the ground. */
const KEYS = {
  air: paint({ "W S": "Forward, back", "A D": "Sideways", Space: "Up", C: "Down", Shift: "Faster" }),
  ground: paint({ Space: "Lift off", E: "Get out" }),
  sun: paint({ B: "Build menu" }),
};

export class Hud {
  private readonly label = document.querySelector<HTMLElement>("#planet")!;
  private readonly marker = document.querySelector<HTMLElement>("#craft")!;
  private readonly keys = document.querySelector<HTMLElement>("#flight")!;
  private dials: { speed: Readout; height: Readout } | undefined;
  /** for how long you have flown */
  private flown = 0;
  /** where you fly to: what you looked at last */
  private goal: string | undefined;
  private shown = "";

  update(dt: number, game: Game) {
    const { craft, inventory, builder } = game;
    const isFlying = !!craft?.isIn;
    const isFree = !builder.isBusy && !inventory.isOpen;
    const seen = isFree && !(builder.note && !isFlying) ? this.find(game, isFlying) : undefined;
    this.label.classList.toggle("on", !!seen);
    if (seen) this.showLabel(seen, game, isFlying);
    const far = craft && !isFlying ? craft.position.distanceTo(game.camera.position) : 0;
    this.marker.classList.toggle("on", isFree && far > LOST);
    if (far > LOST) this.showMarker(craft!.position, far, game);
    document.body.classList.toggle("in-craft", isFlying);
    // with the tool out, the mouse says what to do
    document.body.classList.toggle("at-the-wheel", isFlying && !builder.tool);
    if (isFlying) this.showFlight(dt, game, craft!);
  }
  /** What you look at. In your spaceship that stays, until you look at something else. */
  private find(game: Game, isFlying: boolean) {
    const sights = sightsOf(game);
    const aimed = sights.find((sight) => isAimed(sight, game));
    if (!isFlying || aimed) this.goal = aimed?.name;
    const ahead = ({ centre }: Sight) => vec().copy(centre).project(game.camera).z < 1;
    return aimed ?? sights.find((sight) => sight.name === this.goal && ahead(sight));
  }
  private showLabel({ centre, radius, name, note }: Sight, { camera, player, craft }: Game, isFlying: boolean) {
    const far = centre.distanceTo(camera.position);
    const beside = vec().crossVectors(player.look, player.head).normalize().multiplyScalar(radius);
    const middle = onScreen(centre, camera);
    const half = Math.max(onScreen(beside.add(centre), camera).x - middle.x, 0);
    const ring = Math.max(half * RING.wider, RING.least);
    this.label.style.setProperty("--ring", `${ring * 2}px`);
    this.label.style.translate = `${middle.x}px ${middle.y}px`;
    // beside it, or in your spaceship where the ring is open, and always on the screen
    this.label.classList.toggle("goal", isFlying && ring < innerHeight * RING.most);
    // and it stays clear of the words above the dashboard
    if (isFlying && craft?.projector) {
      const light = onScreen(craft.projector.getWorldPosition(vec()), camera);
      this.label.style.setProperty("--words", `${light.x - middle.x + ring}px ${light.y - middle.y + ring}px`);
    }
    const [x, y] = isFlying ? [ring * 0.5, Math.max(-ring - 14, 40 - middle.y)] : [half * 1.1 + 10, 0];
    this.label.style.setProperty("--beside", `${x}px`);
    this.label.style.setProperty("--over", `${y - 22}px`);
    const [, title, small] = this.label.children as unknown as HTMLElement[];
    title!.textContent = name;
    small!.textContent = note ?? `${Math.round((far - radius) / 10) * 10} m`;
  }
  /** On the horizon in the way to it, or at the edge of the screen on the side to turn to. */
  private showMarker(position: THREE.Vector3, far: number, { camera, player }: Game) {
    const along = flatten(vec().subVectors(position, camera.position), player.up).add(camera.position);
    const { x, y } = onScreen(along, camera);
    const to = along.applyMatrix4(camera.matrixWorldInverse);
    const half = { x: innerWidth / 2, y: innerHeight / 2 };
    const way = to.z < 0 ? { x: x - half.x, y: y - half.y } : { x: to.x, y: -to.y };
    const high = half.y - (way.y > 0 ? EDGE.bottom : EDGE.side);
    const fits = Math.min((half.x - EDGE.side) / Math.abs(way.x), high / Math.abs(way.y));
    const isOut = to.z >= 0 || fits < 1;
    const size = isOut ? fits : 1;
    this.marker.style.translate = `${half.x + way.x * size}px ${half.y + way.y * size}px`;
    this.marker.style.setProperty("--turn", `${isOut ? Math.atan2(way.y, way.x) : Math.PI / 2}rad`);
    this.marker.lastElementChild!.textContent = `Spaceship ${Math.round(far / 10) * 10} m`;
  }
  private showFlight(dt: number, { story, camera, buildings }: Game, { model, speed, high, isLanded }: Spaceship) {
    const dial = (name: string, unit: string) => new Readout(model.getObjectByName(name)!.parent!, unit);
    this.dials ??= { speed: dial("speed", "m/s"), height: dial("height", "m") };
    this.dials.speed.show(dt, speed);
    this.dials.height.show(dt, high);
    if (!isLanded) this.flown += dt;
    // the solar station is all that you build from your seat
    const isAtSun = camera.position.distanceTo(SUN_AT) < ORBIT.far * 2 && !buildings.all.some(isSolar);
    const air = (this.flown < LEARNT ? KEYS.air : "") + (isAtSun && story.offers.has("solar") ? KEYS.sun : "");
    const keys = isLanded ? KEYS.ground : air;
    if (keys !== this.shown) this.keys.innerHTML = this.shown = keys;
  }
}

const isSolar = ({ structure }: Building) => structure.id === "solar";
/** In pixels. */
function onScreen(point: THREE.Vector3, camera: THREE.PerspectiveCamera) {
  const { x, y } = vec().copy(point).project(camera);
  return { x: ((x + 1) / 2) * innerWidth, y: ((1 - y) / 2) * innerHeight };
}

/** Something large and far away with a name. */
interface Sight {
  centre: THREE.Vector3;
  radius: number;
  name: string;
  /** what to say about it, when that is not how far it is */
  note?: string;
}
/** Those that you could look at, the nearest first: far enough, and with neither fog nor the planet you are on before it. */
function sightsOf({ world, camera, player }: Game): Sight[] {
  const sights: Sight[] = world.planets
    .filter((planet) => planet !== player.near || player.high > 90)
    .map(({ centre, radius, file }) => ({ centre, radius, name: file.label }));
  for (const { position } of world.orbits) sights.push({ centre: position, radius: 14, name: "Solar station" });
  const { share } = world.sphere;
  sights.push(
    share
      ? { centre: SUN_AT, radius: SPHERE_RADIUS, name: "Dyson sphere", note: `${Math.floor(share * 100)}%` }
      : { centre: SUN_AT, radius: SUN_RADIUS, name: "Sun" },
  );
  const farTo = ({ centre }: Sight) => centre.distanceTo(camera.position);
  const isHidden = ({ centre }: Sight) =>
    centre !== player.near.centre && isBehind(centre, player.near, camera.position);
  return sights
    .filter(
      (sight) => farTo(sight) - sight.radius > 90 && !isHidden(sight) && world.isInSight(sight.centre, camera.position),
    )
    .sort((a, b) => farTo(a) - farTo(b));
}
function isAimed({ centre, radius }: Sight, { camera, player }: Game) {
  const to = vec().subVectors(centre, camera.position);
  return to.angleTo(player.look) - Math.asin(radius / to.length()) < 0.05;
}
function isBehind(point: THREE.Vector3, { centre, radius }: Planet, eye: THREE.Vector3) {
  const to = vec().subVectors(centre, eye);
  const ahead = to.dot(vec().subVectors(point, eye).normalize());
  return ahead > 0 && to.lengthSq() - ahead * ahead < (radius * 0.98) ** 2;
}
