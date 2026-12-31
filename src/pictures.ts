// Pictures of the resources, for everything on screen that shows or asks for one.
import type * as THREE from "three";
import { loadItem } from "./look/items";
import { takePictures } from "./look/paint";
import { type Bag } from "./bag";
import { entriesOf, type Resource, RESOURCES, SHINE, type Some } from "./resources";

let pictures: Record<Resource, string>;
export async function loadPictures() {
  const entries = await Promise.all(RESOURCES.map(async (resource) => [resource, await loadItem(resource)] as const));
  const objects = Object.fromEntries(entries) as Record<Resource, THREE.Object3D>;
  pictures = takePictures(objects, 168, { turn: 0.5, high: 0.3, near: 0.86 });
}
/** The url of a picture. */
export const urlOf = (resource: Resource) => pictures[resource];
/** A picture with a glow in its colour behind it, or dark things would disappear. */
export const pictureOf = (resource: Resource) =>
  `<img class="stuff" src="${pictures[resource]}" alt="" style="--stuff:${SHINE[resource]}">`;
/** What something costs, with what you can't pay in red. */
export const priceOf = (cost: Some, bag: Bag) =>
  entriesOf(cost)
    .map(
      ([resource, count]) =>
        `<span class="price${bag.counts[resource] < count ? " short" : ""}">${pictureOf(resource)}${count}</span>`,
    )
    .join("");
