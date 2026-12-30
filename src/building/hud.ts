// The dot you aim with, the words under it, the bar with tools, and what the mouse does.
import { MouseHint } from "./mouse";

/** In the order of their keys. */
export const TOOLS = ["build", "pipe"] as const;
export type Tool = (typeof TOOLS)[number];
/** Whether a click would work: `no` is red, `ok` is teal. */
export type State = "" | "ok" | "no";

const ENDLESS =
  '<svg viewBox="0 0 26 14"><path d="M13 7C10 3 8 2 6 2.2 3.5 2.4 2 4.5 2 7c.1 2.8 2 5 4.5 4.900C9 11.7 11 9.5 13 7c2-2.700 4-5 6.500-4.900C22 2.2 24 4.300 24 7c0 2.700-1.800 4.900-4.300 5C17.500 12 15.500 10.500 13 7z"/></svg>';

export class BuildHud {
  readonly element = document.createElement("div");
  readonly mouse: MouseHint;
  private readonly words: HTMLElement;
  private readonly hold: SVGCircleElement;
  private readonly slots: HTMLElement[];
  private shown = "";

  constructor(parent: HTMLElement, pictures: Record<Tool, string>) {
    this.element.className = "build";
    this.element.innerHTML = `<div class="dot"><svg viewBox="0 0 60 60"><circle cx="30" cy="30" r="17" pathLength="100"/></svg><i></i></div>
      <div class="hint"></div>
      <ol class="bar"><li><img src="${pictures.build}" alt=""><span>Build</span></li>
      <li><img src="${pictures.pipe}" alt=""><span>Pipe</span><b>${ENDLESS}</b></li></ol>`;
    parent.append(this.element);
    this.words = this.element.querySelector(".hint")!;
    this.hold = this.element.querySelector("circle")!;
    this.slots = [...this.element.querySelectorAll("li")];
    this.mouse = new MouseHint(this.element);
  }
  setTool(tool: Tool | null) {
    this.slots.forEach((element, i) => element.classList.toggle("on", TOOLS[i] === tool));
  }
  /** There is something new behind it. */
  glow(tool: Tool, isOn: boolean) {
    this.slots[TOOLS.indexOf(tool)]!.classList.toggle("fresh", isOn);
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
