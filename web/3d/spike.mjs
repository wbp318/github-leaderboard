// Ice Storm 3D, the art pass: the real game (src/hockey.mjs) steps as it always does, and PlayCanvas
// only draws it. Computer against computer, so it runs by itself. Nothing here changes the game.
//   ?me=monroe&them=tupelo picks the teams (any of the 14); press C for another camera.
//   ?model=/web/3d/models/player.glb uses a rigged player model for every skater (see models/README.md);
//   &yaw=90 turns it if it faces the wrong way, &size=6.4 is its height in feet.
import * as pc from "/node_modules/playcanvas/build/playcanvas.min.mjs";
import { makeHockey, RINK } from "/src/hockey.mjs";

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
const ids = Object.keys(KITS);
const home = KITS[q.get("me")] ? q.get("me") : "monroe";
const away = KITS[q.get("them")] && q.get("them") !== home ? q.get("them") : home === "lakecharles" ? "monroe" : "lakecharles";
const TEAM = [KITS[home], KITS[away]];

const STEP = 1 / 60;
const canvas = document.getElementById("c");
const app = new pc.Application(canvas, {});
app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
app.setCanvasResolution(pc.RESOLUTION_AUTO);
app.graphicsDevice.maxPixelRatio = Math.min(window.devicePixelRatio || 1, 2);
try {
  app.scene.rendering.toneMapping = pc.TONEMAP_ACES;
} catch {}
app.scene.ambientLight = new pc.Color(0.24, 0.27, 0.34);

// ---------------------------------------------------------------- helpers
const col = (hex) => new pc.Color().fromString(hex);
const mat = (hex, o = {}) => {
  const m = new pc.StandardMaterial();
  m.diffuse = col(hex);
  m.useMetalness = true;
  m.metalness = 0;
  m.gloss = 0.35;
  Object.assign(m, o);
  m.update();
  return m;
};
const glass = (opacity, hex = "#bfe3ff") => mat(hex, { opacity, blendType: pc.BLEND_NORMAL, gloss: 0.95, depthWrite: false, cull: pc.CULLFACE_NONE });
const add = (parent, shape, material, pos = [0, 0, 0], scale = [1, 1, 1], rot = [0, 0, 0], shadows = true) => {
  const e = new pc.Entity();
  e.addComponent("render", { type: shape, material, castShadows: shadows, receiveShadows: true });
  e.setLocalPosition(...pos);
  e.setLocalScale(...scale);
  e.setLocalEulerAngles(...rot);
  parent.addChild(e);
  return e;
};
const node = (parent, pos = [0, 0, 0], rot = [0, 0, 0]) => {
  const e = new pc.Entity();
  e.setLocalPosition(...pos);
  e.setLocalEulerAngles(...rot);
  parent.addChild(e);
  return e;
};
const texOf = (canvasEl, { aniso = 8, repeat = false } = {}) => {
  const t = new pc.Texture(app.graphicsDevice, {
    width: canvasEl.width, height: canvasEl.height, format: pc.PIXELFORMAT_SRGBA8, mipmaps: true,
    minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR,
    addressU: repeat ? pc.ADDRESS_REPEAT : pc.ADDRESS_CLAMP_TO_EDGE, addressV: repeat ? pc.ADDRESS_REPEAT : pc.ADDRESS_CLAMP_TO_EDGE,
  });
  t.anisotropy = aniso;
  t.setSource(canvasEl);
  return t;
};
const canvasOf = (w, h, draw) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  return c;
};
let seed = 12345;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// ---------------------------------------------------------------- an optional player model
// A glTF/GLB with a skeleton and animations replaces the built-in shapes. Its height is scaled to
// SIZE feet; the clips named like idle/glide/skate/run/walk are played by the skater's speed.
// With no ?model=, the CC0 humanoid in models/humanoid (Quaternius, Universal Base Characters) is
// used; ?model=basic draws the built-in shapes, and any other URL is a GLB of your own.
const HUMANOID = "/web/3d/models/humanoid/humanoid.gltf";
const modelUrl = q.get("model") === "basic" ? null : q.get("model") || HUMANOID;
const isHumanoid = modelUrl === HUMANOID;
const MODEL_YAW = Number(q.get("yaw")) || 0;
const MODEL_SIZE = Number(q.get("size")) || 6.4;
let modelAsset = null;
let modelNote = "";
const modelThere = modelUrl ? await fetch(modelUrl, { method: "HEAD" }).then((r) => r.ok, () => false) : false;
if (modelUrl && !modelThere) modelNote = `no model at ${modelUrl}; drawing the built-in players`;
if (modelThere) {
  modelAsset = await new Promise((resolve) => {
    setTimeout(() => resolve(null), 15000);
    const a = new pc.Asset("player", "container", { url: modelUrl });
    a.once("load", () => resolve(a));
    a.once("error", (e) => {
      modelNote = `model failed to load: ${e}`;
      resolve(null);
    });
    app.assets.add(a);
    app.assets.load(a);
  });
  if (modelAsset && !modelAsset.resource) modelAsset = null;
}
const clipFor = (names, want) => names.findIndex((n) => want.test(n));

const world = new pc.Entity("world");
app.root.addChild(world);
const L = RINK.L, W = RINK.W, R = RINK.R;

// ---------------------------------------------------------------- the ice
// One painted surface for the whole rink: scratches, the lines, circles, dots, creases, a logo.
const PX = 10; // pixels per foot
const iceCanvas = canvasOf(L * 2 * PX, W * 2 * PX, (g, w, h) => {
  const X = (x) => (x + L) * PX, Y = (y) => (y + W) * PX;
  g.fillStyle = "#12171f";
  g.fillRect(0, 0, w, h);
  g.save();
  g.beginPath();
  g.roundRect(0, 0, w, h, R * PX);
  g.clip();
  g.fillStyle = "#e8f2f9";
  g.fillRect(0, 0, w, h);
  const grd = g.createRadialGradient(w / 2, h / 2, 40, w / 2, h / 2, w * 0.6);
  grd.addColorStop(0, "rgba(255,255,255,0.55)");
  grd.addColorStop(1, "rgba(150,185,215,0.25)");
  g.fillStyle = grd;
  g.fillRect(0, 0, w, h);
  g.lineCap = "round";
  for (let i = 0; i < 1400; i++) {
    g.strokeStyle = rnd() < 0.5 ? "rgba(255,255,255,0.35)" : "rgba(120,160,200,0.14)";
    g.lineWidth = 0.6 + rnd() * 1.4;
    const x = rnd() * w, y = rnd() * h, a = rnd() * Math.PI * 2, len = 30 + rnd() * 160, bend = (rnd() - 0.5) * 60;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a) * len * 0.5 + bend, y + Math.sin(a) * len * 0.5 - bend, x + Math.cos(a) * len, y + Math.sin(a) * len);
    g.stroke();
  }
  const red = "rgba(200,40,45,0.88)", blue = "rgba(35,90,200,0.85)";
  const line = (x, color, wd) => {
    g.fillStyle = color;
    g.fillRect(X(x) - (wd * PX) / 2, 0, wd * PX, h);
  };
  line(0, red, 1);
  line(-RINK.BLUE, blue, 1);
  line(RINK.BLUE, blue, 1);
  line(-RINK.GOAL, red, 0.35);
  line(RINK.GOAL, red, 0.35);
  g.strokeStyle = blue;
  g.lineWidth = 0.35 * PX;
  g.beginPath();
  g.arc(X(0), Y(0), 15 * PX, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = blue;
  g.beginPath();
  g.arc(X(0), Y(0), 0.8 * PX, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = red;
  g.fillStyle = red;
  for (const sx of [1, -1]) for (const sy of [1, -1]) {
    const cx = sx * RINK.DOTX, cy = sy * RINK.DOTY;
    g.lineWidth = 0.35 * PX;
    g.beginPath();
    g.arc(X(cx), Y(cy), 15 * PX, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.arc(X(cx), Y(cy), 1 * PX, 0, Math.PI * 2);
    g.fill();
    g.fillRect(X(cx) - 1.0 * PX, Y(cy) - 17 * PX, 0.2 * PX, 2 * PX);
    g.fillRect(X(cx) + 0.8 * PX, Y(cy) - 17 * PX, 0.2 * PX, 2 * PX);
    g.fillRect(X(cx) - 1.0 * PX, Y(cy) + 15 * PX, 0.2 * PX, 2 * PX);
    g.fillRect(X(cx) + 0.8 * PX, Y(cy) + 15 * PX, 0.2 * PX, 2 * PX);
    const nx = sx * RINK.NDOTX, ny = sy * RINK.NDOTY;
    g.beginPath();
    g.arc(X(sx * RINK.NDOTX), Y(sy * RINK.DOTY), 0.9 * PX, 0, Math.PI * 2);
    g.fill();
    void nx;
    void ny;
  }
  for (const sx of [1, -1]) {
    g.fillStyle = "rgba(120,190,255,0.55)";
    g.strokeStyle = red;
    g.lineWidth = 0.3 * PX;
    g.beginPath();
    g.arc(X(sx * RINK.GOAL), Y(0), RINK.CREASE * PX, sx > 0 ? Math.PI / 2 : -Math.PI / 2, sx > 0 ? (3 * Math.PI) / 2 : Math.PI / 2);
    g.closePath();
    g.fill();
    g.stroke();
  }
  g.save();
  g.translate(X(0), Y(0));
  g.fillStyle = "rgba(35,90,200,0.28)";
  g.font = `900 ${5 * PX}px system-ui, sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("ICE STORM", 0, 0);
  g.restore();
  g.restore();
});
const iceMat = mat("#ffffff", { gloss: 0.88, metalness: 0.08, diffuseMap: texOf(iceCanvas, { aniso: 16 }) });
add(world, "plane", iceMat, [0, 0, 0], [L * 2, 1, W * 2], [0, 0, 0], false).render.castShadows = false;

// ---------------------------------------------------------------- boards, glass, goals
// The outline is a rounded rectangle, as the engine's boards are (corner radius R).
const outline = [];
const corner = (cx, cy, a0) => {
  for (let i = 0; i <= 8; i++) {
    const a = a0 + (i / 8) * (Math.PI / 2);
    outline.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R]);
  }
};
corner(L - R, W - R, 0);
corner(-(L - R), W - R, Math.PI / 2);
corner(-(L - R), -(W - R), Math.PI);
corner(L - R, -(W - R), (3 * Math.PI) / 2);
const dasher = mat("#f6f8fa", { gloss: 0.5 });
const kick = mat("#d3a21a", { gloss: 0.5 });
const glassMat = glass(0.14);
for (let i = 0; i < outline.length; i++) {
  const [ax, az] = outline[i], [bx, bz] = outline[(i + 1) % outline.length];
  const len = Math.hypot(bx - ax, bz - az);
  if (len < 0.05) continue;
  const mx = (ax + bx) / 2, mz = (az + bz) / 2, yaw = (-Math.atan2(bz - az, bx - ax) * 180) / Math.PI;
  const out = Math.atan2(mx, mz);
  void out;
  add(world, "box", dasher, [mx, 1.7, mz], [len + 0.15, 3.4, 0.7], [0, yaw, 0]);
  add(world, "box", kick, [mx, 0.35, mz], [len + 0.15, 0.7, 0.8], [0, yaw, 0]);
  add(world, "box", glassMat, [mx, 6.6, mz], [len + 0.15, 6.4, 0.12], [0, yaw, 0], false);
  add(world, "box", mat("#9aa5b1", { gloss: 0.7, metalness: 0.7 }), [mx, 9.8, mz], [len + 0.15, 0.25, 0.3], [0, yaw, 0], false);
}
const post = mat("#d9262c", { gloss: 0.7 });
const net = mat("#f4f6f8", { opacity: 0.32, blendType: pc.BLEND_NORMAL, depthWrite: false, cull: pc.CULLFACE_NONE });
for (const sx of [1, -1]) {
  const gx = sx * RINK.GOAL;
  const g = node(world, [gx, 0, 0]);
  add(g, "cylinder", post, [0, 2, RINK.MOUTH], [0.45, 4, 0.45]);
  add(g, "cylinder", post, [0, 2, -RINK.MOUTH], [0.45, 4, 0.45]);
  add(g, "cylinder", post, [0, 4, 0], [0.45, RINK.MOUTH * 2, 0.45], [90, 0, 0]);
  add(g, "box", net, [sx * 2.1, 2, 0], [4.2, 4, RINK.MOUTH * 2], [0, 0, 0], false);
  add(g, "box", mat("#14181d"), [sx * 4.1, 2, 0], [0.2, 4, RINK.MOUTH * 2 + 0.4]);
  add(g, "box", net, [sx * 2.1, 4.02, 0], [4.2, 0.05, RINK.MOUTH * 2], [0, 0, 0], false);
}

// ---------------------------------------------------------------- the arena: stands, crowd, lights
const crowdCanvas = canvasOf(1024, 256, (g, w, h) => {
  g.fillStyle = "#0b0f18";
  g.fillRect(0, 0, w, h);
  const hues = [TEAM[0].c[0], TEAM[0].c[1], TEAM[1].c[0], "#d8dde3", "#3a4252", "#222a38", "#5b6575"];
  for (let r = 0; r < 16; r++) {
    for (let x = -10; x < w + 10; x += 13) {
      const px = x + (r % 2 ? 6 : 0) + (rnd() - 0.5) * 3, py = 8 + r * 15 + (rnd() - 0.5) * 2;
      g.fillStyle = hues[(rnd() * hues.length) | 0];
      g.globalAlpha = 0.55 + rnd() * 0.45;
      g.beginPath();
      g.arc(px, py, 4.2, 0, Math.PI * 2);
      g.fill();
      g.fillRect(px - 4.5, py + 3, 9, 7);
    }
  }
  g.globalAlpha = 1;
});
// A stand is 30 ft up its slope; the crowd texture is 4:1, so it repeats every 120 ft along it, which
// keeps each fan round, not stretched.
const crowdTex = texOf(crowdCanvas, { repeat: true });
const stand = (pos, yaw, w) => {
  const m = mat("#000000", { emissive: col("#ffffff"), emissiveMap: crowdTex, emissiveIntensity: 0.42 });
  m.emissiveMapTiling = new pc.Vec2(w / 120, 1);
  m.update();
  const e = add(node(world, pos, [0, yaw, 0]), "box", m, [0, 0, 0], [w, 0.5, 30], [-38, 0, 0], false);
  e.render.receiveShadows = false;
};
// The far side and both ends; the near side stays open, where the cameras are.
stand([0, 17, -(W + 24)], 0, L * 2 + 60);
stand([L + 22, 17, 0], -90, W * 2 + 40);
stand([-(L + 22), 17, 0], 90, W * 2 + 40);
const rig = mat("#ffffff", { emissive: col("#fff6e0"), emissiveIntensity: 2 });
for (const x of [-70, -35, 0, 35, 70]) {
  for (const z of [-22, 22]) {
    add(world, "box", rig, [x, 46, z], [8, 0.6, 3], [0, 0, 0], false);
    const s = new pc.Entity();
    s.addComponent("light", { type: "spot", color: col("#fff4e0"), intensity: 0.85, range: 130, innerConeAngle: 38, outerConeAngle: 62, castShadows: false });
    s.setPosition(x, 46, z);
    app.root.addChild(s);
  }
}
const sun = new pc.Entity();
sun.addComponent("light", { type: "directional", color: col("#fff1dd"), intensity: 0.4, castShadows: true, shadowDistance: 280, shadowResolution: 2048, shadowBias: 0.25, normalOffsetBias: 0.05 });
sun.setEulerAngles(62, 198, 0);
app.root.addChild(sun);

// ---------------------------------------------------------------- the players
const numTex = new Map();
function numberTexture(num, trim) {
  const k = `${num}|${trim}`;
  if (!numTex.has(k)) {
    numTex.set(k, texOf(canvasOf(128, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.fillStyle = trim;
      g.font = "900 100px system-ui, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.strokeStyle = "rgba(0,0,0,0.55)";
      g.lineWidth = 8;
      g.strokeText(String(num), w / 2, h / 2 + 4);
      g.fillText(String(num), w / 2, h / 2 + 4);
    }), { aniso: 4 }));
  }
  return numTex.get(k);
}
const SKIN = ["#e0b48a", "#c68e63", "#8d5a3b", "#f0c8a0"];
function makeModelSkater(s, goalie) {
  const kit = TEAM[s.team];
  const root = node(world);
  const body = node(root);
  const inst = modelAsset.resource.instantiateRenderEntity({ castShadows: true, receiveShadows: true });
  body.addChild(inst);
  // Scale to the wanted height, stand it on the ice, and tint the jersey in the team's colour.
  const boxes = inst.findComponents("render").flatMap((r) => r.meshInstances.map((m) => m.aabb));
  let lo = Infinity, hi = -Infinity;
  for (const b of boxes) {
    lo = Math.min(lo, b.center.y - b.halfExtents.y);
    hi = Math.max(hi, b.center.y + b.halfExtents.y);
  }
  const k = (MODEL_SIZE * (goalie ? 1.1 : 1)) / Math.max(0.01, hi - lo);
  inst.setLocalScale(k, k, k);
  inst.setLocalPosition(0, -lo * k, 0);
  inst.setLocalEulerAngles(0, MODEL_YAW, 0);
  for (const r of inst.findComponents("render")) {
    r.meshInstances.forEach((mi) => {
      const m = mi.material.clone();
      if (/jersey|shirt|uniform|cloth|torso|body/i.test(m.name || "")) {
        m.diffuse = col(kit.c[0]);
        m.update();
      }
      mi.material = m;
    });
  }
  const clips = modelAsset.resource.animations ?? [];
  const names = clips.map((c) => c.name || c.resource?.name || "");
  const pick = {
    idle: clipFor(names, /idle|stand|rest/i),
    move: clipFor(names, /skate|glide|run|walk|jog/i),
  };
  if (clips.length) {
    inst.addComponent("anim", { activate: true });
  }
  return { root, body, model: true, inst, clips, pick, playing: -1 };
}
// ---------------------------------------------------------------- the humanoid, dressed for hockey
// The body is a rigged, textured CC0 character with no animation. Each skater gets its own copy,
// hockey gear fitted to its bones (helmet, jersey, pants, socks, skates, gloves, a stick), and the
// skeleton is posed in code from the game's own state. The character faces +Z, and the game's
// forward is +X, so it is turned 90 degrees under the skater's root.
const BONES = ["pelvis", "spine_01", "spine_02", "spine_03", "Head", "upperarm_l", "upperarm_r", "lowerarm_l", "lowerarm_r", "hand_l", "hand_r", "thigh_l", "thigh_r", "calf_l", "calf_r", "foot_l", "foot_r", "ball_l", "ball_r"];
let FLEX = null; // how to turn each bone so its end moves forward (found once, from the first skater)
const AXES = [new pc.Vec3(1, 0, 0), new pc.Vec3(0, 1, 0), new pc.Vec3(0, 0, 1)];
function detectFlex(rig) {
  const out = {};
  const probe = (bone, distal, dir) => {
    const b = rig.bone[bone], d = rig.bone[distal];
    const rest = b.getLocalRotation().clone();
    b.syncHierarchy();
    const base = d.getPosition().clone();
    let best = { score: -1e9, axis: AXES[0], sign: 1 };
    for (const axis of AXES) for (const sign of [1, -1]) {
      b.setLocalRotation(rest.clone().mul(new pc.Quat().setFromAxisAngle(axis, sign * 15)));
      b.syncHierarchy();
      const delta = d.getPosition().clone().sub(base);
      const score = delta.dot(dir);
      if (score > best.score) best = { score, axis, sign };
    }
    b.setLocalRotation(rest);
    b.syncHierarchy();
    return best;
  };
  const fwd = new pc.Vec3(1, 0, 0), up = new pc.Vec3(0, 1, 0), back = new pc.Vec3(-1, 0, 0);
  for (const sd of ["l", "r"]) {
    out[`thigh_${sd}`] = probe(`thigh_${sd}`, `foot_${sd}`, fwd);
    out[`calf_${sd}`] = probe(`calf_${sd}`, `foot_${sd}`, back);
    out[`foot_${sd}`] = probe(`foot_${sd}`, `ball_${sd}`, up);
    out[`upperarm_${sd}`] = probe(`upperarm_${sd}`, `hand_${sd}`, fwd);
    out[`lowerarm_${sd}`] = probe(`lowerarm_${sd}`, `hand_${sd}`, fwd);
    out[`down_${sd}`] = probe(`upperarm_${sd}`, `hand_${sd}`, new pc.Vec3(0, -1, 0));
  }
  for (const n of ["spine_01", "spine_02", "spine_03"]) out[n] = probe(n, "Head", fwd);
  out.Head = probe("Head", "Head", fwd);
  return out;
}
// The number's plane faces backward (-X), with its text upright when seen from behind.
const BACK_EULER = (() => {
  const e = new pc.Quat().setFromEulerAngles(90, 0, 0).mul(new pc.Quat().setFromEulerAngles(0, 0, 90)).getEulerAngles();
  return [e.x, e.y, e.z];
})();
function makeHumanoid(s, goalie) {
  const kit = TEAM[s.team];
  // Pants in the darkest of the kit's colours.
  const lum = (hex) => {
    const c = col(hex);
    return 0.3 * c.r + 0.59 * c.g + 0.11 * c.b;
  };
  const [main, trim] = [kit.c[0], kit.c[1]];
  const dark = [...kit.c, "#101214"].sort((a, b) => lum(a) - lum(b))[0];
  const sMain = mat(main, { gloss: 0.4 }), sTrim = mat(trim, { gloss: 0.4 }), sDark = mat(dark, { gloss: 0.45 });
  const sPad = mat(goalie ? "#f3f5f7" : dark, { gloss: 0.5 });
  const root = node(world);
  const body = node(root);
  const inst = modelAsset.resource.instantiateRenderEntity({ castShadows: true, receiveShadows: true });
  body.addChild(inst);
  const m = (goalie ? 7.9 : 7.3) / 1.81; // feet per metre
  inst.setLocalScale(m, m, m);
  inst.setLocalEulerAngles(0, 90 + (Number(q.get("yaw")) || 0), 0);
  root.syncHierarchy();
  const bone = {}, rest = {};
  for (const n of BONES) {
    bone[n] = inst.findByName(n);
    rest[n] = bone[n].getLocalRotation().clone();
  }
  const P = (n) => bone[n].getPosition().clone();
  // A world offset from the character's own right, up, and forward.
  const W = (right, up, fwd) => new pc.Vec3(fwd * m, up * m, -right * m);
  const fit = (boneName, e) => {
    root.addChild(e);
    root.syncHierarchy();
    const rel = new pc.Mat4().copy(bone[boneName].getWorldTransform()).invert().mul(e.getWorldTransform());
    e.reparent(bone[boneName]);
    e.setLocalPosition(rel.getTranslation());
    e.setLocalRotation(new pc.Quat().setFromMat4(rel));
    e.setLocalScale(rel.getScale());
  };
  const piece = (boneName, shape, material, pos, scale, euler = [0, 0, 0], shadows = true) => {
    const e = new pc.Entity();
    e.addComponent("render", { type: shape, material, castShadows: shadows, receiveShadows: true });
    e.setPosition(pos);
    e.setEulerAngles(...euler);
    e.setLocalScale(...scale);
    fit(boneName, e);
    return e;
  };
  // A capsule laid along a limb, from one bone to the next.
  const limb = (boneName, a, b, radius, material, longer = 1) => {
    const pa = P(a), pb = P(b), len = pa.distance(pb) * longer;
    const pivot = new pc.Entity();
    root.addChild(pivot);
    pivot.setPosition(pa.clone().add(pb).mulScalar(0.5));
    pivot.lookAt(pb);
    add(pivot, "capsule", material, [0, 0, 0], [radius * 2 * m, len + radius * 2 * m, radius * 2 * m], [90, 0, 0]);
    fit(boneName, pivot);
  };
  // Helmet and visor.
  const hc = P("Head").add(W(0, 0.1, 0.01));
  piece("Head", "sphere", mat(goalie ? trim : main, { gloss: 0.75 }), hc, [0.3 * m, 0.285 * m, 0.27 * m]);
  if (goalie) piece("Head", "sphere", mat("#f3f5f7", { gloss: 0.7 }), hc.clone().add(W(0, -0.02, 0.025)), [0.285 * m, 0.3 * m, 0.265 * m]);
  else piece("Head", "box", mat("#9fc8e6", { opacity: 0.4, blendType: pc.BLEND_NORMAL, gloss: 0.95 }), hc.clone().add(W(0, -0.03, 0.125)), [0.02 * m, 0.1 * m, 0.19 * m], [0, 0, 6], false);
  // Jersey: chest, hem, sleeves, shoulders; and the number on the back.
  const chest = P("spine_02").add(W(0, 0.06, 0));
  piece("spine_02", "sphere", sMain, chest.clone().add(W(0, 0.07, 0)), [0.33 * m, 0.8 * m, 0.52 * m]);
  piece("spine_01", "cylinder", sMain, P("spine_01").add(W(0, 0.0, 0)), [0.3 * m, 0.3 * m, 0.46 * m]);
  piece("spine_01", "cylinder", sTrim, P("spine_01").add(W(0, -0.13, 0)), [0.31 * m, 0.04 * m, 0.47 * m]);
  piece("spine_03", "cylinder", sTrim, P("spine_03").add(W(0, 0.0, 0)), [0.285 * m, 0.035 * m, 0.45 * m]);
  const numMap = numberTexture(s.num, trim);
  piece("spine_02", "plane", mat("#ffffff", { emissive: col("#ffffff"), emissiveMap: numMap, diffuseMap: numMap, opacityMap: numMap, opacityMapChannel: "a", blendType: pc.BLEND_NORMAL, depthWrite: false }), chest.clone().add(W(0, 0.04, -0.175)), [0.3 * m, 1, 0.3 * m], BACK_EULER, false);
  for (const sd of ["l", "r"]) {
    piece(`upperarm_${sd}`, "sphere", sMain, P(`upperarm_${sd}`), [0.13 * m, 0.13 * m, 0.13 * m]);
    limb(`upperarm_${sd}`, `upperarm_${sd}`, `lowerarm_${sd}`, 0.05, sMain);
    limb(`lowerarm_${sd}`, `lowerarm_${sd}`, `hand_${sd}`, 0.042, sMain, 0.85);
    piece(`hand_${sd}`, "sphere", sDark, P(`hand_${sd}`).add(W(0, -0.02, 0.01)), [0.115 * m, 0.1 * m, 0.1 * m]);
    // Pants, socks, and skates.
    limb(`thigh_${sd}`, `thigh_${sd}`, `calf_${sd}`, goalie ? 0.105 : 0.078, sDark, 1.15);
    limb(`calf_${sd}`, `calf_${sd}`, `foot_${sd}`, goalie ? 0.105 : 0.052, goalie ? sPad : sMain);
    const f = P(`foot_${sd}`);
    piece(`foot_${sd}`, "box", mat("#14181d", { gloss: 0.6 }), f.clone().add(W(0, -0.035, 0.075)), [0.33 * m, 0.14 * m, 0.1 * m]);
    piece(`foot_${sd}`, "box", mat("#d6dee7", { gloss: 0.95, metalness: 0.9 }), f.clone().add(W(0, -0.115, 0.08)), [0.38 * m, 0.02 * m, 0.016 * m]);
  }
  piece("pelvis", "sphere", sDark, P("pelvis").add(W(0, 0.04, 0)), [0.26 * m, 0.2 * m, 0.38 * m]);
  // The stick: a shaft from the hand to the game's own blade position, and a blade flat on the ice.
  // Both are placed every frame (poseHumanoid), so the blade is always where the puck is carried.
  const hs = s.hand >= 0 ? "r" : "l";
  const stickPivot = node(world);
  const shaft = add(stickPivot, "cylinder", mat("#1b1f26", { gloss: 0.65 }), [0, 0, 0], [0.03 * m, 1, 0.03 * m], [90, 0, 0]);
  const blade = add(world, "box", mat(goalie ? "#d9d9d9" : "#101318", { gloss: 0.5 }), [0, 0.05, 0], [0.34 * m, 0.035 * m, 0.07 * m]);
  void shaft;
  if (goalie) {
    piece(`hand_${hs === "r" ? "l" : "r"}`, "box", mat("#f3f5f7", { gloss: 0.5 }), P(`hand_${hs === "r" ? "l" : "r"}`).add(W(0, 0, 0.06)), [0.07 * m, 0.24 * m, 0.2 * m]);
  }
  const thighLen = P("thigh_l").distance(P("calf_l")), calfLen = P("calf_l").distance(P("foot_l"));
  const rig = { root, body, inst, bone, rest, humanoid: true, goalie, m, thighLen, calfLen, stick: { pivot: stickPivot, shaft, blade, hs } };
  if (!FLEX) FLEX = detectFlex(rig); // at the bind pose, with the skater at the origin facing +X
  return rig;
}
function poseHumanoid(p, s) {
  s = { vx: 0, vy: 0, face: 0, stride: 0, swing: 0, wind: 0, down: 0, hand: 1, ...s };
  const sp = Math.hypot(s.vx, s.vy);
  const k = Math.min(1, sp / 24);
  p.root.setPosition(s.x, 0, s.y);
  p.root.setEulerAngles(0, (-s.face * 180) / Math.PI, 0);
  const turn = (name, deg) => {
    if (LAB && !LAB_POSE) return;
    const f = FLEX[name];
    p.bone[name].setLocalRotation(p.rest[name].clone().mul(new pc.Quat().setFromAxisAngle(f.axis, f.sign * deg)));
  };
  // The rest pose is a T-pose: lower each arm, then swing it forward.
  const arm = (sd, fwdDeg) => {
    const dn = FLEX[`down_${sd}`], fw = FLEX[`upperarm_${sd}`], name = `upperarm_${sd}`;
    const q1 = new pc.Quat().setFromAxisAngle(dn.axis, dn.sign * 66);
    const q2 = new pc.Quat().setFromAxisAngle(fw.axis, fw.sign * fwdDeg);
    p.bone[name].setLocalRotation(p.rest[name].clone().mul(q1).mul(q2));
  };
  const ph = Math.sin(s.stride * 2.3);
  const crouch = p.goalie ? 26 : 12 + 10 * k;
  const hipL = crouch + ph * 22 * k, hipR = crouch - ph * 22 * k;
  const kneeL = crouch * 1.6 + Math.max(0, -ph) * 18 * k, kneeR = crouch * 1.6 + Math.max(0, ph) * 18 * k;
  turn("thigh_l", hipL);
  turn("thigh_r", hipR);
  turn("calf_l", kneeL);
  turn("calf_r", kneeR);
  turn("foot_l", kneeL - hipL);
  turn("foot_r", kneeR - hipR);
  const lean = (p.goalie ? 10 : 8 + 10 * k) + (s.wind > 0 ? 6 : 0);
  turn("spine_01", lean * 0.4);
  turn("spine_02", lean * 0.35);
  turn("spine_03", lean * 0.25);
  turn("Head", -lean * 0.55);
  const swing = s.swing > 0 ? 30 * Math.min(1, s.swing / 0.3) : 0, wind = s.wind > 0 ? -25 * Math.min(1, s.wind) : 0;
  const hold = (s.hand >= 0 ? "r" : "l"), free = hold === "r" ? "l" : "r";
  if (!(LAB && !LAB_POSE)) {
    arm(hold, 30 + swing + wind - ph * 6 * k);
    arm(free, 18 + ph * 8 * k);
  }
  turn(`lowerarm_${hold}`, 55 + swing * 0.5);
  turn(`lowerarm_${free}`, 50);
  // The crouch lowers the hips: the legs' vertical reach, bent, against standing straight.
  const rad = (d) => (d * Math.PI) / 180;
  const reach = (h, kn) => p.thighLen * Math.cos(rad(h)) + p.calfLen * Math.cos(rad(h - kn));
  const drop = Math.max(0, p.thighLen + p.calfLen - Math.max(reach(hipL, kneeL), reach(hipR, kneeR)));
  p.inst.setLocalPosition(0, -drop, 0);
  if (s.down > 0 && !(s.box > 0)) {
    p.body.setLocalEulerAngles(0, 0, -84);
    p.body.setLocalPosition(0, 1.1, 0);
  } else {
    p.body.setLocalEulerAngles(0, 0, 0);
    p.body.setLocalPosition(0, 0, 0);
  }
  // The stick: from the hand to where the game puts the blade, which lies flat on the ice.
  p.root.syncHierarchy();
  const hand = p.bone[`hand_${p.stick.hs}`].getPosition().clone();
  let bx, by;
  if (p.goalie) [bx, by] = [s.x + Math.cos(s.face) * 2.8, s.y + Math.sin(s.face) * 2.8];
  else [bx, by] = game.blade(s);
  const tip = new pc.Vec3(bx, 0.07, by);
  const len = hand.distance(tip);
  p.stick.pivot.setPosition(hand.clone().add(tip).mulScalar(0.5));
  p.stick.pivot.lookAt(tip);
  p.stick.shaft.setLocalScale(0.03 * p.m, len, 0.03 * p.m);
  p.stick.blade.setPosition(bx + Math.cos(s.face) * 0.2, 0.07, by + Math.sin(s.face) * 0.2);
  p.stick.blade.setEulerAngles(0, (-s.face * 180) / Math.PI, 0);
}
function makeSkater(s, goalie) {
  if (modelAsset && isHumanoid) return makeHumanoid(s, goalie);
  if (modelAsset) return makeModelSkater(s, goalie);
  const kit = TEAM[s.team];
  const [main, trim, dark] = [kit.c[0], kit.c[1], kit.c[2] ?? "#101214"];
  const sMain = mat(main, { gloss: 0.45 }), sTrim = mat(trim, { gloss: 0.4 }), sDark = mat(dark, { gloss: 0.5 }), sSkin = mat(SKIN[(s.num + s.team) % SKIN.length], { gloss: 0.5 });
  const pad = mat(goalie ? "#f3f5f7" : dark, { gloss: 0.55 });
  const root = node(world);
  const body = node(root);
  const k = goalie ? 1.2 : 1;
  const hips = node(body, [0, 3.2 * k, 0]);
  // Legs: a thigh and a shin that bends at the knee, a boot, and a steel blade.
  const legs = [-1, 1].map((side) => {
    const hip = node(hips, [0, 0, side * 0.62 * k]);
    const wide = goalie ? 1.45 : 1;
    add(hip, "capsule", sDark, [0, -0.95 * k, 0], [0.95 * k * wide, 2.2 * k, 0.95 * k * wide]);
    const knee = node(hip, [0, -1.9 * k, 0]);
    add(knee, "sphere", pad, [0.25, 0, 0], [0.85 * k * wide, 0.85 * k, 0.85 * k * wide]);
    add(knee, "capsule", pad, [0, -0.95 * k, 0], [0.85 * k * wide, 2.0 * k, 0.85 * k * wide]);
    add(knee, "capsule", mat("#14181d", { gloss: 0.6 }), [0.5, -2.1 * k, 0], [2.2, 0.7, 0.8], [0, 0, 0]);
    add(knee, "box", mat("#d6dee7", { gloss: 0.95, metalness: 0.9 }), [0.55, -2.6 * k, 0], [2.6, 0.1, 0.12]);
    return { hip, knee };
  });
  const torso = node(hips, [0, 0.2, 0]);
  add(torso, "sphere", sMain, [0, 1.7 * k, 0], [1.95 * k, 3.3 * k, 2.8 * k]);
  add(torso, "cylinder", sMain, [0, 0.35 * k, 0], [1.6 * k, 1.3 * k, 2.1 * k]);
  add(torso, "cylinder", sTrim, [0, 0.05 * k, 0], [1.72 * k, 0.28, 2.25 * k]);
  add(torso, "cylinder", sTrim, [0, 0.55 * k, 0], [1.68 * k, 0.2, 2.2 * k]);
  add(torso, "cylinder", sTrim, [0, 2.25 * k, 0], [1.95 * k, 0.2, 2.8 * k]);
  const numMap = numberTexture(s.num, trim);
  add(torso, "plane", mat("#ffffff", { emissive: col("#ffffff"), emissiveMap: numMap, diffuseMap: numMap, opacityMap: numMap, opacityMapChannel: "a", blendType: pc.BLEND_NORMAL, depthWrite: false }), [-0.99 * k, 1.9 * k, 0], [1.5, 1, 1.5], [0, 0, 90], false);
  // Arms: an upper arm, a forearm bent at the elbow, and a glove.
  const arms = [-1, 1].map((side) => {
    const shoulder = node(torso, [0, 2.9 * k, side * 1.55 * k]);
    add(shoulder, "sphere", sMain, [0, 0, 0], [1.2, 1.2, 1.2]);
    add(shoulder, "capsule", sMain, [0, -0.9, 0], [0.85, 2.0, 0.85]);
    const elbow = node(shoulder, [0, -1.8, 0]);
    add(elbow, "capsule", sMain, [0.2, -0.75, 0], [0.75, 1.7, 0.75]);
    add(elbow, "sphere", sDark, [0.35, -1.7, 0], [0.95, 0.95, 0.95]);
    return { shoulder, elbow };
  });
  // The head: a face, a helmet over it, and a clear visor.
  const head = node(torso, [0.1, 3.75 * k, 0]);
  add(head, "sphere", sSkin, [0.15, -0.05, 0], [1.2, 1.3, 1.15]);
  add(head, "sphere", mat(goalie ? trim : main, { gloss: 0.75 }), [-0.05, 0.25, 0], [1.6, 1.35, 1.5]);
  if (goalie) add(head, "sphere", mat("#f3f5f7", { gloss: 0.7 }), [0.25, -0.1, 0], [1.5, 1.45, 1.4]);
  else add(head, "box", mat("#9fc8e6", { opacity: 0.4, blendType: pc.BLEND_NORMAL, gloss: 0.95 }), [0.6, -0.05, 0], [0.12, 0.55, 1.05], [0, 0, 8], false);
  // The stick: a shaft from the hand to the ice and a blade, swung by the game's own swing timer.
  const hand = node(torso, [0.9, 1.2 * k, (s.hand ?? 1) * 1.7 * k]);
  const stick = node(hand, [0, 0, 0], [0, 0, 52]);
  add(stick, "cylinder", mat("#1b1f26", { gloss: 0.65 }), [0, -2.6, 0], [0.2, 5.2, 0.2]);
  add(stick, "box", mat(goalie ? "#d9d9d9" : "#101318", { gloss: 0.5 }), [0.7, -5.25, 0], [1.7, 0.32, 0.22]);
  add(hand, "sphere", sDark, [0, 0, 0], [0.8, 0.8, 0.8]);
  if (goalie) {
    add(torso, "box", mat("#f3f5f7", { gloss: 0.5 }), [0.9, 1.6, -2.6], [0.7, 2.3, 1.7]);
    add(torso, "box", mat("#f3f5f7", { gloss: 0.5 }), [0.7, 2.0, 2.7], [1.3, 1.5, 1.6]);
  }
  return { root, body, hips, legs, torso, arms, stick, head, goalie };
}
const game = makeHockey({ seed: Number(q.get("seed")) || 7, level: 1, periodLen: 180, human: false });
const skaters = game.skaters.map((s) => makeSkater(s, false));
const goalies = game.goalies.map((s) => makeSkater(s, true));

const puckMat = mat("#0b0d10", { gloss: 0.6 });
const puck = add(world, "cylinder", puckMat, [0, 0.3, 0], [1.6, 0.5, 1.6]);
const puckShadow = add(world, "cylinder", mat("#000000", { opacity: 0.35, blendType: pc.BLEND_NORMAL, depthWrite: false }), [0, 0.04, 0], [1.4, 0.02, 1.4], [0, 0, 0], false);

// ---------------------------------------------------------------- cameras
const cam = new pc.Entity();
cam.addComponent("camera", { clearColor: col("#04060b"), fov: 40, nearClip: 1, farClip: 700, toneMapping: pc.TONEMAP_ACES });
app.root.addChild(cam);
const VIEWS = ["broadcast", "end zone", "overhead", "close-up"];
const startView = Math.max(0, VIEWS.indexOf(q.get("cam")));
// ?lab=1 freezes the game and stands the skaters in a row in the model's own pose, for judging the
// fit of the gear; ?lab=1&pose=1 poses them from a sample of the skating pose.
const LAB = q.get("lab") === "1";
const LAB_POSE = q.get("pose") === "1";
let view = startView, focus = 0, fx = 0;
addEventListener("keydown", (e) => {
  if (e.code === "KeyC") {
    view = (view + 1) % VIEWS.length;
    cams.textContent = `Camera: ${VIEWS[view]} (C)`;
  }
});

// ---------------------------------------------------------------- the broadcast bar
const hud = document.getElementById("hud");
const cams = document.getElementById("cams");
cams.textContent = `Camera: ${VIEWS[startView]} (C)`;
hud.innerHTML = `<b class="t0" style="background:${TEAM[0].c[0]};color:${TEAM[0].c[1]}">${TEAM[0].ab}</b><b id="s0">0</b><span id="mid"></span><b id="s1">0</b><b class="t1" style="background:${TEAM[1].c[0]};color:${TEAM[1].c[1]}">${TEAM[1].ab}</b><span id="fps"></span>`;
const [s0, s1, mid, fpsEl] = ["s0", "s1", "mid", "fps"].map((i) => document.getElementById(i));
const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

// ---------------------------------------------------------------- each frame
const lerp = (a, b, t) => a + (b - a) * t;
function poseModel(p, s) {
  const sp = Math.hypot(s.vx, s.vy);
  p.root.setPosition(s.x, 0, s.y);
  p.root.setEulerAngles(0, (-s.face * 180) / Math.PI, 0);
  p.body.setLocalEulerAngles(s.down > 0 && !(s.box > 0) ? 80 : 0, 0, 0);
  const want = sp > 3 && p.pick.move >= 0 ? p.pick.move : p.pick.idle >= 0 ? p.pick.idle : p.pick.move;
  if (want >= 0 && want !== p.playing && p.inst.anim) {
    p.inst.anim.assignAnimation("START", p.clips[want].resource ?? p.clips[want]);
    p.playing = want;
  }
  if (p.inst.anim) p.inst.anim.speed = sp > 3 ? 0.5 + sp / 20 : 1;
}
function pose(p, s, dt, goalie) {
  if (p.humanoid) return poseHumanoid(p, s);
  if (p.model) return poseModel(p, s);
  const sp = Math.hypot(s.vx, s.vy);
  const k = Math.min(1, sp / 24);
  p.root.setPosition(s.x, 0, s.y);
  p.root.setLocalScale(1.3, 1.3, 1.3);
  p.root.setEulerAngles(0, (-s.face * 180) / Math.PI, 0);
  const swing = Math.sin(s.stride * 2.3) * 34 * k;
  const crouch = goalie ? 16 : 10 + 14 * k;
  p.legs[0].hip.setLocalEulerAngles(0, 0, swing - crouch * 0.7);
  p.legs[1].hip.setLocalEulerAngles(0, 0, -swing - crouch * 0.7);
  p.legs[0].knee.setLocalEulerAngles(0, 0, crouch * 1.1 + Math.max(0, -swing) * 0.9);
  p.legs[1].knee.setLocalEulerAngles(0, 0, crouch * 1.1 + Math.max(0, swing) * 0.9);
  p.arms[0].shoulder.setLocalEulerAngles(0, 0, -swing * 0.7 + 8);
  p.arms[1].shoulder.setLocalEulerAngles(0, 0, swing * 0.5 + 8);
  p.arms[0].elbow.setLocalEulerAngles(0, 0, 26);
  p.arms[1].elbow.setLocalEulerAngles(0, 0, 26);
  p.torso.setLocalEulerAngles(0, 0, -crouch);
  p.hips.setLocalPosition(0, (goalie ? 3.0 : 3.35) - 0.55 * (crouch / 24), 0);
  const cock = s.swing > 0 ? 80 * Math.min(1, s.swing / 0.3) : 0;
  p.stick.setLocalEulerAngles(0, 0, 52 + cock * 0.5 - (s.wind > 0 ? 60 * Math.min(1, s.wind) : 0));
  if (s.down > 0 && !(s.box > 0)) {
    p.body.setLocalEulerAngles(0, 0, -84);
    p.body.setLocalPosition(0, 0.9, 0);
  } else {
    p.body.setLocalEulerAngles(0, 0, 0);
    p.body.setLocalPosition(0, 0, 0);
  }
  void dt;
}
let acc = 0, frames = 0, since = performance.now();
app.on("update", (dt) => {
  acc += Math.min(dt, 0.1);
  while (acc >= STEP) {
    if (!LAB) game.step(STEP);
    acc -= STEP;
  }
  if (LAB) {
    game.skaters.forEach((s, i) => Object.assign(s, { x: (i % 5) * 9 - 18, y: i < 5 ? -3 : 3, vx: 0, vy: 0, face: 0, down: 0, stride: 0.5, swing: 0, wind: 0 }));
    game.goalies.forEach((s, i) => Object.assign(s, { x: i ? 30 : -30, y: 0, vx: 0, vy: 0, face: 0 }));
  }
  game.skaters.forEach((s, i) => pose(skaters[i], s, dt, false));
  game.goalies.forEach((s, i) => pose(goalies[i], s, dt, true));
  const pk = game.puck;
  puck.setPosition(pk.x, Math.max(0.3, pk.z + 0.3), pk.y);
  puckShadow.setPosition(pk.x, 0.04, pk.y);
  const sc = Math.max(0.3, 1.4 - pk.z * 0.12);
  puckShadow.setLocalScale(sc, 0.02, sc);
  focus += (pk.x - focus) * Math.min(1, dt * 2.2);
  fx += (pk.y - fx) * Math.min(1, dt * 2.2);
  if (LAB && q.get("zoom") === "1") {
    cam.setPosition(-18 + 0, 4.6, 14);
    cam.lookAt(-18, 3.6, -3);
  } else if (LAB) {
    cam.setPosition(0, 6, 46);
    cam.lookAt(0, 4.2, 0);
  } else if (view === 0) {
    cam.setPosition(focus * 0.72, 66, 112 + fx * 0.1);
    cam.lookAt(focus * 0.92, 0, fx * 0.3 + 2);
  } else if (view === 1) {
    const side = game.att(0) * focus >= 0 ? 1 : -1;
    cam.setPosition(side * (L + 9), 17, fx * 0.4);
    cam.lookAt(focus * 0.5, 2, fx * 0.6);
  } else if (view === 2) {
    cam.setPosition(focus * 0.85, 135, 20);
    cam.lookAt(focus * 0.85, 0, 0);
  } else {
    // Close on the puck carrier (or the skater nearest the puck), from the near side.
    const who = pk.owner ?? game.skaters.reduce((b, k) => (Math.hypot(k.x - pk.x, k.y - pk.y) < Math.hypot(b.x - pk.x, b.y - pk.y) ? k : b));
    cam.setPosition(who.x + 6, 7.5, who.y + 17);
    cam.lookAt(who.x + 2, 4.2, who.y);
  }
  frames++;
  const now = performance.now();
  if (now - since >= 500) {
    const fps = (frames * 1000) / (now - since);
    frames = 0;
    since = now;
    fpsEl.textContent = `${fps.toFixed(0)} fps`;
    window.__spike = { fps, model: !!modelAsset, modelNote, score: game.score, phase: game.phase, drawCalls: app.stats?.drawCalls?.total ?? null };
  }
  s0.textContent = game.score[0];
  s1.textContent = game.score[1];
  mid.textContent = `${game.period > 3 ? "OT" : `P${game.period}`}  ${clock(game.clock)}`;
});
window.__rigs = { skaters, goalies, FLEX: () => FLEX };
app.start();
window.__spike = { fps: 0, score: [0, 0], phase: "starting" };
