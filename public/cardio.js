const $ = (sel) => document.querySelector(sel);

const dateInput = $("#date");
dateInput.value = todayIso();

const ACTIVITY_LABELS = { run: "Run", hike: "Hike" };

// ---------- miles or kilometres ----------
// One switch for the whole page: every distance and pace shown — the
// tables, the difficulty grids and the form's default units — reads in the
// chosen unit, with elevation in feet or metres to match. What's stored is untouched; an entry keeps the unit it was
// typed in, and the edit boxes still show that.
const UNIT_KEY = "kilog.cardio.distanceUnit";
const MI_PER_KM = 0.621371;
let unit = "mi";
try {
  if (localStorage.getItem(UNIT_KEY) === "km") unit = "km";
} catch {}

function toMiles(value, from) {
  return from === "km" ? value * MI_PER_KM : value;
}

// A distance given in miles, in the page's unit.
function showDistance(miles) {
  const v = unit === "km" ? miles / MI_PER_KM : miles;
  return `${Math.round(v * 100) / 100} ${unit}`;
}

// Dates on this page carry their year: the runs go back years, and "Dec 7"
// alone doesn't say which.
function formatDateWithYear(iso) {
  return formatDate(iso, { month: "short", day: "numeric", year: "numeric" });
}

// Elevation follows the same switch: feet alongside miles, metres alongside
// kilometres, whichever unit the entry was typed in.
const FT_PER_M = 3.28084;

function showElevation(value, from) {
  const feet = from === "m" ? value * FT_PER_M : value;
  return unit === "km" ? `${Math.round(feet / FT_PER_M)} m` : `${Math.round(feet)} ft`;
}

// A pace given in seconds per mile, in the page's unit.
function showPace(secPerMile) {
  return formatPace(unit === "km" ? secPerMile * MI_PER_KM : secPerMile, 1, unit);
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
  refreshLog();
  renderRunRows();
  renderGrids();
});
renderUnitSwitch();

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
    const res = await fetch("/api/cardio", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        date, activity, distanceValue, distanceUnit, durationSeconds, elevationValue, elevationUnit, notes,
      }),
    });
    if (!res.ok) throw new Error((await res.json()).error || "Failed to save");

    status.textContent = "Saved!";
    status.className = "status ok";
    $("#duration").value = "";
    $("#elevation-value").value = "";
    $("#notes").value = "";
    dateInput.value = date;

    await Promise.all([refreshLog(), refreshRuns()]);
  } catch (err) {
    status.textContent = err.message;
    status.className = "status err";
  }
});

// ---------- history table ----------

const PAGE_SIZE = 20;
let offset = 0;
let currentSearch = "";
let currentActivity = "";

async function fetchLog(reset) {
  if (reset) offset = 0;
  const params = new URLSearchParams({ limit: PAGE_SIZE, offset });
  if (currentSearch) params.set("search", currentSearch);
  if (currentActivity) params.set("activity", currentActivity);
  const res = await fetch(`/api/cardio?${params}`);
  return res.json();
}

// Run or Hike, as a coloured badge with its icon, so the two read apart down
// the History table.
function activityBadge(activity) {
  const label = escapeHtml(ACTIVITY_LABELS[activity] || activity);
  if (!ACTIVITY_ICON_PATHS[activity]) return label;
  return `<span class="activity-badge activity-${activity}">${activityIconSvg(activity, "activity-icon")}${label}</span>`;
}

function rowHtml(s) {
  const miles = toMiles(s.distance_value, s.distance_unit);
  const pace = miles ? showPace(s.duration_seconds / miles) : null;
  const elevation =
    s.elevation_value != null ? escapeHtml(showElevation(s.elevation_value, s.elevation_unit)) : '<span class="muted">—</span>';
  return `
    <td>${escapeHtml(formatDateWithYear(s.date))}</td>
    <td>${activityBadge(s.activity)}</td>
    <td>${escapeHtml(showDistance(miles))}</td>
    <td>${escapeHtml(formatDuration(s.duration_seconds))}</td>
    <td class="muted">${pace ? escapeHtml(pace) : "—"}</td>
    <td>${elevation}</td>
    <td>${s.notes ? escapeHtml(s.notes) : '<span class="muted">—</span>'}</td>
    <td class="actions">
      <button class="small edit-btn">Edit</button>
      <button class="small danger delete-btn">Delete</button>
    </td>
  `;
}

function renderRows(sessions, append) {
  const tbody = $("#cardio-body");
  if (!append) tbody.innerHTML = "";
  for (const s of sessions) {
    const tr = document.createElement("tr");
    tr.dataset.session = JSON.stringify(s);
    tr.innerHTML = rowHtml(s);
    tbody.appendChild(tr);
  }
  attachRowHandlers();
}

function attachRowHandlers() {
  document.querySelectorAll(".edit-btn").forEach((btn) => {
    btn.onclick = () => startEdit(btn.closest("tr"));
  });
  document.querySelectorAll(".delete-btn").forEach((btn) => {
    btn.onclick = () => deleteRow(btn.closest("tr"));
  });
}

function startEdit(tr) {
  const s = JSON.parse(tr.dataset.session);
  tr.innerHTML = `
    <td><input type="date" class="edit-date" value="${escapeHtml(s.date)}" style="max-width:9.5rem" /></td>
    <td>
      <select class="edit-activity">
        <option value="run" ${s.activity === "run" ? "selected" : ""}>Run</option>
        <option value="hike" ${s.activity === "hike" ? "selected" : ""}>Hike</option>
      </select>
    </td>
    <td>
      <div style="display:flex; gap:0.3rem;">
        <input type="text" class="edit-distance" value="${s.distance_value}" style="max-width:5rem" />
        <select class="edit-distance-unit">
          <option value="mi" ${s.distance_unit === "mi" ? "selected" : ""}>mi</option>
          <option value="km" ${s.distance_unit === "km" ? "selected" : ""}>km</option>
        </select>
      </div>
    </td>
    <td><input type="text" class="edit-duration" value="${escapeHtml(formatDuration(s.duration_seconds))}" style="max-width:6rem" /></td>
    <td class="muted">—</td>
    <td>
      <div style="display:flex; gap:0.3rem;">
        <input type="text" class="edit-elevation" value="${s.elevation_value ?? ""}" placeholder="optional" style="max-width:5rem" />
        <select class="edit-elevation-unit">
          <option value="ft" ${s.elevation_unit === "m" ? "" : "selected"}>ft</option>
          <option value="m" ${s.elevation_unit === "m" ? "selected" : ""}>m</option>
        </select>
      </div>
    </td>
    <td><input type="text" class="edit-notes" value="${escapeHtml(s.notes ?? "")}" /></td>
    <td class="actions">
      <button class="small primary save-btn">Save</button>
      <button class="small cancel-btn">Cancel</button>
    </td>
  `;
  tr.querySelector(".save-btn").onclick = () => saveEdit(tr, s.id);
  tr.querySelector(".cancel-btn").onclick = () => refreshLog();
}

async function saveEdit(tr, id) {
  const date = tr.querySelector(".edit-date").value.trim();
  const activity = tr.querySelector(".edit-activity").value;
  const distanceValue = parseFloat(tr.querySelector(".edit-distance").value);
  const distanceUnit = tr.querySelector(".edit-distance-unit").value;
  const durationSeconds = parseDurationToSeconds(tr.querySelector(".edit-duration").value);
  const rawElevation = tr.querySelector(".edit-elevation").value.trim();
  const elevationValue = rawElevation === "" ? null : parseFloat(rawElevation);
  const elevationUnit = rawElevation === "" ? null : tr.querySelector(".edit-elevation-unit").value;
  const notes = tr.querySelector(".edit-notes").value.trim();

  if (durationSeconds === null) {
    alert("Duration must be MM:SS or H:MM:SS.");
    return;
  }

  const res = await fetch(`/api/cardio/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      date, activity, distanceValue, distanceUnit, durationSeconds, elevationValue, elevationUnit, notes,
    }),
  });
  if (!res.ok) {
    alert((await res.json()).error || "Failed to save");
    return;
  }
  await refreshLog();
  await refreshRuns();
}

async function deleteRow(tr) {
  const s = JSON.parse(tr.dataset.session);
  if (!confirm(`Delete this ${ACTIVITY_LABELS[s.activity] || s.activity} from ${s.date}?`)) return;
  const res = await fetch(`/api/cardio/${s.id}`, { method: "DELETE" });
  if (!res.ok) {
    alert((await res.json()).error || "Failed to delete");
    return;
  }
  await refreshLog();
  await refreshRuns();
}

async function refreshLog() {
  const { sessions, total } = await fetchLog(true);
  renderRows(sessions, false);
  offset = sessions.length;
  $("#count").textContent = `${total} entries`;
  $("#load-more").style.display = offset >= total ? "none" : "";
}

$("#load-more").addEventListener("click", async () => {
  const { sessions, total } = await fetchLog(false);
  renderRows(sessions, true);
  offset += sessions.length;
  $("#load-more").style.display = offset >= total ? "none" : "";
});

document.querySelector(".activity-filter").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-activity]");
  if (!b || b.dataset.activity === currentActivity) return;
  currentActivity = b.dataset.activity;
  for (const x of document.querySelectorAll(".activity-filter button")) {
    x.setAttribute("aria-pressed", String(x === b));
  }
  refreshLog();
});

let searchTimer;
$("#search").addEventListener("input", (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    currentSearch = e.target.value.trim();
    refreshLog();
  }, 250);
});

// ---------- all runs ----------
// Runs logged on the Log are free text — "1 mile 7:30", "5:39 mile",
// "4 mile run 9 minute pace", "Half mile 3 minutes, 1 mile 7:30" — so their
// distance and time are read out of the words. Anything the reader can't
// make sense of still shows, just without a pace or a suggested difficulty.

const KM_TO_MI = 0.621371;
const RUN_DISTANCE_UNITS = { mi: 1, mile: 1, miles: 1, km: KM_TO_MI, kms: KM_TO_MI, k: KM_TO_MI };
const RUN_MINUTE_UNITS = new Set(["min", "mins", "minute", "minutes"]);
const RUN_SECOND_UNITS = new Set(["s", "sec", "secs", "second", "seconds"]);
const RUN_WORD_NUMBERS = { half: 0.5, quarter: 0.25 };

function clockSeconds(token) {
  const m = token.match(/^(\d+):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  return m[3] ? +m[1] * 3600 + +m[2] * 60 + +m[3] : +m[1] * 60 + +m[2];
}

function runNumber(token) {
  if (token in RUN_WORD_NUMBERS) return RUN_WORD_NUMBERS[token];
  return /^\d*\.?\d+$/.test(token) ? Number(token) : null;
}

// The text as a list of distances (in miles) and times (in seconds; a pace
// is a time per mile), in the order they were written.
function runEvents(text) {
  const tokens = String(text).toLowerCase().replace(/[,;?()]/g, " ").split(/\s+/).filter(Boolean);
  const events = [];
  const isPace = (j) => tokens[j] === "pace";
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const next = tokens[i + 1];
    const clock = clockSeconds(t);
    if (clock !== null) {
      let j = i + 1;
      if (RUN_MINUTE_UNITS.has(tokens[j])) j++;
      events.push({ time: clock, pace: isPace(j) });
      i = isPace(j) ? j : j - 1;
      continue;
    }
    const n = runNumber(t);
    if (n !== null) {
      if (next in RUN_DISTANCE_UNITS) {
        events.push({ miles: n * RUN_DISTANCE_UNITS[next] });
        i++;
      } else if (RUN_MINUTE_UNITS.has(next)) {
        events.push({ time: n * 60, pace: isPace(i + 2) });
        i += isPace(i + 2) ? 2 : 1;
      } else if (RUN_SECOND_UNITS.has(next)) {
        events.push({ time: n, pace: false });
        i++;
      } else if (/^\d{3,4}$/.test(t) && events.at(-1)?.miles && Number(t.slice(-2)) < 60) {
        // "1 mile 730": a clock time typed without its colon.
        events.push({ time: Number(t.slice(0, -2)) * 60 + Number(t.slice(-2)), pace: false });
      } else if (next && (clockSeconds(next) !== null || (runNumber(next) !== null && RUN_MINUTE_UNITS.has(tokens[i + 2])))) {
        // ".75 6 min": a bare number right before a time is a distance in miles.
        events.push({ miles: n });
      }
      continue;
    }
    // "5:39 mile": a unit with no number in front of it is one of that unit.
    if (t === "mile" || t === "km") events.push({ miles: RUN_DISTANCE_UNITS[t] });
  }
  return events;
}

// Pairs each distance with the time next to it (before or after). A time
// with no distance beside it — "w 27 minute stop" — is only counted when the
// run has no paired segments at all, e.g. "30 minutes".
function runSegments(text) {
  const segments = [];
  let miles = null;
  let time = null;
  const pair = () => {
    segments.push({ miles, seconds: time.pace ? time.time * miles : time.time });
    miles = null;
    time = null;
  };
  for (const e of runEvents(text)) {
    if (e.miles !== undefined) {
      if (miles !== null) segments.push({ miles, seconds: null });
      miles = e.miles;
      if (time) pair();
    } else {
      if (time && !time.pace) segments.push({ miles: null, seconds: time.time });
      time = e;
      if (miles !== null) pair();
    }
  }
  if (miles !== null) segments.push({ miles, seconds: null });
  if (time && !time.pace) segments.push({ miles: null, seconds: time.time });
  return segments;
}

// Distance, time and pace for a whole run, plus its fastest stretch's pace,
// which is what the difficulty goes by.
function runSummary(segments) {
  const paired = segments.filter((s) => s.miles && s.seconds);
  const miles = segments.reduce((n, s) => n + (s.miles || 0), 0) || null;
  const seconds = paired.length
    ? paired.reduce((n, s) => n + s.seconds, 0)
    : segments.reduce((n, s) => n + (s.seconds || 0), 0) || null;
  const pairedMiles = paired.reduce((n, s) => n + s.miles, 0);
  const pace = paired.length ? paired.reduce((n, s) => n + s.seconds, 0) / pairedMiles : null;
  const fastest = paired.length ? Math.min(...paired.map((s) => s.seconds / s.miles)) : null;
  return { miles, seconds, pace, fastest };
}

// ---------- difficulty tables ----------
// Bands come from the server (see DIFFICULTY_GRIDS in server.ts), each keyed
// by its lower edge. Run pace bands are (lo, hi] — "slower than 7:30" — and
// every other band is [lo, hi).

const M_TO_FT = 3.28084;
let grids = null;

function bandIndex(edges, value, exclusive) {
  let i = 0;
  for (let k = 1; k < edges.length; k++) if (exclusive ? value > edges[k] : value >= edges[k]) i = k;
  return i;
}

function gridCellFor(activity, miles, y) {
  const g = grids?.[activity];
  if (!g || !miles || y == null) return null;
  return { x: g.x[bandIndex(g.x, miles, false)], y: g.y[bandIndex(g.y, y, activity === "run")] };
}

function gridDifficulty(activity, cell) {
  if (!cell) return null;
  return grids[activity].cells.find((c) => c.x === cell.x && c.y === cell.y)?.difficulty ?? null;
}

// A run's cell, by its distance and average pace. Null when either is missing.
function runCell(f) {
  return gridCellFor("run", f.miles, f.pace);
}

function hikeCell(s) {
  if (s.elevation_value == null) return null;
  const miles = s.distance_value * (s.distance_unit === "km" ? KM_TO_MI : 1);
  const feet = s.elevation_value * (s.elevation_unit === "m" ? M_TO_FT : 1);
  return gridCellFor("hike", miles, feet);
}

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

// Band edges are kept in miles and seconds per mile; these read them out in
// the page's unit, so 1.5 mi shows as 2.4 km and 7:30/mi as 4:40/km.
const bandDistance = (mi) => String(unit === "km" ? Math.round((mi / MI_PER_KM) * 10) / 10 : mi);
const bandPace = (secPerMile) => clock(Math.round(unit === "km" ? secPerMile * MI_PER_KM : secPerMile));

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
    yLabels: (y) => bandLabels(y, (ft) => thousands(unit === "km" ? Math.round(ft / FT_PER_M / 10) * 10 : ft)),
    yTitle: () => `Gain (${unit === "km" ? "m" : "ft"}) ↓ more`,
    xTitle: () => `Distance (${unit}) →`,
    noun: "hike",
  },
};

function renderGrid(activity, counts) {
  const g = grids[activity];
  const axes = GRID_AXES[activity];
  const xLabels = axes.xLabels(g.x);
  const yLabels = axes.yLabels(g.y);
  // The easiest cell sits top-left in both: run pace bands are listed fastest
  // first, so they're turned over; hike gain bands already start at the least.
  const rowOrder = activity === "run" ? g.y.map((_, i) => g.y.length - 1 - i) : g.y.map((_, i) => i);
  const rows = rowOrder.map((yi) => {
    const y = g.y[yi];
    const cells = g.x.map((x, xi) => {
      const d = gridDifficulty(activity, { x, y });
      const n = counts.get(`${x}|${y}`) || 0;
      const where = `${xLabels[xi]}, ${yLabels[yi]}`;
      const label = `${where}: ${d ? `difficulty ${d}` : "not ranked"}${n ? `, ${n} ${axes.noun}${n === 1 ? "" : "s"}` : ""}`;
      return `<td><button type="button" class="diff-cell${d ? ` diff-${d}` : ""}" data-activity="${activity}" data-x="${x}" data-y="${y}"
        title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}"><span class="diff-value">${d ?? ""}</span>${
        n ? `<span class="diff-count">${n}</span>` : ""
      }</button></td>`;
    });
    return `<tr><th scope="row">${escapeHtml(yLabels[yi])}</th>${cells.join("")}</tr>`;
  });
  $(`#${activity}-grid`).innerHTML = `
    <thead><tr><th class="diff-axis">${escapeHtml(axes.yTitle())}</th>${
      xLabels.map((l) => `<th scope="col">${escapeHtml(l)}</th>`).join("")
    }</tr></thead>
    <tbody>${rows.join("")}</tbody>
    <tfoot><tr><td></td><td colspan="${g.x.length}" class="muted diff-axis">${escapeHtml(axes.xTitle())}</td></tr></tfoot>`;
}

let lastRuns = [];
let lastHikes = [];

function renderGrids() {
  if (!grids) return;
  const tally = (cells) => {
    const m = new Map();
    for (const c of cells) if (c) m.set(`${c.x}|${c.y}`, (m.get(`${c.x}|${c.y}`) || 0) + 1);
    return m;
  };
  renderGrid("run", tally(lastRuns.map((r) => runCell(runFacts(r)))));
  renderGrid("hike", tally(lastHikes.map(hikeCell)));
}

async function loadGrids() {
  const res = await fetch("/api/difficulty-grid");
  if (!res.ok) throw new Error("Couldn't load the difficulty tables.");
  grids = await res.json();
}

async function loadHikes() {
  const res = await fetch("/api/cardio?limit=200&search=hike");
  if (!res.ok) return;
  lastHikes = (await res.json()).sessions.filter((s) => s.activity === "hike");
}

document.querySelector(".diff-grids").addEventListener("click", async (e) => {
  const btn = e.target.closest(".diff-cell");
  if (!btn) return;
  const { activity } = btn.dataset;
  const x = Number(btn.dataset.x);
  const y = Number(btn.dataset.y);
  const current = gridDifficulty(activity, { x, y });
  const next = current === null ? 1 : current >= 5 ? null : current + 1;
  const status = $("#grid-status");
  status.textContent = "";
  status.className = "status";
  // Shown straight away; put back if the save fails.
  const cells = grids[activity].cells.filter((c) => !(c.x === x && c.y === y));
  const before = grids[activity].cells;
  grids[activity].cells = next === null ? cells : [...cells, { x, y, difficulty: next }];
  renderGrids();
  renderRunRows();
  try {
    const res = await fetch("/api/difficulty-grid", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ activity, x, y, difficulty: next }),
    });
    if (!res.ok) throw new Error((await res.json()).error || "Failed to save");
  } catch (err) {
    grids[activity].cells = before;
    renderGrids();
    renderRunRows();
    status.textContent = err.message;
    status.className = "status err";
  }
});

function runText(run) {
  if (run.source === "cardio") return run.notes || "";
  // Sets typed a word at a time ("1 | mile | 7:30") read back as one line;
  // sets that are whole runs on their own are kept apart.
  const sets = run.sets || [];
  return sets.join(sets.every((v) => !/\s/.test(v)) ? " " : ", ");
}

function runFacts(run) {
  if (run.source === "cardio") {
    const miles = run.distanceValue * (run.distanceUnit === "km" ? KM_TO_MI : 1);
    return runSummary([{ miles, seconds: run.durationSeconds }]);
  }
  let segments = runSegments(runText(run));
  // "quarter mile interval?" with sets of "1:10": the distance is in the name.
  if (!segments.some((s) => s.miles) && run.exerciseName) {
    const named = runEvents(run.exerciseName).find((e) => e.miles);
    if (named) segments = runSegments(`${named.miles} mi ${runText(run)}`);
  }
  return runSummary(segments);
}

function difficultySelect(run, auto) {
  const options = [
    `<option value="">${auto ? `Auto · ${auto}` : "—"}</option>`,
    ...[1, 2, 3, 4, 5].map(
      (n) => `<option value="${n}"${run.difficulty === n ? " selected" : ""}>${n}</option>`
    ),
  ];
  return `<select class="run-difficulty" data-source="${escapeHtml(run.source)}" data-id="${run.id}"
    aria-label="Difficulty for the run on ${escapeHtml(run.date)}">${options.join("")}</select>`;
}

function runRowHtml(run) {
  const f = runFacts(run);
  const auto = gridDifficulty("run", runCell(f));
  const text = runText(run);
  const dash = '<span class="muted">—</span>';
  return `<tr>
    <td>${escapeHtml(formatDateWithYear(run.date))}</td>
    <td>${text ? escapeHtml(text) : dash}${
      run.source === "cardio" ? ' <span class="muted">(logged here)</span>' : ""
    }</td>
    <td>${f.miles ? escapeHtml(showDistance(f.miles)) : dash}</td>
    <td>${f.seconds ? escapeHtml(formatDuration(f.seconds)) : dash}</td>
    <td class="muted">${f.pace ? escapeHtml(showPace(f.pace)) : "—"}</td>
    <td>${difficultySelect(run, auto)}</td>
  </tr>`;
}

function renderRunRows() {
  $("#runs-body").innerHTML = lastRuns.map(runRowHtml).join("");
  $("#runs-count").textContent = `${lastRuns.length} runs`;
}

async function refreshRuns() {
  const status = $("#runs-status");
  try {
    const [res] = await Promise.all([fetch("/api/runs"), grids ? null : loadGrids(), loadHikes()]);
    if (!res.ok) throw new Error("Couldn't load the runs.");
    lastRuns = (await res.json()).runs;
    renderRunRows();
    renderGrids();
  } catch (err) {
    status.textContent = err.message;
    status.className = "status err";
  }
}

$("#runs-body").addEventListener("change", async (e) => {
  const select = e.target.closest(".run-difficulty");
  if (!select) return;
  const status = $("#runs-status");
  status.textContent = "";
  status.className = "status";
  try {
    const res = await fetch("/api/runs/difficulty", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        source: select.dataset.source,
        id: Number(select.dataset.id),
        difficulty: select.value === "" ? null : Number(select.value),
      }),
    });
    if (!res.ok) throw new Error((await res.json()).error || "Failed to save");
  } catch (err) {
    status.textContent = err.message;
    status.className = "status err";
    await refreshRuns();
  }
});

// Last, so everything above is defined before the first load uses it.
refreshLog();
refreshRuns();
