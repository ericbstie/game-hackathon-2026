import { progress } from "./assets";
import { Game } from "./game";
import { Input } from "./input";
import { compareLooks } from "./prototype";
import { Screen } from "./screen";

const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const loading = find("#loading");

async function start() {
  const bar = find<HTMLProgressElement>("progress");
  progress.onChange = () => (bar.value = progress.done / progress.total);
  const canvas = find<HTMLCanvasElement>("canvas");
  const screen = new Screen(canvas);
  const game = await Game.load(screen, find("#hud"));
  const menu = find("#menu");
  const play = find<HTMLButtonElement>("#play");
  new Input(game, canvas, menu, play);
  compareLooks(game, find("#hud"));
  loading.hidden = true;
  menu.hidden = false;
  play.focus({ preventScroll: true });

  let last = performance.now();
  const loop = (now: number) => {
    const seconds = (now - last) / 1000;
    last = now;
    if (game.isPlaying && !document.hidden) screen.pace(seconds);
    game.update(Math.min(Math.max(seconds, 0.001), 0.05));
    game.draw();
  };
  screen.renderer.setAnimationLoop(loop);
  Object.assign(window, { game, stopLoop: () => screen.renderer.setAnimationLoop(null) }); // for tests and the console
}

start().catch((error) => {
  console.error(error);
  loading.textContent = "The planet could not be loaded. Reload the page to try again.";
});
