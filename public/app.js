const $ = (sel) => document.querySelector(sel);

// ---------- add-workout form ----------

const setsList = $("#sets-list");
const dateInput = $("#date");
// The date is almost always today, so it reads as a word rather than a field:
// the picker sits invisibly over it and opens when it's tapped.
function showDate() {
  const d = dateInput.value;
  if (!d) {
    $("#date-text").textContent = "Pick a date";
    return;
  }
  // The date itself is always shown, with "Today" beside it when it is,
  // so what's being logged against is never hidden behind a word.
  const text = new Date(`${d}T00:00`).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: d.slice(0, 4) === todayIso().slice(0, 4) ? undefined : "numeric",
  });
  $("#date-text").textContent = d === todayIso() ? `Today · ${text}` : text;
}
dateInput.value = todayIso();
showDate();
// Until it's touched, the date box is "today", so it moves with a change of
// location; a date typed in by hand stays put.
let dateIsToday = true;
dateInput.addEventListener("input", () => {
  dateIsToday = false;
  showDate();
});
// A desktop browser only opens the picker from its icon, which is hidden.
dateInput.addEventListener("click", () => {
  try {
    dateInput.showPicker();
  } catch {
    // no showPicker, or already open: the native behaviour stands
  }
});

// ---------- location ----------
// Where you are: the place a workout is logged at, and the time zone "today"
// ends in. Set here and held until changed (see getLocation in utils.js). The
// device's clock never moves it, but when it disagrees the bar offers to.
const LOCATION_HINT_KEY = "locationHintDismissed";
let editingLocation = false;

function locationHintDismissed(tz) {
  try {
    return localStorage.getItem(LOCATION_HINT_KEY) === tz;
  } catch {
    return false;
  }
}

function renderLocationBar() {
  const bar = $("#location-bar");
  if (editingLocation) return;
  const loc = getLocation();
  const device = deviceTimeZone();
  // The place itself is what's tapped to change it, like the date beside
  // it. The time zone is in the tooltip: it's set with the place and rarely
  // looked at, so it doesn't get a share of the line.
  const here = loc
    ? `<span>at <button type="button" class="place-chip location-change"
         title="${escapeHtml(timeZoneLabel(loc.timeZone))} time. Tap to change.">${escapeHtml(loc.name)}</button></span>`
    : `<button type="button" class="link-button location-change">Set location</button>`;
  const moved =
    device && device !== appTimeZone() && !locationHintDismissed(device)
      ? `<div class="location-hint">This device is on ${escapeHtml(timeZoneLabel(device))} time.
           <button type="button" class="link-button location-move">move there</button>
           <button type="button" class="link-button location-stay">stay</button></div>`
      : "";
  bar.innerHTML = `<div class="location-line">${here}</div>${moved}`;
  bar.querySelector(".location-change").onclick = () => editLocation(loc?.timeZone ?? device ?? appTimeZone());
  bar.querySelector(".location-move")?.addEventListener("click", () => editLocation(device, true));
  bar.querySelector(".location-stay")?.addEventListener("click", () => {
    try {
      localStorage.setItem(LOCATION_HINT_KEY, device);
    } catch {
      // asked again next load
    }
    renderLocationBar();
  });
}

// `moving`: the place is new, so its name starts blank rather than as the
// old one.
function editLocation(timeZone, moving = false) {
  editingLocation = true;
  const loc = getLocation();
  const zones = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
  if (!zones.includes(timeZone)) zones.unshift(timeZone);
  const bar = $("#location-bar");
  bar.innerHTML = `<div class="location-edit">
      <input type="text" class="location-name" placeholder="Where are you? e.g. Seattle, Home gym" maxlength="80"
             value="${escapeHtml(moving ? "" : loc?.name ?? "")}" />
      <select class="location-tz" title="Time zone — where today ends">${zones
        .map((z) => `<option value="${escapeHtml(z)}"${z === timeZone ? " selected" : ""}>${escapeHtml(z.replace(/_/g, " "))}</option>`)
        .join("")}</select>
      <button type="button" class="small primary location-save">Save</button>
      <button type="button" class="small location-cancel">Cancel</button>
      <span class="status location-status"></span>
    </div>`;
  const name = bar.querySelector(".location-name");
  name.focus();
  const save = async () => {
    try {
      await saveLocation({ name: name.value.trim(), timeZone: bar.querySelector(".location-tz").value });
      editingLocation = false; // the "locationchange" redraw takes it from here
      renderLocationBar();
    } catch (err) {
      bar.querySelector(".location-status").textContent = err.message;
      bar.querySelector(".location-status").className = "status err location-status";
    }
  };
  bar.querySelector(".location-save").onclick = save;
  name.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.isComposing) {
      e.preventDefault();
      save();
    }
  });
  bar.querySelector(".location-cancel").onclick = () => {
    editingLocation = false;
    renderLocationBar();
  };
}

document.addEventListener("locationchange", () => {
  if (dateIsToday) dateInput.value = todayIso();
  showDate();
  renderLocationBar();
  refreshLog(); // which days start open follows "today"
});
renderLocationBar();

// One row to start: most entries are typed as a single "135x5x3" or pasted
// as a whole session, and rows that are wanted are one button away.
// The compact editor: the exercise, the set and all its buttons fit one
// line of a phone. The set box takes a weight and the reps box beside it
// the reps, x3 unless overruled — hidden for cardio, whose bare numbers are
// distances and times rather than weights.
// Tapping x1/x2, or picking reps, finishes the set, so it's saved there and
// then, as if Enter had been pressed.
const setsEditor = buildSetsEditor([""], {
  inline: true,
  repsBox: true,
  onRepsPicked: () => $("#add-form").requestSubmit(),
});
setsList.appendChild(setsEditor.el);

let dictionary = [];

// ---------- rest timer ----------
// Counts three minutes down from the last entry logged here, so the rest
// between sets is on the same screen the next set is typed into. The start
// time is kept in storage so a reload mid-rest picks the countdown back up.

const REST_MS = 3 * 60 * 1000;
const REST_KEY = "kilog.lastLoggedAt";
const restTimer = $("#rest-timer");
let restTick;

function showRestTimer(loggedAt) {
  clearInterval(restTick);
  // Drawn from the clock each tick rather than counted down, so a phone that
  // throttled the page while it was locked still shows the right time.
  const draw = () => {
    const left = loggedAt + REST_MS - Date.now();
    if (left <= 0) {
      clearInterval(restTick);
      restTimer.textContent = "Rest over";
      restTimer.classList.add("done");
      return;
    }
    const s = Math.ceil(left / 1000);
    restTimer.textContent = `Rest ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    restTimer.classList.remove("done");
  };
  restTimer.hidden = false;
  draw();
  restTick = setInterval(draw, 250);
}

function markLogged() {
  const now = Date.now();
  try {
    localStorage.setItem(REST_KEY, String(now));
  } catch {
    // Storage blocked: the timer still runs, it just won't survive a reload.
  }
  showRestTimer(now);
}

// A rest that already ran out before the page opened stays hidden rather
// than announcing one that ended long ago.
{
  let lastLogged = 0;
  try {
    lastLogged = Number(localStorage.getItem(REST_KEY)) || 0;
  } catch {}
  if (Date.now() - lastLogged < REST_MS) showRestTimer(lastLogged);
}

// The starting-weight column only appears once the typed exercise is one that
// has one — a machine's sled, a landmine's bar — so it follows along as the
// exercise field changes.
function syncAddFormSledVisibility() {
  const abbrev = $("#exercise").value.trim();
  setsEditor.setStartingLoadKind(startingLoadKindFor(dictionary, abbrev, nameFor(abbrev)));
  $("#rating-field").hidden = !isCardio(abbrev);
  setsEditor.setRepsBoxVisible(!isCardio(abbrev));
}

// Cardio is the one place a workout's fatigue is typed in rather than worked
// out from its sets (see workoutFatigueUnits), so the box only shows there.
const FATIGUE_RATING_HELP =
  "What the whole workout cost, in WFU — the units every fatigue total is in. " +
  "1 is about one heavy compound set. Leave it blank to use the default for cardio.";

function isCardio(abbrev) {
  return Boolean(abbrev) && classifyFatigueTier(abbrev, nameFor(abbrev)) === "cardio";
}
$("#exercise").addEventListener("input", syncAddFormSledVisibility);

async function loadDictionaryOptions() {
  const res = await fetch("/api/dictionary");
  dictionary = await res.json();
  registerDictionary(dictionary);
  const datalist = $("#exercise-options");
  datalist.innerHTML = dictionary
    .map(
      (d) =>
        `<option value="${escapeHtml(d.abbreviation)}">${escapeHtml(
          exerciseDisplayLabel(d.abbreviation, d.full_name)
        )}</option>`
    )
    .join("");
  syncAddFormSledVisibility();
}

function nameFor(abbrev) {
  const match = dictionary.find((d) => d.abbreviation === abbrev);
  return match?.full_name || null;
}

// Enter in any field saves the entry. The browser's own implicit submit isn't
// dependable here: committing a sets field can rebuild its row (splitting
// "100x5, 105x3" into two) and take the focused input out of the form first.
// IME composition is left alone so Enter can still confirm a candidate.
$("#add-form").addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || e.isComposing || e.target.tagName !== "INPUT") return;
  e.preventDefault();
  $("#add-form").requestSubmit();
});

$("#add-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const status = $("#add-status");
  status.textContent = "";
  status.className = "status";

  const date = dateInput.value;
  const exercise = $("#exercise").value.trim();
  const sets = setsEditor.values();
  const body = { date, exercise, sets };
  // Blank sends nothing rather than null: adding a line to a run already
  // logged today mustn't clear the rating it was given.
  const rating = $("#fatigue-rating").value.trim();
  if (isCardio(exercise) && rating !== "") body.fatigueRating = rating;
  // Logged where you are; a workout done elsewhere is changed from its row.
  // No location sends nothing, so it can't wipe one already there.
  const where = getLocation()?.name;
  if (where) body.location = where;

  if (!date || !exercise) {
    status.textContent = "Date and exercise are required.";
    status.className = "status err";
    return;
  }

  try {
    const res = await fetch("/api/workouts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error((await res.json()).error || "Failed to save");

    markLogged();
    status.textContent = "Saved!";
    status.className = "status ok";
    $("#exercise").value = "";
    $("#fatigue-rating").value = "";
    $("#rating-field").hidden = true;
    setsEditor.setRepsBoxVisible(true);
    setsEditor.reset([""]);
    dateInput.value = date; // keep date for logging multiple exercises same day

    await loadDictionaryOptions();
    await refreshLog();
  } catch (err) {
    status.textContent = err.message;
    status.className = "status err";
  }
});

// ---------- history table / log (grouped by day, newest day first) ----------

// A page is a week of training days; older ones come a page at a time from
// "Load more". Each day carries its v2 from the server (fatigueV2 on the day
// and on each workout): v2 reads every set against the lift's past year, which
// a page of the log can't be priced from on its own.
const DAYS_PER_PAGE = 7;
let dayOffset = 0;
let currentSearch = "";
// Days before today start folded to their header: the log is opened to add
// today's work, and history is there to look something up, not to scroll
// past. Days opened by hand stay open across a refresh (a save, an edit).
const openedDays = new Set();

function dayIsOpen(date) {
  return Boolean(currentSearch) || date >= todayIso() || openedDays.has(date);
}

function formatDayHeading(iso) {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso; // unrecognized format, just show it as-is
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return date.toLocaleDateString(undefined, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

async function fetchLog(reset) {
  if (reset) dayOffset = 0;
  const params = new URLSearchParams({ limit: DAYS_PER_PAGE, offset: dayOffset });
  if (currentSearch) params.set("search", currentSearch);
  if (fatigueV2Shown()) params.set("fatigueV2", "1");
  params.set("locations", "1");
  const res = await fetch(`/api/workouts?${params}`);
  return res.json();
}

// A day's total set count, plus how those sets split across the three
// fatigue tiers. Counted per set, not per exercise: five sets of snatch is
// five complex sets, which is what actually drives the session's cost. Every
// set of an exercise inherits that exercise's tier. Missed sets (zero
// completed reps) aren't work done and don't count — see countsAsSet.
// The day's WFU total rides along: same sets, weighted by what each one
// actually costs (see WFU_EXPLAINER), so an accessory day and a heavy
// weightlifting day of the same set count read differently.
// The day header's columns: the fatigue tiers, with cardio split so hikes
// get a column of their own beside the runs.
const DAY_TIER_COLUMNS = ["complex", "compound", "isolation", "technique", "cardio", "hike", "stretch"];
const DAY_TIER_LABELS = { ...FATIGUE_TIER_LABELS, hike: "Hike" };
const DAY_TIER_ICON_ONLY = new Set(["cardio", "hike", "stretch"]);

function dayColumn(w) {
  const tier = classifyFatigueTier(w.exercise, w.exerciseName);
  return tier === "cardio" && isHike(w.exercise, w.exerciseName) ? "hike" : tier;
}

function summarizeDay(workouts) {
  const byTier = Object.fromEntries(DAY_TIER_COLUMNS.map((t) => [t, 0]));
  let total = 0;
  let fatigueUnits = 0;
  for (const w of workouts) {
    const n = countSets(w.sets);
    total += n;
    fatigueUnits += workoutFatigueUnits(w.sets, w.exercise, w.exerciseName, w.fatigueRating, w.difficulty);
    byTier[dayColumn(w)] += n;
  }
  return { total, byTier, fatigueUnits };
}

// A small figure per fatigue tier, drawn in line so it takes the tier's
// colour (an emoji keeps its own): a barbell for complex — and again for
// technique, told apart by colour as the drills are the same lifts light — a
// plate for compound, a dumbbell for isolation, a running
// shoe for cardio, a mountain for hikes and a half-rolled mat for stretch.
const BARBELL_ICON =
  '<path d="M1 12h4M7.5 12h9M19 12h4M2.5 8.5v7M21.5 8.5v7"/><rect x="5" y="5" width="2.5" height="14" rx="1"/><rect x="16.5" y="5" width="2.5" height="14" rx="1"/>';
const TIER_ICONS = {
  complex: BARBELL_ICON,
  technique: BARBELL_ICON,
  compound:
    '<circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="6" stroke-width="1.25"/><circle cx="12" cy="12" r="2"/>',
  isolation:
    '<g transform="rotate(-45 12 12)"><path d="M8 12h8"/><rect x="5" y="7" width="3" height="10" rx="1"/><rect x="16" y="7" width="3" height="10" rx="1"/><path d="M3 9.5v5M21 9.5v5"/></g>',
  cardio: ACTIVITY_ICON_PATHS.run,
  hike: ACTIVITY_ICON_PATHS.hike,
  stretch:
    '<circle cx="7" cy="13" r="5.5"/><path d="M7 13a1.6 1.6 0 1 1 1.6 1.6M7 18.5h15.5v-2.5H11.6"/>',
};

function tierIcon(tier) {
  return `<svg class="tier-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${TIER_ICONS[tier]}</svg>`;
}

function dayHeaderHtml(date, workouts, v2) {
  const { total, byTier, fatigueUnits } = summarizeDay(workouts);
  // One fixed column per tier, in the same order on every day, so the counts
  // line up down the log. A tier the day didn't touch keeps its column empty
  // rather than closing up — a gap reads as "none" at a glance.
  const tierCells = DAY_TIER_COLUMNS.map((tier) => {
    const n = byTier[tier];
    if (!n) return `<span class="day-tier"></span>`;
    // Cardio, hikes and stretching are done-or-not for a day, so they show
    // their icon alone; the lifting tiers show how many sets.
    const binary = DAY_TIER_ICON_ONLY.has(tier);
    const label = binary
      ? `${DAY_TIER_LABELS[tier]} done`
      : `${n} ${DAY_TIER_LABELS[tier]} set${n === 1 ? "" : "s"}`;
    return `<span class="day-tier fatigue-${tier}" title="${escapeHtml(label)}" aria-label="${escapeHtml(
      label
    )}">${tierIcon(tier)}${binary ? "" : n}</span>`;
  }).join("");

  // A day of nothing but stretching or steady-state cardio scores no fatigue
  // units at all — omitted rather than shown as a "0". v2 rides in the same
  // pill while it's on trial; a day of only misses has v2 and no WFU.
  const wfuPill =
    fatigueUnits || v2
      ? `<span class="day-wfu" title="${escapeHtml(
          v2 === undefined ? WFU_EXPLAINER : `${WFU_EXPLAINER}\n\n${FATIGUE_V2_EXPLAINER}`
        )}">${formatFatigueUnits(
          fatigueUnits
        )} WFU${v2 === undefined ? "" : ` · v2 ${formatFatigueUnits(v2)}`}</span>`
      : "";

  // Folded, the header still says where the day was trained.
  const places = [...new Set(workouts.map((w) => w.location).filter(Boolean))];
  const where = places.length
    ? `<span class="day-location">${places.map(escapeHtml).join(" · ")}</span>`
    : "";

  return `
    <td colspan="3">
      <div class="day-head">
        <span class="day-chevron" aria-hidden="true">\u203A</span>
        <div class="day-head-body">
          <div class="day-head-main">
            <span class="day-heading">${escapeHtml(formatDayHeading(date))}</span>${where}
            <span class="day-summary">
              <span class="day-set-count">${total} set${total === 1 ? "" : "s"}</span>${wfuPill}
            </span>
          </div>
          <span class="day-tiers">${tierCells}</span>
        </div>
      </div>
    </td>
  `;
}

function renderDays(days, append) {
  const tbody = $("#log-body");
  if (!append) tbody.innerHTML = "";
  for (const day of days) {
    const open = dayIsOpen(day.date);
    const headerTr = document.createElement("tr");
    headerTr.className = `day-header-row${open ? "" : " is-collapsed"}`;
    headerTr.dataset.date = day.date;
    headerTr.tabIndex = 0;
    headerTr.setAttribute("role", "button");
    headerTr.setAttribute("aria-expanded", String(open));
    headerTr.innerHTML = dayHeaderHtml(day.date, day.workouts, fatigueV2Shown() ? day.fatigueV2 : undefined);
    dayWorkouts.set(day.date, day.workouts);
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "small day-copy";
    copyBtn.textContent = "Copy";
    copyBtn.title = "Copy this day's workout as plain text, e.g. to paste into a chatbot for a critique";
    headerTr.querySelector(".day-summary").appendChild(copyBtn);
    tbody.appendChild(headerTr);

    for (const w of day.workouts) {
      const tr = document.createElement("tr");
      if (!open) tr.classList.add("day-folded");
      tr.dataset.id = w.id;
      tr.dataset.date = day.date;
      tr.dataset.exercise = w.exercise;
      tr.dataset.sets = JSON.stringify(w.sets);
      tr.dataset.rating = w.fatigueRating ?? "";
      tr.dataset.location = w.location ?? "";
      tr.innerHTML = rowHtml(w);
      tbody.appendChild(tr);
    }
  }
  attachRowHandlers();
}

function toggleDay(headerTr) {
  const date = headerTr.dataset.date;
  const open = headerTr.classList.toggle("is-collapsed") === false;
  headerTr.setAttribute("aria-expanded", String(open));
  if (open) openedDays.add(date);
  else openedDays.delete(date);
  let tr = headerTr.nextElementSibling;
  while (tr && !tr.classList.contains("day-header-row")) {
    tr.classList.toggle("day-folded", !open);
    tr = tr.nextElementSibling;
  }
}

// ---------- copy a day as plain text ----------
// A day's workout written out for pasting into a chatbot to critique: no
// markup, every exercise on its own numbered block, sets one per line with
// any sled/bar starting weight spelled out, so nothing has to be decoded.

const dayWorkouts = new Map(); // date -> that day's workouts, as last drawn

function setPlainText(raw, abbreviation) {
  const { kind, kg, rest } = splitLoadPrefix(raw);
  if (!kind) return rest;
  const label = LOAD_PREFIX_LABELS[kind];
  return `${label} (${roundKg(startingWeightFor(kind, kg, abbreviation))}kg) + ${rest}`;
}

function dayPlainText(date, workouts) {
  const { total, fatigueUnits } = summarizeDay(workouts);
  const places = [...new Set(workouts.map((w) => w.location).filter(Boolean))];
  const lines = [
    `Workout: ${formatDayHeading(date)}${places.length ? ` (${places.join(", ")})` : ""}`,
    "Weights in kg. Sets written as weight x reps; a set of 0 reps is a miss.",
    `Total: ${total} working set${total === 1 ? "" : "s"}, ${formatFatigueUnits(fatigueUnits)} WFU (weighted fatigue units)`,
    "",
  ];
  workouts.forEach((w, i) => {
    const name = w.exerciseName ? `${w.exerciseName} (${w.exercise})` : w.exercise;
    const tier = FATIGUE_TIER_LABELS[classifyFatigueTier(w.exercise, w.exerciseName)];
    lines.push(`${i + 1}. ${name} [${tier}]`);
    const sets = (w.sets ?? []).filter((s) => String(s ?? "").trim() !== "");
    if (!sets.length) lines.push("   (no sets logged)");
    sets.forEach((s, j) => lines.push(`   Set ${j + 1}: ${setPlainText(s, w.exercise)}`));
    if (hasFatigueRating(classifyFatigueTier(w.exercise, w.exerciseName), w.fatigueRating)) {
      lines.push(`   Effort rating: ${w.fatigueRating} WFU`);
    }
    lines.push("");
  });
  return lines.join("\n").trimEnd() + "\n";
}

async function copyDay(btn) {
  const date = btn.closest("tr.day-header-row").dataset.date;
  const text = dayPlainText(date, dayWorkouts.get(date) ?? []);
  try {
    await navigator.clipboard.writeText(text);
    btn.textContent = "Copied";
  } catch {
    // Clipboard access is denied outside a secure context — prompt() at
    // least puts the text somewhere it can be selected by hand.
    window.prompt("Copy this workout:", text);
    return;
  }
  clearTimeout(btn.resetTimer);
  btn.resetTimer = setTimeout(() => (btn.textContent = "Copy"), 1500);
}

$("#log-body").addEventListener("click", (e) => {
  const copy = e.target.closest(".day-copy");
  if (copy) {
    copyDay(copy);
    return;
  }
  const header = e.target.closest("tr.day-header-row");
  if (header) toggleDay(header);
});
// A run or hike's difficulty, picked on its row. The day's WFU moves with
// it, so the Log is reloaded once it's saved.
$("#log-body").addEventListener("change", async (e) => {
  const select = e.target.closest(".run-difficulty");
  if (!select) return;
  try {
    await saveCardioDifficulty(Number(select.dataset.id), select.value === "" ? null : Number(select.value));
  } catch (err) {
    alert(err.message);
  }
  await refreshLog();
});
$("#log-body").addEventListener("keydown", (e) => {
  if (e.target.closest(".day-copy")) return; // the button's own Enter/Space click copies
  const header = e.target.closest("tr.day-header-row");
  if (header && (e.key === "Enter" || e.key === " ")) {
    e.preventDefault();
    toggleDay(header);
  }
});

function rowHtml(w) {
  const label = w.exerciseName ? escapeHtml(w.exerciseName) : escapeHtml(w.exercise);
  const abbrevNote = w.exerciseName ? `<span class="pill">${escapeHtml(w.exercise)}</span>` : "";
  const fatigueTier = classifyFatigueTier(w.exercise, w.exerciseName);
  // A hike is cardio, but labelled as itself so it reads apart from a run.
  const pillTier = fatigueTier === "cardio" && isHike(w.exercise, w.exerciseName) ? "hike" : fatigueTier;
  const fatiguePill = `<span class="pill fatigue-${pillTier}">${escapeHtml(DAY_TIER_LABELS[pillTier])}</span>`;

  // The movement pattern honours a hand-assigned value, so it reads off the
  // dictionary entry rather than re-deriving from the name alone.
  const entry = dictionary.find((d) => d.abbreviation === w.exercise);
  const pattern = entry
    ? movementPatternFor(entry)
    : classifyMovementPattern(w.exercise, w.exerciseName);
  const patternPill = pattern
    ? `<span class="pill pattern-${pattern}" title="Movement pattern">${escapeHtml(
        MOVEMENT_PATTERN_LABELS[pattern]
      )}</span>`
    : "";

  const isMajorLift = classifyMajorLift(w.exercise, w.exerciseName) !== null;
  const top = isMajorLift ? topScorableSetOf(w.sets, w.exercise, w.exerciseName) : null;

  const setsHtml = isMajorLift
    ? setsHtmlWithHover(w.sets, w.exercise, w.exerciseName)
    : w.sets.map((s) => renderSetLabel(s, w.exercise)).join(", ") || '<span class="muted">—</span>';
  const ormBadge = top
    ? `<span class="orm-badge" title="${escapeHtml(describeScoredSet(top))}">~${formatOneRM(top)} 1RM</span>`
    : "";

  // The exercise's fatigue rides on the set count's muted line rather than in
  // a pill — the day header carries the total, and a per-row pill on every
  // line would drown the log. While v2 is on trial both numbers show, so a
  // day's v2 can be traced to the lifts that make it up; a row of nothing
  // but misses has v2 and no sets.
  const n = countSets(w.sets);
  const mult = fatigueMultiplier(w.exercise, w.exerciseName);
  // A rated cardio workout costs its rating, whatever its lines count as. A
  // run or hike otherwise costs its difficulty, its own or its table cell's.
  const rated = hasFatigueRating(fatigueTier, w.fatigueRating);
  const kind = cardioKind(w.exercise, w.exerciseName);
  const auto = kind ? autoDifficulty(w) : null;
  const difficulty = rated || !kind ? null : w.difficulty ?? auto;
  const wfu = rated ? Number(w.fatigueRating) : difficulty ?? n * mult;
  const v2 = fatigueV2Shown() ? w.fatigueV2 : undefined;
  const setCountTitle =
    (rated
      ? `Rated by hand: ${formatFatigueUnits(wfu)} WFU for the whole workout. `
      : difficulty
        ? `Difficulty ${difficulty}${w.difficulty ? "" : " (from the Runs & Hikes table)"} = ${difficulty} WFU. `
        : `x${mult} fatigue = ${formatFatigueUnits(wfu)} WFU. `) +
    WFU_EXPLAINER +
    (v2 === undefined ? "" : `\n\n${FATIGUE_V2_EXPLAINER}`);
  const parts = [];
  if (n) parts.push(`${n} set${n === 1 ? "" : "s"}`);
  if (n || rated || difficulty) parts.push(`${formatFatigueUnits(wfu)} WFU${rated ? " (rated)" : ""}`);
  if (v2 !== undefined && (n || v2)) parts.push(`v2 ${formatFatigueUnits(v2)}`);
  const setCount = parts.length
    ? `<span class="set-count" title="${escapeHtml(setCountTitle)}">${parts.join(" · ")}</span>`
    : "";
  // Runs and hikes get the same 1-5 difficulty picker as on Runs & Hikes;
  // a hand rating in WFU overrides it, so it's hidden then.
  const difficultyPicker = kind && !rated ? difficultySelectHtml(w, auto) : "";

  return `
    <td class="cell-exercise">
      <a class="exercise-link" href="/lapse.html?exercise=${encodeURIComponent(w.exercise)}">${label}</a>${abbrevNote}${fatiguePill}${patternPill}${setCount}${difficultyPicker}
    </td>
    <td class="cell-sets">${setsHtml}${ormBadge}</td>
    <td class="actions">
      <button class="small edit-btn">Edit</button>
    </td>
  `;
}

function attachRowHandlers() {
  document.querySelectorAll(".edit-btn").forEach((btn) => {
    btn.onclick = () => startEdit(btn.closest("tr"));
  });
}

function startEdit(tr) {
  const id = tr.dataset.id;
  const date = tr.dataset.date;
  const exercise = tr.dataset.exercise;
  const sets = JSON.parse(tr.dataset.sets || "[]");
  const ratingField = isCardio(exercise)
    ? `<input type="text" inputmode="decimal" class="edit-rating" value="${escapeHtml(tr.dataset.rating)}"
         placeholder="WFU" title="${escapeHtml(FATIGUE_RATING_HELP)}" style="max-width:5.5rem" />`
    : "";

  tr.classList.add("edit-row");
  tr.innerHTML = `
    <td>
      <div class="edit-fields" style="display:flex; flex-wrap:wrap; gap:0.4rem;">
        <input type="date" class="edit-date" value="${escapeHtml(date)}" title="Date" style="max-width:9.5rem" />
        <input type="text" class="edit-exercise" value="${escapeHtml(exercise)}" title="Exercise" />
        <input type="text" class="edit-location" value="${escapeHtml(tr.dataset.location)}" title="Location"
               placeholder="Location" maxlength="80" />
        ${ratingField}
      </div>
    </td>
    <td class="cell-sets-edit"></td>
    <td class="actions">
      <button class="small primary save-btn">Save</button>
      <button class="small cancel-btn">Cancel</button>
    </td>
  `;
  const editor = buildSetsEditor(sets, {
    startingLoadKind: startingLoadKindFor(dictionary, exercise, nameFor(exercise)),
    repeatButton: true,
    inline: true,
  });
  tr.querySelector(".cell-sets-edit").appendChild(editor.el);
  tr.querySelector(".save-btn").onclick = () => saveEdit(tr, id, editor);
  tr.querySelector(".cancel-btn").onclick = () => refreshLog();
}

async function saveEdit(tr, id, editor) {
  const date = tr.querySelector(".edit-date").value.trim();
  const exercise = tr.querySelector(".edit-exercise").value.trim();
  const sets = editor.values();
  const body = { date, exercise, sets, location: tr.querySelector(".edit-location").value.trim() };
  // Only sent where the box was offered, so editing a lift can't clear a
  // rating it was never shown.
  const rating = tr.querySelector(".edit-rating");
  if (rating) body.fatigueRating = rating.value.trim();

  const res = await fetch(`/api/workouts/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    alert((await res.json()).error || "Failed to save");
    return;
  }
  markLogged();
  await loadDictionaryOptions();
  await refreshLog();
}

async function refreshLog() {
  await showLog(fetchLog(true));
}

// Draws the first page of the log from a fetch already under way.
async function showLog(firstPage) {
  const { days, totalDays, totalWorkouts } = await firstPage;
  renderDays(days, false);
  dayOffset = days.length;
  $("#count").textContent = `${totalWorkouts} entries across ${totalDays} days`;
  $("#load-more").style.display = dayOffset >= totalDays ? "none" : "";
}

$("#load-more").addEventListener("click", async () => {
  const { days, totalDays } = await fetchLog(false);
  renderDays(days, true);
  dayOffset += days.length;
  $("#load-more").style.display = dayOffset >= totalDays ? "none" : "";
});

let searchTimer;
$("#search").addEventListener("input", (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    currentSearch = e.target.value.trim();
    refreshLog();
  }, 250);
});

// The log is drawn only once the dictionary is in: an exercise's tier, rate
// and movement pattern can be set by hand there, and drawing first showed the
// name-derived guess on whichever loads won the race — so a lift's pill could
// read Technique on one load and Complex on the next. The workouts are asked
// for alongside it rather than after, though: only drawing them needs the
// dictionary, and waiting to ask cost a whole round trip on every load.
const firstPage = fetchLog(true);
Promise.allSettled([loadDictionaryOptions(), loadFatigueRates()]).then(() => showLog(firstPage));
mountFatigueV2Toggle($("#v2-toggle"), refreshLog);
