// A drawing of a mouse in the corner, with a line from each button to what it does now, and Esc beside it.

/** What each button does, and Esc. Without a word, a button does nothing now. */
export interface Clicks {
  left?: string;
  right?: string;
  wheel?: string;
  escape: string;
}

/** What it says beside a button that does nothing now, faintly, so you know what it is for. */
const USUAL = { left: "Select", right: "Remove", wheel: "Rotate" };
const BUTTONS = ["left", "right", "wheel"] as const;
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
  private readonly escape: SVGTextElement;
  private shown = "";

  constructor(parent: HTMLElement) {
    parent.append(this.element);
    this.element.innerHTML = `<svg class="mouse" viewBox="0 0 250 172">
      <path class="body" d="M121 50c23-1 36 14 37 39 1 13 1 27 0 38-1 26-16 42-38 42-23 0-37-16-37-42-1-12-1-25 0-37 1-26 15-40 38-40z"/>
      <path d="M83 107c24 4 52 4 75-1M120 95c1 4 1 9 .5 14"/>
      <path d="M121 65c5 0 8 3 8 9v11c0 6-3 9-8 9-6 0-8-3-8-9V74c0-6 3-9 8-9z"/>
      ${BUTTONS.map((button) => `<g>${DRAWINGS[button]}</g>`).join("")}
      <g class="key"><rect x="172" y="139" width="36" height="25" rx="6"/><text x="190" y="157" text-anchor="middle">Esc</text><text x="216" y="158"/></g></svg>`;
    this.groups = [...this.element.querySelectorAll<SVGGElement>("g:not(.key)")];
    this.escape = this.element.querySelector(".key text:last-child")!;
    this.show(null);
  }
  /** Without `clicks` it goes away. */
  show(clicks: Clicks | null) {
    const key = JSON.stringify(clicks);
    if (key === this.shown) return;
    this.shown = key;
    this.element.hidden = !clicks;
    this.escape.textContent = clicks?.escape ?? "";
    this.groups.forEach((group, i) => {
      const button = BUTTONS[i]!;
      group.classList.toggle("idle", !clicks?.[button]);
      group.querySelector("text")!.textContent = clicks?.[button] ?? USUAL[button];
    });
  }
}
