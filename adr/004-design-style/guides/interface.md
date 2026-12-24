# Interface

![The build circle and a storage tank](../references/interface.jpg)

The colours and fonts are at the top of `src/style.css`. Use those and add none.

```css
.panel {
  padding: 22px 24px 18px;
  background: #1d1430f0; /* --night, a little see-through */
  border: 3px solid var(--brass);
  border-radius: 24px;
  animation: panel-in 0.2s cubic-bezier(0.3, 1.5, 0.5, 1); /* springy, like everything else */
}
.panel b {
  font: 900 34px/1 var(--title);
}
```

- **Show, don't tell.** An icon is a picture of the real model:

  ```ts
  const { model } = await loadModel("lamp");
  const pictures = takePictures({ lamp: model.clone() }, 192, { turn: 0.6, high: 0.35, near: 0.9 });
  ```

- **Few words.** Say what a click does ("Click to build, scroll to turn") or why it can't ("Too close to something"). Sentence case, no full stop, no "please" or "error".
- **Keep the middle free.** What you are looking at stays visible: hints go below it, and tips to the top.
- **Colour means something.** Resources have their own colours. Teal is yes, red is no and orange is removing. Everything else is cream on plum.
- **The world answers first.** If something in the world can show it, such as a tank that fills up or a ring that glows, leave it out of the interface.
