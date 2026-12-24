# Checks

Look at pictures, not at code. Nearly every mistake here was easy to see and impossible to read. After every change, take the picture again and write down what is wrong before you fix it.

## Taking pictures

`/look?lamp=1.2&store` shows models in the light of the game, next to someone as tall as the player. A model that is not in the game needs its scale.

![The look page](../references/look.jpg)

To see something happen in the game, stop its clock and step it yourself. This works without a graphics card. It needs Playwright, which is not part of the project.

```js
// run it with: bun picture.ts
const { chromium } = require("playwright");
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("console", (message) => console.log(message.type(), message.text()));
await page.goto("http://localhost:3000");
await page.waitForFunction(() => window.game);
await page.evaluate(() => {
  stopLoop();
  document.querySelector("#menu").hidden = true;
  document.body.classList.add("playing");
  game.isPlaying = true;
  game.builder.setTool("pipe");
  for (let i = 0; i < 60; i++) game.update(1 / 30); // two seconds
  game.draw();
});
await page.screenshot({ path: "picture.png" });
await browser.close();
```

## A model

**In clay**, from all four sides:

- You know what it is from the outline alone.
- One form is clearly the largest, and the eye goes to one place first.
- Nothing floats, and nothing is cut off where it shouldn't be.
- No thin bits that will disappear from a distance.

**On the look page**, next to the closest model that is already in the game:

- It belongs to the same family. If you had to pick the new one, you couldn't.
- It is the right size next to the player. Someone has to reach the wheel.
- In the shadow you can still tell its parts apart.
- From two metres the strokes are sharp. If not, use `sharp`, or more `pixels` and `ships`.
- White is white, not dirty. If not, use `calm`.
- No large area is empty, and none is busy everywhere.
- From 50 metres you still know what it is, without holes or odd dark triangles. If not, raise the second and third of `levels`.

**In numbers**: at most 9,000 triangles and about 1 MB for a building.

## A planet or the sky

- No edge between the six sides shows. Look straight at a corner of the cube.
- Turn all the way around: there is something to steer by in every direction, and no two places look the same.
- Machines stand out from the ground and from the sky, in the light and in the shadow.
- Everything that can be built on a spot fits there: try one.

## Something that moves or reacts

- Take a picture of every state, also of the ones that refuse. Compare them with the pictures in the ADRs.
- Take five pictures of a movement, a tenth of a second apart. It starts at once and ends at rest.
- Try it on a slope, in the shadow, right next to something else, and twice in a row.

## The interface

- Read every line aloud. Would you say it like that?
- Look at it at 1280 by 720 and at 1920 by 1080, over the light part of the sky and over the ground.
- Nothing covers what you are pointing at.

## Before it goes in

- The console is empty: no errors and no warnings, apart from "GPU stall" while you take pictures.
- `bun run verify` and `bun test` pass.
- Look at one picture of the whole scene, without knowing where the new thing is. Your eye should not go to it because it looks different.
