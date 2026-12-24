import look from "./art/look.html";
import index from "./index.html";

const server = Bun.serve({
  hostname: "localhost",
  development: true,
  routes: { "/": index, "/look": look, "/assets/*": { dir: "./assets" } },
});
console.log(`Play at ${server.url}`);
