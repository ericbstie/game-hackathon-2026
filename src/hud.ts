// The small words on screen: what to try next, and the name of a planet or the sun when you look at it from far away.
import type * as THREE from "three";
import type { Game } from "./game";
import { vec } from "./math";
import { Filter } from "./machines/filter";
import { Mixer } from "./machines/mixer";
import { SolarStation } from "./machines/solar";
import { Station } from "./machines/station";
import type { Planet } from "./world/planet";
import { SPHERE_RADIUS } from "./world/sphere";
import { SUN_AT, SUN_RADIUS } from "./world/sun";

/** One at a time, until each is done. */
const TIPS: [words: string, isDone: (game: Game) => boolean][] = [
  ["<kbd>1</kbd> takes out the builder tool, then click to choose", ({ builder }) => !!builder.pick],
  ["Find the glowing spot it fits on", ({ buildings }) => buildings.all.length > 0],
  ["Now put down a universe filter", (game) => filters(game).length > 0],
  ["<kbd>2</kbd> Lay a pipe from the machine to the filter", ({ buildings }) => buildings.pipes.network.runs.size > 0],
  ["Keep going until the pipe reaches the filter", (game) => filters(game).some(({ machine }) => machine!.eaten)],
  ["<kbd>Space</kbd> hold to lift off", ({ player }) => player.did.fly],
  [
    "<kbd>W</kbd> flies where you look, <kbd>Shift</kbd> goes faster, let go to land",
    ({ player }) => player.did.travel && player.air > 4,
  ],
  ["Put down a mixing chamber and pipe ore and magma into it", ({ did }) => did.mix],
  [
    "Press <kbd>E</kbd> at the mixing chamber and let only obsidian out",
    ({ buildings }) => buildings.all.some(({ machine }) => machine instanceof Mixer && machine.sieves.out.size),
  ],
  ["Pipe the obsidian into a storage tank and press <kbd>E</kbd> to look inside", ({ did }) => did.look],
  [
    "Put down a space station and pipe something into its dock",
    ({ buildings }) => buildings.all.some(({ machine }) => machine instanceof Station && machine.eaten),
  ],
  [
    "Fly to the sun with a solar station and put it in orbit",
    ({ buildings }) => buildings.all.some(({ machine }) => machine instanceof SolarStation),
  ],
];
const filters = ({ buildings }: Game) => buildings.all.filter(({ machine }) => machine instanceof Filter);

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
    if (next === this.step) return;
    this.step = next;
    this.tip.hidden = !TIPS[next];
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
  return sights.filter((sight) => isAimed(sight) && !isHidden(sight)).sort((a, b) => farTo(a) - farTo(b))[0];
}
function isBehind(point: THREE.Vector3, { centre, radius }: Planet, eye: THREE.Vector3) {
  const to = vec().subVectors(centre, eye);
  const ahead = to.dot(vec().subVectors(point, eye).normalize());
  return ahead > 0 && to.lengthSq() - ahead * ahead < (radius * 0.98) ** 2;
}
