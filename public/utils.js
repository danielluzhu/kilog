// Shared helpers used across all four tabs. Loaded before each page's own
// script via a plain <script> tag (no build step / bundler in this app).

// ---------- per-exercise memo ----------
// The name classifiers below read nothing but the strings they're given, yet
// a page prices every set of the whole log through them: about 12,000 sets
// over a couple of hundred distinct exercises, so nearly every call repeats
// one already made. Each answer is worked out once per exercise and kept.
// Only for functions that read nothing else — anything that reads a
// dictionary override or a rate stays uncached.
//
// The cache hangs off the function itself, one level of Map per argument:
// building a joined key string on every call cost more than the lookups.
function memoByName(fn, abbreviation, fullName, extra) {
  const level = (map, key) => {
    let next = map.get(key);
    if (!next) map.set(key, (next = new Map()));
    return next;
  };
  const cache = level(level(fn.memo || (fn.memo = new Map()), abbreviation ?? ""), fullName ?? "");
  const key = extra ?? "";
  let hit = cache.get(key);
  if (hit === undefined && !cache.has(key)) cache.set(key, (hit = fn(abbreviation, fullName, extra)));
  return hit;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]);
}

function parseDateParts(iso) {
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

// One formatter per set of options, built on first use: toLocaleDateString
// builds a fresh one on every call, and the Volume page labels thousands of
// dates per render.
const DATE_FORMATTERS = new Map();
function formatDate(iso, opts) {
  const d = parseDateParts(iso);
  if (!d) return iso;
  const options = opts ?? { year: "numeric", month: "short", day: "numeric" };
  const key = JSON.stringify(options);
  let formatter = DATE_FORMATTERS.get(key);
  if (!formatter) DATE_FORMATTERS.set(key, (formatter = new Intl.DateTimeFormat(undefined, options)));
  return formatter.format(d);
}

function formatShortDate(iso) {
  return formatDate(iso, { month: "short", day: "numeric" });
}

// ---------- charts ----------
// Charts are drawn in SVG user units equal to screen pixels. A fixed 760-wide
// viewBox scaled down to a 340px phone shrank the 10px axis labels to about
// four, so each chart takes its drawing width from the box it's mounted in.
function chartWidth(wrap, max = 760) {
  const w = Math.round(wrap.clientWidth || max);
  return Math.max(280, Math.min(max, w));
}

// Calls `redraw` when the page's width really changes (rotation, a resized
// window) — not on the height-only resizes a phone's toolbar makes on scroll.
function onWidthChange(redraw) {
  let lastWidth = window.innerWidth;
  let frame = 0;
  window.addEventListener("resize", () => {
    if (window.innerWidth === lastWidth) return;
    lastWidth = window.innerWidth;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(redraw);
  });
}

// Centres a chart tooltip over `leftPx`, but slides it inward when it would
// run past either edge of the chart — which on a phone is the screen edge.
function placeChartTooltip(tooltip, leftPx, topPx, boxWidth) {
  const half = tooltip.offsetWidth / 2;
  const left = half * 2 >= boxWidth ? boxWidth / 2 : Math.min(boxWidth - half, Math.max(half, leftPx));
  tooltip.style.left = `${left}px`;
  tooltip.style.top = `${Math.max(0, topPx)}px`;
}

// ---------- "today" ----------
// This log's day boundary is the time zone of the location set on the Log,
// not whatever the device happens to say and not UTC: a session finished at
// 6pm belongs to that day wherever the phone's clock is set, where
// `new Date().toISOString()` would call it tomorrow by evening and pre-fill
// the wrong date on the add form. With no location set it's Pacific, which
// is where the log has always been kept. Everything that asks "what is
// today" goes through here.
//
// Stored dates carry no time of day, so this is only ever about which
// calendar day "now" falls on; displaying a stored date needs no timezone at
// all (parseDateParts builds it at local midnight and it renders as itself).
const DEFAULT_TIME_ZONE = "America/Los_Angeles";

// Intl gets the DST shift right, which hand-rolled offset arithmetic doesn't
// twice a year. Read part by part rather than trusting a locale to emit
// year-month-day in that order.
function dateFormatterIn(timeZone) {
  return new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
}

let appTzDateParts = dateFormatterIn(DEFAULT_TIME_ZONE);

function todayIso() {
  const p = Object.fromEntries(
    appTzDateParts.formatToParts(new Date()).map((part) => [part.type, part.value])
  );
  return `${p.year}-${p.month}-${p.day}`;
}

// ---------- where you are ----------
// A place name and its time zone, set on the Log and held until you change
// it: nothing tracks you. The server keeps it (in private.db, never
// published) so every device agrees; each browser also keeps a copy so a
// page knows its "today" before any request returns. The device's own clock
// is only ever a suggestion — the Log offers to move when the two disagree.
const LOCATION_STORAGE_KEY = "location";
let currentLocation = null;

function isTimeZone(tz) {
  try {
    dateFormatterIn(tz);
    return true;
  } catch {
    return false;
  }
}

function applyLocation(loc) {
  currentLocation = loc && loc.name && isTimeZone(loc.timeZone) ? { name: loc.name, timeZone: loc.timeZone } : null;
  appTzDateParts = dateFormatterIn(currentLocation ? currentLocation.timeZone : DEFAULT_TIME_ZONE);
  try {
    if (currentLocation) localStorage.setItem(LOCATION_STORAGE_KEY, JSON.stringify(currentLocation));
    else localStorage.removeItem(LOCATION_STORAGE_KEY);
  } catch {
    // not remembered here, but the server still has it
  }
}

function getLocation() {
  return currentLocation;
}

function appTimeZone() {
  return currentLocation ? currentLocation.timeZone : DEFAULT_TIME_ZONE;
}

// The device's time zone, as its clock reports it: a free hint at where you
// are, with no permission to ask for.
function deviceTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

// "Los Angeles" out of "America/Los_Angeles": enough to recognise a zone by.
function timeZoneLabel(tz) {
  return String(tz || "").split("/").pop().replace(/_/g, " ");
}

try {
  const stored = JSON.parse(localStorage.getItem(LOCATION_STORAGE_KEY) || "null");
  if (stored) applyLocation(stored);
} catch {
  // no storage (a private window, or utils.js running on the server)
}

// Saves a new location for every device. Throws with the server's message.
async function saveLocation(loc) {
  const res = await fetch("/api/settings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ location: loc }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not save the location");
  applyLocation(data.location);
  document.dispatchEvent(new CustomEvent("locationchange"));
}

// Picks up a location set on another device. Pages that show "today" listen
// for "locationchange" and redraw; the rest are right on their next load.
const locationSynced = (async () => {
  if (typeof window === "undefined" || typeof fetch !== "function") return;
  try {
    const res = await fetch("/api/settings");
    if (!res.ok) return;
    const { location } = await res.json();
    if (JSON.stringify(location ?? null) === JSON.stringify(currentLocation)) return;
    applyLocation(location);
    document.dispatchEvent(new CustomEvent("locationchange"));
  } catch {
    // offline, or the read-only export: the local copy stands
  }
})();

// The current day as a Date at local midnight — the same shape
// parseDateParts() gives stored dates, so the two compare as whole days.
function todayDate() {
  return parseDateParts(todayIso());
}

// Start of a trailing window, counted in whole days back from today rather
// than from the current clock time: "last 90 days" means 90 calendar days,
// so it doesn't quietly shrink as the day goes on.
function daysAgoDate(days) {
  const d = todayDate();
  d.setDate(d.getDate() - days);
  return d;
}

// Start of the current calendar year. Unlike the trailing windows above,
// year-to-date is anchored to a date rather than a day count: it is a few
// days wide in January and nearly a full year wide in December, which is the
// whole reason to offer it alongside "last year".
function startOfYearIso() {
  return `${todayIso().slice(0, 4)}-01-01`;
}

function startOfYearDate() {
  return parseDateParts(startOfYearIso());
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

// Every weight in this app is kilograms (sets logged before 2025-04-15 were
// in lbs and were converted in place — see lib/units.ts). Weights are shown
// rounded to the nearest whole kg: sub-kg precision is noise here, and the
// legacy conversion left long decimals (225lb -> 102.1kg) that read as false
// precision.
function roundKg(n) {
  return Math.round(n);
}

function formatKg(n) {
  return `${roundKg(n)} kg`;
}

// Once an exercise has been named, the full name is how it should read —
// the abbreviation becomes a secondary note rather than the lead. Falls
// back to the abbreviation alone for anything not named yet.
function exerciseDisplayLabel(abbreviation, fullName) {
  return fullName ? `${fullName} (${abbreviation})` : abbreviation;
}

// Splits a blob of set values on either commas or whitespace — sets get
// typed/pasted with either delimiter depending on where the text came from
// (a comma-separated paste vs. a quick space-separated jot like "1 1" for a
// rep on each side of a one-arm pull-up), and both should split the same way.
function splitSetTokens(text) {
  return String(text)
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter((s) => s !== "");
}

// The starting-weight prefix grammar — a kind letter ("s" sled, "b" bar), an
// optional explicit weight for it, then "+": "S+", "S25+", "B+", "B15+".
// One source of truth, so the tokenizer, the set counter and the scorer
// can't drift apart. What the prefixes MEAN, and what they weigh, lives in
// the starting-weight section further down.
const LOAD_PREFIX_PATTERN = "[sb]\\d*(?:\\.\\d+)?\\+";
const LOAD_PREFIX_RE = new RegExp(`^(?:${LOAD_PREFIX_PATTERN})`, "i");
const LOAD_PREFIX_PARTS_RE = /^([sb])(\d+(?:\.\d+)?)?\+/i;
const LOAD_PREFIX_LABELS = { s: "Sled", b: "Bar" };

// A weight×reps set as typed: "135x5", "60 x 3", "56x3/5", "52x8+2",
// optionally carrying a starting-weight prefix ("S+", "S25+", "B+").
// Trailing "?" (an unsure entry) is kept as part of the token rather than
// blocking the split.
const WEIGHTED_SET_TOKEN = new RegExp(
  `^(?:${LOAD_PREFIX_PATTERN})?\\d+(?:\\.\\d+)?\\s*x\\s*\\d+(?:[/+]\\d+)?\\??$`,
  "i"
);
// A set written without its own weight: a bare rep count, or a
// completed/attempted or bonus-rep pair. These inherit the previous set's
// weight (see resolveWeightCarryover).
const BARE_SET_TOKEN = /^\d+(?:\.\d+)?(?:[/+]\d+)?\??$/;

// One set field can end up holding several sets — typed that way out of
// habit ("135x5, 140x5, 145x3", the same shorthand the bulk importer takes)
// or pasted in from a spreadsheet row. Saved verbatim that becomes a single
// unparseable set, so it gets broken back apart into one value per set.
//
// Conservative on purpose: it only splits when every token is set-shaped AND
// at least one carries an explicit weight. That keeps packed bare reps as the
// one set they were logged as — "1 1" on a one-arm pull-up is a rep per side,
// not two sets — and leaves free text (run notes, malformed entries)
// completely alone.
function splitCombinedSetValue(text) {
  const value = String(text ?? "").trim();
  if (value === "") return [];

  // Commas win where present, so "135 x 5, 140 x 5" stays two sets rather
  // than six whitespace tokens.
  const tokens = value.includes(",")
    ? value.split(",").map((t) => t.trim()).filter((t) => t !== "")
    : splitSetTokens(value);

  if (tokens.length < 2) return [value];
  const allSetShaped = tokens.every((t) => WEIGHTED_SET_TOKEN.test(t) || BARE_SET_TOKEN.test(t));
  const anyWeighted = tokens.some((t) => WEIGHTED_SET_TOKEN.test(t));
  return allSetShaped && anyWeighted ? tokens : [value];
}

// Whether a logged set counts toward a set total. A set logged with zero
// completed reps is a miss — the bar was loaded and the attempt happened, but
// no rep landed — so it never counts. "93x0" is a miss; so is "75x0/3" (none
// of three attempts made), which is how the Olympic lifts log a failed
// triple. The row stays in the log either way: it's still a record of the
// attempt, it just doesn't inflate the day's set count.
//
// Reps are whatever follows the "x", so a 0 *weight* ("0x8" — bodyweight for
// eight) is untouched. Where a set carries a completed/attempted or bonus-rep
// pair, the first number is the completed one ("0/3" -> zero completed,
// "8+2" -> eight plus two). One field can hold several packed sets
// ("70.3x0/2, 61.2x1"), and one real rep anywhere in it keeps the whole row
// counted. Anything not rep-shaped (run/hike notes like "mile" or "7:30")
// is left counted, exactly as before — this rule only ever removes sets it
// can positively read as zero.
//
// Mirrored in lib/setCount.ts for the server — keep both copies in sync if
// this logic changes.
function countsAsSet(value) {
  const segments = String(value ?? "").split(",");
  for (const segment of segments) {
    const token = segment.trim().replace(LOAD_PREFIX_RE, "");
    if (token === "") continue;
    const weighted = token.match(/x\s*(.+)$/i);
    const repPart = weighted ? weighted[1] : token;
    const completed = repPart.match(/^\s*(\d+(?:\.\d+)?)/);
    if (!completed) return true; // free text — not a rep count to zero out
    if (parseFloat(completed[1]) > 0) return true;
  }
  return false;
}

function countSets(sets) {
  return (sets ?? []).filter(countsAsSet).length;
}

// ---------- cardio (runs & hikes) formatting ----------

// "1:32:05" or "45:20" -> seconds. Returns null if unparseable.
function parseDurationToSeconds(input) {
  const parts = String(input).trim().split(":");
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => p === "" || isNaN(Number(p)))) return null;
  const nums = parts.map(Number);
  const [h, m, s] = nums.length === 3 ? nums : [0, nums[0], nums[1]];
  if (m >= 60 || s >= 60 || m < 0 || s < 0 || h < 0) return null;
  return h * 3600 + m * 60 + s;
}

// seconds -> "1:32:05" (omits the hours segment under an hour, e.g. "45:20").
function formatDuration(totalSeconds) {
  const s = Math.round(totalSeconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

// Average pace as minutes:seconds per distance unit, e.g. "8:15/mi".
function formatPace(durationSeconds, distanceValue, distanceUnit) {
  if (!distanceValue) return null;
  const totalSec = Math.round(durationSeconds / distanceValue);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  const ss = String(s).padStart(2, "0");
  return `${m}:${ss}/${distanceUnit}`;
}

// Requires a clean "weight x reps" set with no extra notation (bonus reps
// like "1+3", fractions, etc. are left out rather than guessed at).
function parseSet(setValue) {
  const m = String(setValue).match(/^(\d+(?:\.\d+)?)\s*x\s*(\d+)\s*$/i);
  if (!m) return null;
  return { weight: parseFloat(m[1]), reps: parseInt(m[2], 10) };
}

// Epley is a linear extrapolation and only holds over low rep ranges; past
// about 10 reps it drifts from strength into muscular endurance and starts
// inventing maxes (a 40-rep bodyweight set would "prove" a 2.3x bodyweight
// single). Reps are therefore capped for scoring purposes: anything above 10
// is scored as 10. The set keeps its true rep count for display — only the
// estimate is clamped.
const MAX_SCORED_REPS = 10;

// Epley formula: 1RM = weight x (1 + reps/30). A single all-out rep IS the
// max, so reps === 1 skips the formula rather than slightly inflating it.
// 0 reps means the lift was attempted but not completed (a miss) — there's
// no successful rep to estimate a max from, so this returns null rather than
// crediting the attempted weight as if it had been lifted.
function epley1RM(weight, reps) {
  if (reps <= 0) return null;
  const scoredReps = Math.min(reps, MAX_SCORED_REPS);
  return scoredReps === 1 ? weight : weight * (1 + scoredReps / 30);
}

function weightForReps(oneRM, reps) {
  return reps <= 1 ? oneRM : oneRM / (1 + reps / 30);
}

// ---------- lift classification: category, compound vs. isolation, variation ----------
// Used to (a) decide which exercises get their top set highlighted with an
// estimated 1RM, (b) restrict Lapse to compound lifts, and (c) flag
// an exercise as a *variation* of its category (e.g. "Front Squat" is a squat
// variation; plain "Squat" is the base movement). The Dictionary
// full name is the primary signal for all three — fill one in to control
// exactly how an exercise is classified; a small set of very common
// abbreviations is the fallback for exercises that haven't been named yet.

// Every category here is a compound, multi-joint lift by definition. "words"
// are substrings matched against the lowercased full name to detect the
// category; "bare" lists the canonical unqualified name(s) of that movement
// (singular, no equipment/stance/style qualifier) — if the full name reduces
// to exactly one of those after normalizing case/punctuation/plurals, it's
// the base lift, not a variation.
const MAJOR_LIFT_CATEGORIES = [
  { key: "pullup", label: "Pull-up", words: ["pull up", "pull-up", "pullup"], bare: ["pull up"] },
  { key: "chinup", label: "Chin-up", words: ["chin up", "chin-up", "chinup"], bare: ["chin up"] },
  { key: "dip", label: "Dip", words: ["dip"], bare: ["dip"] },
  { key: "squat", label: "Squat", words: ["squat"], bare: ["squat"] },
  { key: "deadlift", label: "Deadlift", words: ["deadlift", "dead lift", "dead-lift"], bare: ["deadlift", "dead lift"] },
  { key: "clean", label: "Clean", words: ["clean"], bare: ["clean"] },
  { key: "jerk", label: "Jerk", words: ["jerk"], bare: ["jerk"] },
  { key: "snatch", label: "Snatch", words: ["snatch"], bare: ["snatch"] },
];
const MAJOR_LIFT_KEYS = new Set(MAJOR_LIFT_CATEGORIES.map((c) => c.key));

// Extends the same category approach to non-"major" compound movements —
// explicit isolation words (below) always win even if one of these also
// appears (e.g. "Calf Press" or "Incline Dumbbell Curl" should never count).
const COMPOUND_ONLY_CATEGORIES = [
  {
    key: "press", label: "Press",
    words: ["bench press", "overhead press", "shoulder press", "push press", "military press", "incline press", "decline press", "chest press", "leg press"],
    bare: ["bench press", "overhead press", "shoulder press", "press"],
  },
  { key: "row", label: "Row", words: ["row"], bare: ["row"] },
  { key: "lunge", label: "Lunge", words: ["lunge"], bare: ["lunge"] },
  { key: "thruster", label: "Thruster", words: ["thruster"], bare: ["thruster"] },
  { key: "hip thrust", label: "Hip Thrust", words: ["hip thrust"], bare: ["hip thrust"] },
  { key: "good morning", label: "Good Morning", words: ["good morning"], bare: ["good morning"] },
  // Matched by predicate rather than a word list: the spelling varies too much
  // ("Lat Pull Down", "Lat Pulldown", "Lateral Pull-down") to enumerate, and
  // the category has to beat the "pulldown" isolation keyword either way.
  { key: "pulldown", label: "Pulldown", test: (name) => isLatPulldown(name), words: [], bare: ["lat pull down", "lat pulldown"] },
];

const ALL_COMPOUND_CATEGORIES = [...MAJOR_LIFT_CATEGORIES, ...COMPOUND_ONLY_CATEGORIES];
const CATEGORY_LABELS = Object.fromEntries(ALL_COMPOUND_CATEGORIES.map((c) => [c.key, c.label]));

const CORE_ABBREV_MAJOR_LIFTS = {
  SQ: "squat", FSQ: "squat", BSQ: "squat", OHSQ: "squat", HSQ: "squat",
  DL: "deadlift", SDR: "deadlift", RDL: "deadlift", CDL: "deadlift", SDL: "deadlift",
  SN: "snatch",
  C: "clean", PC: "clean", CJ: "clean",
  J: "jerk", PJ: "jerk", SJ: "jerk",
  PLU: "pullup",
  CLU: "chinup",
};

const ISOLATION_KEYWORDS = [
  "curl", "extension", "fly", "flye", "raise", "pulldown", "pull down",
  "pushdown", "push down", "kickback", "shrug", "calf",
];

// "Pulldown" earns its place in that list because most pulldowns logged here
// are tricep work — but a LAT pulldown is a multi-joint vertical pull, the
// same movement as a pull-up with the load reversed, so it and every variant
// (single-arm, behind the head, machine, kneeling) is a compound lift. A
// tricep or straight-arm pulldown names no lat and stays isolation.
function isLatPulldown(name) {
  const text = String(name || "").toLowerCase();
  return /pull\s*-?\s*down/.test(text) && /\blat/.test(text);
}

// The isolation veto, in one place: an explicit isolation word ends the
// search for a compound category — unless it's one of the exceptions above,
// which are compound lifts that happen to contain an isolation word.
function namesIsolationWork(name) {
  const text = String(name || "").toLowerCase();
  if (!text) return false;
  if (isLatPulldown(text)) return false;
  return ISOLATION_KEYWORDS.some((w) => text.includes(w));
}

// Crude but effective for this vocabulary: lowercase, drop punctuation,
// collapse whitespace, strip a trailing plural "s" ("Squats" -> "squat",
// "Pull Ups" -> "pull up").
function normalizeLiftName(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/s$/, "");
}

// Returns { key, label, isVariation } for the first matching category, or
// null if this exercise isn't a tracked compound lift at all.
function classifyLift(abbreviation, fullName) {
  return memoByName(classifyLiftUncached, abbreviation, fullName);
}

function classifyLiftUncached(abbreviation, fullName) {
  const name = (fullName || "").toLowerCase();

  if (name) {
    const normalized = normalizeLiftName(fullName);
    for (const cat of ALL_COMPOUND_CATEGORIES) {
      if (cat.test ? cat.test(name) : cat.words.some((w) => name.includes(w))) {
        const isBare = cat.bare.some((b) => normalizeLiftName(b) === normalized);
        return { key: cat.key, label: cat.label, isVariation: !isBare };
      }
    }
  }

  // A name that plainly describes accessory work ends the search here. The
  // abbreviation fallback below reads two-letter codes as major lifts, and
  // without this it files "PC" (Preacher Curl) with the power cleans — which
  // then rates 39 sets of curls as Olympic work in the fatigue totals.
  if (namesIsolationWork(name)) return null;

  // No name yet (or name didn't match a category) — fall back to a small
  // list of well-known abbreviations. There's no full name to compare
  // against here, so base-vs-variation can't be determined; default to
  // "base" rather than guess.
  const tokens = String(abbreviation).toUpperCase().split(/[^A-Z]+/).filter(Boolean);
  for (const t of tokens) {
    const key = CORE_ABBREV_MAJOR_LIFTS[t];
    if (key) return { key, label: CATEGORY_LABELS[key], isVariation: false };
  }
  return null;
}

// Returns a lift category string (e.g. "squat") or null if this isn't one of
// the tracked major lifts.
function classifyMajorLift(abbreviation, fullName) {
  const c = classifyLift(abbreviation, fullName);
  return c && MAJOR_LIFT_KEYS.has(c.key) ? c.key : null;
}

// Compound lifts (multi-joint, big muscle groups) vs. isolation/accessory work.
function isCompoundLift(abbreviation, fullName) {
  if (namesIsolationWork(fullName)) return false;
  return classifyLift(abbreviation, fullName) !== null;
}

// Human-readable badge text for the Dictionary's "Type" column,
// e.g. "Squat", "Squat variation", "Snatch variation". Returns null if this
// isn't a tracked compound lift.
function describeLiftCategory(abbreviation, fullName) {
  const c = classifyLift(abbreviation, fullName);
  if (!c) return null;
  return c.isVariation ? `${c.label} variation` : c.label;
}

// ---------- fatigue tier ----------
// Three tiers by rough systemic fatigue cost per set: Olympic-style
// "complex" lifts (technical, explosive, highest neural/systemic fatigue),
// other big "compound" lifts (squats, deadlifts, presses, pulls — still
// multi-joint but less technically taxing per rep), and "isolation" work
// (single muscle, lowest fatigue cost). Every exercise falls into exactly
// one tier — anything that isn't a recognized complex or compound lift
// defaults to isolation.
// The lifts that cost a complex: pulled from the floor at speed and caught.
// The jerk is not one of them — it starts in the rack, so the whole pull is
// missing and the dip is a partial-range leg action. Heaviest loads in the
// sport and highest skill, but per set it recovers like a compound, and per
// set is what this scale counts. A clean & jerk still tiers complex off its
// "clean" half, and still bills double.
const COMPLEX_LIFT_KEYS = new Set(["snatch", "clean"]);

// abbreviation -> tier, for exercises whose tier was set by hand. Populated
// from the dictionary API by each page via registerDictionary().
let FATIGUE_OVERRIDES = {};

// abbreviation -> WFU cost per set, for exercises priced by hand in the
// Dictionary. Same source and lifecycle as FATIGUE_OVERRIDES, but
// kept separate: a tier is a bucket the charts colour by, a rate is only
// ever what a set costs, and an exercise can have one without the other.
let FATIGUE_MULTIPLIER_OVERRIDES = {};

// Conditioning. Checked first: a "row erg" or "bike sprint" is cardio, not
// the rowing or squatting the keywords would otherwise suggest.
const CARDIO_KEYWORDS = [
  "run", "jog", "sprint", "hike", "hiit", "erg", "bike", "cycling", "cycle",
  "swim", "elliptical", "jump rope", "skip rope", "stair", "treadmill",
  "conditioning", "row erg", "ski erg",
];

// Light Olympic-lift drills. These carry the name of a complex lift but are
// done at a fraction of the load to groove position and speed, so their
// systemic cost is nothing like a heavy snatch. Checked before the complex
// rule, or "tall snatch" is caught by "snatch".
const TECHNIQUE_KEYWORDS = [
  "snatch balance", "drop snatch", "tall snatch", "tall clean", "muscle snatch",
  "muscle clean", "press in squat", "snatch stretch", "position", "complex drill",
  "tempo", "pause snatch", "pause clean", "no foot", "no-foot", "from power",
];

// Stretching and mobility work, its own tier. A held stretch is not a set
// performed in the sense this scale counts, so it costs nothing
// (FATIGUE_MULTIPLIERS.stretch) — and still costs nothing if a stretch is
// filed under another tier by hand. Matched after the technique keywords, so
// the snatch-stretch drill stays a technique drill unless it's set by hand.
const STRETCH_KEYWORDS = ["stretch", "mobility", "yoga", "foam roll"];

// Keywords are matched as plain substrings against a full name, which is safe
// enough in prose ("Row Erg", "Bike Sprints"). An abbreviation is terser and
// far more collision-prone — "Crunch" contains "run" — so when it's all
// there is, each keyword has to start a word.
function abbreviationMentions(abbreviation, keywords) {
  const text = String(abbreviation || "").toLowerCase();
  return keywords.some((w) => new RegExp(`\\b${w}\\w*`).test(text));
}

// The tier this exercise's name and category imply, ignoring any override.
// The Dictionary shows this as the "Auto" option.
function autoFatigueTier(abbreviation, fullName) {
  return memoByName(autoFatigueTierUncached, abbreviation, fullName);
}

function autoFatigueTierUncached(abbreviation, fullName) {
  const name = (fullName || "").toLowerCase();
  if (name && CARDIO_KEYWORDS.some((w) => name.includes(w))) return "cardio";
  if (name && TECHNIQUE_KEYWORDS.some((w) => name.includes(w))) return "technique";

  // Nothing named it, so the abbreviation is the only evidence: "Run",
  // "Run 1" and "Hike" are conditioning however little the entry says, and
  // reading them as accessory lifting put 148 sets of running into the
  // isolation tier.
  if (!name) {
    if (abbreviationMentions(abbreviation, CARDIO_KEYWORDS)) return "cardio";
    if (abbreviationMentions(abbreviation, TECHNIQUE_KEYWORDS)) return "technique";
  }
  if (isStretch(abbreviation, fullName)) return "stretch";

  if (isOlympicPull(abbreviation, fullName)) return "compound";

  const lift = classifyLift(abbreviation, fullName);
  if (lift && COMPLEX_LIFT_KEYS.has(lift.key)) return "complex";
  if (isCompoundLift(abbreviation, fullName)) return "compound";
  return "isolation";
}

// The tier actually in force: a value set by hand in the dictionary always
// wins. Overriding here rather than at each call site means the Log's day
// summaries, the Volume chart and Prilepin's table all honour it without
// having to thread the dictionary entry through.
function classifyFatigueTier(abbreviation, fullName) {
  const override = FATIGUE_OVERRIDES[abbreviation];
  if (override) return override;
  return autoFatigueTier(abbreviation, fullName);
}

// Stack/display order. Isolation deliberately sits between Compound and
// Technique: it's the one neutral-coloured tier, and keeping it there stops
// the warm hues (Complex red, Technique yellow) from landing next to each
// other in a stacked bar, where they're hard to tell apart in dark mode.
// Stretch goes last, beside the other tier that scores no fatigue.
const FATIGUE_TIERS = ["complex", "compound", "isolation", "technique", "cardio", "stretch"];

const FATIGUE_TIER_LABELS = {
  complex: "Complex",
  compound: "Compound",
  isolation: "Isolation",
  technique: "Technique",
  cardio: "Cardio",
  stretch: "Stretch",
};

// ---------- weighted fatigue units (WFU) ----------
// A set is not a set: a heavy clean & jerk costs the nervous system far more
// than a set of curls, so a raw set count flatters an accessory day and
// understates a weightlifting one. A WFU total weights every counted set by
// what it actually costs — sets x multiplier, summed — and is reported
// alongside the set count, never instead of it.
//
// The Olympic lifts are rated per lift rather than per tier: a clean & jerk
// is two maximal efforts inside one set (2.0), where a snatch, a clean or a
// jerk on its own is one (1.5) — pulls included, since they inherit their
// lift's classification. Everything else takes its tier's rate: heavy
// axially-loaded compounds are the 1.0 baseline, and isolation work is 0.4
// (the middle of its 0.3–0.5 band — minimal systemic and CNS cost).
//
// Technique drills take the 1.0 baseline: a tall-snatch primer is light, but
// it is still a set performed, and zeroing it made a technical session read as
// an empty day. Steady-state conditioning stays at 0 — a hike logged as "mile"
// isn't the kind of work this is measuring at all. Intervals are the exception
// to that, genuinely repeated hard efforts, and take the baseline too.
// The built-in rates, and the only copy of them anywhere — the server stores
// nothing but the ones that have been changed.
const DEFAULT_FATIGUE_MULTIPLIERS = {
  cleanAndJerk: 2,
  olympic: 1.5,
  compound: 1,
  isolation: 0.4,
  technique: 1,
  intervals: 1,
  uncounted: 0,
  stretch: 0,
};

// Display order and names for the Dictionary's "Default WFU per set" panel,
// which is where these get edited. Kept beside the numbers so a new rate
// can't be added without deciding what to call it.
const FATIGUE_RATE_NAMES = Object.keys(DEFAULT_FATIGUE_MULTIPLIERS);
const FATIGUE_RATE_LABELS = {
  cleanAndJerk: "Clean & jerk",
  olympic: "Snatch, clean, jerk",
  compound: "Compound",
  isolation: "Isolation",
  technique: "Technique",
  intervals: "Intervals",
  uncounted: "Steady-state cardio",
  stretch: "Stretching",
};
const FATIGUE_RATE_NOTES = {
  cleanAndJerk: "Two maximal efforts inside one set.",
  olympic: "One maximal effort — pulls inherit their lift's rate.",
  compound: "The baseline: heavy axially-loaded lifts.",
  isolation: "Single-muscle accessory work.",
  technique: "Light drills still cost a set performed.",
  intervals: "Genuinely repeated hard efforts.",
  uncounted: "Not the kind of work this measures.",
  stretch: "Held positions, not sets performed.",
};

// The rates actually in force: the built-ins with any hand-set ones laid
// over the top. Rewritten by registerFatigueRates(), which is why this is a
// `let` — every scoring path reads it through the same object.
let FATIGUE_MULTIPLIERS = { ...DEFAULT_FATIGUE_MULTIPLIERS };

// Ceiling on a hand-typed rate, matching the server's. The tier rates run 0
// to 2, so anything much above that is a slipped decimal point ("15" for
// 1.5) rather than a considered number.
const MAX_FATIGUE_MULTIPLIER = 10;

const INTERVAL_KEYWORDS = ["interval", "hiit", "tabata", "fartlek", "sprint", "repeat"];

// The name decides where there is one; an unnamed entry ("Lat + tricep
// stretch") is read off its abbreviation, a keyword to a word.
function isStretch(abbreviation, fullName) {
  const name = (fullName || "").toLowerCase();
  if (name) return STRETCH_KEYWORDS.some((w) => name.includes(w));
  return abbreviationMentions(abbreviation, STRETCH_KEYWORDS);
}

// A hike rather than a run. Both are cardio and cost the same, but the Log
// and the Runs & Hikes page show them apart.
function isHike(abbreviation, fullName) {
  return /\bhik(e|es|ing)\b/i.test(`${fullName || ""} ${abbreviation || ""}`);
}

// Line icons for the two, drawn in currentColor so they take the colour of
// whatever they sit in: a running shoe, and a mountain with a snow line.
const ACTIVITY_ICON_PATHS = {
  run: '<path d="M3 16.5V10.5q3 1.5 5.5-.5l1.5-2.5 2 1q1.5 3.5 6 4.5 3 .7 3.5 3.5z"/><path d="M2.5 16.5h19a1 1 0 0 1 0 0q0 2.5-2.5 2.5H4.5a2 2 0 0 1-2-2z"/><path d="M11 11l1.8-1.2M12.6 12.6l1.8-1.2"/>',
  hike: '<path d="M2 20 9.5 7l4 6.5 2.5-3.5L22 20z"/><path d="M7.2 11l1.6 1.2 1.4-1.2 1.4 1"/>',
};

function activityIconSvg(kind, className = "tier-icon") {
  return `<svg class="${className}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ACTIVITY_ICON_PATHS[kind]}</svg>`;
}

// ---------- runs & hikes ----------
// A run or hike is a Log entry like any other (Run "R", Hike), and the Runs &
// Hikes page is the Log filtered to them. Their sets are free text — "1 mile
// 7:30", "5:39 mile", "4 mile run 9 minute pace", "5.01 km 32:12, 7 m gain"
// — so distance, time and climb are read out of the words. Anything the
// reader can't make sense of still shows, just without a pace or an
// automatic difficulty.

const KM_TO_MI = 0.621371;
const M_TO_FT = 3.28084;
const RUN_DISTANCE_UNITS = { mi: 1, mile: 1, miles: 1, km: KM_TO_MI, kms: KM_TO_MI, k: KM_TO_MI };
const RUN_MINUTE_UNITS = new Set(["min", "mins", "minute", "minutes"]);
const RUN_SECOND_UNITS = new Set(["s", "sec", "secs", "second", "seconds"]);
const RUN_WORD_NUMBERS = { half: 0.5, quarter: 0.25 };
// Same test as the server's RUN_NAME, which picks the entries /api/runs sends.
const RUN_ENTRY_NAME = /\b(run|running|jog|jogging|mile|miles)\b/i;

// "run", "hike", or null for anything else. Only cardio counts, so a
// "farmer's carry 1 mile" stays a carry.
function cardioKind(abbreviation, fullName) {
  if (classifyFatigueTier(abbreviation, fullName) !== "cardio") return null;
  if (isHike(abbreviation, fullName)) return "hike";
  if (abbreviation === "R" || RUN_ENTRY_NAME.test(fullName || "")) return "run";
  return null;
}

const RUN_CLIMB_UNITS = new Set(["ft", "feet", "m", "meters", "meter", "metres", "metre"]);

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
      } else if (/^\d{3,4}$/.test(t) && events.at(-1)?.miles && Number(t.slice(-2)) < 60 && !RUN_CLIMB_UNITS.has(next)) {
        // "1 mile 730": a clock time typed without its colon ("6 mi, 2100 ft
        // gain" is a climb, not 21:00).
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

// Distance, time and average pace over the whole entry.
function runSummary(segments) {
  const paired = segments.filter((s) => s.miles && s.seconds);
  const miles = segments.reduce((n, s) => n + (s.miles || 0), 0) || null;
  const seconds = paired.length
    ? paired.reduce((n, s) => n + s.seconds, 0)
    : segments.reduce((n, s) => n + (s.seconds || 0), 0) || null;
  const pairedMiles = paired.reduce((n, s) => n + s.miles, 0);
  const pace = paired.length ? paired.reduce((n, s) => n + s.seconds, 0) / pairedMiles : null;
  return { miles, seconds, pace };
}

// Sets typed a word at a time ("1 | mile | 7:30") read back as one line;
// sets that are whole runs on their own are kept apart.
function cardioText(sets) {
  const list = sets || [];
  return list.join(list.every((v) => !/\s/.test(v)) ? " " : ", ");
}

// Climb, in feet: "800 ft gain", "179 m gain", "gain 300m". Null if none.
function cardioGainFeet(text) {
  const t = String(text).toLowerCase();
  const m =
    t.match(/(\d+(?:\.\d+)?)\s*(ft|feet|m|meters?|metres?)\s+(?:of\s+)?(?:gain|elevation|elev|climb|vert)/) ||
    t.match(/(?:gain|elevation|elev|climb|vert)\s*:?\s*(\d+(?:\.\d+)?)\s*(ft|feet|m|meters?|metres?)\b/);
  if (!m) return null;
  return m[2].startsWith("f") ? Number(m[1]) : Number(m[1]) * M_TO_FT;
}

// Distance, time, pace and climb for a Log run or hike.
function cardioFacts(w) {
  const text = cardioText(w.sets);
  let segments = runSegments(text);
  // "quarter mile interval?" with sets of "1:10": the distance is in the name.
  if (!segments.some((s) => s.miles) && w.exerciseName) {
    const named = runEvents(w.exerciseName).find((e) => e.miles);
    if (named) segments = runSegments(`${named.miles} mi ${text}`);
  }
  return { ...runSummary(segments), gainFeet: cardioGainFeet(text) };
}

// One line of text for a run or hike, the way the Runs & Hikes form saves
// it to the Log: "5.01 km 32:12, 7 m gain, Night Run".
function cardioSetText({ distanceValue, distanceUnit, durationSeconds, elevationValue, elevationUnit, notes }) {
  const parts = [`${distanceValue} ${distanceUnit} ${formatDuration(durationSeconds)}`];
  if (elevationValue !== null && elevationValue !== undefined) parts.push(`${elevationValue} ${elevationUnit} gain`);
  if (notes) parts.push(notes);
  return parts.join(", ");
}

// ---------- run & hike difficulty ----------
// Difficulty is how the next day feels, 1 (no impact) to 5 (full effort). A
// run or hike can have its own; otherwise it takes its cell in the Runs &
// Hikes page's difficulty tables (distance by pace for runs, by climb for
// hikes). Bands come from the server (DIFFICULTY_GRIDS in server.ts), keyed
// by lower edge; run pace bands are (lo, hi], every other band [lo, hi).
let difficultyGrids = null;

async function loadDifficultyGrids() {
  try {
    const res = await fetch("/api/difficulty-grid");
    if (res.ok) difficultyGrids = await res.json();
  } catch {
    // offline — runs and hikes without a difficulty of their own go unranked
  }
}

function bandIndex(edges, value, exclusive) {
  let i = 0;
  for (let k = 1; k < edges.length; k++) if (exclusive ? value > edges[k] : value >= edges[k]) i = k;
  return i;
}

function gridCellFor(kind, miles, y) {
  const g = difficultyGrids?.[kind];
  if (!g || !miles || y == null) return null;
  return { x: g.x[bandIndex(g.x, miles, false)], y: g.y[bandIndex(g.y, y, kind === "run")] };
}

function gridDifficulty(kind, cell) {
  if (!cell || !difficultyGrids?.[kind]) return null;
  return difficultyGrids[kind].cells.find((c) => c.x === cell.x && c.y === cell.y)?.difficulty ?? null;
}

// A run's cell is its distance and average pace; a hike's, distance and climb.
function cardioCell(kind, facts) {
  return gridCellFor(kind, facts.miles, kind === "run" ? facts.pace : facts.gainFeet);
}

// The 1-5 picker for a run or hike, on the Log and on Runs & Hikes. Its
// blank option says what the tables would give ("Auto · 2").
function difficultySelectHtml(w, auto) {
  const options = [
    `<option value="">${auto ? `Auto · ${auto}` : "—"}</option>`,
    ...[1, 2, 3, 4, 5].map((n) => `<option value="${n}"${w.difficulty === n ? " selected" : ""}>${n}</option>`),
  ];
  return `<select class="run-difficulty" data-id="${w.id}" title="Difficulty: how the next day feels, 1 no impact to 5 full effort. Counts as that many WFU."
    aria-label="Difficulty for ${escapeHtml(w.exercise)} on ${escapeHtml(w.date ?? "")}">${options.join("")}</select>`;
}

async function saveCardioDifficulty(id, difficulty) {
  const res = await fetch("/api/runs/difficulty", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ source: "log", id, difficulty }),
  });
  if (!res.ok) throw new Error((await res.json()).error || "Failed to save");
}

// The table's difficulty for a Log entry {exercise, exerciseName, sets}, or
// null when it isn't a run or hike or its cell isn't ranked.
function autoDifficulty(w) {
  const kind = cardioKind(w.exercise, w.exerciseName);
  return kind ? gridDifficulty(kind, cardioCell(kind, cardioFacts(w))) : null;
}

function isIntervalConditioning(abbreviation, fullName) {
  const text = `${fullName || ""} ${abbreviation || ""}`.toLowerCase();
  return INTERVAL_KEYWORDS.some((w) => text.includes(w));
}

// The full lift — both halves in one set. A name settles it where there is
// one ("Clean & Jerk", "Clean + Jerk"); without one the abbreviation has to
// spell out both halves ("C+J", "PC+PJ") or be the standard "CJ" shorthand.
// An unnamed abbreviation that does neither (e.g. "PCPJ") reads as whatever
// its dictionary entry says — name it to have it scored as the full lift.
function isCleanAndJerk(abbreviation, fullName) {
  const name = (fullName || "").toLowerCase();
  if (name) return name.includes("clean") && name.includes("jerk");
  const abbr = String(abbreviation || "").toUpperCase();
  const keys = new Set(
    abbr.split(/[^A-Z]+/).filter(Boolean).map((t) => CORE_ABBREV_MAJOR_LIFTS[t])
  );
  if (keys.has("clean") && keys.has("jerk")) return true;
  return /^[PH]?CJ$/.test(abbr);
}

// A pull or deadlift off an Olympic lift: snatch/clean high pulls, snatch and
// clean deadlifts. The name reads as the lift it is named for, so without
// this a "Clean High Pull" tiers complex off the word "clean" and bills like
// a clean. It isn't one. There is no turnover, no catch and no squatting out
// of the receive — it is a heavy pull, which is what Compound means.
//
// Ahead of the complex check in autoFatigueTier, and after the technique one,
// so a "pause clean pull" stays a drill.
// The panda pull is named after nobody's lift, so it needs saying by hand:
// it is a snatch pull with an upright row finish, and it was tiering as
// Isolation off the word "pull" alone — 24 logged sets priced at 0.4 when
// they are pulled from the floor at snatch weights.
const NAMED_OLYMPIC_PULLS = ["panda pull"];

function isOlympicPull(abbreviation, fullName) {
  const name = (fullName || "").toLowerCase();
  if (!name) return false;
  if (NAMED_OLYMPIC_PULLS.some((w) => name.includes(w))) return true;
  if (!/snatch|clean|jerk/.test(name)) return false;
  return /pull|deadlift|dead lift/.test(name);
}

// A complex built on an Olympic lift — "Snatch + Overhead Squat", "Clean +
// Front Squat". These tier as whichever half the classifier matched first
// (usually the squat), but they contain the whole lift and cost what it
// costs. The one thing the Olympic bump still exists for.
//
// Technique drills are settled before this is ever consulted, so a light
// "Snatch Balance" primer can't be dragged up to the Olympic rate by it.
function isOlympicVariant(abbreviation, fullName) {
  const name = (fullName || "").toLowerCase();
  if (!name) return false;
  if (!/snatch|clean|jerk/.test(name)) return false;
  return name.includes("+");
}

// Fatigue cost of one counted set, as the exercise's tier and name imply it
// — ignoring any rate set by hand. The Dictionary shows this as the
// placeholder in its WFU column, the same way it shows the auto tier.
function autoFatigueMultiplier(abbreviation, fullName, tier = classifyFatigueTier(abbreviation, fullName)) {
  if (tier === "technique") return FATIGUE_MULTIPLIERS.technique;
  if (tier === "cardio") {
    return isIntervalConditioning(abbreviation, fullName)
      ? FATIGUE_MULTIPLIERS.intervals
      : FATIGUE_MULTIPLIERS.uncounted;
  }
  if (tier === "stretch" || isStretch(abbreviation, fullName)) return FATIGUE_MULTIPLIERS.stretch;
  if (tier === "complex") {
    return isCleanAndJerk(abbreviation, fullName)
      ? FATIGUE_MULTIPLIERS.cleanAndJerk
      : FATIGUE_MULTIPLIERS.olympic;
  }
  // The Olympic bump corrects the *automatic* tier, so it must not fire over
  // a tier that was set by hand. classifyFatigueTier has always promised a
  // hand-set value wins; before this it won the chart band and lost the cost,
  // so a snatch high pull filed as Compound in the dictionary still billed at
  // the Olympic rate. A tier that differs from the automatic one came from
  // somewhere deliberate — the dictionary override, or a caller that read one
  // off its own rows — and is the last word on what a set costs.
  const handSet = tier !== autoFatigueTier(abbreviation, fullName);
  if (!handSet && isOlympicVariant(abbreviation, fullName)) return FATIGUE_MULTIPLIERS.olympic;
  if (tier === "compound") return FATIGUE_MULTIPLIERS.compound;
  return FATIGUE_MULTIPLIERS.isolation;
}

// Fatigue cost of one counted set of this exercise, which is what every WFU
// total is built out of.
//
// A rate typed into the Dictionary is the last word — ahead of the
// tier, the Olympic bump and the cardio zero alike. The tiers price a set by
// what its *kind* of movement usually costs, and that is a generalisation:
// an exercise that is genuinely harder or cheaper than its bucket can now
// just say so, instead of being filed under the wrong tier to get the number
// right (which then miscolours every chart that bands by tier).
//
// Both remaining arguments are escape hatches for callers that already hold
// the dictionary row and don't go through registerDictionary() — the Volume
// page reads the tier and the rate straight off its own /api/volume rows.
function fatigueMultiplier(
  abbreviation,
  fullName,
  tier = classifyFatigueTier(abbreviation, fullName),
  override = FATIGUE_MULTIPLIER_OVERRIDES[abbreviation]
) {
  // Not a truthiness test: an exercise priced at 0 means it, and must not
  // fall through to its tier's rate.
  if (override !== null && override !== undefined && override !== "") {
    const rate = Number(override);
    if (Number.isFinite(rate) && rate >= 0) return rate;
  }
  return autoFatigueMultiplier(abbreviation, fullName, tier);
}

// A missed set produced no reps, so it produces no fatigue units either —
// the set count this multiplies is already the countsAsSet one.
function fatigueUnitsFor(sets, abbreviation, fullName) {
  return countSets(sets) * fatigueMultiplier(abbreviation, fullName);
}

// A cardio workout can carry its own fatigue, in WFU, typed in on the Log: a
// cardio "set" is a line of free text ("5 miles 45 minutes", "Rattlesnake"),
// so no per-set rate can tell an easy jog from a hard trail run, but whoever
// did it can. An unrated one is priced by its sets like anything else. Only
// cardio honours a rating — the Log only offers one there.
function hasFatigueRating(tier, rating) {
  return tier === "cardio" && rating !== null && rating !== undefined && rating !== "" && Number.isFinite(Number(rating));
}

// What one logged workout costs: its rating if it has one, its sets if not.
function workoutFatigueUnits(sets, abbreviation, fullName, rating, difficulty) {
  if (hasFatigueRating(classifyFatigueTier(abbreviation, fullName), rating)) return Number(rating);
  const d = cardioDifficulty({ exercise: abbreviation, exerciseName: fullName, sets, difficulty });
  if (d) return d;
  return fatigueUnitsFor(sets, abbreviation, fullName);
}

// A run or hike's difficulty, 1-5, counts as that many WFU: its own if it
// has one, else its cell's in the difficulty tables. Null for anything that
// isn't a run or hike, or one with neither, which keeps the cardio rate.
function cardioDifficulty(w) {
  if (!cardioKind(w.exercise, w.exerciseName)) return null;
  return w.difficulty ?? autoDifficulty(w);
}

// One decimal, but only where it says something: "12", not "12.0".
function formatFatigueUnits(units) {
  const rounded = Math.round(units * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

// Shown wherever a WFU number appears, so the weighting is never a mystery
// number the reader has to take on faith.
// Read off the live rates rather than written out, so editing a rate in the
// Dictionary can't leave every tooltip on the site quoting the old number.
// Compound and technique get their own clause even though they start equal:
// the whole point of the panel is that they need not stay that way.
function buildWfuExplainer() {
  const x = (name) => `x${formatFatigueUnits(FATIGUE_MULTIPLIERS[name])}`;
  return (
    `Weighted fatigue units: counted sets ${x("cleanAndJerk")} (clean & jerk), ` +
    `${x("olympic")} (snatch, clean, and complexes built on them), ` +
    `${x("compound")} (jerk, Olympic pulls, other compounds), ${x("technique")} (technique), ` +
    `${x("isolation")} (isolation). Steady-state cardio scores ${x("uncounted")}, ` +
    `intervals ${x("intervals")}, stretching ${x("stretch")}. Those rates, and any one exercise's own, are set in the ` +
    "Dictionary. A run or hike counts its difficulty (1 no impact to 5 full effort) as its WFU."
  );
}

let WFU_EXPLAINER = buildWfuExplainer();

// ---------- fatigue v2 (on trial, shown beside WFU) ----------
// WFU prices every set of an exercise alike. v2 prices each set by how close
// it came to failure, read off its weight against the lift's recent estimated
// max: a warm-up costs a fraction of a top set, and a missed attempt costs the
// most of all instead of nothing.
//
//   max     best Epley estimate over the prior 365 days and the same day.
//           The day's own sets count, so a set that beats the old max reads
//           as taken to failure rather than as impossible. 365 rather than
//           120 days: on lifts trained a few times a quarter the shorter
//           window missed the real max for over half the sets.
//   effort  reps / reps possible at that weight, capped at 1. A miss is 1.
//   units   the WFU rate x effort / that tier's average effort. The average
//           set in each tier still costs its tier's rate, so totals stay
//           where they were and only move between sets.
//
// Only complex, compound and isolation are scaled. Technique, cardio and
// stretching keep their flat rate, as does any set with no load or no max to
// read it against. Needs the whole log, not a page of it: both the max and
// the tier averages are read across history.
const FATIGUE_V2_LOOKBACK_DAYS = 365;
const FATIGUE_V2_SCALED_TIERS = new Set(["complex", "compound", "isolation"]);
const FATIGUE_V2_EXPLAINER =
  "v2 (on trial): each set weighted by how close to failure it was — its weight against " +
  "the lift's best estimated max of the last 365 days. Warm-ups count for less, top sets " +
  "and misses for more; the average set in each tier costs what it does in WFU.";

// Unlike epley1RM, a single goes through the formula too: the estimate and
// its inverse below have to agree, or a set at its own max reads as
// impossible.
function fatigueV2OneRM(weight, reps) {
  return weight * (1 + Math.min(reps, MAX_SCORED_REPS) / 30);
}

// Share of the reps possible at `weight` that `reps` used, for a lift whose
// max is `max`. Capped at 1.
function fatigueV2Effort(weight, reps, max) {
  const possible = 30 * (max / weight - 1);
  return possible <= 0 ? 1 : Math.min(1, reps / possible);
}

// `workouts`: the whole log, as [{ date, exercise, exerciseName, sets, tier,
// rate }]. `tier` and `rate` are what the caller already prices the workout
// at — the Volume page reads its overrides off its own rows — so v2 can only
// differ from WFU by its per-set factor.
// Returns { units, tierMeanEffort, maxOn }: `units` is aligned with
// `workouts`; maxOn(exercise, isoDate) is the max v2 would read a set on that
// date against, or 0.
function fatigueUnitsV2(workouts) {
  const dayNumbers = new Map();
  const dayOf = (iso) => {
    let day = dayNumbers.get(iso);
    if (day === undefined) dayNumbers.set(iso, (day = Math.round(Date.parse(`${iso}T00:00:00Z`) / 86400000)));
    return day;
  };
  const sets = [];
  const bestByDay = new Map(); // exercise -> Map(day -> best estimate that day)
  workouts.forEach((wk, wi) => {
    const raw = wk.sets || [];
    const resolved = resolveWeightCarryover(raw, wk.exercise, wk.exerciseName);
    const day = dayOf(wk.date);
    raw.forEach((value, i) => {
      const counted = countsAsSet(value);
      const parsed = parseScorableSet(resolved[i], wk.exercise, wk.exerciseName);
      const loaded = Boolean(parsed && parsed.weight > 0);
      if (!counted && !(loaded && parsed.reps === 0)) return;
      sets.push({ wi, day, counted, weight: loaded ? parsed.weight : 0, reps: loaded ? parsed.reps : null });
      if (loaded && parsed.reps >= 1) {
        if (!bestByDay.has(wk.exercise)) bestByDay.set(wk.exercise, new Map());
        const days = bestByDay.get(wk.exercise);
        days.set(day, Math.max(days.get(day) || 0, fatigueV2OneRM(parsed.weight, parsed.reps)));
      }
    });
  });

  // The max on every day each exercise was trained, in one pass per exercise:
  // a sliding window over its days in order, keeping only the estimates that
  // could still be the best (each newer and lower than the one before it).
  const maxByDay = new Map(); // exercise -> Map(day -> max over the window ending that day)
  for (const [exercise, days] of bestByDay) {
    const out = new Map();
    const candidates = [];
    let head = 0;
    for (const [d, v] of [...days].sort((a, b) => a[0] - b[0])) {
      while (candidates.length > head && candidates[candidates.length - 1][1] <= v) candidates.pop();
      candidates.push([d, v]);
      while (candidates[head][0] < d - FATIGUE_V2_LOOKBACK_DAYS) head++;
      out.set(d, candidates[head][1]);
    }
    maxByDay.set(exercise, out);
  }
  // Any other day (one with only misses logged, or a planned one) is read the
  // long way.
  const maxCache = new Map();
  const maxOnDay = (exercise, day) => {
    const known = maxByDay.get(exercise)?.get(day);
    if (known !== undefined) return known;
    const key = `${exercise}|${day}`;
    if (maxCache.has(key)) return maxCache.get(key);
    let best = 0;
    for (const [d, v] of bestByDay.get(exercise) || []) {
      if (d <= day && d >= day - FATIGUE_V2_LOOKBACK_DAYS && v > best) best = v;
    }
    maxCache.set(key, best);
    return best;
  };

  const sums = {};
  for (const s of sets) {
    const wk = workouts[s.wi];
    s.effort = null;
    if (!FATIGUE_V2_SCALED_TIERS.has(wk.tier) || !s.weight) continue;
    const max = maxOnDay(wk.exercise, s.day);
    if (!max) continue;
    s.effort = s.reps === 0 ? 1 : fatigueV2Effort(s.weight, s.reps, max);
    if (s.reps >= 1) {
      sums[wk.tier] = sums[wk.tier] || { total: 0, n: 0 };
      sums[wk.tier].total += s.effort;
      sums[wk.tier].n += 1;
    }
  }
  const tierMeanEffort = Object.fromEntries(
    Object.entries(sums).map(([tier, { total, n }]) => [tier, total / n])
  );

  const units = workouts.map(() => 0);
  for (const s of sets) {
    const wk = workouts[s.wi];
    const mean = tierMeanEffort[wk.tier];
    if (s.effort !== null && mean) units[s.wi] += (wk.rate * s.effort) / mean;
    else if (s.counted) units[s.wi] += wk.rate;
  }
  return { units, tierMeanEffort, maxOn: (exercise, iso) => maxOnDay(exercise, dayOf(iso)) };
}

// The /api/volume rows, priced the way every page prices them, run through
// v2. Each row gains `wfu` and `wfuV2`; the v2 context comes back alongside.
// With `v2: false` the v2 pass — the costly part, every set of the log — is
// skipped: `wfuV2` is 0 and the context is null.
function priceVolumeRows(rows, { v2: withV2 = true } = {}) {
  const priced = rows.map((r) => {
    const tier = r.fatigueTier || classifyFatigueTier(r.exercise, r.exerciseName);
    const rate = fatigueMultiplier(r.exercise, r.exerciseName, tier, r.fatigueMultiplier);
    const rated = hasFatigueRating(tier, r.fatigueRating);
    const difficulty = rated ? null : cardioDifficulty(r);
    const wfu = rated ? Number(r.fatigueRating) : difficulty ?? r.setCount * rate;
    return { ...r, tier, rate, rated: rated || difficulty !== null, wfu, wfuV2: 0 };
  });
  if (!withV2) return { rows: priced, v2: null };
  const v2 = fatigueUnitsV2(priced);
  // A rating is the whole workout's cost under either scale: v2 only reads
  // effort off loaded sets, which cardio doesn't have.
  priced.forEach((r, i) => (r.wfuV2 = r.rated ? r.wfu : v2.units[i]));
  return { rows: priced, v2 };
}

// v2 is hidden unless switched on. The switch is the viewer's, remembered in
// this browser and shared by every page that shows v2, and while it's off
// those pages skip pricing v2 at all. Storage can be blocked (a private
// window); the switch then still works for as long as the page is open.
const FATIGUE_V2_PREF_KEY = "showFatigueV2";
let fatigueV2On = (() => {
  try {
    return localStorage.getItem(FATIGUE_V2_PREF_KEY) === "1";
  } catch {
    return false;
  }
})();

function fatigueV2Shown() {
  return fatigueV2On;
}

// Puts the on/off button into `slot`; `onChange(on)` redraws the page.
function mountFatigueV2Toggle(slot, onChange) {
  if (!slot) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "chip v2-toggle";
  btn.title = FATIGUE_V2_EXPLAINER;
  const paint = () => {
    btn.textContent = fatigueV2On ? "v2 on" : "v2 off";
    btn.classList.toggle("chip-active", fatigueV2On);
    btn.setAttribute("aria-pressed", String(fatigueV2On));
  };
  btn.addEventListener("click", () => {
    fatigueV2On = !fatigueV2On;
    try {
      localStorage.setItem(FATIGUE_V2_PREF_KEY, fatigueV2On ? "1" : "0");
    } catch {
      // not remembered, but still switched for this page
    }
    paint();
    onChange(fatigueV2On);
  });
  paint();
  slot.appendChild(btn);
}

// Lays the hand-set rates from /api/fatigue-rates over the built-in ones.
// Anything missing, out of range or not a known rate is ignored rather than
// allowed to poison a total: a bad row should cost you one custom number,
// not every WFU on the page.
function registerFatigueRates(overrides) {
  FATIGUE_MULTIPLIERS = { ...DEFAULT_FATIGUE_MULTIPLIERS };
  for (const name of FATIGUE_RATE_NAMES) {
    const raw = overrides?.[name];
    if (raw === null || raw === undefined || raw === "") continue;
    const rate = Number(raw);
    if (Number.isFinite(rate) && rate >= 0 && rate <= MAX_FATIGUE_MULTIPLIER) {
      FATIGUE_MULTIPLIERS[name] = rate;
    }
  }
  WFU_EXPLAINER = buildWfuExplainer();
}

// Fetched by every page that shows a WFU number, before the first render.
// A failure leaves the built-in rates standing, which is the same table the
// page would have used before any of this existed.
async function loadFatigueRates() {
  // Run and hike difficulty is part of WFU, so its tables come along.
  const grids = loadDifficultyGrids();
  try {
    const res = await fetch("/api/fatigue-rates");
    if (res.ok) registerFatigueRates(await res.json());
  } catch {
    // offline or read-only export without the file — defaults stand
  }
  await grids;
}

// ---------- Prilepin's table ----------
// Classic Soviet-weightlifting volume guidance by intensity. The first and
// last bands are open-ended in the original table ("<70%", "90%+") — 50%
// and 100% are used as practical floor/ceiling when converting a band into
// an actual weight range.
const PRILEPIN_ROWS = [
  { label: "<70%", pctMin: 0.5, pctMax: 0.7, repsPerSet: "3–6", optimalTotal: 24, rangeTotal: "18–30" },
  { label: "70–79%", pctMin: 0.7, pctMax: 0.8, repsPerSet: "3–6", optimalTotal: 18, rangeTotal: "12–24" },
  { label: "80–89%", pctMin: 0.8, pctMax: 0.9, repsPerSet: "2–4", optimalTotal: 15, rangeTotal: "10–20" },
  { label: "90%+", pctMin: 0.9, pctMax: 1.0, repsPerSet: "1–2", optimalTotal: 4, rangeTotal: "4–10" },
];

// ---------- equipment classification ----------
// Bodyweight, free weight (barbell/dumbbell/kettlebell), cable, or machine.
// Requires a dictionary full name — there's no reliable abbreviation
// fallback for equipment the way there is for lift category, so unnamed
// entries are simply unclassified (null) rather than guessed at.

const BODYWEIGHT_KEYWORDS = [
  "pull up", "pull-up", "pullup", "chin up", "chin-up", "chinup", "dip",
  "push up", "push-up", "pushup", "sit up", "sit-up", "situp", "plank",
  "muscle up", "muscle-up",
  // Ahead of the barbell default that "squat" would otherwise pick up: a
  // single-leg squat is stood up on one leg, and anything logged before the
  // "x" is added load held in the hands, not the total on a bar.
  "single leg squat", "single-leg squat", "pistol squat",
];
const CABLE_KEYWORDS = ["cable", "pulldown", "pull down", "pushdown", "push down", "face pull"];
const MACHINE_KEYWORDS = [
  "machine", "smith", "leg press", "hack squat", "leg curl", "leg extension",
  "pec deck", "hammer strength",
];
const FREE_WEIGHT_KEYWORDS = [
  "barbell", "dumbbell", "kettlebell", "trap bar", "ez bar", "ez-bar", "landmine", "plate",
];

// Lift categories that default to free weight (barbell) when the name gives
// no other equipment qualifier — restricted to movements that are
// overwhelmingly barbell by convention in this vocabulary (Olympic lifts,
// powerlifting lifts). "Press" and "row" are deliberately excluded: those
// vary too much by equipment (dumbbell, machine, cable) to guess.
const BARBELL_DEFAULT_LIFT_KEYS = new Set([
  "squat", "deadlift", "clean", "jerk", "snatch", "thruster", "good morning", "hip thrust",
]);

// Returns "bodyweight" | "free weight" | "cable" | "machine" | null.
function classifyEquipment(abbreviation, fullName) {
  return memoByName(classifyEquipmentUncached, abbreviation, fullName);
}

function classifyEquipmentUncached(abbreviation, fullName) {
  const name = (fullName || "").toLowerCase();
  if (!name) return null;

  if (BODYWEIGHT_KEYWORDS.some((w) => name.includes(w))) return "bodyweight";
  if (CABLE_KEYWORDS.some((w) => name.includes(w))) return "cable";
  if (MACHINE_KEYWORDS.some((w) => name.includes(w))) return "machine";
  if (FREE_WEIGHT_KEYWORDS.some((w) => name.includes(w))) return "free weight";

  const lift = classifyLift(abbreviation, fullName);
  if (lift && BARBELL_DEFAULT_LIFT_KEYS.has(lift.key)) return "free weight";

  return null;
}

// ---------- movement pattern ----------
// Each exercise is bucketed by the movement it trains, not the muscle it
// happens to hit: Full (whole-body Olympic lifts), Push, Squat, Pulls, Hinge,
// plus Other for work that genuinely fits none of them (conditioning, calves).
//
// Rules are evaluated top to bottom and the first match wins, so ORDER
// MATTERS. The tricky cases, all load-bearing:
//   · "snatch deadlift" / "snatch pull" must hit Hinge before "snatch" sends
//     them to Full — they're hip-driven pulls off the floor.
//   · "clean & jerk" must hit Full before "jerk" sends it to Push.
//   · "rear delt fly" / "bent-over lateral raise" must hit Pulls before
//     "fly" / "lateral raise" send them to Push — those are posterior work.
//   · "tricep ... pulldown" must hit Push before "pulldown" sends it to Pulls.
//   · "leg curl" must hit Hinge before "curl" sends it to Pulls.
// Anything unmatched returns null and shows as unset rather than guessing.
const MOVEMENT_PATTERNS = ["full", "push", "squat", "pulls", "hinge", "leg", "core", "other"];

const MOVEMENT_PATTERN_LABELS = {
  full: "Full",
  push: "Push",
  squat: "Squat",
  pulls: "Pulls",
  hinge: "Hinge",
  leg: "Leg",
  core: "Core",
  other: "Other",
};

const MOVEMENT_PATTERN_RULES = [
  // Neither a lift pattern nor a muscle: conditioning and calf work.
  { pattern: "other", words: ["run", "jog", "sprint", "hike", "hiit", "erg", "bike", "cycling", "swim", "elliptical", "jump rope", "skip rope", "stair", "treadmill", "conditioning"] },
  // Hip-driven: deadlifts and their Olympic derivatives, plus hamstring and
  // low-back work. Ahead of Full so "snatch deadlift" lands here.
  { pattern: "hinge", words: ["deadlift", "dead lift", "snatch pull", "clean pull", "panda pull", "high pull", "pull through", "pull-through", "rdl", "romanian", "stiff leg", "stiff-leg", "good morning", "back extension", "hyperextension", "hip thrust", "glute bridge", "bridge", "swing"] },
  // Whole-body Olympic lifts. Ahead of Push so "clean & jerk" isn't a jerk.
  { pattern: "full", words: ["clean", "snatch"] },
  // Posterior shoulder work that would otherwise read as a press.
  { pattern: "pulls", words: ["rear delt", "delt fly", "face pull", "bent-over lateral raise", "bent over lateral raise", "bent-over raise"] },
  // Pressing, plus the shoulder and triceps work that trains alongside it.
  { pattern: "push", words: ["bench press", "chest press", "chest fly", "pec deck", "push up", "push-up", "pushup", "dip", "fly", "flye", "crossover", "incline press", "decline press", "shoulder press", "overhead press", "military press", "arnold", "push press", "pushpress", "ohp", "jerk", "handstand", "lateral raise", "lu raise", "front raise", "side raise", "delt raise", "tricep", "pushdown", "push down", "pressdown", "press down", "skull crusher", "skullcrusher", "close grip", "close-grip", "overhead extension", "jm press", "press in squat"] },
  // Trunk work. Every keyword here is qualified on purpose: a bare
  // "rotation" would swallow shoulder rotations, and a bare "ab" would take
  // "abduction" with it, so the rotations name their plane and "ab " keeps
  // its space.
  { pattern: "core", words: ["plank", "crunch", "sit up", "sit-up", "situp", "ab ", "abs", "ab wheel", "oblique", "russian twist", "cable twist", "torso twist", "trunk twist", "cable rotation", "torso rotation", "trunk rotation", "cross body rotation", "crossbody rotation", "pallof", "woodchop", "wood chop", "dead bug", "hollow", "l-sit", "leg raise", "knee raise", "toes to bar", "rollout", "side bend", "v-up"] },
  // Leg work that is neither a squat nor a hinge: knee flexion and
  // extension on their own, unilateral stepping, calves, and jumps. Ahead of
  // Pulls because "leg curl" has to beat the bare "curl" that lands there,
  // and after Other so "jump rope" stays conditioning.
  { pattern: "leg", words: ["leg curl", "lying curl", "seated curl", "nordic", "leg extension", "lunge", "step up", "step-up", "stepup", "calf", "glute kick", "kickback", "kick back", "abduction", "adduction", "box jump", "jump", "sled push"] },
  // Everything pulled toward the body.
  { pattern: "pulls", words: ["pull up", "pull-up", "pullup", "chin up", "chin-up", "chinup", "pulldown", "pull down", "pull-down", "lat ", "pullover", "pull over", "row", "muscle up", "muscle-up", "curl", "shrug"] },
  // Squat pattern proper: the bar (or the machine's pad) tracks over the
  // knees with the torso loaded. Leg press and wall sit belong here — same
  // pattern, different apparatus.
  { pattern: "squat", words: ["squat", "leg press", "thruster", "wall sit"] },
];

// Returns one of MOVEMENT_PATTERNS, or null when nothing matches confidently.
// A spelled-out abbreviation is a name in all but the field it's stored in:
// "SidePlank" and "CableRotation" describe themselves as well as any full
// name would, and 216 of the dictionary's entries have no name at all. Split
// on the case boundaries and read it as one.
//
// Only when it looks like prose: an all-caps code carries no words ("SB",
// "LPD"), and matching keywords inside one would be coincidence, not meaning.
function nameFromAbbreviation(abbreviation) {
  const a = String(abbreviation || "");
  if (a.length < 5 || !/[a-z]/.test(a) || !/^[A-Za-z]+$/.test(a)) return "";
  return a.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
}

// Anchored at the start of a word, not anywhere in the string: plain
// substring matching read "run" inside "crunch" and "row" inside "throw",
// filing a crunch under conditioning and a ball throw under pulls. The end
// stays unanchored so a keyword still covers its plurals — "dip" catches
// "dips", "row" catches "rows".
const patternWordCache = new Map();
function matchesPatternWord(name, word) {
  let re = patternWordCache.get(word);
  if (!re) {
    re = new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`);
    patternWordCache.set(word, re);
  }
  return re.test(name);
}

function classifyMovementPattern(abbreviation, fullName) {
  return memoByName(classifyMovementPatternUncached, abbreviation, fullName);
}

function classifyMovementPatternUncached(abbreviation, fullName) {
  const name = ((fullName || "").trim() || nameFromAbbreviation(abbreviation)).toLowerCase();
  if (!name) return null;
  for (const rule of MOVEMENT_PATTERN_RULES) {
    if (rule.words.some((w) => matchesPatternWord(name, w))) return rule.pattern;
  }
  return null;
}

// The pattern actually in force: a hand-assigned value always wins over the
// keyword guess. (`movement_pattern` on the dictionary entry.)
function movementPatternFor(entry) {
  if (entry?.movement_pattern) return entry.movement_pattern;
  return classifyMovementPattern(entry?.abbreviation, entry?.full_name);
}
// ---------- body part ----------
// A second way to cut the same sets. The movement pattern above asks what
// shape the lift is; this asks what it trains. They disagree on purpose: a
// barbell row and a pull-up are both Pulls, but one is mid-back and the
// other is lats-and-arms, and a clean is one Full pattern spread across the
// legs and the back at once.
//
// So an exercise maps to WEIGHTS, not to a single bucket. The lift that
// makes this necessary is the clean: counting it wholly as legs loses the
// pull, and counting it wholly as back loses the squat under the catch.
// Every exercise names one primary part scoring a full set, and any number
// of secondary parts scoring half a set each.
//
// Body-part totals therefore run ABOVE the true set count — a set of cleans
// contributes 1.5 across two parts. That is the intended reading ("how much
// did this part get worked"), not a bug, which is why the chart carries its
// own total and never borrows the set total the other charts plot.
const BODY_PARTS = ["chest", "back", "shoulders", "arms", "legs", "core"];

const BODY_PART_LABELS = {
  chest: "Chest",
  back: "Back",
  shoulders: "Shoulders",
  arms: "Arms",
  legs: "Legs",
  core: "Core",
  other: "Other",
};

const SECONDARY_SHARE = 0.5;

// Ordered, first match wins — same discipline as MOVEMENT_PATTERN_RULES, and
// the same traps. The order-dependent cases, all load-bearing:
//   · conditioning leads, so "jump rope" doesn't reach the leg rules.
//   · the Olympic derivatives ("snatch pull", "clean deadlift") must precede
//     the bare "clean"/"snatch" rules, which would otherwise claim them.
//   · "clean & jerk" precedes "jerk" so it keeps its leg share.
//   · "rear delt" and "face pull" precede the row/pulldown rules — posterior
//     shoulder work, not back work.
//   · "leg curl" precedes the bare "curl" that lands in arms.
//   · "close grip"/"skull crusher" precede the bench rules: triceps first.
//   · "upright row" precedes "row" — it is a shoulder lift.
//   · "front raise"/"lateral raise" precede "leg raise" losing its "raise".
const BODY_PART_RULES = [
  // Conditioning trains legs, but counting a run as leg *sets* alongside
  // squats would swamp the chart with work that isn't resistance volume.
  { primary: "other", words: ["run", "jog", "sprint", "hike", "hiit", "erg", "bike", "cycling", "swim", "elliptical", "jump rope", "skip rope", "stair", "treadmill", "conditioning"] },

  // --- Olympic lifts and their derivatives -------------------------------
  // The pulls are hip-and-back driven with no overhead component.
  { primary: "legs", secondary: ["back"], words: ["snatch deadlift", "clean deadlift", "snatch pull", "clean pull", "panda pull", "high pull", "hang snatch speed pull", "snatch high pull", "clean high pull"] },
  // Overhead receiving positions: shoulders carry the lift out.
  { primary: "shoulders", secondary: ["legs", "back"], words: ["snatch balance", "drop snatch", "overhead squat", "snatch stretching", "tall snatch"] },
  // Clean & jerk is the whole sport in one rep: legs under the clean,
  // shoulders over the jerk, back through both.
  { primary: "legs", secondary: ["shoulders", "back"], words: ["clean & jerk", "clean and jerk", "clean + jerk", "c+j", "snatch"] },
  { primary: "shoulders", secondary: ["legs"], words: ["jerk", "push press"] },
  { primary: "legs", secondary: ["back"], words: ["clean"] },

  // --- hinge -------------------------------------------------------------
  { primary: "back", secondary: ["legs"], words: ["back extension", "hyperextension", "good morning"] },
  { primary: "legs", secondary: ["back"], words: ["deadlift", "dead lift", "rdl", "romanian", "stiff leg", "stiff-leg", "swing"] },
  { primary: "legs", words: ["hip thrust", "glute bridge", "glute kick", "kickback", "kick back"] },

  // Knee flexion and extension, ahead of every rule containing "curl".
  // "Seated Leg Curl" is a hamstring machine, not a biceps exercise, and the
  // bare "curl" below would take it and its three variants otherwise.
  { primary: "legs", words: ["leg curl", "hamstring curl", "nordic", "leg extension"] },

  // --- arms, ahead of the presses and pulls they hide inside -------------
  { primary: "arms", secondary: ["chest"], words: ["close grip", "close-grip", "skull crusher", "skullcrusher", "jm press"] },
  // "curl" lands here, not with the back work it accompanies: the movement
  // pattern files a curl under Pulls because of how it is performed, but the
  // part it trains is the arm.
  { primary: "arms", words: ["tricep", "pushdown", "push down", "pressdown", "press down", "overhead extension", "preacher", "concentration", "hammer curl", "bicep", "forearm", "wrist curl", "reverse curl", "curl", "dead hang", "deadhang"] },

  // --- shoulders ---------------------------------------------------------
  { primary: "shoulders", secondary: ["back"], words: ["rear delt", "delt fly", "face pull", "bent-over lateral raise", "bent over lateral raise", "bent-over raise", "upright row"] },
  { primary: "shoulders", words: ["lateral raise", "lu raise", "front raise", "side raise", "side delt", "delt raise", "around the world", "cuban", "external rotation", "internal rotation", "scapt", "y raise"] },
  { primary: "shoulders", secondary: ["arms"], words: ["shoulder press", "overhead press", "military press", "arnold", "ohp", "handstand", "pike push"] },

  // --- chest -------------------------------------------------------------
  { primary: "chest", secondary: ["arms"], words: ["bench press", "chest press", "incline press", "decline press", "push up", "push-up", "pushup", "dip"] },
  { primary: "chest", words: ["chest fly", "pec deck", "fly", "flye", "crossover"] },

  // --- back --------------------------------------------------------------
  { primary: "back", secondary: ["chest"], words: ["pullover", "pull over"] },
  { primary: "back", words: ["shrug", "trap"] },
  { primary: "back", secondary: ["arms"], words: ["pull up", "pull-up", "pullup", "chin up", "chin-up", "chinup", "pulldown", "pull down", "pull-down", "lat ", "row", "muscle up", "muscle-up"] },

  // --- core, ahead of the leg rules so "leg raise" stays trunk work ------
  { primary: "core", words: ["plank", "crunch", "sit up", "sit-up", "situp", "ab ", "abs", "ab wheel", "oblique", "russian twist", "cable twist", "torso twist", "trunk twist", "cable rotation", "torso rotation", "trunk rotation", "cross body rotation", "crossbody rotation", "pallof", "woodchop", "wood chop", "dead bug", "hollow", "l-sit", "leg raise", "knee raise", "toes to bar", "rollout", "side bend", "v-up"] },

  // --- legs --------------------------------------------------------------
  // Squats brace the trunk hard enough to be worth a half set of core.
  { primary: "legs", secondary: ["core"], words: ["squat", "thruster", "wall sit", "sled push"] },
  { primary: "legs", words: ["leg press", "lunge", "step up", "step-up", "stepup", "calf", "abduction", "adduction", "box jump", "jump"] },
];

// When no keyword matches but the exercise has a hand-assigned movement
// pattern, fall back to what that pattern implies. Coarser than a name match
// and deliberately so — it keeps a named-but-unrecognised lift out of
// Unassigned without pretending to know more than the pattern does.
const PATTERN_BODY_PART_FALLBACK = {
  full: { primary: "legs", secondary: ["back", "shoulders"] },
  push: { primary: "chest", secondary: ["shoulders", "arms"] },
  pulls: { primary: "back", secondary: ["arms"] },
  squat: { primary: "legs", secondary: ["core"] },
  hinge: { primary: "legs", secondary: ["back"] },
  leg: { primary: "legs" },
  core: { primary: "core" },
  other: { primary: "other" },
};

function weightsFromRule(rule) {
  const w = { [rule.primary]: 1 };
  for (const s of rule.secondary || []) w[s] = (w[s] || 0) + SECONDARY_SHARE;
  return w;
}

// Returns a { part: weight } map, or null when nothing classifies it.
// Reuses the movement pattern's name handling: a spelled-out abbreviation
// ("SidePlank") reads as well as a full name, and an all-caps code carries
// no words to match on.
function classifyBodyParts(abbreviation, fullName, movementPattern) {
  return memoByName(classifyBodyPartsUncached, abbreviation, fullName, movementPattern);
}

function classifyBodyPartsUncached(abbreviation, fullName, movementPattern) {
  const name = ((fullName || "").trim() || nameFromAbbreviation(abbreviation)).toLowerCase();
  if (name) {
    for (const rule of BODY_PART_RULES) {
      if (rule.words.some((w) => matchesPatternWord(name, w))) return weightsFromRule(rule);
    }
  }
  const pattern = movementPattern || classifyMovementPattern(abbreviation, fullName);
  if (pattern && PATTERN_BODY_PART_FALLBACK[pattern]) {
    return weightsFromRule(PATTERN_BODY_PART_FALLBACK[pattern]);
  }
  return null;
}
// ---------- weight carry-over ----------
// Some rows shorthand a repeated weight: after an explicit "WxR" set, a
// later bare integer in the same row inherits that same weight as its rep
// count — e.g. "52x8, 9, 8, 5" means all four sets were at 52: "52x8, 52x9,
// 52x8, 52x5". Bare "A/B" and "A+B" pairs carry over the same way. A bare
// set with nothing yet to carry over from (the first set of the session has
// no weight designated) seeds at 0 — bodyweight, no added load — rather
// than being left unresolved.
//
// But under real external load, a bare number well above any plausible rep
// count (say, 130) is essentially never a rep count — it's almost always a
// NEW weight for a single rep, from a heavy-singles "ladder" common in
// Olympic lifting: "125x2, 130, 125, 100x4" means 2 reps at 125, a single at
// 130, a single back off at 125, then 4 reps at 100 — not "125kg for 130
// reps". This distinction doesn't apply with no load (0kg or nothing
// carried yet), where a high bare number is an ordinary rep count (e.g. a
// 100-rep bodyweight set).
//
// The Olympic lifts are the exception to all of the above: they're logged as
// a ladder of *weights*, each a single completed rep, so a bare number there
// is always a weight and never a rep count — "60, 61, 61, 61" is four
// singles at those loads, and "70, 60x3, 70x1/2" opens with a single at 70.
// Rep counts on these are always written explicitly with an "x". Without
// this the generic rule reads the leading bare number as a rep count against
// no carried weight and resolves it to "0x60", which then scores as nothing.
//
// Historical data has already been rewritten this way (see
// scripts/resolve-weight-carryover.ts) — this mirror stays here so newly
// logged workouts read correctly without another migration. Keep both
// copies in sync if this logic changes.
const MAX_PLAUSIBLE_REPS_UNDER_LOAD = 50;

function isSinglesLadderLift(abbreviation, fullName) {
  return classifyFatigueTier(abbreviation, fullName) === "complex";
}

// A sled is bolted to the machine: if one set of a session was performed on
// it, every set of that session was. It gets written on the first set and
// dropped from the rest ("S+540x10, 285.8x10, 285.8x12"), which left the
// later sets scoring without the carriage they were actually pushing.
//
// Scoped to the session on purpose. A sled's weight is a property of one
// machine, and the same exercise meets different machines: the hack squat
// carries a 63kg carriage in one month of this log and 40kg in another.
// Within a day it is the same machine, so a single explicit "S63+" governs
// the day; across days it is not, so nothing is carried between them.
//
// The bar carries the same way, for the same reason: a landmine row written
// "B+40x8, 8" is not eight reps of nothing on its second set. No session in
// this log mixes the two kinds, so whichever one it opens with governs it.
function sessionLoadPrefix(sets) {
  let prefix = null;
  for (const raw of sets) {
    const m = String(raw).trim().match(LOAD_PREFIX_PARTS_RE);
    if (!m) continue;
    // An explicit weight wins over a bare "S+" written earlier in the day —
    // it is only spelled out when it is worth saying.
    if (m[2]) return m[0];
    if (!prefix) prefix = m[0];
  }
  return prefix;
}

function resolveWeightCarryover(sets, abbreviation, fullName) {
  const singlesLadder = isSinglesLadderLift(abbreviation, fullName);
  const sessionPrefix = sessionLoadPrefix(sets);
  let lastWeight = null;
  return sets.map((rawInput) => {
    // The prefix is split off before any of the weight logic runs and put
    // back afterwards. Left on, "S+310x16" matches nothing here, so the bare
    // "16" that follows it inherits no weight at all and resolves to 0.
    const own = String(rawInput).trim().match(LOAD_PREFIX_RE);
    const raw = own ? String(rawInput).trim().slice(own[0].length) : rawInput;
    const carried = own ? own[0] : sessionPrefix;
    // A set keeps whatever it resolves to; the prefix goes back on only when
    // there is a weight for it to sit in front of.
    const withPrefix = (out) =>
      carried && /^\d/.test(String(out)) ? carried + out : out;
    const value = String(raw).trim();
    const weighted = value.match(/^(\d+(?:\.\d+)?)\s*x/i);
    if (weighted) {
      lastWeight = weighted[1];
      return withPrefix(value);
    }

    // Olympic lifts: a bare number is a weight lifted for one rep. Decimals
    // included — the lbs->kg conversion left plenty of them.
    if (singlesLadder) {
      const bareWeight = value.match(/^(\d+(?:\.\d+)?)$/);
      if (bareWeight) {
        lastWeight = bareWeight[1];
        return withPrefix(`${bareWeight[1]}x1`);
      }
    }

    const bareInt = value.match(/^(\d+)$/);
    if (bareInt) {
      // The first unweighted set of the session has nothing to carry over
      // from — it's bodyweight-only (0 added weight), not unknown.
      if (lastWeight === null) {
        lastWeight = "0";
        return withPrefix(`0x${value}`);
      }
      const reps = parseInt(bareInt[1], 10);
      const isUnderLoad = parseFloat(lastWeight) > 0;
      if (isUnderLoad && reps > MAX_PLAUSIBLE_REPS_UNDER_LOAD) {
        lastWeight = bareInt[1]; // treat as a new weight, implicitly 1 rep
        return withPrefix(`${bareInt[1]}x1`);
      }
      return withPrefix(`${lastWeight}x${value}`);
    }

    if (/^\d+\/\d+$/.test(value) || /^\d+\+\d+$/.test(value)) {
      if (lastWeight === null) lastWeight = "0";
      return withPrefix(`${lastWeight}x${value}`);
    }

    return rawInput;
  });
}

// ---------- single-arm vs. compound-lift "#/#" notation ----------
// For single-arm/unilateral exercises, "#/#" means left-arm/right-arm reps,
// not completed/attempted — there's no rule for combining the two sides into
// one score, so slash-suffixed sets are excluded from 1RM scoring for these
// rather than misread as an attempt ratio.
const SINGLE_ARM_KEYWORDS = ["single arm", "single-arm", "one arm", "1 arm"];
function isSingleArmExercise(abbreviation, fullName) {
  return memoByName(isSingleArmExerciseUncached, abbreviation, fullName);
}

function isSingleArmExerciseUncached(abbreviation, fullName) {
  const name = (fullName || "").toLowerCase();
  return SINGLE_ARM_KEYWORDS.some((w) => name.includes(w));
}

// ---------- bodyweight load handling ----------
// For bodyweight movements, the number logged before "x" is *added* weight
// on top of bodyweight, not the total load — "52x3" means 52kg added for 3
// reps, and a bare rep count with no "x" at all (e.g. "6") means 6
// bodyweight-only reps. To estimate a real 1RM the total load lifted is
// bodyweight + added weight.
//
// BODYWEIGHT_KG is a flat placeholder (the user's actual bodyweight varies
// over time and hasn't been logged yet) — swap it for a real by-date lookup
// once that history is available.
const BODYWEIGHT_KG = 72;

// ---------- starting-weight load handling (S+ and B+) ----------
// Two kinds of equipment carry load of their own before anything is plated,
// and both are logged as a prefix on the set — the same idea as
// BODYWEIGHT_KG, just for a piece of equipment instead of a body:
//
//   S+  the sled/carriage of a machine (leg press, hack squat).
//       "S+61x12" is the sled plus 61kg for 12 reps.
//   B+  the barbell itself, for lifts logged by plate weight alone —
//       landmine work above all, where the bar is what's being held.
//       "B+30x8" is the bar plus 30kg of plates for 8 reps.
//
// A sled weight is a property of the machine, and machines differ, so it can
// be written into the set itself: "S25+61x12" is a 25kg carriage plus 61kg.
// Without a number the prefix falls back to the exercise's configured sled
// weight (exercise_dictionary.sled_weight_kg, editable in the Exercise
// Dictionary), and DEFAULT_SLED_WEIGHT_KG behind that. A bar is a bar, so B+
// takes a constant — though "B15+" is honoured if a lighter one gets used.
const DEFAULT_SLED_WEIGHT_KG = 20;
const BARBELL_WEIGHT_KG = 20;

// The grammar these are written in (LOAD_PREFIX_*) sits up with the set
// tokenizer, since that's the first thing to need it.

// abbreviation -> kg, populated from the dictionary API by each page via
// registerSledWeights(). Scoring runs in pure functions that only receive an
// abbreviation, so the lookup lives here rather than being threaded through
// every call site.
let SLED_WEIGHTS = {};

// Caches every per-exercise override the pure classifiers need. Call this
// whenever the dictionary is (re)loaded.
function registerDictionary(entries) {
  SLED_WEIGHTS = {};
  FATIGUE_OVERRIDES = {};
  FATIGUE_MULTIPLIER_OVERRIDES = {};
  for (const e of entries || []) {
    if (!e) continue;
    if (e.sled_weight_kg !== null && e.sled_weight_kg !== undefined) {
      SLED_WEIGHTS[e.abbreviation] = Number(e.sled_weight_kg);
    }
    if (e.fatigue_tier) FATIGUE_OVERRIDES[e.abbreviation] = e.fatigue_tier;
    // Not a truthiness test: 0 is a legitimate rate ("this never counts").
    if (e.fatigue_multiplier !== null && e.fatigue_multiplier !== undefined) {
      FATIGUE_MULTIPLIER_OVERRIDES[e.abbreviation] = Number(e.fatigue_multiplier);
    }
  }
}

function sledWeightFor(abbreviation) {
  const v = SLED_WEIGHTS[abbreviation];
  return Number.isFinite(v) ? v : DEFAULT_SLED_WEIGHT_KG;
}

// Pulls a leading "S+"/"B+" (with or without its own weight) off a raw set
// string. { kind, kg, rest } — `kind` is "s", "b" or null, `kg` is the
// explicitly written weight or null for "use the default", and `rest` is the
// same string with the prefix stripped, unchanged otherwise.
function splitLoadPrefix(raw) {
  const value = String(raw ?? "").trim();
  const m = value.match(LOAD_PREFIX_PARTS_RE);
  if (!m) return { kind: null, kg: null, rest: value };
  return {
    kind: m[1].toLowerCase(),
    kg: m[2] === undefined ? null : parseFloat(m[2]),
    rest: value.slice(m[0].length),
  };
}

// The inverse. An explicit weight is only written back out when there is one:
// a plain "S+" keeps meaning "whatever this exercise's sled weighs", so
// re-saving a set never freezes today's default into old data.
function combineLoadPrefix(kind, kg, rest) {
  if (!kind) return rest;
  const letter = kind.toUpperCase();
  return `${letter}${kg === null || kg === undefined || kg === "" ? "" : kg}+${rest}`;
}

// What a prefix actually adds, in kg: the weight written into the set if
// there is one, else the exercise's own sled weight, else the constant.
function startingWeightFor(kind, kg, abbreviation) {
  if (!kind) return 0;
  if (Number.isFinite(kg)) return kg;
  return kind === "s" ? sledWeightFor(abbreviation) : BARBELL_WEIGHT_KG;
}

// Renders a single raw set value as HTML with the starting-weight portion
// broken out into its own badge instead of showing the "S+"/"B+" text inline.
function renderSetLabel(raw, abbreviation) {
  const { kind, kg, rest } = splitLoadPrefix(raw);
  if (!kind) return escapeHtml(rest);
  // Spelled out as "Sled + 160x12" rather than the raw "S+160x12": the sled
  // (or bar) is a separate load added to what's plated, and the "+" says so.
  // A weight written into the set is shown, since it's the one case where
  // the badge would otherwise hide a number the user chose deliberately.
  const resolved = startingWeightFor(kind, kg, abbreviation);
  const label = LOAD_PREFIX_LABELS[kind];
  const shown = Number.isFinite(kg) ? `${label} ${roundKg(kg)}kg` : label;
  const source = Number.isFinite(kg) ? "logged with this set" : "default";
  return `<span class="sled-marker" title="${escapeHtml(
    `${label} starting weight (${resolved}kg, ${source}) added on top of what's plated`
  )}">${escapeHtml(shown)} +</span> ${escapeHtml(rest)}`;
}

// Which starting-weight toggle, if any, is worth offering for an exercise —
// "sled", "bar" or null. Most exercises need neither, so it stays hidden
// unless it applies: the exercise has already been logged with an "S+" set
// (`uses_sled`, from the dictionary API) or is a machine, where a carriage
// weight is plausible even if none has been logged yet; landmine work gets
// the bar, since that's what a landmine set is loaded on top of.
function startingLoadKindFor(dictionary, abbreviation, fullName) {
  const entry = (dictionary || []).find((d) => d.abbreviation === abbreviation);
  const name = fullName ?? entry?.full_name;
  // Landmine work is checked first, and beats an S+ history: a landmine row
  // logged with "S+" before B+ existed scores the same either way (both
  // starting weights are 20kg), and the bar is what it's actually loaded on.
  if (isLandmineExercise(abbreviation, name)) return "bar";
  return exerciseUsesSled(dictionary, abbreviation, fullName) ? "sled" : null;
}

// Whether an exercise has, or plausibly could have, a sled: it's already been
// logged with an "S+" set (`uses_sled`, from the dictionary API), or it's a
// machine, where a carriage weight is plausible even if none has been logged
// yet. Separate from startingLoadKindFor() on purpose — this answers "does a
// sled weight belong on this exercise", which is the Dictionary's question,
// and stays true for a landmine that carries older S+ sets.
function exerciseUsesSled(dictionary, abbreviation, fullName) {
  const entry = (dictionary || []).find((d) => d.abbreviation === abbreviation);
  if (entry?.uses_sled) return true;
  return classifyEquipment(abbreviation, fullName ?? entry?.full_name) === "machine";
}

function isLandmineExercise(abbreviation, fullName) {
  const text = `${fullName || ""} ${abbreviation || ""}`.toLowerCase();
  return text.includes("landmine") || /\blm\b/.test(text);
}

// ---------- reusable per-set editor ----------
// Same numbered-rows UI used everywhere sets are entered or edited: each row
// has a starting-weight checkbox as its own column, separate from the
// weight×reps text field, so "S+"/"B+" never has to be hand-typed. Returns a
// small controller object rather than raw markup since every caller needs to
// add rows, read values back out, and reset after a save.
//
// The toggle is hidden by default and revealed via setStartingLoadKind() with
// the kind that applies to the exercise — "sled" for machines, "bar" for
// landmine work — but a row whose value already carries a prefix always keeps
// its toggle, so an existing S+ set stays un-checkable even on an exercise
// this app wouldn't otherwise offer it for.
//
// Sled rows carry their own kg box next to the checkbox. Sled weights are a
// property of the machine and machines differ, so the number belongs to the
// session being logged rather than to the exercise forever; leaving it blank
// falls back to the exercise's configured weight. New rows inherit the last
// one typed, so a session on one machine only needs it entered once.
//
// The "+ Add set" button belongs to the editor rather than the page around
// it: every surface that edits an existing workout (the history rows, the
// Lapse table, the day panel) needs to be able to add sets too, not just the
// log-a-workout form.
//
// `inline` is the compact form, for wherever sets are typed on a phone (the
// log form, and editing a logged day): the buttons shrink to squares — "+",
// "x1", "x2", "↻" — and ride on the last set's own line before its ✕, rather
// than taking a line of their own under the rows.
//
// `repsBox` adds a reps picker (x1–x30, x3 to start) for the set box to be
// typed as a bare weight: "100" is taken as 100 for that many reps — when the
// row is left for the next (+, x1, x2) or the sets are read to save. A set
// typed in full ("100x5") is left as typed. It can be hidden for exercises
// where a bare number already means something else (a run's distance), and
// then bare numbers pass through untouched.
//
// The reps box starts highlighted at x3 and stays in charge for every bare
// weight until it's overruled: a set typed with its own reps ("100x5") or a
// tap on x1/x2 switches it off (unhighlighted, so bare weights stay bare),
// and picking a number in it switches it back on at that number. A reset
// (a new entry) brings back the highlighted x3.
//
// `onRepsPicked` runs once a tap on x1/x2 or a pick in the reps box has
// finished the set being typed — the log form saves it there and then.
function buildSetsEditor(
  values = [],
  {
    startingLoadKind = null,
    repeatButton = false,
    inline = false,
    repsBox = false,
    placeholder = repsBox ? "100" : inline ? "100x5" : "e.g. 100x5",
    onRepsPicked = null,
  } = {}
) {
  const root = document.createElement("div");
  root.className = "sets-editor-root";

  const wrap = document.createElement("div");
  wrap.className = "sets-editor";

  const addBtn = document.createElement("button");
  addBtn.type = "button";
  addBtn.className = "small add-set-row";
  addBtn.textContent = "+ Add set";
  addBtn.addEventListener("click", () => {
    applyRepsBox(wrap.lastElementChild);
    addRow();
    wrap.lastElementChild?.querySelector(".set-value").focus();
  });

  // "Repeat set" appends one copy of the last set entered — the common case
  // of logging another set identical to the one before it. A row holding
  // several sets ("100x5, 100x5") contributes only its last one.
  const buttons = document.createElement("div");
  buttons.className = "sets-editor-buttons";

  let repsSelect = null;
  if (repsBox) {
    repsSelect = document.createElement("select");
    repsSelect.className = "reps-box";
    repsSelect.title = "Reps for a weight typed on its own";
    repsSelect.setAttribute("aria-label", "Reps");
    for (let n = 1; n <= 30; n++) repsSelect.add(new Option(`x${n}`, String(n), n === 3, n === 3));
    buttons.append(repsSelect);
    repsSelect.addEventListener("change", () => {
      setRepsOn(true);
      const last = wrap.lastElementChild;
      const input = last?.querySelector(".set-value");
      if (input && /^\d+(?:\.\d+)?$/.test(input.value.trim())) {
        applyRepsBox(last);
        onRepsPicked?.();
      }
    });
  }
  let repsOn = true;
  function setRepsOn(on) {
    repsOn = on;
    repsSelect?.classList.toggle("reps-active", on);
  }
  setRepsOn(true);
  const repsActive = () => !!repsSelect && !repsSelect.hidden && repsOn;
  // "100" -> "100x3"; anything else unchanged.
  const withReps = (rest) =>
    repsActive() && /^\d+(?:\.\d+)?$/.test(rest.trim()) ? `${rest.trim()}x${repsSelect.value}` : rest;
  // Writes the reps into a row left holding a bare weight, so what was meant
  // is on screen before the box is turned for the next set.
  function applyRepsBox(row) {
    const input = row?.querySelector(".set-value");
    if (input) input.value = withReps(input.value);
  }

  buttons.append(addBtn);

  // "Single" and "Double" log a set of 1 or 2 reps — most of a weightlifting
  // session — without typing the "x1". A weight typed alone in the last row
  // gets the reps added to it; otherwise a new row starts at the previous
  // set's weight, selected so the next number typed replaces it.
  const repButtons = [];
  for (const [reps, word] of [[1, "Single"], [2, "Double"]]) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `small rep-set-row rep-set-${reps}`;
    btn.textContent = `+ ${word}`;
    btn.title = `Add a ${word.toLowerCase()} (a set of ${reps} rep${reps === 1 ? "" : "s"})`;
    btn.addEventListener("click", () => {
      setRepsOn(false);
      addRepSet(reps);
    });
    buttons.append(btn);
    repButtons.push(btn);
  }
  if (repeatButton) {
    const repeatBtn = document.createElement("button");
    repeatBtn.type = "button";
    repeatBtn.className = "small repeat-set-row";
    repeatBtn.textContent = "↻ Repeat set";
    repeatBtn.title = "Add a copy of the previous set";
    repeatBtn.addEventListener("click", () => {
      const previous = [...wrap.children].flatMap(rowSetValues).filter((v) => v !== "").at(-1);
      if (previous === undefined) return;
      const last = wrap.lastElementChild;
      // An empty trailing row is filled in place rather than left blank above
      // the copy.
      if (last && last.querySelector(".set-value").value.trim() === "") last.remove();
      addRow(previous);
    });
    buttons.append(repeatBtn);
  }

  root.append(wrap, buttons);

  if (inline) {
    root.classList.add("inline-add");
    const square = (btn, text, label) => {
      btn.textContent = text;
      btn.setAttribute("aria-label", label);
      if (!btn.title) btn.title = label;
    };
    square(addBtn, "+", "Add set");
    repButtons.forEach((btn, i) => square(btn, `x${i + 1}`, btn.title));
    const repeatBtn = buttons.querySelector(".repeat-set-row");
    if (repeatBtn) square(repeatBtn, "↻", repeatBtn.title);
  }

  function renumber() {
    [...wrap.children].forEach((row, i) => {
      row.querySelector(".set-row-num").textContent = `#${i + 1}`;
    });
    // Rows come and go (added, removed, split), so the buttons are re-placed
    // into whichever row is last now; with no rows left they fall back under.
    if (inline) {
      const last = wrap.lastElementChild;
      if (last) last.insertBefore(buttons, last.querySelector(".remove-set"));
      else root.append(buttons);
    }
  }

  // The kind of prefix this editor offers ("sled" / "bar" / null), and the
  // last sled weight typed into it — what a newly added row starts from, so
  // one machine's carriage weight is entered once per session, not per set.
  let loadKind = startingLoadKind;
  let lastSledKg = "";

  function kindLetter(kind) {
    return kind === "bar" ? "b" : kind === "sled" ? "s" : null;
  }

  function createRow(value = "") {
    const { kind, kg, rest } = splitLoadPrefix(value);
    // A row shows the toggle its own value carries, falling back to the one
    // the exercise calls for.
    const rowKind = kind === "b" ? "bar" : kind === "s" ? "sled" : loadKind;
    const checked = !!kind;
    const kgValue = kg === null ? (checked ? "" : lastSledKg) : String(kg);

    const row = document.createElement("div");
    row.className = checked ? "set-input-row has-sled" : "set-input-row";
    row.dataset.loadKind = rowKind ?? "";
    const label = rowKind === "bar" ? "Bar" : "Sled";
    const title =
      rowKind === "bar"
        ? `Bar (B+) — the barbell's own ${BARBELL_WEIGHT_KG}kg on top of what's plated, for landmine work`
        : "Sled (S+) — the machine's own carriage weight on top of what's plated";
    row.innerHTML = `
      <span class="set-row-num"></span>
      <label class="sled-toggle" title="${escapeHtml(title)}">
        <input type="checkbox" class="set-sled" ${checked ? "checked" : ""} /> ${label}
      </label>
      <input type="text" inputmode="decimal" class="set-sled-kg" value="${escapeHtml(kgValue)}"
             placeholder="kg" title="This machine's sled weight for these sets. Blank uses the exercise's configured weight." />
      <input type="text" class="set-value" placeholder="${escapeHtml(placeholder)}" value="${escapeHtml(rest)}" />
      <button type="button" class="small remove-set" title="Remove set">✕</button>
    `;
    row.querySelector(".remove-set").addEventListener("click", () => {
      row.remove();
      renumber();
    });
    // Several sets typed or pasted into one field become their own numbered
    // rows as soon as the field is committed, so what's about to be saved is
    // visible as distinct sets rather than only being split silently later.
    row.querySelector(".set-value").addEventListener("change", () => expandRow(row));
    // Reps typed into the set itself overrule the reps box.
    row.querySelector(".set-value").addEventListener("input", (e) => {
      if (repsSelect && /x\s*\d/i.test(e.target.value)) setRepsOn(false);
    });
    // A sled weight is only meaningful on a sled row, and it's what the next
    // row should start from.
    const kgInput = row.querySelector(".set-sled-kg");
    kgInput.addEventListener("input", () => {
      if (row.dataset.loadKind !== "bar") lastSledKg = kgInput.value.trim();
    });
    syncRowLoadUi(row);
    row.querySelector(".set-sled").addEventListener("change", () => syncRowLoadUi(row));
    return row;
  }

  // The kg box belongs to sled rows that are actually switched on: the bar is
  // a constant, and an unchecked row has no starting weight to qualify.
  //
  // `has-sled` is deliberately left alone — it means "this row arrived with a
  // prefix", which is what keeps its toggle on screen for exercises the
  // column is hidden for. Clearing it on uncheck would take the checkbox away
  // the moment it was used.
  function syncRowLoadUi(row) {
    const checked = !!row.querySelector(".set-sled")?.checked;
    row.classList.toggle("sled-kg-hidden", !checked || row.dataset.loadKind === "bar");
  }

  function addRow(value = "") {
    wrap.appendChild(createRow(value));
    renumber();
  }

  function addRepSet(reps) {
    const last = wrap.lastElementChild;
    const lastInput = last?.querySelector(".set-value");
    const typed = lastInput?.value.trim() ?? "";
    if (/^\d+(?:\.\d+)?$/.test(typed)) {
      lastInput.value = `${typed}x${reps}`;
      onRepsPicked?.();
      return;
    }
    // The previous set's weight and starting-weight prefix, if it had any.
    const previous = [...wrap.children].flatMap(rowSetValues).filter((v) => v !== "").at(-1);
    const { kind, kg, rest } = splitLoadPrefix(previous ?? "");
    const weight = rest.match(/^\s*(\d+(?:\.\d+)?)\s*x/i)?.[1] ?? "";
    if (last && typed === "") last.remove();
    addRow(combineLoadPrefix(kind, kg, `${weight}x${reps}`));
    const input = wrap.lastElementChild.querySelector(".set-value");
    input.focus();
    input.setSelectionRange(0, weight.length);
  }

  // A row's own checkbox applies to every set split out of it, unless the
  // typed token already spells out its own prefix. The kg box rides along the
  // same way, so "S25+" lands on each set the row produces.
  function rowSetValues(row) {
    const raw = row.querySelector(".set-value").value;
    const rowChecked = !!row.querySelector(".set-sled")?.checked;
    const rowKind = row.dataset.loadKind || null;
    const rawKg = row.querySelector(".set-sled-kg")?.value.trim() ?? "";
    // A blank or unreadable box means "use the exercise's default", which is
    // exactly what a bare "S+" already says.
    const rowKg = rowKind === "bar" || rawKg === "" || !Number.isFinite(Number(rawKg))
      ? null
      : Number(rawKg);

    return splitCombinedSetValue(raw).map((token) => {
      const { kind, kg, rest } = splitLoadPrefix(token);
      const effectiveKind = kind ?? (rowChecked ? kindLetter(rowKind) : null);
      return combineLoadPrefix(effectiveKind, kind ? kg : rowKg, withReps(rest));
    });
  }

  function expandRow(row) {
    const parts = rowSetValues(row);
    if (parts.length < 2) return;
    row.replaceWith(...parts.map((v) => createRow(v)));
    renumber();
  }

  // Splits here as well as in expandRow: a field can be saved without ever
  // firing a change event (Enter-submitting the add form, a programmatic
  // fill), and either way the value has to reach the server as distinct sets.
  function values_() {
    return [...wrap.children].flatMap(rowSetValues).filter((v) => v !== "");
  }

  function reset(newValues = []) {
    if (repsSelect) {
      repsSelect.value = "3";
      setRepsOn(true);
    }
    wrap.innerHTML = "";
    (newValues.length > 0 ? newValues : [""]).forEach((v) => addRow(v));
  }

  // Switching exercise switches which toggle the rows offer — except on rows
  // that already carry a prefix of their own, which keep theirs.
  function setStartingLoadKind(kind) {
    const next = kind ?? null;
    // Called on every keystroke in the exercise field, so a no-op stays free
    // and half-typed rows aren't rebuilt out from under the user.
    if (next === loadKind) return;
    loadKind = next;
    wrap.classList.toggle("sled-hidden", !loadKind);
    const current = values_();
    wrap.innerHTML = "";
    (current.length > 0 ? current : [""]).forEach((v) => addRow(v));
  }

  reset(values);
  wrap.classList.toggle("sled-hidden", !loadKind);

  // `addButton` is handed out so a caller can move the button somewhere of
  // its own — the log form puts it in the row with Save — while every other
  // surface leaves it where it is, under the rows it adds to.
  // Hiding the reps box also stops it applying (see `repsBox` above).
  function setRepsBoxVisible(visible) {
    if (repsSelect) repsSelect.hidden = !visible;
  }

  return { el: root, addButton: addBtn, repButtons, setRepsBoxVisible, addRow, values: values_, reset, setStartingLoadKind };
}

// ---------- scoring a single set for 1RM purposes ----------
// Ties bodyweight/sled load, single-arm exclusion, and major-lift
// completed/attempted parsing into one entry point. Returns
// { weight, reps, attempted, addedWeight?, sled? } — addedWeight is only
// present for bodyweight/sled sets — or null if this exercise's rules say
// the set isn't scorable.
function parseScorableSet(raw, abbreviation, fullName) {
  let value = String(raw).trim();
  const equipment = classifyEquipment(abbreviation, fullName);
  const singleArm = isSingleArmExercise(abbreviation, fullName);
  const lift = classifyLift(abbreviation, fullName);
  const isMajor = !!(lift && MAJOR_LIFT_KEYS.has(lift.key));
  // "#/#" means completed/attempted only for non-single-arm major lifts
  // (e.g. a snatch: "56x3/5" = 56kg, made 3 of 5 attempts).
  const allowAttempts = isMajor && !singleArm;

  // Strip a leading "S+"/"B+" before parsing the rest as normal — it composes
  // with everything below rather than being its own separate shape.
  const prefix = splitLoadPrefix(value);
  const startingKind = prefix.kind;
  value = prefix.rest;

  const full = value.match(/^(\d+(?:\.\d+)?)\s*x\s*(\d+)(?:\/(\d+))?\s*$/i);
  if (full) {
    const hasAttemptSuffix = full[3] !== undefined;
    if (hasAttemptSuffix && !allowAttempts) return null; // single-arm L/R or unspecified — ambiguous, skip
    const parsedWeight = parseFloat(full[1]);
    const reps = parseInt(full[2], 10);
    const attempted = hasAttemptSuffix ? parseInt(full[3], 10) : null;
    if (startingKind) {
      // The sled or the bar is external load that genuinely moved, so it's
      // part of the scored weight; `addedWeight` keeps what was plated, which
      // is the number actually written in the log.
      const startingKg = startingWeightFor(startingKind, prefix.kg, abbreviation);
      return {
        weight: startingKg + parsedWeight,
        addedWeight: parsedWeight,
        sled: true,
        startingKind,
        startingWeight: startingKg,
        reps,
        attempted,
      };
    }
    if (equipment === "bodyweight") {
      return { weight: BODYWEIGHT_KG + parsedWeight, addedWeight: parsedWeight, bodyweight: true, reps, attempted };
    }
    // A 0kg entry on a free-weight/cable/machine exercise is an
    // unloaded/technique set (e.g. an air squat), not a real strength
    // attempt — scoring it would report a misleading "0 1RM".
    if (parsedWeight === 0) return null;
    return { weight: parsedWeight, reps, attempted };
  }

  // Bare rep count(s) that weight carry-over didn't already resolve into a
  // "0x..." set — happens when multiple attempts are packed into one cell,
  // comma- or space-separated (e.g. a one-arm pull-up logged "1 1" for a rep
  // on each side). Only meaningful for bodyweight movements (0 added
  // weight); the highest packed value is the "top" attempt. A starting-weight
  // prefix with no recognizable "x reps" after it isn't a bodyweight bare-rep
  // set.
  if (!startingKind && equipment === "bodyweight") {
    const tokens = splitSetTokens(value);
    if (tokens.length > 0 && tokens.every((t) => /^\d+$/.test(t))) {
      const reps = Math.max(...tokens.map(Number));
      return { weight: BODYWEIGHT_KG, addedWeight: 0, bodyweight: true, reps, attempted: null };
    }
  }

  return null;
}

// Resolves weight carry-over once and scores every set in a workout against
// this specific exercise's rules. Returns an array aligned with `sets`: each
// entry is either null (not scorable) or
// { raw, resolvedRaw, weight, reps, attempted, addedWeight?, oneRM }.
// `raw` is what the user actually typed; `resolvedRaw` is that same set
// after carry-over (e.g. "9" -> "52x9") — display the former, explain with
// the latter.
function scoreSets(sets, abbreviation, fullName) {
  const resolved = resolveWeightCarryover(sets, abbreviation, fullName);
  return sets.map((raw, i) => {
    const parsed = parseScorableSet(resolved[i], abbreviation, fullName);
    if (!parsed) return null;
    const oneRM = epley1RM(parsed.weight, parsed.reps);
    if (oneRM === null) return null;
    return { raw, resolvedRaw: resolved[i], ...parsed, oneRM };
  });
}

// The two per-session picks, as indexes into scoreSets' output (-1 if
// nothing scored). Everything that names a session's top set — the 1RM badge,
// the charts, the highlighted set in the list — goes through these, so the set
// a number came from and the set that's highlighted can never disagree.

// Best estimated 1RM. Ties keep the earlier set.
function topScorableIndex(scored) {
  let best = -1;
  scored.forEach((s, i) => {
    if (s && (best === -1 || s.oneRM > scored[best].oneRM)) best = i;
  });
  return best;
}

// Heaviest weight on the bar, not what it estimates to, so a 3-rep set never
// outranks a heavier single the way its estimate does. At the same weight the
// set with more reps wins; a full tie keeps the earlier set, done fresher.
function heaviestScorableIndex(scored) {
  let best = -1;
  scored.forEach((s, i) => {
    if (!s) return;
    const b = scored[best];
    if (best === -1 || s.weight > b.weight || (s.weight === b.weight && s.reps > b.reps)) best = i;
  });
  return best;
}

// Picks the highest-1RM entry from scoreSets' output, or null.
function topScorableSetOf(sets, abbreviation, fullName) {
  const scored = scoreSets(sets, abbreviation, fullName);
  return scored[topScorableIndex(scored)] ?? null;
}

// The heaviest set of one session (see heaviestScorableIndex), or null.
function heaviestScorableSetOf(sets, abbreviation, fullName) {
  const scored = scoreSets(sets, abbreviation, fullName);
  return scored[heaviestScorableIndex(scored)] ?? null;
}

// Heaviest actual weight moved — ranked by raw `weight`, not estimated 1RM,
// so a 225x1 and a 225x3 tie on "heaviest weight moved" even though their
// Epley 1RMs differ. Reported all-time and within the trailing 365- and
// 90-day windows, so a long-standing PR can be read against recent form.
// `history` is the full array of { date, sets } sessions (not just one).
// Any window with no scorable sets comes back null.
function topWeightMovedStats(history, abbreviation, fullName) {
  const cutoff365 = daysAgoDate(365);
  const cutoff90 = daysAgoDate(90);

  let allTime = null,
    y365 = null,
    d90 = null;

  for (const h of history) {
    const when = parseDateParts(h.date);
    for (const s of scoreSets(h.sets, abbreviation, fullName)) {
      if (!s) continue;
      // Which log entry the set came from, not just its day: a composite
      // session on the same date is a different entry that may hold nothing
      // but misses at that weight.
      const entry = { ...s, date: h.date, entryId: h.id, via: h.via ?? null };
      if (!allTime || s.weight > allTime.weight) allTime = entry;
      if (when && when >= cutoff365 && (!y365 || s.weight > y365.weight)) y365 = entry;
      if (when && when >= cutoff90 && (!d90 || s.weight > d90.weight)) d90 = entry;
    }
  }

  return { allTime, y365, d90 };
}

// All-time only — the common case.
function topWeightMovedOf(history, abbreviation, fullName) {
  return topWeightMovedStats(history, abbreviation, fullName).allTime;
}

// ---------- composite lifts ----------
// A few exercises are logged as one entry but are really two lifts done back
// to back: a clean & jerk IS a clean and a jerk, "C+J" is one clean followed
// by a few jerks, "C+FSQ" one clean followed by front squats. Reviewing the
// individual lift should show that work — a clean pulled inside a C&J is
// still a clean, and leaving it out makes the clean's history look thinner
// than it was.
//
// This is a *view*, not a second log entry. The session stays filed under the
// composite everywhere else — the Log tab, set counts, volume, fatigue — so
// nothing is ever counted twice. Only the Lapse tab (lapse.js) reads this.
//
// `parts` maps each part exercise to which reps of a set belong to it:
//   "all"    — every rep counts for this part, because each rep IS this lift
//              (one C&J rep is one clean and one jerk)
//   "first"  — the first number of an "A+B" set: the single clean in "75x1+5"
//   "second" — the second number: the 5 front squats in "75x1+5"
const COMPOSITE_LIFTS = [
  { abbrev: "CJ", parts: { C: "all", J: "all" } },
  { abbrev: "C+J", parts: { C: "first", J: "second" } },
  { abbrev: "C+FSQ", parts: { C: "first", FSQ: "second" } },
];

// Which composites contain `abbreviation` as one of their parts.
function compositesContaining(abbreviation) {
  const target = String(abbreviation ?? "").toLowerCase();
  return COMPOSITE_LIFTS.filter((c) =>
    Object.keys(c.parts).some((p) => p.toLowerCase() === target)
  );
}

function compositePartRole(composite, abbreviation) {
  const target = String(abbreviation ?? "").toLowerCase();
  const key = Object.keys(composite.parts).find((p) => p.toLowerCase() === target);
  return key ? composite.parts[key] : null;
}

// "75x1+5" — the notation these composites are logged in, where the two rep
// counts are the two lifts. Distinct from "75x2/3" (made 2 of 3 attempts),
// which is a single lift's completed/attempted pair.
const COMPOSITE_PAIR_SET_RE = /^(\d+(?:\.\d+)?)\s*x\s*(\d+)\s*\+\s*(\d+)\s*$/i;
const COMPOSITE_PLAIN_SET_RE = /^(\d+(?:\.\d+)?\s*x\s*\d+(?:\/\d+)?)\s*$/i;

// Projects one composite session's sets onto one of its parts, returning the
// sets as that part would have been logged on its own ("75x1+5" -> "75x1" for
// the clean, "75x5" for the front squats).
//
// Anything that can't be read unambiguously is skipped rather than guessed at:
// a bare "75x1" in a C+J says a weight and a rep count but not which lift did
// them, and inventing an answer would put numbers in the clean's history that
// the log doesn't actually support. The count comes back so the UI can say so.
function compositePartSets(composite, sets, partAbbreviation, compositeFullName) {
  const role = compositePartRole(composite, partAbbreviation);
  if (!role) return { sets: [], skipped: 0 };

  // Carry-over is resolved against the composite's own rules, since that's the
  // exercise the sets were typed under (a bare "80" in a C&J is 80kg for one).
  const resolved = resolveWeightCarryover(sets, composite.abbrev, compositeFullName);

  const out = [];
  let skipped = 0;
  resolved.forEach((value, i) => {
    const raw = String(value).trim();

    const pair = raw.match(COMPOSITE_PAIR_SET_RE);
    if (pair) {
      const [, weight, a, b] = pair;
      // "all" sums the pair: on a combined lift both numbers are reps of it
      // ("75x2+1" = two C&Js and one more), where on an "A+B" composite they
      // are the two different lifts.
      const reps = role === "all" ? Number(a) + Number(b) : role === "first" ? a : b;
      out.push({ value: `${weight}x${reps}`, from: sets[i] });
      return;
    }

    // A plain "75x3" (or "80x0/3") only projects onto a part that owns every
    // rep of the set.
    const plain = raw.match(COMPOSITE_PLAIN_SET_RE);
    if (plain && role === "all") {
      out.push({ value: plain[1].replace(/\s+/g, ""), from: sets[i] });
      return;
    }

    skipped++;
  });

  return { sets: out, skipped };
}

// ---------- displaying a scored weight ----------
// Bodyweight movements are *scored* on total load (bodyweight + whatever's
// strapped on), because that's what actually determines how hard the rep is.
// But the number written in the log is the added weight alone, so reporting a
// total back — "~136 kg 1RM" for a pull-up — reads as a number the user never
// wrote and can't act on. Displayed weights for these are therefore converted
// back to the same terms the set was logged in: added weight, marked with a
// leading "+" so it's never mistaken for a total.
//
// Sled sets deliberately keep their total: unlike bodyweight, a sled's
// starting weight is external load that's genuinely part of what moved.
function displayWeightOf(s, totalWeight) {
  return s.bodyweight ? totalWeight - BODYWEIGHT_KG : totalWeight;
}

function formatScoredWeight(s, totalWeight) {
  const shown = roundKg(displayWeightOf(s, totalWeight));
  return s.bodyweight ? `+${shown} kg` : `${shown} kg`;
}

// The estimated 1RM as it should be shown for this set.
function formatOneRM(s) {
  return formatScoredWeight(s, s.oneRM);
}

// Tooltip text for a scored set (top-set badge or per-set hover).
function describeScoredSet(s) {
  const parts = [`Estimated 1RM (Epley) from ${s.resolvedRaw ?? s.raw}`];
  if (s.sled) {
    const what = s.startingKind === "b" ? "bar" : "sled";
    parts.push(`${what} (${s.startingWeight ?? DEFAULT_SLED_WEIGHT_KG}kg) + ${s.addedWeight}kg added`);
  } else if (s.addedWeight !== undefined) {
    parts.push(`bodyweight (${BODYWEIGHT_KG}kg default) + ${s.addedWeight}kg added`);
  }
  if (s.attempted !== null && s.attempted !== undefined) {
    parts.push(`${s.reps} of ${s.attempted} attempted`);
  }
  if (s.reps > MAX_SCORED_REPS) {
    parts.push(`scored as ${MAX_SCORED_REPS} reps (Epley is unreliable past ${MAX_SCORED_REPS})`);
  }
  parts.push(
    s.bodyweight
      ? `~${formatOneRM(s)} added 1RM (${formatKg(s.oneRM)} total)`
      : `~${formatOneRM(s)} 1RM`
  );
  return parts.join(" — ");
}

// Renders a workout's set list as HTML: every individually-scorable set
// carries a hover tooltip with its OWN estimated 1RM (not just the session's
// best), and two sets are called out by name — the best estimated 1RM and the
// heaviest weight actually moved.
//
// They are two different claims and often two different sets: a 125x3 can
// estimate higher than a 134x1 that was genuinely heavier on the bar. Marking
// only the estimate would bury the one number that isn't a formula's opinion,
// so both are marked, and when one set is both it says so once.
function setsHtmlWithHover(sets, abbreviation, fullName) {
  if (!sets || sets.length === 0) return '<span class="muted">—</span>';

  const scored = scoreSets(sets, abbreviation, fullName);
  const topIdx = topScorableIndex(scored);
  const heaviestIdx = heaviestScorableIndex(scored);

  return sets
    .map((raw, i) => {
      const s = scored[i];
      const text = renderSetLabel(raw, abbreviation);
      if (!s) return text;
      const isTop = i === topIdx;
      const isHeaviest = i === heaviestIdx;
      const cls = ["set-value", isTop ? "top-set" : "", isHeaviest ? "top-weight" : ""]
        .filter(Boolean)
        .join(" ");
      const marks = [];
      if (isTop) marks.push("best estimated 1RM of this session");
      if (isHeaviest) marks.push("heaviest weight moved this session");
      const title = [describeScoredSet(s), ...marks].join(" — ");
      return `<span class="${cls}" title="${escapeHtml(title)}">${text}</span>`;
    })
    .join(", ");
}

// The More menu floats over the page, so a tap anywhere outside it closes it
// the way any dropdown does, rather than leaving it covering the content.
document.addEventListener("click", (evt) => {
  const menu = document.querySelector(".nav-more[open]");
  if (menu && !menu.contains(evt.target)) menu.open = false;
});
