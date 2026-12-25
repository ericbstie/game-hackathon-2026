// The dot you aim with, the words under it, the bar with tools, and what the mouse does.
import { MouseHint } from "./mouse";

/** What is in the first slots, always. */
export const TOOLS = ["build", "pipe"] as const;
export type Tool = (typeof TOOLS)[number];
/** Whether a click would work: `no` is red, `ok` is teal. */
export type State = "" | "ok" | "no";

/** the empty slots after the tools */
const FREE = 3;
const ENDLESS =
  '<svg viewBox="0 0 26 14"><path d="M13 7C10 3 8 2 6 2.2 3.5 2.4 2 4.5 2 7c.1 2.8 2 5 4.5 4.900C9 11.7 11 9.5 13 7c2-2.700 4-5 6.500-4.900C22 2.2 24 4.300 24 7c0 2.700-1.800 4.900-4.300 5C17.500 12 15.500 10.500 13 7z"/></svg>';

/** A picture of something you carry, with a glow in its colour behind it, or dark things would disappear. */
export const pictureOf = (picture: string, colour: string) =>
  `<img class="stuff" src="${picture}" alt="" style="--stuff:${colour}">`;

export class BuildHud {
  readonly element = document.createElement("div");
  readonly mouse: MouseHint;
  private readonly words: HTMLElement;
  private readonly hold: SVGCircleElement;
  private readonly slots: HTMLElement[];
  private shown = "";
  private readonly filled: string[] = [];

  constructor(parent: HTMLElement, pictures: Record<Tool, string>) {
    const slot = (inside = "") => `<li>${inside}</li>`;
    this.element.className = "build";
    this.element.innerHTML = `<div class="dot"><svg viewBox="0 0 60 60"><circle cx="30" cy="30" r="17" pathLength="100"/></svg><i></i></div>
      <div class="hint"></div>
      <div class="bar"><ol>${slot(`<img src="${pictures.build}" alt=""><span>Build</span>`)}${slot(`<img src="${pictures.pipe}" alt=""><span>Pipe</span><b>${ENDLESS}</b>`)}</ol>
      <ol start="${TOOLS.length + 1}">${slot().repeat(FREE)}</ol></div>`;
    parent.append(this.element);
    this.words = this.element.querySelector(".hint")!;
    this.hold = this.element.querySelector("circle")!;
    this.slots = [...this.element.querySelectorAll("li")];
    this.mouse = new MouseHint(this.element);
  }
  setSlot(slot: number | null) {
    this.slots.forEach((element, i) => element.classList.toggle("on", i === slot));
  }
  /** Shows something in one of the free slots, or nothing. */
  fill(slot: number, item: { picture: string; name: string; count: number; colour: string } | null) {
    const inside = item ? `${pictureOf(item.picture, item.colour)}<span>${item.name}</span><b>${item.count}</b>` : "";
    if (inside !== (this.filled[slot] ?? "")) this.slots[slot]!.innerHTML = this.filled[slot] = inside;
  }
  /** `words` is HTML. */
  say(words: string, state: State) {
    if (words !== this.shown) this.words.innerHTML = this.shown = words;
    this.element.dataset.state = state;
  }
  /** Shakes the words, when a click can't do anything. */
  refuse() {
    this.words.animate([{ marginLeft: "-9px" }, { marginLeft: "8px" }, { marginLeft: "-5px" }, { marginLeft: 0 }], 350);
  }
  /** The ring around the dot that fills while you hold the button. */
  showHold(part: number) {
    this.hold.style.strokeDashoffset = `${100 - Math.min(part, 1) * 100}`;
    this.hold.style.opacity = part ? "1" : "0";
  }
}
