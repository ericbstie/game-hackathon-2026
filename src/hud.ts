// The small words on screen: what to try next, and the name of a planet you look at from far away.
import type * as THREE from "three";
import type { Game } from "./game";
import { vec } from "./math";
import { Filter } from "./machines/filter";
import { Station } from "./machines/station";
import type { Planet } from "./world/planet";

/** One at a time, until each is done. */
const TIPS: [words: string, isDone: (game: Game) => boolean][] = [
  ["<kbd>B</kbd> opens the build circle", ({ builder }) => !!builder.pick],
  ["Find the glowing spot it fits on", ({ buildings }) => buildings.all.length > 0],
  ["<kbd>B</kbd> Now put down a universe filter", (game) => filters(game).length > 0],
  ["<kbd>3</kbd> Lay a pipe from the machine to the filter", ({ buildings }) => buildings.pipes.network.runs.size > 0],
  ["Keep going until the pipe reaches the filter", (game) => filters(game).some(({ machine }) => machine!.eaten)],
  ["<kbd>Space</kbd> hold to lift off", ({ player }) => player.did.fly],
  [
    "<kbd>W</kbd> flies where you look, <kbd>Shift</kbd> goes faster, let go to land",
    ({ player }) => player.did.travel && player.air > 4,
  ],
  ["<kbd>B</kbd> Put down a mixing chamber and pipe two resources into it", ({ did }) => did.mix],
  ["Pipe the mix into a storage tank and press <kbd>E</kbd> to look inside", ({ did }) => did.look],
  [
    "<kbd>B</kbd> Put down a space station and pipe something into its dock",
    ({ buildings }) => buildings.all.some(({ machine }) => machine instanceof Station && machine.eaten),
  ],
];
const filters = ({ buildings }: Game) => buildings.all.filter(({ machine }) => machine instanceof Filter);

export class Hud {
  private readonly tip = document.querySelector<HTMLElement>("#tip")!;
  private readonly planet = document.querySelector<HTMLElement>("#planet")!;
  private step = -1;

  update(game: Game) {
    this.showTip(game);
    const planet = game.builder.tool || game.builder.note || game.inventory.isOpen ? null : lookedAt(game);
    this.planet.classList.toggle("on", !!planet);
    if (planet) this.showPlanet(planet, game);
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
  private showPlanet({ centre, radius, file }: Planet, { camera, player }: Game) {
    const beside = vec()
      .crossVectors(player.look, player.head)
      .normalize()
      .multiplyScalar(radius * 1.1);
    const { x, y } = beside.add(centre).project(camera);
    this.planet.style.translate = `${((x + 1) / 2) * innerWidth + 10}px ${((1 - y) / 2) * innerHeight - 22}px`;
    const [name, far] = this.planet.children as unknown as [HTMLElement, HTMLElement];
    name.textContent = file.label;
    far.textContent = `${Math.round((centre.distanceTo(camera.position) - radius) / 10) * 10} m`;
  }
}

/** The nearest planet that you look at from far away, if no other is in front of it. */
function lookedAt({ world, camera, player }: Game) {
  const farTo = (planet: Planet) => planet.centre.distanceTo(camera.position);
  const isAimed = (planet: Planet) => {
    const to = vec().subVectors(planet.centre, camera.position);
    const far = to.length();
    return far - planet.radius > 90 && to.angleTo(player.look) - Math.asin(planet.radius / far) < 0.05;
  };
  const planet = world.planets.filter(isAimed).sort((a, b) => farTo(a) - farTo(b))[0];
  if (!planet || planet === player.near || !isBehind(planet.centre, player.near, camera.position)) return planet;
  return undefined;
}
function isBehind(point: THREE.Vector3, { centre, radius }: Planet, eye: THREE.Vector3) {
  const to = vec().subVectors(centre, eye);
  const ahead = to.dot(vec().subVectors(point, eye).normalize());
  return ahead > 0 && to.lengthSq() - ahead * ahead < (radius * 0.98) ** 2;
}
