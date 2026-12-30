// Only for comparing looks: Z changes how your resources are shown, T pretends that there are twelve kinds.
import type { Game } from "./game";
import { pictureOf } from "./pictures";
import { CSS } from "./resources";

const LOOKS = [
  { look: "corner", name: "Bottom right", note: "Always there" },
  { look: "both", name: "Bottom right and tool", note: "The dial shows what is left after paying" },
  { look: "tool", name: "On the tool", note: "Hold Tab to see everything" },
  { look: "list", name: "List", note: "With names, and how much comes in" },
  { look: "aim", name: "Only when it matters", note: "Hold Tab to see everything" },
] as const;
export type Look = (typeof LOOKS)[number]["look"];

/** name, hue and how much */
const PRETEND = [
  ["Copper", 18, 64],
  ["Moss", 100, 8],
  ["Amber", 42, 132],
  ["Coral", 345, 47],
  ["Violet", 280, 5],
  ["Jade", 150, 219],
  ["Rose", 320, 12],
  ["Cobalt", 235, 88],
  ["Gold", 55, 31],
  ["Ruby", 0, 640],
] as const;
/** the hue of the picture that stands in for them */
const DENSE_HUE = 217;

export function compareLooks(game: Game, parent: HTMLElement) {
  const { element } = game.overlay;
  const panel = document.createElement("div");
  panel.className = "looks";
  panel.innerHTML = `<p><kbd>Z</kbd> Next look</p><ol>${LOOKS.map(({ name, note }) => `<li><b>${name}</b><span>${note}</span></li>`).join("")}</ol><p><kbd>T</kbd> Twelve kinds</p>`;
  parent.append(panel);
  for (const [name, hue, count] of PRETEND) {
    const row = document.createElement("li");
    row.className = "pretend";
    row.innerHTML = `<i></i><span>${name}</span><b>${count}</b>${pictureOf("dense")}`;
    const picture = row.querySelector("img")!;
    picture.style.setProperty("--stuff", CSS.dense);
    picture.style.filter = `hue-rotate(${hue - DENSE_HUE}deg)`;
    element.append(row);
  }
  let at = 0;
  const show = () => {
    game.overlay.look = LOOKS[at]!.look;
    panel.querySelectorAll("li").forEach((row, i) => row.classList.toggle("on", i === at));
  };
  show();
  document.addEventListener("keydown", ({ code, repeat }) => {
    if (repeat || !game.isPlaying) return;
    if (code === "KeyZ") {
      at = (at + 1) % LOOKS.length;
      show();
    }
    if (code === "KeyT") element.classList.toggle("twelve");
  });
}
