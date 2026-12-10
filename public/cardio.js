const $ = (sel) => document.querySelector(sel);

const dateInput = $("#date");
dateInput.value = todayIso();

const ACTIVITY_LABELS = { run: "Run", hike: "Hike" };
// The Log entries the form saves to.
const ACTIVITY_EXERCISES = { run: "R", hike: "Hike" };

// ---------- miles or kilometres ----------
// One switch for the whole page: every distance and pace shown — the list,
// the difficulty grids and the form's default units — reads in the chosen
// unit, with elevation in feet or metres to match. What's in the Log is
// untouched; an entry keeps the words it was typed in.
const UNIT_KEY = "kilog.cardio.distanceUnit";
let unit = "mi";
try {
  if (localStorage.getItem(UNIT_KEY) === "km") unit = "km";
} catch {}

// A distance given in miles, in the page's unit.
function showDistance(miles) {
  const v = unit === "km" ? miles / KM_TO_MI : miles;
  return `${Math.round(v * 100) / 100} ${unit}`;
}

// A climb given in feet, in the page's unit.
function showClimb(feet) {
  return unit === "km" ? `${Math.round(feet / M_TO_FT)} m` : `${Math.round(feet)} ft`;
}

// A pace given in seconds per mile, in the page's unit.
function showPace(secPerMile) {
  return formatPace(unit === "km" ? secPerMile * KM_TO_MI : secPerMile, 1, unit);
}

// Dates on this page carry their year: the runs go back years, and "Dec 7"
// alone doesn't say which.
function formatDateWithYear(iso) {
  return formatDate(iso, { month: "short", day: "numeric", year: "numeric" });
}

function renderUnitSwitch() {
  for (const b of document.querySelectorAll(".unit-switch button[data-unit]")) {
    b.setAttribute("aria-pressed", String(b.dataset.unit === unit));
  }
  $("#distance-unit").value = unit;
  $("#elevation-unit").value = unit === "km" ? "m" : "ft";
}

document.querySelector(".unit-switch").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-unit]");
  if (!b || b.dataset.unit === unit) return;
  unit = b.dataset.unit;
  try {
    localStorage.setItem(UNIT_KEY, unit);
  } catch {}
  renderUnitSwitch();
  renderEntries();
  renderGrids();
});
renderUnitSwitch();

// ---------- the form ----------
// Saves a run or hike to the Log as one line of text — "5.01 km 32:12, 7 m
// gain, Night Run" — on the Run or Hike entry for that day.

$("#add-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const status = $("#add-status");
  status.textContent = "";
  status.className = "status";

  const date = dateInput.value;
  const activity = $("#activity").value;
  const distanceValue = parseFloat($("#distance-value").value);
  const distanceUnit = $("#distance-unit").value;
  const durationSeconds = parseDurationToSeconds($("#duration").value);
  const rawElevation = $("#elevation-value").value.trim();
  const elevationValue = rawElevation === "" ? null : parseFloat(rawElevation);
  const elevationUnit = rawElevation === "" ? null : $("#elevation-unit").value;
  const notes = $("#notes").value.trim();

  if (!date || !Number.isFinite(distanceValue) || distanceValue <= 0) {
    status.textContent = "Date and a positive distance are required.";
    status.className = "status err";
    return;
  }
  if (durationSeconds === null) {
    status.textContent = "Duration must be MM:SS or H:MM:SS.";
    status.className = "status err";
    return;
  }
  if (rawElevation !== "" && (!Number.isFinite(elevationValue) || elevationValue < 0)) {
    status.textContent = "Elevation gain must be a non-negative number.";
    status.className = "status err";
    return;
  }

  try {
    const text = cardioSetText({ distanceValue, distanceUnit, durationSeconds, elevationValue, elevationUnit, notes });
    const res = await fetch("/api/workouts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date, exercise: ACTIVITY_EXERCISES[activity], sets: [text] }),
    });
    if (!res.ok) throw new Error((await res.json()).error || "Failed to save");

    status.textContent = "Saved to the Log.";
    status.className = "status ok";
    $("#duration").value = "";
    $("#elevation-value").value = "";
    $("#notes").value = "";
    dateInput.value = date;

    await refreshEntries();
  } catch (err) {
    status.textContent = err.message;
    status.className = "status err";
  }
});

// ---------- difficulty tables ----------
// The grids themselves (difficultyGrids, gridCellFor, gridDifficulty) live
// in utils.js, since the Log prices runs and hikes off them too.

function clock(sec) {
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}

// Short band labels, so a six-column table still fits a phone: the units go
// in the axis titles.
function bandLabels(edges, fmt) {
  return edges.map((lo, i) => {
    const hi = edges[i + 1];
    if (i === 0) return `<${fmt(hi)}`;
    if (hi === undefined) return `${fmt(lo)}+`;
    return `${fmt(lo)}–${fmt(hi)}`;
  });
}

const thousands = (n) => (n >= 1000 ? `${Math.round(n / 100) / 10}k` : String(n));

// Band edges are kept in miles, seconds per mile and feet; these read them
// out in the page's unit, so 1.5 mi shows as 2.4 km and 7:30/mi as 4:40/km.
const bandDistance = (mi) => String(unit === "km" ? Math.round((mi / KM_TO_MI) * 10) / 10 : mi);
const bandPace = (secPerMile) => clock(Math.round(unit === "km" ? secPerMile * KM_TO_MI : secPerMile));

const GRID_AXES = {
  run: {
    xLabels: (x) => bandLabels(x, bandDistance),
    // Easiest in the top-left corner: slowest at the top, speeding up down the
    // side. A pace band is (lo, hi].
    yLabels: (y) => y.map((lo, i) => (i === 0 ? `≤${bandPace(y[1])}` : i === y.length - 1 ? `>${bandPace(lo)}` : `${bandPace(lo)}–${bandPace(y[i + 1])}`)),
    yTitle: () => `Pace /${unit} ↓ faster`,
    xTitle: () => `Distance (${unit}) →`,
    noun: "run",
  },
  hike: {
    xLabels: (x) => bandLabels(x, bandDistance),
    // Gain bands are kept in feet; in metres they're rounded to the nearest 10.
    yLabels: (y) => bandLabels(y, (ft) => thousands(unit === "km" ? Math.round(ft / M_TO_FT / 10) * 10 : ft)),
    yTitle: () => `Gain (${unit === "km" ? "m" : "ft"}) ↓ more`,
    xTitle: () => `Distance (${unit}) →`,
    noun: "hike",
  },
};

function renderGrid(kind, counts) {
  const g = difficultyGrids[kind];
  const axes = GRID_AXES[kind];
  const xLabels = axes.xLabels(g.x);
  const yLabels = axes.yLabels(g.y);
  // The easiest cell sits top-left in both: run pace bands are listed fastest
  // first, so they're turned over; hike gain bands already start at the least.
  const rowOrder = kind === "run" ? g.y.map((_, i) => g.y.length - 1 - i) : g.y.map((_, i) => i);
  const rows = rowOrder.map((yi) => {
    const y = g.y[yi];
    const cells = g.x.map((x, xi) => {
      const d = gridDifficulty(kind, { x, y });
      const n = counts.get(`${x}|${y}`) || 0;
      const where = `${xLabels[xi]}, ${yLabels[yi]}`;
      const label = `${where}: ${d ? `difficulty ${d}` : "not ranked"}${n ? `, ${n} ${axes.noun}${n === 1 ? "" : "s"}` : ""}`;
      return `<td><button type="button" class="diff-cell${d ? ` diff-${d}` : ""}" data-activity="${kind}" data-x="${x}" data-y="${y}"
        title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}"><span class="diff-value">${d ?? ""}</span>${
        n ? `<span class="diff-count">${n}</span>` : ""
      }</button></td>`;
    });
    return `<tr><th scope="row">${escapeHtml(yLabels[yi])}</th>${cells.join("")}</tr>`;
  });
  $(`#${kind}-grid`).innerHTML = `
    <thead><tr><th class="diff-axis">${escapeHtml(axes.yTitle())}</th>${
      xLabels.map((l) => `<th scope="col">${escapeHtml(l)}</th>`).join("")
    }</tr></thead>
    <tbody>${rows.join("")}</tbody>
    <tfoot><tr><td></td><td colspan="${g.x.length}" class="muted diff-axis">${escapeHtml(axes.xTitle())}</td></tr></tfoot>`;
}

// Every run and hike in the Log, newest first, as /api/runs sends them.
let entries = [];

function renderGrids() {
  if (!difficultyGrids) return;
  for (const kind of ["run", "hike"]) {
    const counts = new Map();
    for (const w of entries) {
      if (w.activity !== kind) continue;
      const c = cardioCell(kind, cardioFacts(w));
      if (c) counts.set(`${c.x}|${c.y}`, (counts.get(`${c.x}|${c.y}`) || 0) + 1);
    }
    renderGrid(kind, counts);
  }
}

document.querySelector(".diff-grids").addEventListener("click", async (e) => {
  const btn = e.target.closest(".diff-cell");
  if (!btn || !difficultyGrids) return;
  const kind = btn.dataset.activity;
  const x = Number(btn.dataset.x);
  const y = Number(btn.dataset.y);
  const current = gridDifficulty(kind, { x, y });
  const next = current === null ? 1 : current >= 5 ? null : current + 1;
  const status = $("#grid-status");
  status.textContent = "";
  status.className = "status";
  // Shown straight away; put back if the save fails.
  const before = difficultyGrids[kind].cells;
  const others = before.filter((c) => !(c.x === x && c.y === y));
  difficultyGrids[kind].cells = next === null ? others : [...others, { x, y, difficulty: next }];
  renderGrids();
  renderEntries();
  try {
    const res = await fetch("/api/difficulty-grid", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ activity: kind, x, y, difficulty: next }),
    });
    if (!res.ok) throw new Error((await res.json()).error || "Failed to save");
  } catch (err) {
    difficultyGrids[kind].cells = before;
    renderGrids();
    renderEntries();
    status.textContent = err.message;
    status.className = "status err";
  }
});

// ---------- runs & hikes list ----------

let currentActivity = "";

// Run or Hike, as a coloured badge with its icon.
function activityBadge(kind) {
  const label = escapeHtml(ACTIVITY_LABELS[kind] || kind);
  return `<span class="activity-badge activity-${kind}">${activityIconSvg(kind, "activity-icon")}${label}</span>`;
}

function entryRowHtml(w) {
  const f = cardioFacts(w);
  const auto = autoDifficulty(w);
  const text = cardioText(w.sets);
  const wfu = workoutFatigueUnits(w.sets, w.exercise, w.exerciseName, w.fatigueRating, w.difficulty);
  const rated = w.fatigueRating !== null && w.fatigueRating !== undefined && w.fatigueRating !== "";
  const dash = '<span class="muted">—</span>';
  return `<tr>
    <td>${escapeHtml(formatDateWithYear(w.date))}</td>
    <td>${activityBadge(w.activity)}</td>
    <td>${text ? escapeHtml(text) : dash}</td>
    <td>${f.miles ? escapeHtml(showDistance(f.miles)) : dash}</td>
    <td>${f.seconds ? escapeHtml(formatDuration(f.seconds)) : dash}</td>
    <td class="muted">${f.pace ? escapeHtml(showPace(f.pace)) : "—"}</td>
    <td>${f.gainFeet != null ? escapeHtml(showClimb(f.gainFeet)) : dash}</td>
    <td>${rated ? '<span class="muted" title="Rated by hand in WFU on the Log">rated</span>' : difficultySelectHtml(w, auto)}</td>
    <td>${wfu ? escapeHtml(formatFatigueUnits(wfu)) : dash}</td>
  </tr>`;
}

function renderEntries() {
  const shown = currentActivity ? entries.filter((w) => w.activity === currentActivity) : entries;
  $("#runs-body").innerHTML = shown.map(entryRowHtml).join("");
  const runs = entries.filter((w) => w.activity === "run").length;
  const hikes = entries.length - runs;
  $("#runs-count").textContent = `${runs} run${runs === 1 ? "" : "s"}, ${hikes} hike${hikes === 1 ? "" : "s"}`;
}

async function refreshEntries() {
  const status = $("#runs-status");
  try {
    const [res] = await Promise.all([fetch("/api/runs"), difficultyGrids ? null : loadFatigueRates()]);
    if (!res.ok) throw new Error("Couldn't load the runs and hikes.");
    entries = (await res.json()).runs;
    renderEntries();
    renderGrids();
  } catch (err) {
    status.textContent = err.message;
    status.className = "status err";
  }
}

document.querySelector(".activity-filter").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-activity]");
  if (!b || b.dataset.activity === currentActivity) return;
  currentActivity = b.dataset.activity;
  for (const x of document.querySelectorAll(".activity-filter button")) {
    x.setAttribute("aria-pressed", String(x === b));
  }
  renderEntries();
});

$("#runs-body").addEventListener("change", async (e) => {
  const select = e.target.closest(".run-difficulty");
  if (!select) return;
  const status = $("#runs-status");
  status.textContent = "";
  status.className = "status";
  const id = Number(select.dataset.id);
  const difficulty = select.value === "" ? null : Number(select.value);
  try {
    await saveCardioDifficulty(id, difficulty);
    const w = entries.find((x) => x.id === id);
    if (w) w.difficulty = difficulty;
    renderEntries();
  } catch (err) {
    status.textContent = err.message;
    status.className = "status err";
    await refreshEntries();
  }
});

refreshEntries();
