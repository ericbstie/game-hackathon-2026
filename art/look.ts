// Shows models as the game draws them, standing on the planet next to someone as tall as the player: /look?drill&mixer
// A model that isn't in STRUCTURES yet is as large as you say: /look?lamp=1.6&drill
import * as THREE from "three";
import { setLevel } from "../src/assets";
import { STRUCTURES } from "../src/building/structures";
import { inked, inkMaterial, loadModel, updateInk } from "../src/look/paint";
import { vec, Y } from "../src/math";
import { SUN } from "../src/world/light";
import { World } from "../src/world/world";

const WIDTH = 640;
const HEIGHT = 560;
/** the game on a screen of 1080 lines */
const GAME = { fov: 70, lines: 1080 };

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(WIDTH, HEIGHT);
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, WIDTH / HEIGHT, 0.1, 5000);

function someone() {
  const paper = new THREE.CanvasTexture(new OffscreenCanvas(1, 1));
  const body = new THREE.CapsuleGeometry(0.3, 1.25, 6, 20).translate(0, 0.925, 0);
  return inked(body, new THREE.MeshToonMaterial({ color: "#cfb588" }), inkMaterial(paper));
}

const world = await World.load(scene);
const planet = world.planets[0]!;
const up = vec(-0.55, 0.62, 0.56).normalize();
const place = planet.surface(up);
const upright = new THREE.Quaternion().setFromUnitVectors(Y, up);
const sunny = SUN.clone().addScaledVector(up, -SUN.dot(up)).normalize();
const person = someone();
person.quaternion.copy(upright);
scene.add(person);

for (const [name, given] of new URLSearchParams(location.search)) {
  const scale = Number(given) || STRUCTURES.find(({ id }) => id === name)?.scale || 1;
  const { model } = await loadModel(name);
  const box = new THREE.Box3().setFromObject(model);
  const tall = box.max.y * scale;
  const wide = Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z) * scale;
  const middle = place.clone().addScaledVector(up, tall / 2);
  model.position.copy(place);
  model.scale.setScalar(scale);
  scene.add(model);
  const row = document.body.appendChild(document.createElement("section"));
  row.appendChild(document.createElement("h2")).textContent = name;

  /** `turn` is how far around it you stand, from the sunny side. */
  const look = (title: string, turn: number, far: number, high: number, at: THREE.Vector3, fov: number, level = 0) => {
    const way = sunny.clone().applyAxisAngle(up, turn);
    const aside = way.clone().cross(up);
    camera.position.copy(place).addScaledVector(way, far).addScaledVector(up, high);
    camera.up.copy(up);
    camera.fov = fov;
    camera.updateProjectionMatrix();
    camera.lookAt(at);
    // it turns its front to you when you stand in the sun
    model.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(vec().crossVectors(up, sunny), up, sunny));
    person.position.copy(
      planet.surface(
        place
          .clone()
          .addScaledVector(aside, -wide - 0.7)
          .sub(planet.centre),
      ),
    );
    setLevel(model, level);
    world.update(0, camera.position);
    updateInk(0, camera, HEIGHT);
    renderer.render(scene, camera);
    const figure = row.appendChild(document.createElement("figure"));
    const canvas = figure.appendChild(document.createElement("canvas"));
    Object.assign(canvas, { width: WIDTH, height: HEIGHT });
    canvas.getContext("2d")!.drawImage(renderer.domElement, 0, 0);
    figure.appendChild(document.createElement("figcaption")).textContent = title;
  };
  const around = Math.max(tall, wide * 2 + 1.5) * 2.1;
  const asInGame = (2 * Math.atan((Math.tan((GAME.fov / 360) * Math.PI) * HEIGHT) / GAME.lines) * 180) / Math.PI;
  look("In the light", 0.6, around, tall * 0.5 + 1, middle, 35);
  look("In the shadow", Math.PI + 0.5, around, tall * 0.5 + 1, middle, 35);
  look(
    "Two metres from it, as large as in the game",
    0.4,
    wide + 2,
    1.7,
    place.clone().addScaledVector(up, Math.min(tall * 0.6, 1.9)),
    asInGame,
  );
  look("50 metres from it, as large as in the game", 0.6, 50, 14, middle, asInGame, 1);
  scene.remove(model);
}
document.body.className = "done";
