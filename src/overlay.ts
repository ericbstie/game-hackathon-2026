// What is in your bag, in the corner of the screen: how much there is of everything, and what a click would change about it.
// What you get flies there, and what you spend flies to where it goes.
import * as THREE from "three";
import type { Bag, Where } from "./bag";
import type { Hand } from "./building/hand";
import { pictureOf, urlOf } from "./pictures";
import type { Look } from "./prototype";
import { CSS, nameOf, type Resource, RESOURCES, type Some } from "./resources";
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
/** how long something that changed stays in view, and over how long the pace is measured, in seconds */
const AWAKE = 2.6;
const PACE = 15;

export class Overlay {
  readonly element = document.createElement("ul");
  look: Look = "corner";
  hand: Hand | undefined;
  /** someone wants to see everything */
  isAsked = false;
  private time = 0;
  private readonly changedAt = new Map<Resource, number>();
  private arrivals: { resource: Resource; at: number }[] = [];
  private readonly rows: Record<Resource, HTMLLIElement>;
  /** how much of everything is still in the air */
  private readonly coming = new Map<Resource, number>();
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
        const row = document.createElement("li");
        row.innerHTML = `<i></i><span>${nameOf(resource)}</span><b></b>${pictureOf(resource)}`;
        return [resource, row];
      }),
    ) as Record<Resource, HTMLLIElement>;
    this.element.append(...Object.values(this.rows));
    parent.append(this.element);
    bag.onChange = (resource, by, where) => this.fly(resource, by, where);
  }

  update(change: Change | null, dt: number) {
    const { counts } = this.bag;
    this.time += dt;
    this.arrivals = this.arrivals.filter(({ at }) => this.time - at < PACE);
    const paces = RESOURCES.map(
      (resource) => this.arrivals.filter((arrival) => arrival.resource === resource).length * (60 / PACE),
    );
    const awake = RESOURCES.filter(
      (resource) => change?.some[resource] || this.time - (this.changedAt.get(resource) ?? -99) < AWAKE,
    );
    const state = JSON.stringify([counts, [...this.coming], change, paces, awake, this.look, this.isAsked]);
    if (state === this.shown) return;
    this.shown = state;
    this.element.dataset.look = this.look;
    this.element.classList.toggle("asked", this.isAsked);
    this.hand?.gauge.show(this.look === "tool" || this.look === "both" ? this.reading(change) : null);
    for (const resource of RESOURCES) {
      const row = this.rows[resource];
      row.classList.toggle("awake", awake.includes(resource));
      const pace = paces[RESOURCES.indexOf(resource)];
      row.querySelector("span")!.dataset.pace = pace ? `${pace} a minute` : "";
      const by = change?.some[resource] ?? 0;
      const isShort = change?.way === -1 && by > counts[resource];
      row.hidden = !counts[resource] && !by;
      row.classList.toggle("short", isShort);
      row.querySelector("b")!.textContent = String(Math.max(0, counts[resource] - (this.coming.get(resource) ?? 0)));
      const note = row.querySelector("i")!;
      note.textContent = by ? (change!.way > 0 ? "+" : "−") + by : "";
      note.classList.toggle("gain", change?.way === 1);
    }
  }

  /** What the gauge on the tool shows: what the price is in, or what there is most of. */
  private reading(change: Change | null) {
    const { counts } = this.bag;
    const resource =
      RESOURCES.find((r) => change?.some[r]) ?? RESOURCES.reduce((a, b) => (counts[b] > counts[a] ? b : a), "dense");
    const by = (change?.some[resource] ?? 0) * (change?.way ?? 1);
    return { resource, count: counts[resource] - (this.coming.get(resource) ?? 0), by };
  }

  private fly(resource: Resource, by: number, where: Where) {
    this.changedAt.set(resource, this.time);
    if (!where) this.arrivals.push({ resource, at: this.time });
    const count = Math.min(Math.abs(by), MOST);
    const there = this.pointOf(where);
    if (this.isStill) return;
    if (!there) return this.bump(resource);
    this.rows[resource].hidden = false;
    const isComing = by > 0;
    if (isComing) this.addComing(resource, by);
    for (let i = 0; i < count; i++) {
      const share = Math.floor((by * (i + 1)) / count) - Math.floor((by * i) / count);
      const picture = Object.assign(document.createElement("img"), { className: "stuff flying", src: urlOf(resource) });
      picture.style.setProperty("--stuff", CSS[resource]);
      this.parent.append(picture);
      const row = this.rows[resource].querySelector("img")!.getBoundingClientRect();
      const here =
        this.look === "tool" && !this.isAsked
          ? this.hand!.gaugeAt()
          : { x: row.x + row.width / 2, y: row.y + row.height / 2 };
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
