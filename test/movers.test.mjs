// Movers (src/movers.mjs): windows over the daily history, percent change, and rank change.
import test from "node:test";
import assert from "node:assert/strict";
import { movers, topMovers, windowOf } from "../src/movers.mjs";

const dates = ["2026-12-01", "2026-12-05", "2026-12-08", "2026-12-14"];
const history = {
  dates,
  people: { AA: [80, 80, 80, 80], BB: [80, 80, 80, 80], CC: [80, 80, 80, 80], DD: [0, 0, 0, 0] },
  total: { AA: [100, 100, 100, 90], BB: [90, 95, 100, 110], CC: [50, 50, 50, 50], DD: [10, 10, 10, 10] },
};

test("a window starts on the earliest day within N days of the last", () => {
  assert.deepEqual(windowOf(dates, 7), { from: 2, to: 3 });
  assert.deepEqual(windowOf(dates, 30), { from: 0, to: 3 });
  assert.deepEqual(windowOf(dates, 1), { from: 2, to: 3 });
});

test("fewer than two days has nothing to compare", () => {
  assert.equal(windowOf(["2026-12-01"], 7), null);
  assert.equal(movers({ dates: [] }, 7), null);
  assert.deepEqual(topMovers(null), { up: [], down: [] });
});

test("percent change and ranks over the month", () => {
  const r = movers(history, 30);
  assert.equal(r.start, "2026-12-01");
  assert.equal(r.end, "2026-12-14");
  assert.equal(r.rows.find((x) => x.ab === "DD"), undefined, "a state with no people counted is left out");
  const bb = r.rows.find((x) => x.ab === "BB");
  assert.ok(Math.abs(bb.pct - 22.222) < 0.01);
  assert.equal(bb.rankFrom, 2);
  assert.equal(bb.rankTo, 1);
  assert.equal(bb.rankChange, 1);
  assert.equal(r.rows.find((x) => x.ab === "AA").rankChange, -1);
  assert.equal(r.rows.find((x) => x.ab === "CC").rankChange, 0);
});

test("gainers and decliners are ranked by percent, and a flat state is neither", () => {
  const t = topMovers(movers(history, 30), 5);
  assert.deepEqual(t.up.map((x) => x.ab), ["BB"]);
  assert.deepEqual(t.down.map((x) => x.ab), ["AA"]);
});

test("a state missing a day is skipped, not counted as zero", () => {
  const gap = { dates, people: { AA: [80, 80, 80, 80] }, total: { AA: [null, 1, 1, 2] } };
  assert.deepEqual(movers(gap, 30).rows, []);
});
