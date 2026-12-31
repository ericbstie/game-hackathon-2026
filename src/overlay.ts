// What is in your bag, in the corner of the screen: how much there is of everything, and what a click would change about it.
// What you get flies there, and what you spend flies to where it goes. While a tank is open you can click on it to put it in.
import * as THREE from "three";
import type { Bag, Where } from "./bag";
import { pictureOf, urlOf } from "./pictures";
import { nameOf, type Resource, RESOURCES, SHINE, type Some } from "./resources";
import { play } from "./sound";

/** What a click would take out of the bag, or put in it. */
export interface Change {
  some: Some;
  way: 1 | -1;
}
/** the most pictures that fly at once, how long one takes, and how long after the one before it, in milliseconds */
const MOST = 8;
const FLIGHT = 520;
const GAP = 45;
const SIZE = 40;

export class Overlay {
  onPick = (_: Resource) => {};
  /** what to put in next: it glows when that fits */
  lead: Resource[] = [];
  private readonly element = document.createElement("div");
  private readonly hint = Object.assign(document.createElement("em"), { textContent: "Click to put in" });
  private readonly rows: Record<Resource, HTMLButtonElement>;
  /** how much of everything is still in the air */
  private readonly coming = new Map<Resource, number>();
  /** what you have put in the tank that is open */
  private readonly given = new Set<Resource>();
  private shown = "";

  constructor(
    private readonly parent: HTMLElement,
    private readonly bag: Bag,
    private readonly camera: THREE.Camera,
    private readonly isStill: boolean,
  ) {
    this.element.className = "bag";
    this.rows = Object.fromEntries(
      RESOURCES.map((resource) => {
        const row = Object.assign(document.createElement("button"), { type: "button" });
        row.innerHTML = `<i></i><b></b>${pictureOf(resource)}`;
        row.addEventListener("click", () => this.onPick(resource));
        return [resource, row];
      }),
    ) as Record<Resource, HTMLButtonElement>;
    this.element.append(this.hint, ...Object.values(this.rows));
    parent.append(this.element);
    bag.onChange = (resource, by, where) => this.fly(resource, by, where);
  }

  /** `fits` is how much of something a click on it would put in the tank that is open. */
  update(change: Change | null, fits: ((resource: Resource) => number) | null) {
    const { counts } = this.bag;
    if (fits && !change) {
      const pointed = RESOURCES.find((resource) => this.rows[resource].matches(":hover, :focus-visible"));
      if (pointed) change = { some: { [pointed]: fits(pointed) }, way: -1 };
    } else if (!fits) this.given.clear();
    const state = JSON.stringify([counts, [...this.coming], change, fits && RESOURCES.map(fits), this.lead]);
    if (state === this.shown) return;
    this.shown = state;
    this.hint.hidden = !RESOURCES.some((resource) => fits?.(resource));
    for (const resource of RESOURCES) {
      const row = this.rows[resource];
      const by = change?.some[resource] ?? 0;
      const isShort = change?.way === -1 && by > counts[resource];
      // what you put in keeps its place, so that nothing moves under the mouse
      row.hidden = !counts[resource] && !by && !this.given.has(resource);
      row.disabled = !fits;
      row.ariaDisabled = String(!fits?.(resource));
      row.ariaLabel = `${nameOf(resource)}, ${counts[resource]}`;
      row.classList.toggle("short", isShort);
      row.classList.toggle("wanted", this.lead.includes(resource) && !!fits?.(resource));
      row.querySelector("b")!.textContent = String(Math.max(0, counts[resource] - (this.coming.get(resource) ?? 0)));
      const note = row.querySelector("i")!;
      note.textContent = by ? (change!.way > 0 ? "+" : "−") + by : "";
      note.classList.toggle("gain", change?.way === 1);
    }
  }

  private fly(resource: Resource, by: number, where: Where) {
    const isComing = by > 0;
    if (!isComing) this.given.add(resource);
    const count = Math.min(Math.abs(by), MOST);
    const there = this.pointOf(where);
    if (this.isStill) return;
    if (!there) return this.bump(resource);
    this.rows[resource].hidden = false;
    if (isComing) this.addComing(resource, by);
    for (let i = 0; i < count; i++) {
      const share = Math.floor((by * (i + 1)) / count) - Math.floor((by * i) / count);
      const picture = Object.assign(document.createElement("img"), { className: "stuff flying", src: urlOf(resource) });
      picture.style.setProperty("--stuff", SHINE[resource]);
      this.parent.append(picture);
      const row = this.rows[resource].querySelector("img")!.getBoundingClientRect();
      const here = { x: row.x + row.width / 2, y: row.y + row.height / 2 };
      const [from, to] = isComing ? [there, here] : [here, there];
      // each its own way, and all of them a little upwards
      const side = (((i * 5) % MOST) / MOST - 0.5) * 130;
      const bend = { x: (from.x + to.x) / 2 + side, y: Math.min(from.y, to.y) - 40 - Math.abs(side) * 0.4 };
      const step = ({ x, y }: { x: number; y: number }, scale: number) =>
        `translate(${x - SIZE / 2}px, ${y - SIZE / 2}px) scale(${scale})`;
      const flight = picture.animate(
        [
          { transform: step(from, isComing ? 0.4 : 1), easing: "cubic-bezier(.3,.6,.6,1)" },
          { transform: step(bend, 1.15), easing: "cubic-bezier(.5,0,.9,.6)" },
          { transform: step(to, isComing ? 1 : 0.4) },
        ],
        { duration: FLIGHT, delay: i * GAP, fill: "backwards" },
      );
      flight.onfinish = () => {
        picture.remove();
        if (!isComing) return;
        this.addComing(resource, -share);
        this.bump(resource);
        play("tick");
      };
    }
    if (!isComing) this.bump(resource);
  }
  private addComing(resource: Resource, by: number) {
    this.coming.set(resource, (this.coming.get(resource) ?? 0) + by);
  }
  private bump(resource: Resource) {
    this.rows[resource].querySelector("b")!.animate([{ scale: 1 }, { scale: 1.3, offset: 0.3 }, { scale: 1 }], 260);
  }
  /** Where something is on the screen, if it is there at all. */
  private pointOf(where: Where) {
    if (!where) return null;
    if (where instanceof DOMRect) return { x: where.x + where.width / 2, y: where.y + where.height / 2 };
    const { x, y, z } = where.clone().project(this.camera);
    if (z > 1) return null;
    return {
      x: THREE.MathUtils.clamp((x + 1) / 2, 0, 1) * innerWidth,
      y: THREE.MathUtils.clamp((1 - y) / 2, 0, 1) * innerHeight,
    };
  }
}
