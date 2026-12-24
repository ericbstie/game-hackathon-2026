// The build circle: every structure in a segment of a ring around the middle of the screen.
import { TAU } from "../math";
import { play } from "../sound";
import type { Structure } from "./structures";

const OUTER = 182;
const INNER = 82;
const PICTURE = { far: 132, size: 92 };
/** how far the mouse moves before it picks a segment, in pixels, and the furthest it can go */
const START = 28;
const EDGE = 90;

export class Circle {
  private readonly element = document.createElement("div");
  private readonly segments: SVGGElement[];
  private readonly name: HTMLElement;
  private readonly note: HTMLElement;
  private hovered = 0;
  private x = 0;
  private y = 0;

  constructor(
    parent: HTMLElement,
    private readonly structures: Structure[],
    pictures: Record<Structure["id"], string>,
    /** Why a structure can't be built now. */
    private readonly refusal: (structure: Structure) => string | undefined,
    onChoose: () => void,
  ) {
    this.element.className = "circle";
    this.element.hidden = true;
    this.element.innerHTML = `<svg viewBox="-200 -200 400 400"></svg><div><b></b><span></span></div>`;
    parent.append(this.element);
    this.name = this.element.querySelector("b")!;
    this.note = this.element.querySelector("span")!;
    const svg = this.element.querySelector("svg")!;
    this.segments = structures.map(({ id }, i) => {
      const segment = document.createElementNS("http://www.w3.org/2000/svg", "g");
      segment.innerHTML = this.drawSegment(i, pictures[id]);
      segment.addEventListener("pointerenter", () => this.hover(i));
      segment.addEventListener("pointerup", (event) => {
        event.stopPropagation();
        this.hover(i);
        onChoose();
      });
      svg.append(segment);
      return segment;
    });
  }
  private drawSegment(i: number, picture: string) {
    const step = TAU / this.structures.length;
    const at = (r: number, a: number) => `${(Math.sin(a) * r).toFixed(1)},${(-Math.cos(a) * r).toFixed(1)}`;
    const from = (i - 0.5) * step + 0.035;
    const to = (i + 0.5) * step - 0.035;
    const { far, size } = PICTURE;
    return `<path d="M${at(OUTER, from)} A${OUTER} ${OUTER} 0 0 1 ${at(OUTER, to)} L${at(INNER, to - 0.03)} A${INNER} ${INNER} 0 0 0 ${at(INNER, from + 0.03)} Z"/>
      <image href="${picture}" x="${Math.sin(i * step) * far - size / 2}" y="${-Math.cos(i * step) * far - size / 2}" width="${size}" height="${size}"/>`;
  }

  get isOpen() {
    return !this.element.hidden;
  }
  /** whether the mouse has pointed at something since it opened */
  get isAimed() {
    return Math.hypot(this.x, this.y) > START;
  }
  get chosen() {
    return this.structures[this.hovered]!;
  }
  open(structure: Structure | null) {
    this.x = this.y = 0;
    this.hovered = structure ? this.structures.indexOf(structure) : 0;
    this.element.hidden = false;
    this.segments.forEach((segment, i) => segment.classList.toggle("spent", !!this.refusal(this.structures[i]!)));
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
    this.show();
    play("tick");
  }
  private show() {
    this.segments.forEach((segment, i) => segment.classList.toggle("on", i === this.hovered));
    this.name.textContent = this.chosen.name;
    this.note.textContent = this.refusal(this.chosen) ?? `Goes on ${this.chosen.where}`;
  }
}
