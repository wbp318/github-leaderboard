// Ice Storm's hockey (src/hockey.mjs): whole games, the computer on both sides, and the rules a
// player meets first: the boards, the posts and the goal, the goalie, passing, checking, faceoffs,
// and the controls.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeHockey, RINK, boards } from "../src/hockey.mjs";

const STEP = 1 / 60;
const run = (g, secs, each) => {
  for (let i = 0; i < secs / STEP; i++) {
    g.step(STEP);
    each?.(g);
  }
};
const until = (g, ok, secs = 30) => {
  for (let i = 0; i < secs / STEP; i++) {
    g.step(STEP);
    if (ok(g)) return true;
  }
  return false;
};
// Into live play, past the opening faceoff.
const live = (opts = {}) => {
  const g = makeHockey({ seed: 3, human: false, ...opts });
  assert.ok(until(g, (x) => x.phase === "live", 5), "the opening faceoff is won");
  return g;
};
// A rink in a known state: everyone well away, the puck set down where it's wanted.
function clear(g) {
  g.skaters.forEach((s, i) => Object.assign(s, { x: -60 + (i % 5) * 4, y: -38 + Math.floor(i / 5) * 4, vx: 0, vy: 0, cool: 0, down: 0 }));
}

test("whole games, computer against computer, at each level: they finish, with sensible scores and nothing out of the rink", () => {
  for (const level of [0, 1, 2]) {
    for (let seed = 1; seed <= 3; seed++) {
      const g = makeHockey({ seed, level, periodLen: 90, human: false });
      let bad = null;
      run(g, 12 * 60, (x) => {
        const p = x.puck;
        if (!Number.isFinite(p.x + p.y + p.z + p.vx + p.vy)) bad ??= "the puck went to NaN";
        if (Math.abs(p.x) > RINK.L + 0.01 || Math.abs(p.y) > RINK.W + 0.01) bad ??= `the puck left the rink at ${p.x}, ${p.y}`;
        for (const s of [...x.skaters, ...x.goalies]) {
          if (!Number.isFinite(s.x + s.y)) bad ??= "a player went to NaN";
          // A skater serving a penalty is in the box, just past the boards, by design.
          if (!(s.box > 0) && (Math.abs(s.x) > RINK.L || Math.abs(s.y) > RINK.W)) bad ??= `a player left the rink at ${s.x}, ${s.y}`;
        }
      });
      assert.equal(bad, null);
      assert.equal(g.phase, "final", `level ${level}, game ${seed} ends`);
      const goals = g.score[0] + g.score[1];
      assert.ok(goals <= 20, `level ${level}, game ${seed}: ${g.score.join("-")} is a hockey score`);
      assert.ok(g.shots[0] >= g.score[0] && g.shots[1] >= g.score[1], "every goal counts as a shot");
      assert.ok(g.period >= 3, "three periods at least");
      if (g.period === 3) assert.notEqual(g.score[0], g.score[1], "a tie after three goes to overtime");
    }
  }
});

test("over many games both sides score, and an even game is about even", () => {
  const tot = [0, 0];
  for (let seed = 1; seed <= 8; seed++) {
    const g = makeHockey({ seed, level: 1, periodLen: 120, human: false });
    run(g, 15 * 60);
    tot[0] += g.score[0];
    tot[1] += g.score[1];
  }
  assert.ok(tot[0] > 4 && tot[1] > 4, `goals ${tot.join(" to ")}`);
  assert.ok(tot[0] + tot[1] < 8 * 14, `about 3 to 12 goals a game: ${tot[0] + tot[1]} in 8`);
  assert.ok(Math.max(...tot) / Math.min(...tot) < 2.2, `neither side runs away with it: ${tot.join(" to ")}`);
});

test("the boards keep things in, corners included", () => {
  const o = { x: 120, y: 60 };
  assert.ok(boards(o, 1));
  assert.ok(Math.hypot(Math.abs(o.x) - (RINK.L - RINK.R), Math.abs(o.y) - (RINK.W - RINK.R)) <= RINK.R - 1 + 1e-9);
  const side = { x: 10, y: -50 };
  assert.deepEqual(boards(side, 0.5), [0, -1]);
  assert.equal(side.y, -RINK.W + 0.5);
  assert.equal(boards({ x: 0, y: 0 }, 1), null);
});

test("a puck fired into an empty net is a goal for the side attacking it, and the score and shots count it", () => {
  const g = live();
  clear(g);
  const a = g.att(0);
  g.goalies[1].y = 30;
  Object.assign(g.puck, { owner: null, x: a * 70, y: 0, z: 0.5, vx: a * 80, vy: 0, vz: 2, pass: null, shot: null, last: g.skaters[0] });
  g.events.length = 0;
  assert.ok(until(g, (x) => x.phase === "goal", 2));
  assert.deepEqual(g.score, [1, 0]);
  assert.equal(g.shots[0], 1);
  const e = g.events.find((x) => x.k === "goal");
  assert.equal(e.team, 0);
  assert.equal(e.by, g.skaters[0].num);
  assert.ok(until(g, (x) => x.phase === "faceoff", 5), "then a faceoff at centre");
  assert.deepEqual(g.dot, [0, 0]);
});

test("a puck at the post rings off it, and one over the bar isn't a goal", () => {
  const g = live();
  clear(g);
  const a = g.att(0);
  g.goalies[1].y = -30;
  Object.assign(g.puck, { owner: null, x: a * 75, y: RINK.MOUTH + 0.05, z: 0.3, vx: a * 60, vy: 0, vz: 1, pass: null, shot: null });
  g.events.length = 0;
  run(g, 0.6);
  assert.ok(g.events.some((e) => e.k === "post"), "it hits the post");
  assert.deepEqual(g.score, [0, 0]);
  const h = live();
  clear(h);
  h.goalies[1].y = -30;
  Object.assign(h.puck, { owner: null, x: a * 80, y: 0, z: 6, vx: a * 60, vy: 0, vz: 4, pass: null, shot: null });
  run(h, 1.5);
  assert.deepEqual(h.score, [0, 0], "over the bar");
});

test("the goalie stops most shots straight at him", () => {
  let saved = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const g = live({ seed });
    clear(g);
    const a = g.att(0), gl = g.goalies[1];
    Object.assign(gl, { x: a * (RINK.GOAL - 2.2), y: 0, vx: 0, vy: 0 });
    Object.assign(g.puck, { owner: null, x: a * 50, y: 0, z: 1, vx: a * 70, vy: 0, vz: 7, pass: null, last: g.skaters[0] });
    g.puck.shot = { team: 0, by: g.skaters[0], id: 99, oneTimer: false, rebound: false, deflected: false, dist: 39, counted: false };
    run(g, 1);
    if (g.score[0] === 0) saved++;
    assert.equal(g.shots[0], 1, "it counts as a shot either way");
  }
  assert.ok(saved >= 15, `${saved} of 20 saved`);
});

test("a pass reaches an open teammate", () => {
  let got = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const g = live({ seed });
    clear(g);
    const [s, t] = g.skaters;
    Object.assign(s, { x: 0, y: 0, face: 0 });
    Object.assign(t, { x: 30, y: 10 });
    Object.assign(g.puck, { owner: s });
    for (const o of g.skaters.slice(5)) Object.assign(o, { x: -80, y: 30 });
    // The computer passes when it's the right thing to do; here the side's own (you) does it.
    g.human = true;
    g.user = s;
    g.input = { mx: 1, my: 0.33, pass: true, shoot: false, burst: false };
    g.step(STEP);
    g.input = { mx: 0, my: 0, pass: false, shoot: false, burst: false };
    if (until(g, (x) => x.puck.owner === t, 2)) got++;
  }
  assert.ok(got >= 9, `${got} of 10 passes arrive`);
});

test("a check knocks the carrier down and the puck loose", () => {
  const g = makeHockey({ seed: 5, human: true });
  until(g, (x) => x.phase === "live", 5);
  clear(g);
  const me = g.skaters[0], them = g.skaters[5];
  Object.assign(them, { x: 10, y: 0, vx: 0, vy: 0, face: 0 });
  Object.assign(me, { x: 5, y: 0, vx: 18, vy: 0, face: 0 });
  g.puck.owner = them;
  g.user = me;
  g.input = { mx: 1, my: 0, pass: false, shoot: true, burst: false };
  g.events.length = 0;
  run(g, 0.5);
  assert.ok(g.events.some((e) => e.k === "hit"), "a hit");
  assert.ok(them.down > 0, "they go down");
  assert.notEqual(g.puck.owner, them, "and lose the puck");
});

test("you: the stick moves your skater, a tap of shoot is a wrist shot, holding it a slapshot, and a pass hands you the receiver", () => {
  const g = makeHockey({ seed: 9, human: true });
  until(g, (x) => x.phase === "live", 5);
  clear(g);
  const me = g.user;
  Object.assign(me, { x: 0, y: 0, vx: 0, vy: 0 });
  g.puck.owner = me;
  g.input = { mx: 0, my: 1, pass: false, shoot: false, burst: false };
  run(g, 0.5);
  assert.ok(me.y > 2 && me.vy > 5, "up the screen is +y");
  g.events.length = 0;
  g.input = { mx: 0, my: 0, pass: false, shoot: true, burst: false };
  run(g, 0.05);
  g.input.shoot = false;
  g.step(STEP);
  assert.equal(g.events.find((e) => e.k === "shot")?.kind, "wrist");
  g.puck.owner = me;
  me.cool = 0;
  g.events.length = 0;
  g.input.shoot = true;
  run(g, 0.6);
  assert.ok(me.wind > 0.5, "winding up");
  g.input.shoot = false;
  g.step(STEP);
  assert.equal(g.events.find((e) => e.k === "shot")?.kind, "slap");
  // A pass: control goes with it.
  g.puck.owner = me;
  me.cool = 0;
  const mate = g.skaters.find((s) => s.team === 0 && s !== me);
  Object.assign(mate, { x: me.x + 25, y: me.y, vx: 0, vy: 0 });
  g.input = { mx: 1, my: 0, pass: true, shoot: false, burst: false };
  g.step(STEP);
  assert.equal(g.user, mate);
});

test("faceoffs: pass or shoot as the puck lands wins it", () => {
  let won = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const g = makeHockey({ seed, human: true, level: 2 });
    until(g, (x) => x.phase === "drop", 3);
    run(g, 0.3);
    g.input.pass = true;
    g.events.length = 0;
    until(g, (x) => x.phase === "live", 3);
    if (g.events.find((e) => e.k === "won")?.team === 0) won++;
  }
  assert.ok(won >= 8, `${won} of 10 won, at All-Star`);
});

test("the ends change after each period, and a period ends with the horn", () => {
  const g = makeHockey({ seed: 2, periodLen: 5, human: false });
  const a = g.att(0);
  assert.ok(until(g, (x) => x.phase === "break", 15));
  assert.ok(g.events.some((e) => e.k === "horn"));
  assert.ok(until(g, (x) => x.period === 2, 6));
  assert.equal(g.att(0), -a);
  assert.equal(g.clock, 5);
});

test("the daily game is the same all day, differs between days, and never plays a team against itself", async () => {
  const { dailyGame } = await import("../src/hockey.mjs");
  const ids = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l", "m", "n"];
  assert.deepEqual(dailyGame("2026-12-14", ids), dailyGame("2026-12-14", ids));
  const seen = new Set();
  for (let d = 1; d <= 60; d++) {
    const g = dailyGame(`2026-12-${String(d).padStart(2, "0")}`, ids);
    assert.notEqual(g.me, g.them);
    assert.ok(ids.includes(g.me) && ids.includes(g.them));
    assert.ok(Number.isInteger(g.seed) && g.seed > 0);
    seen.add(`${g.me}-${g.them}-${g.seed}`);
  }
  assert.ok(seen.size > 50, "days differ");
  assert.notEqual(dailyGame("2026-12-14", ids).seed, dailyGame("2026-12-15", ids).seed);
  assert.deepEqual(dailyGame("2026-12-14", ["x", "y"]).me === dailyGame("2026-12-14", ["x", "y"]).them, false);
});

test("a one-timer is clean when shot as the pass arrives, and rushed when called early", () => {
  const trial = (distance) => {
    const g = makeHockey({ seed: 4, human: true });
    until(g, (x) => x.phase === "live", 5);
    clear(g);
    const a = g.att(0), me = g.skaters[0], mate = g.skaters[1];
    Object.assign(me, { x: a * 70, y: 12, vx: 0, vy: 0, face: 0 });
    Object.assign(mate, { x: a * (70 - distance), y: -12 });
    g.user = me;
    Object.assign(g.puck, { owner: null, x: me.x - a * distance, y: me.y, z: 0.1, vx: a * 50, vy: 0, vz: 0, pass: { to: me, from: mate, t: g.t }, shot: null });
    g.input = { mx: 0, my: 0, pass: false, shoot: true, burst: false };
    g.events.length = 0;
    g.step(STEP);
    g.input = { mx: 0, my: 0, pass: false, shoot: false, burst: false };
    until(g, (x) => x.events.some((e) => e.k === "shot"), 2);
    return { shot: g.events.find((e) => e.k === "shot"), cue: g.oneTimerCue };
  };
  const late = trial(10);
  assert.equal(late.shot?.oneTimer, true);
  assert.equal(late.shot?.clean, true, "pressed with the puck 0.2 s away: clean");
  const early = trial(45);
  assert.equal(early.shot?.oneTimer, true);
  assert.equal(early.shot?.clean, false, "pressed with the puck 0.9 s away: a rushed one");
});

test("a pass across the slot catches the goalie moving, and his rebounds go to the sides", () => {
  const g = makeHockey({ seed: 6, human: true });
  until(g, (x) => x.phase === "live", 5);
  clear(g);
  const a = g.att(0), gl = g.goalies[1], mate = g.skaters[1], s = g.skaters[0];
  Object.assign(gl, { x: a * (RINK.GOAL - 2.2), y: 0, vx: 0, vy: 0 });
  Object.assign(g.puck, { owner: null, x: a * 66, y: 14, z: 0.1, vx: 0, vy: -50, vz: 0, pass: { to: mate, from: s, t: g.t }, shot: null });
  Object.assign(mate, { x: a * 70, y: -14 });
  g.step(STEP);
  assert.ok(gl.scramble > 0.4, "scrambling");
  // Rebounds: ten saves, each heading to a side rather than straight back out.
  let sides = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const h = makeHockey({ seed, human: true });
    until(h, (x) => x.phase === "live", 5);
    clear(h);
    const gg = h.goalies[1];
    Object.assign(gg, { x: a * (RINK.GOAL - 2.2), y: 0, vx: 0, vy: 0 });
    Object.assign(h.puck, { owner: null, x: a * 70, y: 1.5, z: 1, vx: a * 70, vy: 0, vz: 2, pass: null, last: h.skaters[0] });
    h.puck.shot = { team: 0, by: h.skaters[0], id: 99, oneTimer: 0, rebound: false, deflected: false, dist: 20, counted: false };
    h.events.length = 0;
    run(h, 0.5);
    if (h.events.some((e) => e.k === "save" && !e.held) && Math.abs(h.puck.vy) > 3) sides++;
  }
  assert.ok(sides >= 1, `${sides} rebounds went wide`);
});

test("a long shift tires a line, and the next whistle sends out the other one", async () => {
  const { SHIFT } = await import("../src/hockey.mjs");
  const speedAfter = (shift) => {
    const g = makeHockey({ seed: 3, human: true });
    until(g, (x) => x.phase === "live", 5);
    clear(g);
    const s = g.skaters[2];
    Object.assign(s, { x: -80, y: 0, vx: 0, vy: 0, shift });
    g.user = s;
    g.puck.owner = g.skaters[7];
    let top = 0;
    for (let i = 0; i < 90; i++) {
      g.input = { mx: 1, my: 0, pass: false, shoot: false, burst: false };
      s.shift = shift;
      g.step(STEP);
      top = Math.max(top, Math.hypot(s.vx, s.vy));
    }
    return top;
  };
  const [slow, fresh] = [speedAfter(75), speedAfter(0)];
  assert.ok(slow < fresh * 0.95, `a skater 75 s into a shift is slower (${slow} vs ${fresh})`);

  const g = makeHockey({ seed: 3, human: true });
  until(g, (x) => x.phase === "live", 5);
  const before = g.skaters.map((s) => s.num);
  for (const s of g.skaters) Object.assign(s, { shift: SHIFT + 1, stam: 0.2 });
  g.events.length = 0;
  Object.assign(g.puck, { owner: null, vx: 0, vy: 0, vz: 0, z: 0 });
  assert.ok(until(g, (x) => x.events.some((e) => e.k === "faceoff"), 12), "play stops for a faceoff");
  const after = g.skaters.map((s) => s.num);
  assert.ok(g.events.filter((e) => e.k === "change").length === 2, "both sides change");
  assert.ok(after.every((n, i) => n !== before[i]), "every skater is a new number");
  assert.ok(g.skaters.every((s) => s.stam === 1 && s.shift < 5), "fresh legs");
});

// ---- penalties
// A check by your skater (pressing shoot with no puck) on a skater of theirs, with the puck elsewhere.
function checkOn(seed, { carrier = false } = {}) {
  const g = makeHockey({ seed, human: true });
  until(g, (x) => x.phase === "live", 5);
  clear(g);
  const me = g.skaters[0], them = g.skaters[5];
  Object.assign(them, { x: 10, y: 0, vx: 0, vy: 0, face: 0 });
  Object.assign(me, { x: 5, y: 0, vx: 18, vy: 0, face: 0 });
  Object.assign(g.puck, { owner: carrier ? them : null, x: carrier ? 10 : -60, y: carrier ? 0 : 20, vx: 0, vy: 0, vz: 0, z: 0, last: carrier ? them : null });
  them.puckT = carrier ? g.t : -9; // a skater who has not had the puck lately
  g.user = me;
  g.input = { mx: 1, my: 0, pass: false, shoot: true, burst: false };
  g.events.length = 0;
  run(g, 0.4);
  return { g, me, them };
}

test("a check on a player without the puck can be called interference, and sends the checker to the box", () => {
  let called = null;
  for (let seed = 1; seed <= 40 && !called; seed++) {
    const r = checkOn(seed);
    if (r.g.events.some((e) => e.k === "penalty")) called = r;
  }
  assert.ok(called, "called in 40 tries");
  const e = called.g.events.find((x) => x.k === "penalty");
  assert.equal(e.kind, "interference");
  assert.equal(e.team, 0);
  assert.ok(called.me.box > 0 && called.me.down > 0, "in the box");
  assert.equal(called.g.pen[0].length, 1);
  assert.ok(Math.abs(called.me.y) > RINK.W, "the box is past the boards");
  assert.ok(called.g.events.some((x) => x.k === "whistle"), "play stops");
  assert.notEqual(called.g.user, called.me, "you take over a skater on the ice");
});

test("a clean check on the puck carrier is not a penalty", () => {
  for (let seed = 1; seed <= 25; seed++) {
    const r = checkOn(seed, { carrier: true });
    assert.ok(!r.g.events.some((e) => e.k === "penalty" && e.kind === "interference"), `seed ${seed}`);
  }
});

test("the minor runs out in play, the skater comes back fresh, and a goal against a short side ends it early", () => {
  let r = null;
  for (let seed = 1; seed <= 40 && !r; seed++) {
    const c = checkOn(seed);
    if (c.g.pen[0].length) r = c;
  }
  assert.ok(r);
  const { g, me } = r;
  // Play on until the whistle's faceoff is done, then let the clock run.
  until(g, (x) => x.phase === "live", 8);
  assert.ok(me.box > 0, "still serving it after the faceoff");
  assert.ok(Math.abs(me.y) > RINK.W, "he stays in the box through the faceoff");
  const t0 = g.t;
  const back = until(g, () => g.events.some((e) => e.k === "penaltyEnd" && e.team === 0 && e.by === me.num), 120);
  const ended = g.events.find((e) => e.k === "penaltyEnd" && e.team === 0 && e.by === me.num);
  assert.ok(back && (ended.scored || g.t - t0 > 25), "after 30 s or more of play, or a goal against");
  assert.ok(!(me.box > 0) && me.down === 0 && !g.pen[0].some((p) => p.s === me), "back on the ice");
  assert.ok(Math.abs(me.y) <= RINK.W, "inside the boards");
  // A goal against a short side frees one.
  const h = makeHockey({ seed: 12, human: false });
  until(h, (x) => x.phase === "live", 5);
  clear(h);
  const a = h.att(0), crook = h.skaters[6];
  Object.assign(crook, { box: 60, down: 99, x: 9, y: RINK.W + 3.5 });
  h.pen[1].push({ s: crook, left: 60, kind: "roughing" });
  h.events.length = 0;
  h.goalies[1].y = 30;
  Object.assign(h.puck, { owner: null, x: a * 86, y: 0.5, z: 0.4, vx: a * 60, vy: 0, vz: 0, pass: null, shot: null, last: h.skaters[0] });
  run(h, 1);
  assert.deepEqual(h.score, [1, 0], "they score");
  assert.ok(h.events.some((e) => e.k === "penaltyEnd" && e.scored), "the minor ends");
  assert.equal(h.pen[1].length, 0);
  assert.equal(crook.box, 0);
});

test("a side is never more than two short, and whole games with penalties still finish cleanly", () => {
  const g = makeHockey({ seed: 3, human: false });
  until(g, (x) => x.phase === "live", 5);
  for (let i = 0; i < 3; i++) {
    const s = g.skaters[i];
    if (g.pen[0].length < 2) {
      Object.assign(s, { box: 50, down: 99 });
      g.pen[0].push({ s, left: 50, kind: "boarding" });
    }
  }
  assert.equal(g.pen[0].length, 2);
  let mostShort = 0, penalties = 0;
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const h = makeHockey({ seed, level: 1, periodLen: 120, human: false });
    run(h, 10 * 60, (x) => {
      mostShort = Math.max(mostShort, x.pen[0].length, x.pen[1].length);
      for (const s of x.skaters) assert.ok(Number.isFinite(s.x + s.y), "no NaN");
      for (const e of x.events) if (e.k === "penalty" && !e.counted) ((e.counted = true), penalties++);
    });
    assert.equal(h.phase, "final");
  }
  assert.ok(mostShort <= 2, `at most two in the box at once (${mostShort})`);
});

test("icing: sent from behind the centre line, untouched across the far goal line, it stops play in the offender's end", () => {
  const g = live({ seed: 8 });
  clear(g);
  const a = g.att(0), s = g.skaters[0];
  Object.assign(s, { x: -a * 20, y: 10, vx: 0, vy: 0, face: a > 0 ? 0 : Math.PI });
  Object.assign(g.puck, { owner: s, x: -a * 20, y: 10, vx: 0, vy: 0, z: 0, vz: 0 });
  g.skaters.forEach((o) => (o.x = -a * 60 + (o.team ? 40 : 0)));
  g.goalies[1].y = -30;
  g.events.length = 0;
  g.input = { mx: 0, my: 0, pass: false, shoot: false, burst: false };
  // Send it up the ice and wide of the net.
  const [bx, by] = g.blade(s);
  Object.assign(g.puck, { owner: null, x: bx, y: by, vx: a * 70, vy: 3, vz: 0, z: 0.05 });
  s.cool = 9; // he does not pick it straight back up
  g.ice = { team: 0 };
  run(g, 4);
  const ice = g.events.find((e) => e.k === "icing");
  assert.ok(ice, "called");
  assert.equal(ice.team, 0);
  assert.equal(g.phase === "whistle" || g.phase === "faceoff" || g.phase === "live", true);
  assert.ok(g.dot[0] * a < 0 || g.next[0] * a < 0, "the faceoff is in their own end");
});

test("no icing when the side is short, and none once anyone touches it", () => {
  const trial = (shortHanded, touched) => {
    const g = live({ seed: 8 });
    clear(g);
    const a = g.att(0);
    g.skaters.forEach((o) => (o.x = -a * 60 + (o.team ? 40 : 0)));
    g.goalies[1].y = -30;
    if (shortHanded) g.pen[0].push({ s: g.skaters[4], left: 40, kind: "interference" });
    Object.assign(g.puck, { owner: null, x: -a * 10, y: 20, vx: a * 70, vy: 3, vz: 0, z: 0.05, last: g.skaters[0], pass: null, shot: null });
    g.ice = { team: 0 };
    if (touched) Object.assign(g.skaters[6], { x: -a * 7, y: 20.4, vx: 0, vy: 0, down: 0, cool: 0 });
    g.events.length = 0;
    run(g, 4);
    return g.events.some((e) => e.k === "icing");
  };
  assert.equal(trial(false, false), true, "a plain icing");
  assert.equal(trial(true, false), false, "a short side may ice the puck");
  assert.equal(trial(false, true), false, "a skater of theirs gets to it first");
});

test("delay of game: a defender puts it over the glass from his own end and goes to the box; from elsewhere it is only a faceoff", () => {
  const trial = (fromX) => {
    const g = live({ seed: 9 });
    clear(g);
    const a = g.att(0), s = g.skaters[0];
    Object.assign(s, { x: fromX * a, y: 0 });
    Object.assign(g.puck, { owner: null, x: fromX * a * 0 + a * (fromX * a > 0 ? 40 : -40), y: RINK.W - 1, z: 8, vx: 0, vy: 40, vz: 0, last: s, pass: null, shot: null });
    g.puck.puckT = 0;
    g.events.length = 0;
    run(g, 0.5);
    return g;
  };
  const own = trial(-60);
  assert.ok(own.events.some((e) => e.k === "out"), "out of play");
  const pe = own.events.find((e) => e.k === "penalty");
  assert.equal(pe?.kind, "delay");
  assert.equal(pe?.team, 0);
  const far = trial(40);
  assert.ok(far.events.some((e) => e.k === "out"));
  assert.ok(!far.events.some((e) => e.k === "penalty"), "no penalty from the other end");
});
