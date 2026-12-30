// The build circle: every structure in a segment of a ring around the middle of the screen.
import type { Bag } from "../bag";
import { TAU } from "../math";
import { priceOf, urlOf } from "../pictures";
import { entriesOf, SHINE, shortOf, sum } from "../resources";
import { play } from "../sound";
import type { Story } from "../story";
import type { Structure } from "./structures";

/** where art/ui.py puts what it paints */
const PAINT = "assets/ui/";
const OUTER = 182;
const INNER = 82;
/** The picture is a little above a point so `far` out, and the price below it. */
const LAYOUT = { far: 132, size: 79, up: 14, down: 30 };
/** With two resources only the inner side of the picture has room for the price, in two lines. */
const TWO = { far: 156, size: 60, inside: 109 };
/** how wide the picture of a resource and a digit are, and how tall a line is */
const PRICE = { coin: 25, digit: 10.5, line: 25 };
/** how far the mouse moves before it points at a segment, in pixels, and the furthest it can go */
const START = 28;
const EDGE = 90;

export class Circle {
  private readonly element = document.createElement("div");
  private readonly svg: SVGElement;
  /** what is on it now, and the part for each */
  private structures: Structure[] = [];
  private segments: SVGGElement[] = [];
  private readonly name: HTMLElement;
  private readonly price: HTMLElement;
  private readonly note: HTMLElement;
  /** which segment is pointed at, or -1 while the mouse has not moved yet */
  private hovered = -1;
  /** how much was in the bag when it was last drawn */
  private had = 0;
  private x = 0;
  private y = 0;

  constructor(
    parent: HTMLElement,
    private readonly all: Structure[],
    private readonly pictures: Record<Structure["id"], string>,
    /** Why a structure can't be built now. */
    private readonly refusal: (structure: Structure) => string | undefined,
    private readonly bag: Bag,
    private readonly story: Story,
  ) {
    this.element.className = "circle";
    this.element.hidden = true;
    this.element.innerHTML = `<svg viewBox="-200 -200 400 400"></svg><div><b></b><p></p><span></span></div>`;
    parent.append(this.element);
    this.name = this.element.querySelector("b")!;
    this.price = this.element.querySelector("p")!;
    this.note = this.element.querySelector("span")!;
    this.svg = this.element.querySelector("svg")!;
    this.draw();
  }
  /** Returns whether there is something new on it. */
  private draw() {
    if (this.story.offers.size === this.structures.length) return false;
    const structures = this.all.filter(({ id }) => this.story.offers.has(id));
    this.structures = structures;
    this.segments = structures.map((structure, i) => {
      const segment = document.createElementNS("http://www.w3.org/2000/svg", "g");
      segment.innerHTML = this.drawSegment(i, this.pictures[structure.id], structure);
      return segment;
    });
    const spokes = structures.map((_, i) => {
      const turn = ((i + 0.5) / structures.length) * 360;
      return `<image href="${PAINT}spoke.webp" x="-9" y="-186.500" width="18" height="109" transform="rotate(${turn})"/>`;
    });
    const glow = `<radialGradient id="glow" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="${OUTER}"><stop offset="0.5"/><stop offset="1"/></radialGradient>`;
    this.svg.innerHTML = `${glow}<image href="${PAINT}wheel.webp" x="-200" y="-200" width="400" height="400"/><g></g>${spokes.join("")}`;
    this.svg.querySelector("g")!.append(...this.segments);
    return true;
  }
  private drawSegment(i: number, picture: string, { cost }: Structure) {
    const step = TAU / this.structures.length;
    const at = (r: number, a: number) => `${(Math.sin(a) * r).toFixed(1)},${(-Math.cos(a) * r).toFixed(1)}`;
    const from = (i - 0.5) * step;
    const to = (i + 0.5) * step;
    const entries = entriesOf(cost);
    const on = (far: number, down = 0) => [Math.sin(i * step) * far, down - Math.cos(i * step) * far] as const;
    const isLong = entries.length > 1;
    const { size } = isLong ? TWO : LAYOUT;
    const [x, y] = isLong ? on(TWO.far) : on(LAYOUT.far, -LAYOUT.up);
    const [left, top] = isLong ? on(TWO.inside) : on(LAYOUT.far, LAYOUT.down);
    const wide = PRICE.coin + PRICE.digit * Math.max(...entries.map(([, count]) => String(count).length));
    const prices = entries.map(
      ([resource, count], n) =>
        `<g transform="translate(${-wide / 2} ${(n - (entries.length - 1) / 2) * PRICE.line})"><circle cx="11" r="11" fill="${SHINE[resource]}"/><image class="coin" href="${urlOf(resource)}" x="-1" y="-12" width="24" height="24"/><text x="25" y="7">${count}</text></g>`,
    );
    const part = `<path d="M${at(OUTER, from)} A${OUTER} ${OUTER} 0 0 1 ${at(OUTER, to)} L${at(INNER, to)} A${INNER} ${INNER} 0 0 0 ${at(INNER, from)} Z"/>`;
    return `<clipPath id="part${i}">${part}</clipPath><g class="glow" fill="url(#glow)">${part}</g>
      <image class="lit" href="${PAINT}wheel-on.webp" x="-200" y="-200" width="400" height="400" clip-path="url(#part${i})"/>
      <image class="thing" href="${picture}" x="${x - size / 2}" y="${y - size / 2}" width="${size}" height="${size}"/>
      <g transform="translate(${left} ${top}) scale(${isLong ? 0.8 : 1})">${prices.join("")}</g>`;
  }

  get isOpen() {
    return !this.element.hidden;
  }
  get chosen() {
    return this.structures[this.hovered];
  }
  open() {
    this.x = this.y = 0;
    this.hovered = -1;
    this.element.hidden = false;
    this.draw();
    this.show();
    play("open");
  }
  close() {
    this.element.hidden = true;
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
    const n = this.structures.length;
    this.hover((Math.round((Math.atan2(x, -y) / TAU) * n) + n) % n);
  }
  private hover(i: number) {
    if (i === this.hovered) return;
    this.hovered = i;
    this.story.fresh.delete(this.structures[i]!.id);
    this.show();
    play("tick");
  }
  /** What you have, and what there is to choose from, can change while you choose. */
  update() {
    if (!this.isOpen) return;
    const { chosen } = this;
    const isNew = this.draw();
    if (isNew) this.hovered = chosen ? this.structures.indexOf(chosen) : -1;
    if (isNew || this.had !== sum(this.bag.counts)) this.show();
  }
  private show() {
    this.had = sum(this.bag.counts);
    this.segments.forEach((segment, i) => {
      const structure = this.structures[i]!;
      const isShort = !!entriesOf(shortOf(this.bag.counts, structure.cost)).length;
      segment.classList.toggle("on", i === this.hovered);
      segment.classList.toggle("spent", isShort || !!this.refusal(structure));
      segment.classList.toggle("short", isShort);
      segment.classList.toggle("fresh", this.story.fresh.has(structure.id));
    });
    const { chosen } = this;
    this.name.textContent = chosen?.name ?? "Build";
    this.price.innerHTML = chosen ? priceOf(chosen.cost, this.bag) : "";
    this.note.textContent = chosen ? (this.refusal(chosen) ?? `Goes on ${chosen.where}`) : "Point at something";
  }
}
