const $ = (sel) => document.querySelector(sel);

const dateInput = $("#date");
dateInput.value = todayIso();

const ACTIVITY_LABELS = { run: "Run", hike: "Hike" };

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

async function fetchLog(reset) {
  if (reset) offset = 0;
  const params = new URLSearchParams({ limit: PAGE_SIZE, offset });
  if (currentSearch) params.set("search", currentSearch);
  const res = await fetch(`/api/cardio?${params}`);
  return res.json();
}

function rowHtml(s) {
  const pace = formatPace(s.duration_seconds, s.distance_value, s.distance_unit);
  const elevation = s.elevation_value != null ? `${s.elevation_value} ${s.elevation_unit}` : '<span class="muted">—</span>';
  return `
    <td>${escapeHtml(formatShortDate(s.date))}</td>
    <td>${escapeHtml(ACTIVITY_LABELS[s.activity] || s.activity)}</td>
    <td>${s.distance_value} ${escapeHtml(s.distance_unit)}</td>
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

let searchTimer;
$("#search").addEventListener("input", (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    currentSearch = e.target.value.trim();
    refreshLog();
  }, 250);
});

refreshLog();
refreshRuns();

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

// The suggested difficulty, from the fastest pace and the time on feet.
// Null when there's no pace to go by.
function runDifficulty({ fastest, seconds }) {
  if (!fastest) return null;
  if (fastest < 6 * 60) return 5;
  if (fastest < 7 * 60) return 4;
  if (fastest < 8 * 60) return 3;
  if (seconds >= 30 * 60) return 3;
  if (seconds >= 10 * 60) return 2;
  return 1;
}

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
  const auto = runDifficulty(f);
  const text = runText(run);
  const dash = '<span class="muted">—</span>';
  return `<tr>
    <td>${escapeHtml(formatShortDate(run.date))}</td>
    <td>${text ? escapeHtml(text) : dash}${
      run.source === "cardio" ? ' <span class="muted">(logged here)</span>' : ""
    }</td>
    <td>${f.miles ? `${Math.round(f.miles * 100) / 100} mi` : dash}</td>
    <td>${f.seconds ? escapeHtml(formatDuration(f.seconds)) : dash}</td>
    <td class="muted">${f.pace ? escapeHtml(formatPace(f.pace, 1, "mi")) : "—"}</td>
    <td>${difficultySelect(run, auto)}</td>
  </tr>`;
}

async function refreshRuns() {
  const status = $("#runs-status");
  try {
    const res = await fetch("/api/runs");
    if (!res.ok) throw new Error("Couldn't load the runs.");
    const { runs } = await res.json();
    $("#runs-body").innerHTML = runs.map(runRowHtml).join("");
    $("#runs-count").textContent = `${runs.length} runs`;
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
