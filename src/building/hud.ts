// The dot you aim with, the words under it, the bar with tools, and what the mouse does.
import { MouseHint } from "./mouse";

export const TOOLS = ["build", "remove", "pipe"] as const;
export type Tool = (typeof TOOLS)[number];
/** Whether a click would work: `no` is red, `ok` is teal. */
export type State = "" | "ok" | "no";

const ICONS: Record<Tool, string> = {
  build: '<path d="M4 9h11l2-2h3v8h-3l-2-2h-3l1 7H9l-1-7H4z" fill="currentColor"/>',
  remove: '<path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/>',
  pipe: '<path d="M3.5 17.5H9a3.5 3.5 0 0 0 3.5-3.5v-4A3.5 3.5 0 0 1 16 6.5h4.5" fill="none" stroke="currentColor" stroke-width="4.4"/><path d="M4.6 13.6v7.8M19.4 2.6v7.8" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
};

export class BuildHud {
  readonly element = document.createElement("div");
  readonly mouse: MouseHint;
  private readonly words: HTMLElement;
  private readonly hold: SVGCircleElement;
  private readonly tools: HTMLElement[];
  private shown = "";

  constructor(parent: HTMLElement) {
    this.element.className = "build";
    this.element.innerHTML = `<div class="dot"><svg viewBox="0 0 60 60"><circle cx="30" cy="30" r="17" pathLength="100"/></svg><i></i></div>
      <div class="hint"></div>
      <div class="bar">${TOOLS.map((tool, i) => `<div><kbd>${i + 1}</kbd><svg viewBox="0 0 24 24">${ICONS[tool]}</svg><span>${tool[0]!.toUpperCase()}${tool.slice(1)}</span></div>`).join("")}</div>`;
    parent.append(this.element);
    this.words = this.element.querySelector(".hint")!;
    this.hold = this.element.querySelector("circle")!;
    this.tools = [...this.element.querySelectorAll<HTMLElement>(".bar div")];
    this.mouse = new MouseHint(this.element);
  }
  setTool(tool: Tool | null) {
    this.tools.forEach((element, i) => element.classList.toggle("on", TOOLS[i] === tool));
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
