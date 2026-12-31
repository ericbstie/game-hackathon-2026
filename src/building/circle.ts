// The build circle: groups of structures in the segments of a ring around the middle of the screen. Taking a group opens a
// second circle with what is in it.
import type { Bag } from "../bag";
import { clamp, TAU } from "../math";
import { priceOf, urlOf } from "../pictures";
import { entriesOf, SHINE, shortOf, type Some, sum } from "../resources";
import { play } from "../sound";
import type { Story } from "../story";
import type { Structure } from "./structures";

type Id = Structure["id"];
/** Where to find each of them. Both circles go round in this order. */
const GROUP: Record<Id, string> = {
  drill: "Mining",
  extractor: "Mining",
  fastdrill: "Mining",
  electricdrill: "Mining",
  turbine: "Mining",
  harvester: "Mining",
  mixer: "Mixing",
  store: "Transport",
  spaceship: "Transport",
  station: "Transport",
  filter: "Universe",
  solar: "Universe",
};
/** What one segment stands for: a structure, or a group with more than one of them. */
interface Part {
  name: string;
  inside: Structure[];
}

/** where art/ui.py puts what it paints */
const PAINT = "assets/ui/";
const OUTER = 182;
const INNER = 82;
/** The picture is a little above a point so `far` out, and the price below it. */
const LAYOUT = { far: 132, size: 79, up: 14, down: 30, scale: 1 };
/** A price of two resources goes in two lines at the sides, and beside each other at the top and the bottom. */
const LINES = { far: 132, size: 68, up: 23, down: 33, scale: 0.85 };
/** With many segments only the inner side of the picture has room for two lines. */
const TIGHT = { from: 5, far: 156, size: 60, inside: 109, scale: 0.8 };
/** Of a group, the first picture stands in front and the next ones look out from behind it. */
const CROWDS: Record<number, { x: number; y: number; size: number }[]> = {
  2: [
    { x: -15, y: 0, size: 68 },
    { x: 24, y: -6, size: 50 },
  ],
  3: [
    { x: 0, y: 2, size: 68 },
    { x: 31, y: -6, size: 46 },
    { x: -31, y: -6, size: 46 },
  ],
};
/** how wide the picture of a resource and a digit are, and how tall a line is */
const PRICE = { coin: 25, digit: 10.5, line: 25 };
/** how wide a letter of a group's name is, and how far the name stays inside the circle */
const NAME = { letter: 10, inside: 174 };
/** how far the mouse moves before it points at a segment, in pixels, and the furthest it can go */
const START = 28;
const EDGE = 90;
/** where it points when another circle opens, so that every other segment is close */
const AIM = 40;
/** what it says about the spaceship once you have one */
const COMES = "Brings it to you";
/** how a circle comes up: out of the segment, or from around it */
const ENTRANCES = {
  open: { transform: "scale(0.7)", opacity: 0 },
  deeper: { transform: "scale(0.55)", opacity: 0 },
  back: { transform: "scale(1.3)", opacity: 0 },
};

export class Circle {
  private readonly element = document.createElement("div");
  private readonly svg: SVGElement;
  /** what is on it now, and the segment for each */
  private parts: Part[] = [];
  private segments: SVGGElement[] = [];
  /** the group that is open, and the way to its segment, where its own first one lies too */
  private group: string | undefined;
  private turn = 0;
  /** what is drawn now */
  private drawn = "";
  private readonly over: HTMLElement;
  private readonly name: HTMLElement;
  private readonly price: HTMLElement;
  private readonly note: HTMLElement;
  /** what is in the group that is pointed at */
  private readonly list: HTMLElement;
  /** which segment is pointed at, or -1 while the mouse has not moved yet */
  private hovered = -1;
  /** how much was in the bag when it was last drawn */
  private had = 0;
  /** what the guide wants you to take */
  private wanted: Id | undefined;
  private x = 0;
  private y = 0;

  constructor(
    parent: HTMLElement,
    private readonly all: Structure[],
    private readonly pictures: Record<Structure["id"], string>,
    /** Why a structure can't be built now. */
    private readonly refusal: (structure: Structure) => string | undefined,
    private readonly costOf: (structure: Structure) => Some,
    private readonly bag: Bag,
    private readonly story: Story,
  ) {
    this.element.className = "circle";
    this.element.hidden = true;
    this.element.innerHTML = `<svg viewBox="-200 -200 400 400"></svg><div><i></i><b></b><p></p><span></span></div><ul></ul>`;
    parent.append(this.element);
    this.over = this.element.querySelector("i")!;
    this.name = this.element.querySelector("b")!;
    this.price = this.element.querySelector("p")!;
    this.note = this.element.querySelector("span")!;
    this.list = this.element.querySelector("ul")!;
    this.svg = this.element.querySelector("svg")!;
    this.draw();
  }
  /** The groups, or what is in the open one. */
  private find(): Part[] {
    const offered = this.all.filter(({ id }) => this.story.offers.has(id));
    const order = Object.keys(GROUP);
    offered.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    const alone = (structure: Structure) => ({ name: structure.name, inside: [structure] });
    if (this.group) return offered.filter(({ id }) => GROUP[id] === this.group).map(alone);
    const groups = Map.groupBy(offered, ({ id }) => GROUP[id]);
    return [...groups].map(([name, inside]) => (inside.length > 1 ? { name, inside } : alone(inside[0]!)));
  }
  /** The ones a group shows on its segment: the first, and what is new before the rest. */
  private crowdOf([first, ...rest]: Structure[]) {
    const isSeen = ({ id }: Structure) => Number(!this.story.fresh.has(id));
    return [first!, ...rest.sort((a, b) => isSeen(a) - isSeen(b))].slice(0, 3);
  }
  /** Returns whether there is something else on it now. */
  private draw() {
    const parts = this.find();
    const shown = parts.map(({ inside }) => [
      inside.length,
      ...this.crowdOf(inside).map((one) => [one.id, this.costOf(one)]),
    ]);
    const key = JSON.stringify(shown);
    if (key === this.drawn) return false;
    this.drawn = key;
    this.parts = parts;
    this.segments = parts.map((part, i) => {
      const segment = document.createElementNS("http://www.w3.org/2000/svg", "g");
      segment.innerHTML = this.drawSegment(i, part);
      return segment;
    });
    const spokes = parts.map(
      (_, i) =>
        `<image href="${PAINT}spoke.webp" x="-9" y="-186.500" width="18" height="109" clip-path="inset(0 1px)" transform="rotate(${(this.wayTo(i + 0.5) / TAU) * 360})"/>`,
    );
    const glow = `<radialGradient id="glow" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="${OUTER}"><stop offset="0.5"/><stop offset="1"/></radialGradient>`;
    this.svg.innerHTML = `${glow}<image href="${PAINT}wheel.webp" x="-200" y="-200" width="400" height="400"/><g></g>${spokes.join("")}`;
    this.svg.querySelector("g")!.append(...this.segments);
    return true;
  }
  /** The angle of a segment, clockwise from the top. */
  private wayTo(i: number) {
    return this.turn + (i / this.parts.length) * TAU;
  }
  private drawSegment(i: number, { name, inside }: Part) {
    const on = (far: number, way = this.wayTo(i), down = 0) =>
      [Math.sin(way) * far, down - Math.cos(way) * far] as const;
    const at = (far: number, side: number) =>
      on(far, this.wayTo(i + side))
        .map((n) => n.toFixed(1))
        .join();
    const part = `<path d="M${at(OUTER, -0.5)} A${OUTER} ${OUTER} 0 0 1 ${at(OUTER, 0.5)} L${at(INNER, 0.5)} A${INNER} ${INNER} 0 0 0 ${at(INNER, -0.5)} Z"/>`;
    const ground = `<clipPath id="part${i}">${part}</clipPath><g class="glow" fill="url(#glow)">${part}</g>
      <image class="lit" href="${PAINT}wheel-on.webp" x="-200" y="-200" width="400" height="400" clip-path="url(#part${i})"/>`;
    const picture = ({ id }: Structure, [x, y]: readonly [number, number], size: number) =>
      `<image class="thing" href="${this.pictures[id]}" x="${x - size / 2}" y="${y - size / 2}" width="${size}" height="${size}"/>`;
    if (inside.length > 1) {
      const [x, y] = on(LAYOUT.far, undefined, -LAYOUT.up);
      const low = y + LAYOUT.up + LAYOUT.down + 7;
      const most = Math.max(0, Math.sqrt(NAME.inside ** 2 - low ** 2) - (NAME.letter * name.length) / 2);
      const off = clamp(x, -most, most) - x;
      const crowd = this.crowdOf(inside).map((structure, n, { length }) => {
        const place = CROWDS[length]![n]!;
        return picture(structure, [x + off / 2 + place.x, y + place.y], place.size);
      });
      return `${ground}${crowd.reverse().join("")}<text class="name" x="${x + off}" y="${low}">${name}</text>`;
    }
    const structure = inside[0]!;
    const entries = entriesOf(this.costOf(structure));
    const wide = PRICE.coin + PRICE.digit * Math.max(...entries.map(([, count]) => String(count).length));
    const isBeside = Math.abs(Math.cos(this.wayTo(i))) > 0.7 && this.parts.length < TIGHT.from;
    const prices = entries.map(([resource, count], n) => {
      const off = n - (entries.length - 1) / 2;
      const [x, y] = isBeside ? [off * (wide + 8), 0] : [0, off * PRICE.line];
      return `<g transform="translate(${x - wide / 2} ${y})"><circle cx="11" r="11" fill="${SHINE[resource]}"/><image class="coin" href="${urlOf(resource)}" x="-1" y="-12" width="24" height="24"/><text x="25" y="7">${count}</text></g>`;
    });
    const price = ([x, y]: readonly [number, number], scale: number) =>
      `<g transform="translate(${x} ${y}) scale(${scale})">${prices.join("")}</g>`;
    const isLong = entries.length > 1 && !isBeside;
    if (isLong && this.parts.length >= TIGHT.from)
      return ground + picture(structure, on(TIGHT.far), TIGHT.size) + price(on(TIGHT.inside), TIGHT.scale);
    const { far, size, up, down, scale } = isLong ? LINES : LAYOUT;
    return ground + picture(structure, on(far, undefined, -up), size) + price(on(far, undefined, down), scale);
  }

  get isOpen() {
    return !this.element.hidden;
  }
  /** whether a group is open */
  get isInside() {
    return !!this.group;
  }
  private get pointed(): Part | undefined {
    return this.parts[this.hovered];
  }
  /** The structure that is pointed at. A group is none yet. */
  get chosen() {
    return this.pointed?.inside.length === 1 ? this.pointed.inside[0] : undefined;
  }
  open() {
    this.element.hidden = false;
    this.go("open");
  }
  /** Opens the group that is pointed at. The same way now points at the first thing in it. */
  enter() {
    const { pointed } = this;
    if (!pointed) return;
    const way = this.wayTo(this.hovered);
    this.group = pointed.name;
    this.turn = way;
    this.go("deeper", way);
  }
  /** Back to the groups. Returns false when they are what you see already. */
  leave() {
    const { group } = this;
    if (!group) return false;
    this.group = undefined;
    this.turn = 0;
    // there can be more groups than when it was opened
    this.draw();
    this.go("back", this.wayTo(this.parts.findIndex(({ inside }) => GROUP[inside[0]!.id] === group)));
    return true;
  }
  /** Shows the circle that is open now, and points somewhere if you say so. */
  private go(how: "open" | "deeper" | "back", way?: number) {
    this.draw();
    this.x = this.y = 0;
    this.hovered = -1;
    if (way === undefined) this.show();
    else this.point(Math.sin(way) * AIM, -Math.cos(way) * AIM);
    this.svg.animate([ENTRANCES[how], {}], { duration: 160, easing: "cubic-bezier(0.3, 1.6, 0.5, 1)" });
    play(how === "back" ? "close" : "open");
  }
  /** Lights up where you find this. */
  lead(wanted: Id | undefined) {
    if (wanted === this.wanted) return;
    this.wanted = wanted;
    this.show();
  }
  close() {
    this.element.hidden = true;
    this.group = undefined;
    this.turn = 0;
  }
  /** Mouse movement while it is open: the direction picks the segment. */
  move(dx: number, dy: number) {
    this.point(this.x + dx, this.y + dy);
  }
  /** Where the mouse is, measured from the middle of the circle. */
  point(x: number, y: number) {
    const far = Math.hypot(x, y);
    const k = Math.min(1, EDGE / far);
    this.x = x * k;
    this.y = y * k;
    if (far < START) return;
    const n = this.parts.length;
    this.hover((Math.round(((Math.atan2(x, -y) - this.turn) / TAU) * n) + 2 * n) % n);
  }
  private hover(i: number) {
    if (i === this.hovered) return;
    this.hovered = i;
    if (this.chosen) this.story.fresh.delete(this.chosen.id);
    this.show();
    this.list.animate([{ translate: "-14px", opacity: 0 }, {}], { duration: 140, easing: "ease-out" });
    play("tick");
  }
  /** What you have, and what there is to choose from, can change while you choose. */
  update() {
    if (!this.isOpen) return;
    const { pointed } = this;
    const isNew = this.draw();
    // what you point at can be somewhere else now
    if (isNew) this.hovered = this.parts.findIndex(({ inside }) => inside.some((one) => one === pointed?.inside[0]));
    if (isNew || this.had !== sum(this.bag.counts)) this.show();
  }
  private show() {
    const { fresh } = this.story;
    this.had = sum(this.bag.counts);
    const isShort = (structure: Structure) => !!entriesOf(shortOf(this.bag.counts, this.costOf(structure))).length;
    const isSpent = (structure: Structure) => isShort(structure) || !!this.refusal(structure);
    this.segments.forEach((segment, i) => {
      const { inside } = this.parts[i]!;
      segment.classList.toggle("on", i === this.hovered);
      segment.classList.toggle("spent", inside.every(isSpent));
      segment.classList.toggle("short", inside.length === 1 && inside.every(isShort));
      segment.classList.toggle(
        "wanted",
        inside.some(({ id }) => id === this.wanted),
      );
      segment.classList.toggle(
        "fresh",
        inside.some(({ id }) => fresh.has(id)),
      );
    });
    const { chosen } = this;
    // until you point at something it says what the lit up segment is
    const pointed = this.pointed ?? this.parts.find(({ inside }) => inside.some(({ id }) => id === this.wanted));
    const names = pointed?.inside.length === 1 ? undefined : pointed?.inside.map(({ name }) => name).join(", ");
    this.over.textContent = this.group ?? "";
    this.name.textContent = pointed?.name ?? "Build";
    this.price.innerHTML = chosen ? priceOf(this.costOf(chosen), this.bag) : "";
    this.note.textContent = chosen
      ? (this.refusal(chosen) ?? (this.isFree(chosen) ? COMES : `Goes on ${chosen.where}`))
      : (names ?? `Point at ${pointed ? "it" : "something"}`);
    this.element.classList.toggle("group", !!names);
    this.list.innerHTML = names && pointed ? pointed.inside.map((one) => this.drawRow(one, isSpent(one))).join("") : "";
  }
  private drawRow(structure: Structure, isSpent: boolean) {
    const { id, name } = structure;
    const kind = [isSpent && "spent", this.story.fresh.has(id) && "fresh"].filter(Boolean).join(" ");
    const price = this.isFree(structure) ? COMES : priceOf(this.costOf(structure), this.bag);
    return `<li class="${kind}"><img src="${this.pictures[id]}" alt=""><b>${name}</b><span>${price}</span></li>`;
  }
  private isFree(structure: Structure) {
    return !entriesOf(this.costOf(structure)).length;
  }
}
