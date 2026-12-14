// Movers: which states climbed or fell over the last week or month, from the daily history
// (src/history.mjs). Pure, so the page and test/movers.test.mjs run the same code.
// A window is "the last N days": it starts on the earliest day on record that is N days or fewer
// before the latest day. A state needs a total on both ends to count.

const DAY = 86400000;
const timeOf = (d) => Date.parse(`${d}T00:00:00Z`);

// The indexes of a window's first and last day, or null with fewer than two days to compare.
export function windowOf(dates, days) {
  if (!Array.isArray(dates) || dates.length < 2) return null;
  const to = dates.length - 1;
  const earliest = timeOf(dates[to]) - days * DAY;
  let from = dates.findIndex((d) => timeOf(d) >= earliest);
  if (from < 0 || from >= to) from = to - 1;
  return { from, to };
}

// Each state's change over the window: percent of contributions, and its rank (1 = most) at both ends.
export function movers(history, days) {
  const w = windowOf(history?.dates, days);
  if (!w) return null;
  const rows = [];
  for (const [ab, totals] of Object.entries(history.total ?? {})) {
    const a = totals[w.from];
    const b = totals[w.to];
    if (!Number.isFinite(a) || !Number.isFinite(b) || !(history.people?.[ab]?.[w.to] > 0)) continue;
    rows.push({ ab, from: a, to: b, delta: b - a, pct: a ? ((b - a) / a) * 100 : 0 });
  }
  const rank = (key) => {
    const order = [...rows].sort((x, y) => y[key] - x[key] || x.ab.localeCompare(y.ab));
    order.forEach((r, i) => (r[key === "from" ? "rankFrom" : "rankTo"] = i + 1));
  };
  rank("from");
  rank("to");
  for (const r of rows) r.rankChange = r.rankFrom - r.rankTo; // positive: moved up
  return { start: history.dates[w.from], end: history.dates[w.to], rows };
}

// The biggest gainers and decliners by percent, n of each; a state that did not move is neither.
export function topMovers(result, n = 5) {
  if (!result) return { up: [], down: [] };
  const up = result.rows.filter((r) => r.pct > 0).sort((x, y) => y.pct - x.pct || x.ab.localeCompare(y.ab)).slice(0, n);
  const down = result.rows.filter((r) => r.pct < 0).sort((x, y) => x.pct - y.pct || x.ab.localeCompare(y.ab)).slice(0, n);
  return { up, down };
}
