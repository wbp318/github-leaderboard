// Ice Storm 3D, a spike: the real game (src/hockey.mjs) steps as it always does, and PlayCanvas only
// draws it: a rink, ten skaters, two goalies, and a puck, with a broadcast camera that follows the
// play. Computer against computer, so it runs by itself. Nothing here changes the game.
import * as pc from "/node_modules/playcanvas/build/playcanvas.min.mjs";
import { makeHockey, RINK } from "/src/hockey.mjs";

const STEP = 1 / 60;
const canvas = document.getElementById("c");
const hud = document.getElementById("hud");
const app = new pc.Application(canvas, {});
app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
app.setCanvasResolution(pc.RESOLUTION_AUTO);
app.scene.ambientLight = new pc.Color(0.42, 0.45, 0.52);

const mat = (hex, o = {}) => {
  const m = new pc.StandardMaterial();
  m.diffuse = new pc.Color().fromString(hex);
  Object.assign(m, o);
  m.update();
  return m;
};
const add = (parent, shape, material, pos, scale, rot = [0, 0, 0]) => {
  const e = new pc.Entity();
  e.addComponent("render", { type: shape, material, castShadows: true, receiveShadows: true });
  e.setLocalPosition(...pos);
  e.setLocalScale(...scale);
  e.setLocalEulerAngles(...rot);
  parent.addChild(e);
  return e;
};

// The rink: ice with a gloss, boards round it, red and blue lines, and a goal at each end.
const world = new pc.Entity("world");
app.root.addChild(world);
const L = RINK.L, W = RINK.W;
add(world, "box", mat("#dfeefa", { metalness: 0.15, gloss: 0.85, useMetalness: true }), [0, -0.5, 0], [L * 2 + 12, 1, W * 2 + 12]);
for (const [x, w] of [[0, 1.2], [-RINK.BLUE, 1], [RINK.BLUE, 1]]) add(world, "box", mat(x === 0 ? "#c8312f" : "#2b5fd0", { emissive: new pc.Color(0.05, 0.05, 0.05) }), [x, 0.02, 0], [w, 0.04, W * 2]);
add(world, "cylinder", mat("#2b5fd0"), [0, 0.03, 0], [18, 0.04, 18]);
const wall = mat("#f4f6f8");
add(world, "box", wall, [0, 2, W + 1], [L * 2 + 4, 4, 1.2]);
add(world, "box", wall, [0, 2, -W - 1], [L * 2 + 4, 4, 1.2]);
add(world, "box", wall, [L + 1.5, 2, 0], [1.2, 4, W * 2 + 4]);
add(world, "box", wall, [-L - 1.5, 2, 0], [1.2, 4, W * 2 + 4]);
for (const sx of [1, -1]) {
  const gx = sx * RINK.GOAL;
  add(world, "box", mat("#d9262c"), [gx + sx * 2.2, 2, 0], [3.2, 4, 6.4]);
  add(world, "box", mat("#d9262c"), [gx, 2, RINK.MOUTH], [0.5, 4, 0.5]);
  add(world, "box", mat("#d9262c"), [gx, 2, -RINK.MOUTH], [0.5, 4, 0.5]);
  add(world, "box", mat("#d9262c"), [gx, 4, 0], [0.5, 0.5, RINK.MOUTH * 2 + 0.5]);
}

// Players: a body, a head, a stick, from simple shapes (the art comes later).
const KIT = [["#d97706", "#fff1d6"], ["#1d4ed8", "#e6edf3"]];
function makeSkater(s, goalie = false) {
  const root = new pc.Entity();
  const [jersey, trim] = KIT[s.team];
  const body = add(root, "capsule", mat(jersey), [0, 3.1, 0], goalie ? [3.4, 5.4, 3.4] : [2.4, 5.2, 2.4]);
  add(root, "box", mat(trim), [0, 3.1, 0], [2.6, 0.7, 2.6]);
  add(root, "sphere", mat("#e0b48a"), [0, 6.2, 0], [1.5, 1.5, 1.5]);
  add(root, "cylinder", mat(jersey), [0, 6.7, 0], [1.7, 0.7, 1.7]);
  add(root, "box", mat("#101418"), [1.9, 0.3, 0.9], [3.2, 0.25, 0.25], [0, -10, 0]);
  add(root, "box", mat("#101418"), [3.3, 0.15, 0.9], [1.3, 0.3, 0.2]);
  void body;
  world.addChild(root);
  return root;
}
const game = makeHockey({ seed: 7, level: 1, periodLen: 180, human: false });
const skaters = game.skaters.map((s) => makeSkater(s));
const goalies = game.goalies.map((s) => makeSkater(s, true));
const puck = add(world, "cylinder", mat("#0b0d10"), [0, 0.3, 0], [1.1, 0.4, 1.1]);

// Lights and the broadcast camera: high, from the near side, easing after the puck.
const sun = new pc.Entity();
sun.addComponent("light", { type: "directional", color: new pc.Color(1, 0.97, 0.92), intensity: 1.15, castShadows: true, shadowDistance: 260, shadowResolution: 2048, shadowBias: 0.2, normalOffsetBias: 0.05 });
sun.setEulerAngles(58, 20, 0);
app.root.addChild(sun);
const cam = new pc.Entity();
cam.addComponent("camera", { clearColor: new pc.Color(0.03, 0.05, 0.1), fov: 42, nearClip: 1, farClip: 600 });
app.root.addChild(cam);
let focus = 0;

let acc = 0, frames = 0, since = performance.now(), fps = 0;
app.on("update", (dt) => {
  acc += Math.min(dt, 0.1);
  while (acc >= STEP) {
    game.step(STEP);
    acc -= STEP;
  }
  const place = (e, s, lean) => {
    e.setPosition(s.x, 0, s.y);
    e.setEulerAngles(lean * Math.min(1, Math.hypot(s.vx ?? 0, s.vy ?? 0) / 25), (-s.face * 180) / Math.PI, 0);
  };
  game.skaters.forEach((s, i) => place(skaters[i], s, s.down > 0 ? 80 : 0));
  game.goalies.forEach((s, i) => place(goalies[i], s, 0));
  puck.setPosition(game.puck.x, Math.max(0.3, game.puck.z), game.puck.y);
  focus += (game.puck.x - focus) * Math.min(1, dt * 2.5);
  cam.setPosition(focus * 0.7, 62, 92);
  cam.lookAt(focus * 0.9, 0, 4);
  frames++;
  const now = performance.now();
  if (now - since >= 500) {
    fps = (frames * 1000) / (now - since);
    frames = 0;
    since = now;
    hud.textContent = `Ice Storm 3D spike · ${fps.toFixed(0)} fps · ${game.score[0]}–${game.score[1]} · period ${Math.min(game.period, 3)} · ${game.phase}`;
    window.__spike = { fps, score: game.score, phase: game.phase, drawCalls: app.stats?.drawCalls?.total ?? null };
  }
});
app.start();
window.__spike = { fps: 0, score: [0, 0], phase: "starting" };
