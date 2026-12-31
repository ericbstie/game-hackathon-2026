// A drawing of a mouse in the corner, with a line from each button to what it does now, and beside it the same for some keys.

/** What each button and key does. Without a word, it does nothing now. */
export interface Clicks {
  left?: string;
  right?: string;
  wheel?: string;
  menu?: string;
  escape: string;
}

/** What it says beside a button that does nothing now, faintly, so you know what it is for. */
const USUAL = { left: "Place", right: "Remove", wheel: "Rotate" };
const BUTTONS = ["left", "right", "wheel"] as const;
const KEYS = [
  { does: "right", key: "X" },
  { does: "menu", key: "B" },
  { does: "escape", key: "Esc" },
] as const;
/** the line from the word to the button, where it ends, and where the word goes */
const DRAWINGS: Record<(typeof BUTTONS)[number], string> = {
  left: '<path d="M71 57c9 3 19 11 29 24"/><circle cx="100" cy="81" r="4"/><text x="64" y="60" text-anchor="end"/>',
  right: '<path d="M171 56c-10 3-20 12-30 25"/><circle cx="141" cy="81" r="4"/><text x="178" y="60"/>',
  wheel:
    '<path d="M121 25c-1.5 12-1 32-.5 52"/><circle cx="120.5" cy="78" r="4"/><text x="121" y="17" text-anchor="middle"/>',
};

export class MouseHint {
  private readonly element = document.createElement("div");
  private readonly groups: SVGGElement[];
  private readonly keys: HTMLElement[];
  private shown = "";

  constructor(parent: HTMLElement) {
    parent.append(this.element);
    this.element.className = "mouse";
    this.element.innerHTML = `<svg viewBox="0 0 250 172">
      <path class="body" d="M121 50c23-1 36 14 37 39 1 13 1 27 0 38-1 26-16 42-38 42-23 0-37-16-37-42-1-12-1-25 0-37 1-26 15-40 38-40z"/>
      <path d="M83 107c24 4 52 4 75-1M120 95c1 4 1 9 .5 14"/>
      <path d="M121 65c5 0 8 3 8 9v11c0 6-3 9-8 9-6 0-8-3-8-9V74c0-6 3-9 8-9z"/>
      ${BUTTONS.map((button) => `<g>${DRAWINGS[button]}</g>`).join("")}</svg><div>${KEYS.map(({ key }) => `<p><kbd>${key}</kbd><span></span></p>`).join("")}</div>`;
    this.groups = [...this.element.querySelectorAll("g")];
    this.keys = [...this.element.querySelectorAll("p")];
    this.show(null);
  }
  /** Without `clicks` it goes away. */
  show(clicks: Clicks | null) {
    const key = JSON.stringify(clicks);
    if (key === this.shown) return;
    this.shown = key;
    this.element.hidden = !clicks;
    this.keys.forEach((element, i) => {
      const { does } = KEYS[i]!;
      const word = clicks?.[does] ?? (does === "right" ? USUAL.right : undefined);
      // one key is enough for the same thing
      element.hidden = !word || (does !== "escape" && word === clicks?.escape);
      element.classList.toggle("idle", !clicks?.[does]);
      element.querySelector("span")!.textContent = word ?? "";
    });
    this.groups.forEach((group, i) => {
      const button = BUTTONS[i]!;
      group.classList.toggle("idle", !clicks?.[button]);
      group.querySelector("text")!.textContent = clicks?.[button] ?? USUAL[button];
    });
  }
}
