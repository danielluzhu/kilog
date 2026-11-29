const $ = (sel) => document.querySelector(sel);

// ---------- date helpers ----------
// All bucket maths runs on whole-day integers derived from UTC midnight, so
// a daylight-saving shift can never move a workout into the wrong bucket the
// way local-midnight millisecond arithmetic can.
const MS_PER_DAY = 86400000;

function dayNumber(iso) {
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / MS_PER_DAY;
}

function isoFromDayNumber(n) {
  return new Date(n * MS_PER_DAY).toISOString().slice(0, 10);
}

// ---------- series definitions ----------

// Shared with the rest of the app (utils.js) so a new tier shows up here
// without a second list to keep in sync.
const TIER_SERIES = FATIGUE_TIERS;
const TIER_LABELS = FATIGUE_TIER_LABELS;

// The five movement patterns get a FIXED slot order, so a colour always means
// the same pattern no matter which range is selected — colour follows the
// entity, never its rank in the current view. "Other" (conditioning, calves,
// core) takes a neutral rather than a sixth hue, since it's a catch-all.
// Appended rather than slotted in beside squat and hinge: the colour a
// pattern gets is its index here, so inserting in the middle would repaint
// every chart the log has ever shown.
const PATTERN_SERIES = ["full", "push", "squat", "pulls", "hinge", "leg", "core"];
const OTHER_KEY = "other";
// Kept separate from "Other" on purpose. "Other" is a real bucket for work
// that fits none of the five patterns; "Unassigned" is an exercise with no
// name in the dictionary, so nothing can classify it. Folding the two together
// would hide how much of the log is simply unlabelled behind a category.
const UNASSIGNED_KEY = "unassigned";
const PATTERN_STACK = [...PATTERN_SERIES, OTHER_KEY, UNASSIGNED_KEY];

function patternSeriesOf(row) {
  const p = row.movementPattern || classifyMovementPattern(row.exercise, row.exerciseName);
  if (!p) return UNASSIGNED_KEY;
  return PATTERN_SERIES.includes(p) ? p : OTHER_KEY;
}

function patternLabel(key) {
  if (key === UNASSIGNED_KEY) return "Unassigned";
  return MOVEMENT_PATTERN_LABELS[key] ?? key;
}

// Body parts get their own fixed slot order for the same reason the patterns
// do. Roughly head to foot, so the stack reads like the body rather than like
// whichever part happened to be trained most.
const BODY_PART_SERIES = BODY_PARTS;
const BODY_PART_STACK = [...BODY_PART_SERIES, OTHER_KEY, UNASSIGNED_KEY];

// A { part: weight } map rather than a single key: one set can score against
// two parts at once. Unassigned carries the whole set so nothing is silently
// dropped from the total.
function bodyPartWeightsOf(row) {
  const w = classifyBodyParts(row.exercise, row.exerciseName, row.movementPattern);
  if (!w) return { [UNASSIGNED_KEY]: 1 };
  return w;
}

function bodyPartLabel(key) {
  if (key === UNASSIGNED_KEY) return "Unassigned";
  return BODY_PART_LABELS[key] ?? key;
}

// ---------- state ----------

let rows = [];
let bucketMode = "week";
let rangeKey = "365";
let customDays = 14;

// The rows as fetched, kept so switching v2 on or off re-prices them
// without fetching again.
let rawRows = [];

async function loadVolume() {
  const res = await fetch("/api/volume");
  rawRows = await res.json();
  priceRows();
  render();
}

function priceRows() {
  // This page never loads the dictionary, so overrides ride along on the
  // volume rows themselves rather than through registerDictionary() — which
  // is why priceVolumeRows reads the tier and rate off each row. Weighted
  // volume rides alongside the raw count, never instead of it: the charts
  // stay in sets, WFUs (and v2 beside them) surface in the stat tiles and
  // the tables. v2 is only priced while it's switched on.
  rateTotalsCache = null;
  rows = priceVolumeRows(rawRows, { v2: fatigueV2Shown() })
    .rows.map((r) => ({
      ...r,
      day: dayNumber(r.date),
      pattern: patternSeriesOf(r),
      bodyParts: bodyPartWeightsOf(r),
    }))
    // A malformed date can't be placed on a timeline; dropping it beats
    // silently bucketing it under today. A session of nothing but misses
    // stays: it counts no sets, but v2 prices it. So does a rated cardio
    // workout whose lines don't count as sets.
    .filter((r) => r.day !== null && (r.setCount > 0 || r.wfu > 0 || r.wfuV2 > 0));
}

// ---------- bucketing ----------

function bucketSizeDays() {
  if (bucketMode === "day") return 1;
  if (bucketMode === "week") return 7;
  if (bucketMode === "30") return 30;
  return Math.max(1, Math.min(365, Math.round(customDays) || 1));
}

function currentYear() {
  return Number(todayIso().slice(0, 4));
}

// Inclusive day bounds for every window the page offers, so the chips and the
// per-week rates can never disagree about what "this year" covers — and so a
// rate always divides by exactly the span it summed over.
//
// A trailing window is counted back from the Pacific calendar day, so it
// doesn't gain or lose a day depending on the browser's timezone. Calendar
// windows are pinned to Jan 1 instead: "this year" and "last year" are
// year boundaries, not 365-day rulers, which is the distinction the trailing
// windows can't make.
function windowBounds(key) {
  const today = dayNumber(todayIso());
  const year = currentYear();
  if (key === "all") {
    const first = rows.length ? rows.reduce((min, r) => Math.min(min, r.day), Infinity) : today;
    return { from: first, to: today };
  }
  if (key === "thisyear") return { from: dayNumber(`${year}-01-01`), to: today };
  if (key === "lastyear") {
    return { from: dayNumber(`${year - 1}-01-01`), to: dayNumber(`${year - 1}-12-31`) };
  }
  // Trailing N days, today included — so 90 days is 90 days, not 91.
  return { from: today - Number(key) + 1, to: today };
}

function rowsInRange() {
  if (rangeKey === "all") return rows;
  const { from, to } = windowBounds(rangeKey);
  return rows.filter((r) => r.day >= from && r.day <= to);
}

// day 4 (1970-01-05) was a Monday, so it anchors every week-aligned grid.
const EPOCH_MONDAY = 4;

// Buckets are anchored on the most recent logged day and walk backwards, so
// the newest bucket always ends on the latest session rather than on an
// arbitrary calendar boundary. Anything measured in whole weeks is the
// exception: a 7-, 14- or 21-day block starts on a Monday, because a week
// means a calendar week to anyone reading it — no matter whether it was
// picked with the Week button or typed into Custom.
function bucketStartFor(day, latestDay, size) {
  if (size % 7 === 0) {
    const idx = Math.floor((day - EPOCH_MONDAY) / size);
    return EPOCH_MONDAY + idx * size;
  }
  if (size === 1) return day;
  const idx = Math.floor((latestDay - day) / size);
  return latestDay - (idx + 1) * size + 1;
}

// One pass, every breakdown: each bucket carries a total plus a per-series
// tally for every series list handed in. A spec's `value` names the row field
// being summed — "setCount" for the raw charts, "wfu" for the weighted one —
// so the same split (by tier) can be counted two different ways without a
// second pass over the rows.
//
// A `spread` spec is the exception: its field holds a { key: weight } map
// instead of one key, so a single set can score fractionally against several
// series at once. Those tallies do NOT sum to the
// bucket's set total, so a spread spec keeps its own running total under
// `totalName` — plotting it against `total` would scale every bar to an axis
// its segments overflow.
function buildBuckets(seriesSpecs) {
  const inRange = rowsInRange();
  if (inRange.length === 0) return [];

  const size = bucketSizeDays();
  const latestDay = Math.max(...inRange.map((r) => r.day));
  const byStart = new Map();

  for (const r of inRange) {
    const start = bucketStartFor(r.day, latestDay, size);
    let b = byStart.get(start);
    if (!b) {
      b = { start, size, total: 0, wfu: 0, wfuV2: 0, days: new Set() };
      for (const spec of seriesSpecs) {
        b[spec.name] = Object.fromEntries(spec.keys.map((k) => [k, 0]));
        if (spec.totalName) b[spec.totalName] = 0;
      }
      byStart.set(start, b);
    }
    for (const spec of seriesSpecs) {
      const amount = r[spec.value || "setCount"];
      if (!spec.spread) {
        b[spec.name][r[spec.field]] += amount;
        continue;
      }
      for (const [key, weight] of Object.entries(r[spec.field])) {
        b[spec.name][key] += weight * amount;
        b[spec.totalName] += weight * amount;
      }
    }
    b.total += r.setCount;
    b.wfu += r.wfu;
    b.wfuV2 += r.wfuV2;
    b.days.add(r.day);
  }

  return [...byStart.values()].sort((a, b) => a.start - b.start);
}

function bucketLabel(b, opts = {}) {
  const startIso = isoFromDayNumber(b.start);
  if (b.size === 1) return formatDate(startIso, opts.long ? undefined : { month: "short", day: "numeric" });
  const endIso = isoFromDayNumber(b.start + b.size - 1);
  const fmt = { month: "short", day: "numeric" };
  return `${formatDate(startIso, fmt)} – ${formatDate(endIso, fmt)}`;
}

function bucketNoun() {
  if (bucketMode === "day") return "day";
  if (bucketMode === "week") return "week";
  if (bucketMode === "30") return "30-day block";
  return `${bucketSizeDays()}-day block`;
}

// ---------- stacked chart ----------

function niceStep(x) {
  if (x <= 0) return 1;
  const exp = Math.floor(Math.log10(x));
  const f = x / Math.pow(10, exp);
  const nf = f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10;
  return nf * Math.pow(10, exp);
}

// Tick values stay unrounded — a weighted axis tops out at fractions where a
// set-count axis never does, and the caller's formatter decides how to print
// them.
function yTicks(max, count = 4) {
  const step = niceStep(max / count || 1);
  const top = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = 0; v <= top + 1e-9; v += step) ticks.push(v);
  return { ticks, top: top || 1 };
}

const formatSets = (v) => String(Math.round(v));

// Half sets are real here, so the decimal has to survive — but only when it
// says something. "12" beats "12.0", and floating-point dust from summing
// halves ("11.999999999") should never reach the page.
const formatParts = (v) => {
  const r = Math.round(v * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
};

// `seriesName` is the key on each bucket holding its per-series tallies;
// `stack` is the bottom-to-top order; `classFor` maps a series key to the CSS
// class carrying its fill. `totalKey`/`format`/`unit` let a chart plot a
// weighted total instead of a set count without a second renderer.
function renderStacked(
  wrap,
  emptyEl,
  buckets,
  {
    seriesName,
    stack,
    classFor,
    labelFor,
    totalKey = "total",
    format = formatSets,
    unit = "Sets",
    totalText = (v) => `${v} set${v === 1 ? "" : "s"}`,
    selected,
    width = chartWidth(wrap),
  }
) {
  // Unselected series stay in the stack rather than being dropped: the bar
  // keeps its true height, so a selected pattern is still read against the
  // whole session's volume instead of against a silently rescaled axis.
  const isDimmed = dimmerFor({ selected });

  // Segments draw bottom-up in stack order, so putting the selection first
  // sits it on the axis. Stacked series otherwise start at whatever height
  // the series below them happened to reach, and a bar-to-bar comparison
  // ends up reading the wobble in that baseline rather than the series.
  // Within each group the fixed order holds, so colours never swap places.
  const drawOrder = isDimmed
    ? [...stack.filter((k) => !isDimmed(k)), ...stack.filter((k) => isDimmed(k))]
    : stack;
  if (buckets.length === 0) {
    wrap.innerHTML = "";
    emptyEl.style.display = "";
    return;
  }
  emptyEl.style.display = "none";

  const W = width, H = 280;
  const padL = 40, padR = 12, padT = 12, padB = 46;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const maxTotal = Math.max(...buckets.map((b) => b[totalKey]));
  const { ticks, top } = yTicks(maxTotal);
  const yFor = (v) => padT + plotH - (v / top) * plotH;

  const n = buckets.length;
  const slot = plotW / n;
  // Bars stay hairline-thin rather than disappearing when a long range is
  // bucketed by day; the gap shrinks with the slot so dense views stay solid.
  const barW = Math.max(1, Math.min(46, slot * 0.78));

  const gridlines = ticks
    .map(
      (t) =>
        `<line class="chart-gridline" x1="${padL}" x2="${W - padR}" y1="${yFor(t)}" y2="${yFor(t)}" />
         <text class="chart-axis-text" x="${padL - 8}" y="${yFor(t) + 3}" text-anchor="end">${format(t)}</text>`
    )
    .join("");

  const bars = buckets
    .map((b, i) => {
      const x = padL + slot * (i + 0.5) - barW / 2;
      let yCursor = padT + plotH;
      const segs = drawOrder
        .map((key) => {
          const v = b[seriesName][key] || 0;
          if (v <= 0) return "";
          const h = (v / top) * plotH;
          yCursor -= h;
          const dimmed = isDimmed && isDimmed(key) ? " vol-dimmed" : "";
          return `<rect class="vol-bar ${classFor(key)}${dimmed}" x="${x.toFixed(1)}" y="${yCursor.toFixed(
            1
          )}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}"><title>${escapeHtml(
            `${labelFor(key)}: ${format(v)}`
          )}</title></rect>`;
        })
        .join("");
      return `<g>${segs}</g>`;
    })
    .join("");

  // Label as many bars as fit without colliding, always including the newest
  // bucket so the right edge is dated. The end labels hang inward so neither
  // runs off a narrow chart, which moves them toward their neighbours — so
  // each label's extent is estimated and any that would touch the one before
  // it is dropped, and the newest bucket's label wins over its neighbour.
  const maxLabels = Math.max(2, Math.floor(plotW / 78));
  const stride = Math.ceil(n / maxLabels);
  const CHAR_PX = 5.6; // 10px axis text
  const placed = [];
  buckets.forEach((b, i) => {
    if (i % stride !== 0 && i !== n - 1) return;
    const text = bucketLabel(b);
    const w = text.length * CHAR_PX;
    const cx = padL + slot * (i + 0.5);
    const anchor = i === 0 && n > 1 ? "start" : i === n - 1 && n > 1 ? "end" : "middle";
    const x = anchor === "start" ? padL : anchor === "end" ? W - padR : cx;
    const left = anchor === "start" ? x : anchor === "end" ? x - w : x - w / 2;
    const label = { text, anchor, x, left, right: left + w };
    while (placed.length && placed[placed.length - 1].right + 8 > label.left) {
      if (i !== n - 1) return;
      placed.pop();
    }
    placed.push(label);
  });
  const xLabels = placed
    .map(
      (l) =>
        `<text class="chart-axis-text" x="${l.x.toFixed(1)}" y="${H - 26}" text-anchor="${l.anchor}">${escapeHtml(
          l.text
        )}</text>`
    )
    .join("");

  wrap.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img"
         aria-label="${escapeHtml(unit)} per ${escapeHtml(bucketNoun())}, ${n} buckets">
      ${gridlines}
      ${bars}
      ${xLabels}
      <line class="chart-crosshair" data-crosshair x1="0" x2="0" y1="${padT}" y2="${padT + plotH}" />
    </svg>
    <div class="chart-tooltip"></div>
  `;

  attachHover(
    wrap,
    buckets,
    { padL, plotH, W, H, slot, padT, top },
    { seriesName, stack, labelFor, totalKey, format, totalText, selected }
  );
}

function attachHover(wrap, buckets, geom, spec) {
  const svg = wrap.querySelector("svg");
  const tooltip = wrap.querySelector(".chart-tooltip");
  const crosshair = wrap.querySelector("[data-crosshair]");

  svg.addEventListener("pointermove", (evt) => {
    const rect = svg.getBoundingClientRect();
    const fracX = Math.min(1, Math.max(0, (evt.clientX - rect.left) / rect.width));
    const svgX = fracX * geom.W;
    const i = Math.max(0, Math.min(buckets.length - 1, Math.floor((svgX - geom.padL) / geom.slot)));
    const b = buckets[i];
    const cx = geom.padL + geom.slot * (i + 0.5);

    crosshair.setAttribute("x1", cx.toFixed(1));
    crosshair.setAttribute("x2", cx.toFixed(1));
    crosshair.style.opacity = "1";

    const total = b[spec.totalKey];
    const dimmed = dimmerFor(spec);
    // With a selection up, the breakdown lists only what was picked and the
    // headline reads "12 of 45 sets" — the comparison the selection is for.
    const parts = spec.stack
      .filter((k) => (b[spec.seriesName][k] || 0) > 0 && !(dimmed && dimmed(k)))
      .map((k) => `${spec.format(b[spec.seriesName][k])} ${spec.labelFor(k).toLowerCase()}`);
    const headline = dimmed
      ? `${spec.format(selectedTotal(b, spec))} of ${spec.totalText(total)}`
      : spec.totalText(total);

    tooltip.innerHTML = `<span class="tt-date"></span><span class="tt-value"></span>`;
    tooltip.querySelector(".tt-date").textContent = bucketLabel(b, { long: true });
    tooltip.querySelector(".tt-value").textContent =
      `${headline}${parts.length ? ` — ${parts.join(", ")}` : ""}`;

    const barTopY = geom.padT + geom.plotH - (total / geom.top) * geom.plotH;
    placeChartTooltip(tooltip, (cx / geom.W) * rect.width, (barTopY / geom.H) * rect.height - 10, rect.width);
    tooltip.style.opacity = "1";
  });

  svg.addEventListener("pointerleave", () => {
    tooltip.style.opacity = "0";
    crosshair.style.opacity = "0";
  });
}

// ---------- legends & tables ----------

// Only the series actually present in the current view, in fixed stack order —
// so a legend shrinks with the data but never reassigns a colour, and a tier
// you haven't trained in the selected range doesn't claim space.
function renderLegend(sel, buckets, spec) {
  const { seriesName, stack, classFor, labelFor, selectable, selected } = spec;
  const present = stack.filter((k) => buckets.some((b) => (b[seriesName][k] || 0) > 0));
  const dimmed = dimmerFor(spec);

  // A selectable legend is the filter control, so its entries are buttons —
  // a click target that reads as one, and reachable from the keyboard.
  const keys = present
    .map((k) => {
      const swatch = `<i class="vol-swatch ${classFor(k)}"></i>${escapeHtml(labelFor(k))}`;
      if (!selectable) return `<span class="vol-key">${swatch}</span>`;
      const off = dimmed && dimmed(k);
      const on = selected.has(k);
      return `<button type="button" class="vol-key vol-key-toggle${off ? " is-dimmed" : ""}${
        on ? " is-selected" : ""
      }" data-key="${escapeHtml(k)}" aria-pressed="${on}">${swatch}</button>`;
    })
    .join("");

  const clear = selectable && dimmed
    ? `<button type="button" class="vol-key vol-key-clear" data-clear="1">Show all</button>`
    : "";

  $(sel).innerHTML = keys + clear;
}

// `showWfu` adds the weighted totals (WFU, then v2 beside it while v2 is
// switched on) as final columns — the tier table only, since the weighting is a property of the
// tier and repeating it against
// movement patterns would just be the same number sliced a way it doesn't
// come from.
function renderTable(tbodySel, buckets, spec) {
  const {
    seriesName, stack, labelFor, headSel, showWfu,
    format = formatSets, totalKey = "total", totalLabel = "Total",
  } = spec;
  const showV2 = showWfu && fatigueV2Shown();
  const present = stack.filter((k) => buckets.some((b) => (b[seriesName][k] || 0) > 0));
  // The table sits under the chart it describes, so a selection has to reach
  // it too — otherwise the two disagree about what's being looked at.
  const dimmed = dimmerFor(spec);
  const cls = (k) => (dimmed && dimmed(k) ? ' class="col-dimmed"' : "");
  if (headSel) {
    $(headSel).innerHTML =
      `<th>Period</th>${present
        .map((k) => `<th${cls(k)}>${escapeHtml(labelFor(k))}</th>`)
        .join("")}<th>${escapeHtml(totalLabel)}</th>` +
      (showWfu ? `<th title="${escapeHtml(WFU_EXPLAINER)}">WFU</th>` : "") +
      (showV2 ? `<th title="${escapeHtml(FATIGUE_V2_EXPLAINER)}">v2</th>` : "");
  }
  $(tbodySel).innerHTML = [...buckets]
    .reverse()
    .map(
      (b) => `
      <tr>
        <td>${escapeHtml(bucketLabel(b, { long: true }))}</td>
        ${present
          .map((k) => `<td${cls(k)}>${b[seriesName][k] ? format(b[seriesName][k]) : '<span class="muted">—</span>'}</td>`)
          .join("")}
        <td><strong>${format(b[totalKey])}</strong></td>
        ${showWfu ? `<td>${b.wfu ? formatFatigueUnits(b.wfu) : '<span class="muted">—</span>'}</td>` : ""}
        ${showV2 ? `<td>${b.wfuV2 ? formatFatigueUnits(b.wfuV2) : '<span class="muted">—</span>'}</td>` : ""}
      </tr>`
    )
    .join("");
}

// Movement patterns picked out for comparison. Empty means "no selection" —
// everything renders at full strength — rather than "nothing selected", so
// the page opens showing all of the data.
const selectedPatterns = new Set();

// null when nothing is selected, so callers can skip the dimming work
// entirely rather than testing an always-false predicate per segment.
function dimmerFor(spec) {
  const sel = spec.selected;
  if (!sel || sel.size === 0) return null;
  return (key) => !sel.has(key);
}

function selectedTotal(bucket, spec) {
  return spec.stack
    .filter((k) => spec.selected.has(k))
    .reduce((sum, k) => sum + (bucket[spec.seriesName][k] || 0), 0);
}

function patternClass(key) {
  if (key === UNASSIGNED_KEY) return "vol-unassigned";
  const idx = PATTERN_SERIES.indexOf(key);
  return idx === -1 ? "vol-other" : `vol-s${idx + 1}`;
}

// Body parts get their own named colours rather than another slice of the
// generic series palette: both stacks sit on the same page, and one blue
// meaning Full above and Chest below would be a trap.
function bodyPartClass(key) {
  if (key === UNASSIGNED_KEY) return "vol-unassigned";
  return BODY_PART_SERIES.includes(key) ? `vol-bp-${key}` : "vol-other";
}

// Body parts picked out for comparison, exactly as the pattern legend works.
const selectedBodyParts = new Set();

// ---------- weekly rates ----------

// Three fixed windows, deliberately independent of the range and bucket
// chips above: they exist to be compared against each other ("am I doing
// more than I used to"), which only works if changing the view can't move
// them. All time runs from the first logged day, so it isn't flattered by
// however long the log has been quiet.
// This year and last year are the two the trailing windows can't separate:
// "last 365 days" straddles the boundary and is neither. Labelled with the
// actual years so there is nothing left to interpret.
function rateWindows() {
  const year = currentYear();
  return [
    { key: "all", label: "all time" },
    { key: "lastyear", label: String(year - 1) },
    { key: "thisyear", label: `${year} so far` },
    { key: "90", label: "last 90 days" },
  ];
}

const formatRate = (v) => (Math.round(v * 10) / 10).toFixed(1);

// Elapsed calendar weeks over the window's own bounds, not weeks trained — a
// week off is part of the average, which is the point of quoting a rate.
function weeksInWindow(key) {
  const { from, to } = windowBounds(key);
  return Math.max(1, to - from + 1) / 7;
}

// Every rate on the page is a total over one of the windows above, and they
// don't move with the chips — so all of them are summed in one pass over the
// log when it's priced, not one pass per number on every redraw.
let rateTotalsCache = null;

// A body part's total is weighted: a set of cleans is a whole set of legs but
// only half a set of back. A pattern's is the plain set count.
function rateTotals() {
  if (rateTotalsCache) return rateTotalsCache;
  const windows = rateWindows().map((w) => ({ key: w.key, weeks: weeksInWindow(w.key), ...windowBounds(w.key) }));
  const totals = {
    // The series that appear anywhere in the log, whatever the window.
    seen: { pattern: new Set(), bodyPart: new Set() },
  };
  for (const w of windows) totals[w.key] = { weeks: w.weeks, sets: 0, wfu: 0, wfuV2: 0, pattern: {}, bodyPart: {} };
  for (const r of rows) {
    totals.seen.pattern.add(r.pattern);
    for (const [k, v] of Object.entries(r.bodyParts)) if (v > 0) totals.seen.bodyPart.add(k);
    for (const w of windows) {
      if (r.day < w.from || r.day > w.to) continue;
      const t = totals[w.key];
      t.sets += r.setCount;
      t.wfu += r.wfu;
      t.wfuV2 += r.wfuV2;
      t.pattern[r.pattern] = (t.pattern[r.pattern] || 0) + r.setCount;
      for (const [k, v] of Object.entries(r.bodyParts)) t.bodyPart[k] = (t.bodyPart[k] || 0) + r.setCount * v;
    }
  }
  return (rateTotalsCache = totals);
}

// `field` is "sets", "wfu" or "wfuV2" for the whole log, or with `series`
// ("pattern" or "bodyPart") and its key, that series' sets.
function rateIn(key, field, series, seriesKey) {
  if (rows.length === 0) return null;
  const t = rateTotals()[key];
  if (!t.weeks) return null;
  return (series ? t[series][seriesKey] || 0 : t[field]) / t.weeks;
}

function renderRateRow(sel, noun, field, unit) {
  // Spelled out because the tile above divides by periods actually trained,
  // and the two numbers would otherwise look like they disagree.
  const explain =
    `Every calendar week in the window, including weeks with nothing logged. ` +
    `The tile above averages only over periods you trained.`;
  $(sel).innerHTML =
    `<span class="rate-row-label" title="${escapeHtml(explain)}">${escapeHtml(noun)} per week</span>` +
    rateWindows()
      .map((w) => {
        const rate = rateIn(w.key, field);
        return `<span class="rate-item"><span class="rate-value">${
          rate === null ? "—" : formatRate(rate)
        }</span><span class="rate-unit">${escapeHtml(unit)}</span><span class="rate-label">${escapeHtml(
          w.label
        )}</span></span>`;
      })
      .join("");
}

// One renderer for both breakdowns; `series` names which of rateTotals()'s
// breakdowns to read, "pattern" or "bodyPart".
// `unit` travels with the caller because a weighted series is not counting
// the same thing an unweighted one is: a body-part rate is part-sets per
// week, and labelling it sets/wk would quietly contradict the chart above it.
function renderSeriesRates(spec, { headSel, bodySel, heading, stack, series, unit = "sets/wk" }) {
  const dimmed = dimmerFor(spec);
  const windows = rateWindows();
  const seen = rateTotals().seen[series];
  const present = stack.filter((k) => seen.has(k));

  // Rendered rather than written into the markup: the column names carry the
  // actual years, so they change with the calendar.
  $(headSel).innerHTML =
    `<th>${escapeHtml(heading)}</th>` +
    windows
      .map((w) => `<th>${escapeHtml(w.label)} <span class="th-unit">${escapeHtml(unit)}</span></th>`)
      .join("");

  $(bodySel).innerHTML = present
    .map((k) => {
      const cells = windows
        .map((w) => {
          const rate = rateIn(w.key, "sets", series, k);
          // The unit rides in the column header here rather than on every
          // cell — 28 repetitions of "sets/wk" is noise, not clarity.
          return `<td>${rate === null ? '<span class="muted">—</span>' : formatRate(rate)}</td>`;
        })
        .join("");
      return `<tr${dimmed && dimmed(k) ? ' class="col-dimmed"' : ""}>
        <td><i class="vol-swatch ${spec.classFor(k)}"></i>${escapeHtml(spec.labelFor(k))}</td>
        ${cells}
      </tr>`;
    })
    .join("");
}

// ---------- render ----------

function renderStats(buckets) {
  const total = buckets.reduce((a, b) => a + b.total, 0);
  const totalWfu = buckets.reduce((a, b) => a + b.wfu, 0);
  const totalWfuV2 = buckets.reduce((a, b) => a + b.wfuV2, 0);
  // v2 rides under each WFU number, priced over the same sets, so the two
  // can be read against each other while v2 is on trial.
  const v2 = (sel, value) => ($(sel).textContent = value ? `v2: ${formatFatigueUnits(value)}` : "");
  const trainingDays = new Set();
  for (const b of buckets) for (const d of b.days) trainingDays.add(d);

  $("#vol-total").textContent = total || "—";
  $("#vol-sessions").textContent = trainingDays.size || "—";
  $("#vol-per-bucket").textContent = buckets.length ? Math.round(total / buckets.length) : "—";
  $("#vol-per-bucket-label").textContent = `avg sets per active ${bucketNoun()}`;
  $("#vol-wfu").textContent = totalWfu ? formatFatigueUnits(totalWfu) : "—";
  $("#vol-wfu-per-bucket").textContent = buckets.length
    ? formatFatigueUnits(totalWfu / buckets.length)
    : "—";
  $("#vol-wfu-per-bucket-label").textContent = `avg WFU per active ${bucketNoun()}`;
  v2("#vol-wfu-v2", totalWfuV2);
  v2("#vol-wfu-per-bucket-v2", buckets.length ? totalWfuV2 / buckets.length : 0);

  // The heaviest bucket in the range, and how much a set cost on average —
  // the two numbers a set count can't tell you.
  const peak = buckets.reduce((best, b) => (best && best.wfu >= b.wfu ? best : b), null);
  $("#wfu-peak").textContent = peak && peak.wfu ? formatFatigueUnits(peak.wfu) : "—";
  $("#wfu-peak-label").textContent =
    peak && peak.wfu ? `heaviest ${bucketNoun()} (${bucketLabel(peak)})` : `heaviest ${bucketNoun()}`;
  $("#wfu-per-set").textContent = total ? formatFatigueUnits(totalWfu / total) : "—";
  v2("#wfu-peak-v2", peak ? peak.wfuV2 : 0);
  v2("#wfu-per-set-v2", total ? totalWfuV2 / total : 0);
}

function render() {
  const buckets = buildBuckets([
    { name: "tier", field: "tier", keys: TIER_SERIES },
    { name: "pattern", field: "pattern", keys: PATTERN_STACK },
    { name: "tierWfu", field: "tier", keys: TIER_SERIES, value: "wfu" },
    {
      name: "bodyPart",
      field: "bodyParts",
      keys: BODY_PART_STACK,
      spread: true,
      totalName: "bodyPartTotal",
    },
  ]);

  // Every chart's width is read before anything is drawn. Read between
  // charts, each one made the browser lay the page out again to answer.
  const [volWidth, muscleWidth, wfuWidth, bodyPartWidth] = [
    "#vol-chart-wrap", "#muscle-chart-wrap", "#wfu-chart-wrap", "#bodypart-chart-wrap",
  ].map((sel) => chartWidth($(sel)));

  renderStats(buckets);

  const tierSpec = {
    seriesName: "tier",
    stack: TIER_SERIES,
    classFor: (k) => `vol-${k}`,
    labelFor: (k) => TIER_LABELS[k],
  };
  const patternSpec = {
    seriesName: "pattern",
    stack: PATTERN_STACK,
    classFor: patternClass,
    labelFor: patternLabel,
    selectable: true,
    selected: selectedPatterns,
  };

  // The same tier split, weighted: bar height is fatigue cost rather than set
  // count, so a week of curls reads as the easy week it was next to a week of
  // cleans that had the same number of sets in it.
  const wfuSpec = {
    seriesName: "tierWfu",
    stack: TIER_SERIES,
    classFor: (k) => `vol-${k}`,
    labelFor: (k) => TIER_LABELS[k],
    totalKey: "wfu",
    format: formatFatigueUnits,
    unit: "Weighted fatigue units",
    totalText: (v) => `${formatFatigueUnits(v)} WFU`,
  };

  // The same sets again, cut by what they train rather than how they move.
  // Bar height is a part-count, not a set count — an exercise scoring against
  // two parts contributes to both — so it plots its own total and says so in
  // the axis label.
  const bodyPartSpec = {
    seriesName: "bodyPart",
    stack: BODY_PART_STACK,
    classFor: bodyPartClass,
    labelFor: bodyPartLabel,
    selectable: true,
    selected: selectedBodyParts,
    totalKey: "bodyPartTotal",
    format: formatParts,
    unit: "Part-sets",
    totalText: (v) => `${formatParts(v)} part-sets`,
    // Not "Total": the column adds part-sets, which is a larger number than
    // the period's set count and would otherwise read as a contradiction of
    // the tier table sitting right above it.
    totalLabel: "Total part-sets",
  };

  renderRateRow("#vol-rate", "Sets", "sets", "sets/wk");
  renderRateRow("#wfu-rate", "WFU", "wfu", "WFU/wk");
  $("#wfu-v2-rate").style.display = fatigueV2Shown() ? "" : "none";
  if (fatigueV2Shown()) renderRateRow("#wfu-v2-rate", "v2", "wfuV2", "v2/wk");
  renderSeriesRates(patternSpec, {
    headSel: "#pattern-rate-head",
    bodySel: "#pattern-rate-body",
    heading: "Pattern",
    stack: PATTERN_STACK,
    series: "pattern",
  });
  renderSeriesRates(bodyPartSpec, {
    headSel: "#bodypart-rate-head",
    bodySel: "#bodypart-rate-body",
    heading: "Body part",
    stack: BODY_PART_STACK,
    series: "bodyPart",
    unit: "part-sets/wk",
  });

  renderStacked($("#vol-chart-wrap"), $("#vol-empty"), buckets, { ...tierSpec, width: volWidth });
  renderStacked($("#muscle-chart-wrap"), $("#muscle-empty"), buckets, { ...patternSpec, width: muscleWidth });
  renderStacked($("#wfu-chart-wrap"), $("#wfu-empty"), buckets, { ...wfuSpec, width: wfuWidth });
  renderStacked($("#bodypart-chart-wrap"), $("#bodypart-empty"), buckets, { ...bodyPartSpec, width: bodyPartWidth });
  renderLegend("#tier-legend", buckets, tierSpec);
  renderLegend("#muscle-legend", buckets, patternSpec);
  renderLegend("#wfu-legend", buckets, wfuSpec);
  renderLegend("#bodypart-legend", buckets, bodyPartSpec);

  renderTable("#vol-table-body", buckets, { ...tierSpec, headSel: "#vol-table-head", showWfu: true });
  renderTable("#muscle-table-body", buckets, { ...patternSpec, headSel: "#muscle-table-head" });
  renderTable("#bodypart-table-body", buckets, { ...bodyPartSpec, headSel: "#bodypart-table-head" });
}

// ---------- controls ----------

function markActive() {
  document.querySelectorAll(".bucket-btn").forEach((b) =>
    b.classList.toggle("chip-active", b.dataset.bucket === bucketMode)
  );
  document.querySelectorAll(".vrange-btn").forEach((b) =>
    b.classList.toggle("chip-active", b.dataset.range === rangeKey)
  );
  $("#custom-days-wrap").style.display = bucketMode === "custom" ? "inline-flex" : "none";
}

document.querySelectorAll(".bucket-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    bucketMode = btn.dataset.bucket;
    markActive();
    render();
  });
});

document.querySelectorAll(".vrange-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    rangeKey = btn.dataset.range;
    markActive();
    render();
  });
});

// Delegated, because renderLegend replaces the legend's contents on every
// render and per-button listeners would not survive it.
function bindSelectableLegend(sel, selection) {
  $(sel).addEventListener("click", (e) => {
    if (e.target.closest("[data-clear]")) {
      selection.clear();
      render();
      return;
    }
    const btn = e.target.closest(".vol-key-toggle");
    if (!btn) return;
    const key = btn.dataset.key;
    if (selection.has(key)) selection.delete(key);
    else selection.add(key);
    render();
  });
}

// Two independent selections: picking Legs out of the body-part chart says
// nothing about which movement patterns you wanted to compare, so the two
// legends never move each other.
bindSelectableLegend("#muscle-legend", selectedPatterns);
bindSelectableLegend("#bodypart-legend", selectedBodyParts);

$("#custom-days").addEventListener("input", (e) => {
  const n = parseInt(e.target.value, 10);
  if (!Number.isFinite(n) || n < 1) return; // mid-typing / cleared — leave the charts alone
  customDays = n;
  if (bucketMode === "custom") render();
});

// The two calendar chips name their year, so a log read next January says
// 2027 and 2026 without anyone editing the markup.
$("#vrange-this-year").textContent = `This year (${currentYear()})`;
$("#vrange-last-year").textContent = `Last year (${currentYear() - 1})`;

markActive();
loadFatigueRates().then(loadVolume);
mountFatigueV2Toggle($("#v2-toggle"), () => {
  priceRows();
  render();
});
onWidthChange(() => {
  if ($("#vol-chart-wrap svg")) render();
});
