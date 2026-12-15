// Ice Storm 3D, the stand-alone preview: the real game (src/hockey.mjs) steps as it always does, and
// view.mjs draws it. Computer against computer, so it runs by itself.
//   ?me=monroe&them=tupelo picks the teams (any of the 14); press C for another camera.
//   ?model=basic draws the built-in shapes; ?model=/web/3d/models/yours.glb uses a model of your own
//   (see models/README.md); &yaw=90 turns it, &size=6.4 sets its height in feet.
//   ?lab=1 stands the skaters in a row for judging the gear; ?cam=close-up starts on a close camera.
import { makeHockey, RINK } from "/src/hockey.mjs";
import { createView } from "./view.mjs";

const KITS = {
  monroe: { city: "Monroe", name: "Moccasins", ab: "MON", c: ["#006747", "#f3d03e", "#101214"] },
  tupelo: { city: "Tupelo", name: "T-Rex", ab: "TUP", c: ["#00b388", "#981e97", "#eada24"] },
  lakecharles: { city: "Lake Charles", name: "Ice Pirates", ab: "LCH", c: ["#753bbd", "#509e2f", "#f3d03e"] },
  alexandria: { city: "Alexandria", name: "Warthogs", ab: "ALX", c: ["#d50032", "#101214", "#97999b"] },
  arkansas: { city: "Arkansas", name: "GlacierCats", ab: "ARK", c: ["#fe5000", "#101214", "#ffbf3f"] },
  abilene: { city: "Abilene", name: "Aviators", ab: "ABI", c: ["#284734", "#ef3340", "#fbe122"] },
  amarillo: { city: "Amarillo", name: "Rattlers", ab: "AMA", c: ["#071d49", "#5d2a2c", "#ffd100"] },
  centraltexas: { city: "Central Texas", name: "Stampede", ab: "CTX", c: ["#da291c", "#101214", "#ffa400"] },
  elpaso: { city: "El Paso", name: "Buzzards", ab: "ELP", c: ["#7d55c7", "#101214", "#ffcd00"] },
  fortworth: { city: "Fort Worth", name: "Brahmas", ab: "FTW", c: ["#753bbd", "#009a44", "#101214"] },
  lubbock: { city: "Lubbock", name: "Cotton Kings", ab: "LUB", c: ["#001489", "#ffc72c", "#101214"] },
  newmexico: { city: "New Mexico", name: "Scorpions", ab: "NMX", c: ["#d50032", "#101214", "#fdda25"] },
  sanangelo: { city: "San Angelo", name: "Outlaws", ab: "SNA", c: ["#ff6720", "#101214", "#007a33"] },
  waco: { city: "Waco", name: "Wizards", ab: "WAC", c: ["#5c068c", "#00778b", "#d50032"] },
};
const q = new URLSearchParams(location.search);
const home = KITS[q.get("me")] ? q.get("me") : "monroe";
const away = KITS[q.get("them")] && q.get("them") !== home ? q.get("them") : home === "lakecharles" ? "monroe" : "lakecharles";
const TEAM = [KITS[home], KITS[away]];
const game = makeHockey({ seed: Number(q.get("seed")) || 7, level: 1, periodLen: 180, human: false });

const hud = document.getElementById("hud");
const cams = document.getElementById("cams");
hud.innerHTML = `<b class="t0" style="background:${TEAM[0].c[0]};color:${TEAM[0].c[1]}">${TEAM[0].ab}</b><b id="s0">0</b><span id="mid"></span><b id="s1">0</b><b class="t1" style="background:${TEAM[1].c[0]};color:${TEAM[1].c[1]}">${TEAM[1].ab}</b><span id="fps"></span>`;
const [s0, s1, mid, fpsEl] = ["s0", "s1", "mid", "fps"].map((i) => document.getElementById(i));
const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

window.__spike = { fps: 0, score: [0, 0], phase: "starting" };
const view = await createView({
  canvas: document.getElementById("c"),
  RINK,
  teams: TEAM,
  getGame: () => game,
  stepGame: true,
  fill: true,
  cameraKey: "KeyC",
  query: location.search,
  onCamera: (name) => (cams.textContent = `Camera: ${name} (C)`),
  onTick: (g) => {
    s0.textContent = g.score[0];
    s1.textContent = g.score[1];
    mid.textContent = `${g.period > 3 ? "OT" : `P${g.period}`}  ${clock(g.clock)}`;
  },
  onFrame: ({ fps, game: g, drawCalls, model, modelNote }) => {
    fpsEl.textContent = `${fps.toFixed(0)} fps`;
    window.__spike = { fps, model, modelNote, score: g.score, phase: g.phase, drawCalls };
  },
});
cams.textContent = `Camera: ${view.camera()} (C)`;
window.__rigs = view.rigs;
