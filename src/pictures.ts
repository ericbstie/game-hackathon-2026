// Pictures of the resources, for everything on screen that shows or asks for one.
import * as THREE from "three";
import { loadModel, takePictures } from "./look/paint";
import { type Bag } from "./bag";
import { CSS, entriesOf, type Resource, RESOURCES, type Some } from "./resources";

let pictures: Record<Resource, string>;
export async function loadPictures() {
  const entries = await Promise.all(RESOURCES.map(async (resource) => [resource, await modelOf(resource)] as const));
  const objects = Object.fromEntries(entries) as Record<Resource, THREE.Group>;
  pictures = takePictures(objects, 168, { turn: 0.5, high: 0.3, near: 0.86 });
}
/** Until dense ore has a model of its own, it is ore in another colour. */
async function modelOf(resource: Resource) {
  if (resource !== "dense") return (await loadModel(resource)).model;
  const { model } = await loadModel("ore");
  model.traverse((o) => {
    if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshToonMaterial) o.material.color.set("#5f8dff");
  });
  return model;
}

/** The url of a picture. */
export const urlOf = (resource: Resource) => pictures[resource];
/** A picture with a glow in its colour behind it, or dark things would disappear. */
export const pictureOf = (resource: Resource) =>
  `<img class="stuff" src="${pictures[resource]}" alt="" style="--stuff:${CSS[resource]}">`;
/** What something costs, with what you can't pay in red. */
export const priceOf = (cost: Some, bag: Bag) =>
  entriesOf(cost)
    .map(
      ([resource, count]) =>
        `<span class="price${bag.counts[resource] < count ? " short" : ""}">${pictureOf(resource)}${count}</span>`,
    )
    .join("");
