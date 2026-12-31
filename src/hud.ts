// The small words on screen: what to try next, and the name of a planet or the sun when you look at it from far away.
import type * as THREE from "three";
import type { Structure } from "./building/structures";
import type { Game } from "./game";
import { vec } from "./math";
import { Filter } from "./machines/filter";
import { Mixer } from "./machines/mixer";
import { SolarStation } from "./machines/solar";
import { Station } from "./machines/station";
import { Store } from "./machines/store";
import type { Planet } from "./world/planet";
import { SPHERE_RADIUS } from "./world/sphere";
import { SUN_AT, SUN_RADIUS } from "./world/sun";

const machines = <T>({ buildings }: Game, kind: new (...rest: never[]) => T) =>
  buildings.all.flatMap(({ machine }) => (machine instanceof kind ? [machine] : []));
const drills = ({ buildings }: Game) => buildings.all.filter(({ structure }) => structure.gives).length;

/** One at a time, until each is done. One about a building waits until that is in the build menu. */
const TIPS: [words: string, isDone: (game: Game) => boolean, about?: Structure["id"]][] = [
  ["<kbd>B</kbd> opens the build menu, then click to choose", ({ builder }) => !!builder.pick],
  ["Put an ore drill on a glowing deposit", (game) => drills(game) > 0],
  ["Put down a mixing chamber", (game) => machines(game, Mixer).length > 0],
  [
    "<kbd>2</kbd> Lay a pipe from the drill to the mixing chamber",
    (game) => machines(game, Mixer).some(({ eaten }) => eaten),
  ],
  [
    "Two ore make one dense ore. Pipe it into a storage chest",
    (game) => machines(game, Store).some(({ eaten }) => eaten),
  ],
  [
    "<kbd>E</kbd> opens the chest. Take the dense ore out, and put a drill on another deposit",
    (game) => drills(game) > 1,
  ],
  ["<kbd>Space</kbd> hold to lift off", ({ player }) => player.did.fly],
  [
    "<kbd>W</kbd> flies where you look, <kbd>Shift</kbd> goes faster, let go to land",
    ({ player }) => player.did.travel && player.air > 4,
  ],
  [
    "Save up for a magma extractor. It goes on a volcano",
    ({ buildings }) => buildings.all.some(({ structure }) => structure.id === "extractor"),
  ],
  ["Ore and magma make obsidian. Pipe it into a storage chest", ({ bag }) => bag.counts.obsidian > 0],
  [
    "Put down a space station and pipe something into its dock",
    (game) => machines(game, Station).some(({ eaten }) => eaten),
    "station",
  ],
  [
    "Put down a universe filter and pipe energy cubes into it",
    (game) => machines(game, Filter).some(({ eaten }) => eaten),
    "filter",
  ],
  ["Fly to the sun with a solar station and put it in orbit", (game) => machines(game, SolarStation).length > 0],
];

export class Hud {
  private readonly tip = document.querySelector<HTMLElement>("#tip")!;
  private readonly label = document.querySelector<HTMLElement>("#planet")!;
  private step = -1;

  update(game: Game) {
    this.showTip(game);
    const seen = game.builder.isBusy || game.builder.note || game.inventory.isOpen ? undefined : lookedAt(game);
    this.label.classList.toggle("on", !!seen);
    if (seen) this.showLabel(seen, game);
  }
  private showTip(game: Game) {
    const step = this.step < 0 ? 0 : this.step;
    let next = step;
    while (TIPS[next]?.[1](game)) next++;
    const about = TIPS[next]?.[2];
    this.tip.hidden = !TIPS[next] || (!!about && !game.story.offers.has(about));
    if (next === this.step) return;
    this.step = next;
    this.tip.innerHTML = TIPS[next]?.[0] ?? "";
  }
  private showLabel({ centre, radius, name, note }: Sight, { camera, player }: Game) {
    const beside = vec()
      .crossVectors(player.look, player.head)
      .normalize()
      .multiplyScalar(radius * 1.1);
    const { x, y } = beside.add(centre).project(camera);
    this.label.style.translate = `${((x + 1) / 2) * innerWidth + 10}px ${((1 - y) / 2) * innerHeight - 22}px`;
    const [title, small] = this.label.children as unknown as [HTMLElement, HTMLElement];
    title.textContent = name;
    small.textContent = note ?? `${Math.round((centre.distanceTo(camera.position) - radius) / 10) * 10} m`;
  }
}

/** Something large and far away with a name. */
interface Sight {
  centre: THREE.Vector3;
  radius: number;
  name: string;
  /** what to say about it, when that is not how far it is */
  note?: string;
}
/** The nearest of those that you look at, if the planet you are on isn't in front of it. */
function lookedAt({ world, camera, player }: Game): Sight | undefined {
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
  const isAimed = (sight: Sight) => {
    const far = farTo(sight);
    const to = vec().subVectors(sight.centre, camera.position);
    return far - sight.radius > 90 && to.angleTo(player.look) - Math.asin(sight.radius / far) < 0.05;
  };
  const isHidden = ({ centre }: Sight) =>
    centre !== player.near.centre && isBehind(centre, player.near, camera.position);
  const isInFog = ({ centre }: Sight) => !world.isInSight(centre, camera.position);
  return sights
    .filter((sight) => isAimed(sight) && !isHidden(sight) && !isInFog(sight))
    .sort((a, b) => farTo(a) - farTo(b))[0];
}
function isBehind(point: THREE.Vector3, { centre, radius }: Planet, eye: THREE.Vector3) {
  const to = vec().subVectors(centre, eye);
  const ahead = to.dot(vec().subVectors(point, eye).normalize());
  return ahead > 0 && to.lengthSq() - ahead * ahead < (radius * 0.98) ** 2;
}
