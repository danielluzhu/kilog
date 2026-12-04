// Weekly routine planner.
//
// The page renders a plan object: days, each holding slots, each slot naming
// an exercise, a load level (heavy/medium/light/technique), sets, reps and an
// intensity band expressed as a percentage of an estimated 1RM. Rest is not
// prescribed: it is the lifter's to judge, and a number here would only be a
// guess dressed up as an instruction. The actual
// kilograms are never written down here — they are computed from the log, so
// the plan tracks the lifter instead of going stale the week after it's
// written.
//
// DEFAULT_PLAN below is the plan "Reset to default" restores. Edit it to
// change the shipped routine; edit the page itself (Customize) to change the
// copy saved in this browser.

// ---------- the default routine ----------
//
// Five training days and two rest days (Thursday and Sunday):
//
//   Monday     heavy snatch — three doubles, two singles, then two or three
//              back-off doubles — and the heavy back squat, two doubles and
//              back-off sets of three to five.
//   Tuesday    no heavy legs and no heavy bar overhead: the press in squat and
//              paused overhead squat as technique, then heavy pull-ups, medium
//              dips, chest-supported rows, carries and the Pallof press.
//   Wednesday  heavy clean & jerk — two doubles, three singles, then two or
//              three back-off doubles — and one of two squat options: a pause
//              front squat, or speed work (a fast squat and box jumps). Then
//              leg curls.
//   Thursday   rest: stretching.
//   Friday     heavy snatch again, as Monday, and the heavy front squat, two
//              doubles and back-off sets of four. Then carries and the Pallof
//              press.
//   Saturday   clean & jerk variations (pick one, five sets), then dips and
//              pull-ups, both at medium, and leg curls.
//   Sunday     rest: stretching.
//
// Every training day opens on technique drills, picked from a menu: the
// snatch's on snatch days, the clean's on clean & jerk days, both on Tuesday.
// Each day has priority drills, always done and shown in bold, each aimed at
// a weakness: Monday the drop snatch and the snatch balance; Tuesday the
// press in squat and the paused overhead squat; Wednesday the tall clean and
// the tall jerk; Friday the hip snatch; Saturday the pause dip jerk and jerk
// recoveries. Every catch in a drill is paused (MENUS.technique's note).
// Light drills first warm up the positions the heavy work needs, and on
// Tuesday they come before the pulling tires the grip and the back.
//
// The snatch goes heavy twice, Monday and Friday, the same session both days,
// with three days between them either way round the weekend. The clean &
// jerk goes heavy on Wednesday and comes back as a variation on Saturday.
//
// Each heavy lift session ends on back-off doubles at 75-80%, two or three
// sets. The singles test the lift; the doubles add the reps that build it.
// They're always done after missed singles, and can be cut to one or skipped
// when the singles went clean and the lifter is spent.
//
// The squat has three days: a heavy back squat Monday, a light-to-medium
// pause or speed day Wednesday, and a heavy front squat Friday. Thursday's
// rest is what lets Friday go heavy two days after Wednesday's cleans.
//
// The pull-up and dip go heavy on Tuesday, the day after the snatch and the
// day before the clean & jerk — a set of dips the day before a heavy jerk is
// the one cost here, kept to medium (three sets of five or six). Saturday's
// medium pull-ups and dips come after the clean & jerk variations, so tired
// triceps never meet that day's jerks.
//
// The accessories cover what the lifts don't: leg curls (knee flexion,
// which nothing else trains) on Wednesday and Saturday; a single-arm carry
// and the Pallof press for trunk and overhead stability on Tuesday and
// Friday. No pulls or deadlifts beyond the lifts themselves, and no pressing
// beyond the jerk.
//
// Every slot's `group` is what the week grid and the day strips are built
// from — two slots sharing a group are two exposures of the same movement.
// `ref` pegs a slot's percentages to a different lift, so the snatch high
// pull is prescribed off the snatch rather than off its own best pull.

// A technique session is a menu, not a list to work through: pick two or
// three of these and do two or three sets of each (MENUS.technique). The drills
// run pull to turnover to receiving to the squat out of it, and the
// percentages are of the competition lift, so they follow it as it moves.
const SNATCH_TECHNIQUE = [
  { ex: "MS", group: "Snatch", load: "technique", sets: 2, reps: 3, pctLo: 0.4, pctHi: 0.5, ref: "S",
    note: "Bar close, elbows high and out, punch through. No rebend." },
  { ex: "TS", group: "Snatch", load: "technique", sets: 2, reps: 3, pctLo: 0.4, pctHi: 0.55, ref: "S" },
  { ex: "DropSnatch", group: "Snatch", load: "technique", sets: 2, reps: 3, pctLo: 0.4, pctHi: 0.5, ref: "S" },
  { ex: "SB", group: "Snatch", load: "technique", sets: 2, reps: 2, pctLo: 0.55, pctHi: 0.7, ref: "S",
    note: "Drive under, don't press out." },
  { ex: "OHSQ", group: "Snatch", load: "technique", sets: 2, reps: 3, pctLo: 0.55, pctHi: 0.7, ref: "S",
    note: "Three-second pause in the bottom." },
];
// Monday's drills lead with the drop snatch and the snatch balance, both
// paused in the catch: those two are always done, and any third drill comes
// from the rest of the menu.
const MONDAY_SNATCH_TECHNIQUE = [
  { ex: "DropSnatch", group: "Snatch", load: "technique", priority: true, sets: 2, reps: 3, pctLo: 0.4, pctHi: 0.5, ref: "S",
    note: "Priority on Monday — always do this one. Two-second pause in the catch." },
  { ex: "SB", group: "Snatch", load: "technique", priority: true, sets: 2, reps: 2, pctLo: 0.55, pctHi: 0.7, ref: "S",
    note: "Priority on Monday — always do this one. Drive under, don't press out; two-second pause in the catch." },
  ...SNATCH_TECHNIQUE.filter((slot) => slot.ex !== "DropSnatch" && slot.ex !== "SB"),
];
// Tuesday's snatch drills lead with the press in squat and the overhead
// squat paused in the bottom: the receiving position, built without a snatch
// in front of it. Those two are always done; the rest stay optional.
const TUESDAY_SNATCH_TECHNIQUE = [
  { ex: "PiSq", group: "Snatch", load: "technique", priority: true, sets: 2, reps: 3, pctLo: 0.4, pctHi: 0.55, ref: "S",
    note: "Priority on Tuesday — always do this one. Snatch grip, sit in the bottom and press; stay down the whole set." },
  { ex: "OHSQ", group: "Snatch", load: "technique", priority: true, sets: 2, reps: 3, pctLo: 0.5, pctHi: 0.65, ref: "S",
    note: "Priority on Tuesday — always do this one. Three-second pause in the bottom of every rep." },
  ...SNATCH_TECHNIQUE.filter((slot) => slot.ex !== "OHSQ"),
];
// Friday's drills lead with the hip snatch: the finish and the turnover from
// the power position, before the heavy snatch. It's always done; the rest of
// the menu stays optional.
const FRIDAY_SNATCH_TECHNIQUE = [
  { ex: "HipS", group: "Snatch", load: "technique", priority: true, sets: 2, reps: 3, pctLo: 0.5, pctHi: 0.65, ref: "S",
    note: "Priority on Friday — always do this one. Bar in the crease of the hip, vertical torso; finish up, then pull under fast." },
  ...SNATCH_TECHNIQUE,
];
const CLEAN_TECHNIQUE = [
  { ex: "MC", group: "Clean & Jerk", load: "technique", sets: 2, reps: 3, pctLo: 0.4, pctHi: 0.5, ref: "CJ" },
  { ex: "TC", group: "Clean & Jerk", load: "technique", sets: 2, reps: 2, pctLo: 0.45, pctHi: 0.55, ref: "CJ" },
  { ex: "HHC", group: "Clean & Jerk", load: "technique", sets: 2, reps: 3, pctLo: 0.5, pctHi: 0.6, ref: "CJ",
    note: "Fast elbows, meet the bar in the rack. From the knee (hang clean) on alternate sessions." },
  { ex: "C+FSQ", group: "Clean & Jerk", load: "technique", sets: 2, reps: "1+2", pctLo: 0.55, pctHi: 0.65, ref: "CJ",
    note: "One clean, stand, then two front squats." },
  { ex: "FRBH", group: "Clean & Jerk", load: "technique", sets: 2, reps: "15–20 s", pctLo: 0.55, pctHi: 0.7, ref: "CJ",
    note: "Paused front rack squat hold: clean grip, sit to the bottom and hold there, elbows up, chest tall." },
];

// "Pick one" menus: Saturday's clean & jerk variation, done for five sets,
// and Wednesday's squat, which is either a pause front squat or speed work.
const CLEAN_VARIATIONS = [
  { ex: "hcJ", group: "Clean & Jerk", menu: "variation", load: "medium", sets: 5, reps: 1, pctLo: 0.72, pctHi: 0.82, ref: "CJ",
    note: "Hang clean from the knee, then the jerk." },
  { ex: "HC", group: "Clean & Jerk", menu: "variation", load: "medium", sets: 5, reps: 2, pctLo: 0.72, pctHi: 0.8, ref: "CJ",
    note: "From the knee. Fast elbows." },
  { ex: "J", group: "Clean & Jerk", menu: "variation", load: "medium", sets: 5, reps: 2, pctLo: 0.75, pctHi: 0.85, ref: "CJ",
    note: "From the rack or blocks. Same dip and drive every rep." },
  { ex: "C+J", group: "Clean & Jerk", menu: "variation", load: "medium", sets: 5, reps: "1+2", pctLo: 0.68, pctHi: 0.78, ref: "CJ",
    note: "One clean, then two jerks." },
];
// Wednesday's clean drills lead with the tall clean and the tall jerk: speed
// under the bar on both halves of the lift, before the heavy clean & jerk.
// Those two are always done; the rest stay optional.
const WEDNESDAY_CLEAN_TECHNIQUE = [
  { ex: "TC", group: "Clean & Jerk", load: "technique", priority: true, sets: 2, reps: 2, pctLo: 0.45, pctHi: 0.55, ref: "CJ",
    note: "Priority on Wednesday — always do this one. Start tall on the toes; pull under, fast elbows." },
  { ex: "TJ", group: "Clean & Jerk", load: "technique", priority: true, sets: 2, reps: 3, pctLo: 0.4, pctHi: 0.55, ref: "CJ",
    note: "Priority on Wednesday — always do this one. Start tall in the rack, no dip; punch under into the split." },
  ...CLEAN_TECHNIQUE.filter((slot) => slot.ex !== "TC"),
];
// Saturday's drills lead with the pause dip jerk and jerk recoveries: the
// dip and the split held still, ahead of the day's clean & jerk variation.
// Those two are always done; the clean drills stay optional.
const SATURDAY_CLEAN_TECHNIQUE = [
  { ex: "PDJ", group: "Clean & Jerk", load: "technique", priority: true, sets: 2, reps: 2, pctLo: 0.55, pctHi: 0.7, ref: "CJ",
    note: "Priority on Saturday — always do this one. Two-second pause in the bottom of the dip, torso upright, then drive." },
  { ex: "JRec", group: "Clean & Jerk", load: "technique", priority: true, sets: 2, reps: 3, pctLo: 0.55, pctHi: 0.7, ref: "CJ",
    note: "Priority on Saturday — always do this one. Bar locked out in the split, hold two seconds; front foot back first, then the back foot up." },
  ...CLEAN_TECHNIQUE,
];
// Stability work that ends Tuesday and Friday: a single-arm carry,
// alternating overhead and in the rack, and the Pallof press. Kettlebell or
// dumbbell weights, so no percentages — heavy enough that holding the
// position is the hard part, not the walk.
const STABILITY = [
  { ex: "Carry", group: "Accessory", load: "medium", sets: 4, reps: "20–30 m/side",
    note: "One kettlebell, alternating sets: locked out overhead (biceps by the ear, ribs down), then in the rack (elbow under it). Walk tall, don't lean or twist." },
  { ex: "Pallof", group: "Accessory", load: "light", sets: 3, reps: "10/side",
    note: "Cable or band at chest height, side-on. Press out, hold two seconds, don't let it turn you." },
];
const PAUSE_OR_SPEED = [
  { ex: "PFSQ", group: "Squat", menu: "speed", load: "medium", sets: 3, reps: 3, pctLo: 0.68, pctHi: 0.75, ref: "FSQ",
    note: "Option one. Two-second pause in the bottom, off the front squat's max." },
  { ex: "(Fast)SQ", group: "Squat", menu: "speed", load: "light", sets: 5, reps: 2, pctLo: 0.5, pctHi: 0.6, ref: "SQ",
    note: "Option two, with the box jumps. As fast out of the hole as the bar will go." },
  { ex: "BJ", group: "Squat", menu: "speed", load: "light", sets: 3, reps: 3,
    note: "Option two, after the fast squats. Step down, don't jump down." },
];

const REST_DAY_NOTE = "Stretch: work through the Stretches list above, 20–30 minutes.";

const DEFAULT_PLAN = {
  version: 1,
  days: [
    {
      name: "Monday",
      title: "Snatch technique · heavy snatch · heavy back squat",
      slots: [
        ...MONDAY_SNATCH_TECHNIQUE,
        { ex: "S", group: "Snatch", load: "heavy", sets: 3, reps: 2, pctLo: 0.8, pctHi: 0.85,
          note: "Three doubles, then the singles." },
        { ex: "S", group: "Snatch", load: "heavy", sets: 2, reps: 1, pctLo: 0.87, pctHi: 0.93,
          note: "Two singles. Two misses at the same weight ends the singles — go to the back-off doubles." },
        { ex: "S", group: "Snatch", load: "medium", sets: 3, reps: 2, pctLo: 0.75, pctHi: 0.8,
          note: "Back-off doubles, 2–3 sets. Always after missed singles. Cut to one, or skip, if the singles went clean and you're spent. Stay at 75–80% — heavier isn't a back-off." },
        { ex: "SQ", group: "Squat", load: "heavy", sets: 2, reps: 2, pctLo: 0.85, pctHi: 0.9 },
        { ex: "SQ", group: "Squat", load: "medium", sets: 3, reps: "3–5", pctLo: 0.75, pctHi: 0.8,
          note: "Back-off sets. Five reps when it moves well, three when it doesn't." },
      ],
    },
    {
      name: "Tuesday",
      title: "Technique · heavy pull-up · dip · row · carry · Pallof",
      slots: [
        ...TUESDAY_SNATCH_TECHNIQUE,
        ...CLEAN_TECHNIQUE,
        { ex: "PLU", group: "Pull-up", load: "heavy", sets: 4, reps: "4–6", pctLo: 0.8, pctHi: 0.86,
          note: "Dead hang to chin over the bar, no kip." },
        { ex: "D", group: "Dip", load: "medium", sets: 3, reps: "5–6", pctLo: 0.75, pctHi: 0.82,
          note: "Full depth. Kept to medium: the heavy jerk is tomorrow." },
        { ex: "CSR", group: "Pulls", load: "medium", sets: 3, reps: "8–10",
          note: "After the pull-ups. Chest on an incline bench, dumbbells or a machine. Pull the elbows back past the ribs, squeeze the shoulder blades, chest stays on the pad." },
        ...STABILITY,
      ],
    },
    {
      name: "Wednesday",
      title: "Clean technique · heavy clean & jerk · pause front squat or speed · leg curl",
      slots: [
        ...WEDNESDAY_CLEAN_TECHNIQUE,
        { ex: "CJ", group: "Clean & Jerk", load: "heavy", sets: 2, reps: 2, pctLo: 0.78, pctHi: 0.85,
          note: "Two doubles, then the singles." },
        { ex: "CJ", group: "Clean & Jerk", load: "heavy", sets: 3, reps: 1, pctLo: 0.87, pctHi: 0.93,
          note: "Three singles. Stop on the second miss and go to the back-off doubles." },
        { ex: "CJ", group: "Clean & Jerk", load: "medium", sets: 3, reps: 2, pctLo: 0.75, pctHi: 0.8,
          note: "Back-off doubles, 2–3 sets. Always after missed singles. Cut to one, or skip, if the singles went clean and you're spent. Stay at 75–80% — heavier isn't a back-off." },
        ...PAUSE_OR_SPEED,
        { ex: "SLC", group: "Accessory", load: "medium", sets: 3, reps: "10–12", pctLo: 0.65, pctHi: 0.72,
          note: "Seated leg curl. Lying is fine too. Slow on the way back." },
      ],
    },
    {
      name: "Thursday",
      rest: true,
      title: "Rest · stretch",
      note: REST_DAY_NOTE,
      stretch: true,
      slots: [],
    },
    {
      name: "Friday",
      title: "Snatch technique · heavy snatch · heavy front squat · carry · Pallof",
      slots: [
        ...FRIDAY_SNATCH_TECHNIQUE,
        { ex: "S", group: "Snatch", load: "heavy", sets: 3, reps: 2, pctLo: 0.8, pctHi: 0.85,
          note: "Three doubles, then the singles." },
        { ex: "S", group: "Snatch", load: "heavy", sets: 2, reps: 1, pctLo: 0.87, pctHi: 0.93,
          note: "Two singles. Two misses at the same weight ends the singles — go to the back-off doubles." },
        { ex: "S", group: "Snatch", load: "medium", sets: 3, reps: 2, pctLo: 0.75, pctHi: 0.8,
          note: "Back-off doubles, 2–3 sets. Always after missed singles. Cut to one, or skip, if the singles went clean and you're spent. Stay at 75–80% — heavier isn't a back-off." },
        { ex: "FSQ", group: "Squat", load: "heavy", sets: 2, reps: 2, pctLo: 0.85, pctHi: 0.9 },
        { ex: "FSQ", group: "Squat", load: "medium", sets: 3, reps: 4, pctLo: 0.75, pctHi: 0.8,
          note: "Back-off sets: two or three. Stop at two if the chest starts to drop." },
        ...STABILITY,
      ],
    },
    {
      name: "Saturday",
      title: "Clean technique · clean & jerk variation · dip · pull-up · leg curl",
      slots: [
        ...SATURDAY_CLEAN_TECHNIQUE,
        ...CLEAN_VARIATIONS,
        { ex: "D", group: "Dip", load: "medium", sets: 3, reps: "6–8", pctLo: 0.72, pctHi: 0.8,
          note: "After the jerks, never before them." },
        { ex: "PLU", group: "Pull-up", load: "medium", sets: 4, reps: "5–8", pctLo: 0.7, pctHi: 0.78,
          note: "Weighted, two reps short of failure." },
        { ex: "SLC", group: "Accessory", load: "medium", sets: 3, reps: "10–12", pctLo: 0.65, pctHi: 0.72,
          note: "After the pull-ups. Seated leg curl. Lying is fine too. Slow on the way back." },
      ],
    },
    {
      name: "Sunday",
      rest: true,
      title: "Rest · stretch",
      note: REST_DAY_NOTE,
      stretch: true,
      slots: [],
    },
  ],
};

// ---------- week types ----------
// The plan above is one week. Waving it across a month keeps the average
// weekly cost near what the log says is sustainable instead of running the
// top week every week. `volume` scales set counts, `intensity` scales the
// percentage bands.

const WEEK_TYPES = [
  { key: "heavy", label: "Heavy", intensity: 1, volume: 1,
    note: "The plan as written. One of these every other week at most — week 1 and week 3 of a four-week wave." },
  { key: "medium", label: "Medium", intensity: 0.95, volume: 0.85,
    note: "A set off most exercises and a few percent off the bar. The default week: enough to progress, cheap enough to repeat." },
  { key: "deload", label: "Deload", intensity: 0.8, volume: 0.5,
    note: "Week 4 of the wave. Half the sets, nothing above 80% — this is where the previous three weeks actually turn into strength." },
];

const LOAD_LABELS = { heavy: "Heavy", medium: "Medium", light: "Light", technique: "Technique", rest: "Rest" };
const LOAD_ORDER = ["heavy", "medium", "light", "technique"];
// How hard a day leans on a movement, for picking the headline load when one
// focus gets more than one slot in a session. Technique sits below light: a
// snatch balance primer is the least the snatch is ever asked for.
const LOAD_RANK = { heavy: 0, medium: 1, light: 2, technique: 3 };

// What a slot counts as when the day is summarised.
//
// A slot's `group` is the lift it develops — that's the axis the
// heavy/medium/light rule runs on, and it deliberately keeps the snatch high
// pull filed under Snatch rather than under the pattern it looks like.
// Accessories have no lift to develop, so they fall back to the movement
// pattern the dictionary already assigns them: Pulls, Push, Hinge, Squat.
// The two taxonomies together are what the day strip and the week grid read.
const ACCESSORY_GROUP = "Accessory";
const CARDIO_FOCUS = "Run / hike";
// The days given over to the Stretches list, marked on the grid's
// accessory row.
const STRETCH_FOCUS = "Stretch";

// The movements the week exists to move. Only these are checked for coverage
// — an accessory is not owed a heavy day, and saying so about it every load
// would bury the one line that matters.
const GOAL_FOCUSES = ["Snatch", "Clean & Jerk", "Squat", "Pull-up", "Dip"];

// The grid is a coarser view than the day strips: it answers "where does this
// movement sit in the week", so it rows the week up by movement family rather
// than by lift, and a pattern row that only repeats what a named row already
// shows is left out.
//
// The pull-up sits with the other pulling (rows, deadlifts, the high pulls)
// and the dip with the other pressing. The jerk from the rack sits in the
// clean & jerk's row, inline with the lift it's half of. Push is dropped
// outright: the pressing is already on the Press row, and a second row of the
// same marks is noise, not information. It still counts everywhere else on
// the page. Hinge gets its own row, under Squat: the leg curls
// show nowhere else.
// Core work and the stretching days share the accessories' row, the last
// one: support work, read in one line.
const GRID_ROW_ALIASES = {
  "Pull-up": "Pulls",
  Dip: "Press",
  Jerk: "Clean & Jerk",
  Core: ACCESSORY_GROUP,
  [STRETCH_FOCUS]: ACCESSORY_GROUP,
};
// Exercises that train a lift (and count toward it) but are drawn in another
// row: the snatch pull and the clean high pull are pulls, whatever they're for.
const GRID_ROW_BY_EXERCISE = { SRP: "Pulls", CHP: "Pulls" };
const GRID_HIDDEN_FOCUSES = new Set(["Push"]);
const gridRowFor = (focus) => GRID_ROW_ALIASES[focus] || focus;
const GRID_TECHNIQUE_LABELS = { Snatch: "S", "Clean & Jerk": "CJ" };
// On a phone the whole week has to fit across, so the row names shorten to
// these (the full name stays in the tooltip).
const GRID_SHORT_NAMES = { Snatch: "Sn", "Clean & Jerk": "C&J", Squat: "Sq", Pulls: "Pull", [CARDIO_FOCUS]: "Run", [ACCESSORY_GROUP]: "Acc" };

// Grid row order: the goal movements lead, then the named support blocks,
// then everything else by how much of the week it takes up.
// Hinge sits right under Squat: the legs' two patterns, read together.
const FOCUS_ORDER = [
  ...new Set(
    [...GOAL_FOCUSES.flatMap((f) => (f === "Squat" ? [f, "Hinge"] : [f])), "Jerk", "Press", "Pulls"].map(gridRowFor)
  ),
];

const RECENT_WINDOW_DAYS = 120;
const ACTUAL_WINDOW_DAYS = 28;
const STORAGE_KEY = "kilog.weeklyPlan.v1";
const PREFS_KEY = "kilog.weeklyPrefs.v1";

// ---------- state ----------

const $ = (sel) => document.querySelector(sel);

const state = {
  plan: null,
  customized: false,
  weekType: "medium",
  basis: "recent",
  editing: false,
  openMenus: new Set(), // "day:menu" keys whose menu block is open
  openDays: new Set(), // day indexes whose card is open
  names: {},          // abbreviation -> full name
  dict: {},           // abbreviation -> the dictionary row (for movement pattern)
  maxes: {},          // abbreviation -> { oneRM, date, sets } | null
  log: null,          // the whole log as /api/volume rows, oldest first, or null
  logByExercise: null, // lowercased abbreviation -> its rows in `log`
  actualWfuPerWeek: null,
  actualWfuV2PerWeek: null,
  actualDaysPerWeek: null,
  fatigueV2: null,    // fatigueUnitsV2's context over the whole log, or null
};

// ---------- persistence ----------

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function readStored(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    // A private window, cleared site data or a browser blocking storage all
    // land here. The default plan is a perfectly good fallback.
    return null;
  }
}

function writeStored(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function loadPlan() {
  const stored = readStored(STORAGE_KEY);
  if (stored && stored.version === DEFAULT_PLAN.version && Array.isArray(stored.days)) {
    state.plan = stored;
    state.customized = true;
    return;
  }
  state.plan = clone(DEFAULT_PLAN);
  state.customized = false;
}

function savePlan() {
  state.customized = true;
  if (!writeStored(STORAGE_KEY, state.plan)) {
    setStatus("Couldn't save to this browser — edits will be lost on reload.", "err");
  }
  renderDirtyFlag();
}

function loadPrefs() {
  const prefs = readStored(PREFS_KEY);
  // There used to be a Light week between Medium and Deload; a browser that
  // last picked it gets the deload, the nearest thing left.
  if (prefs && prefs.weekType === "light") prefs.weekType = "deload";
  if (prefs && WEEK_TYPES.some((w) => w.key === prefs.weekType)) state.weekType = prefs.weekType;
  if (prefs && (prefs.basis === "recent" || prefs.basis === "all")) state.basis = prefs.basis;
}

function savePrefs() {
  writeStored(PREFS_KEY, { weekType: state.weekType, basis: state.basis });
}

// ---------- plan helpers ----------

function weekType() {
  return WEEK_TYPES.find((w) => w.key === state.weekType) || WEEK_TYPES[0];
}

// Names for exercises the plan uses that the dictionary doesn't have yet —
// drills not logged so far, and "BB", a block of bodybuilding work filled
// with whatever isolation is on hand. A dictionary name always wins.
const PLAN_ONLY_NAMES = {
  BB: "Bodybuilding",
  MS: "Muscle Snatch",
  MC: "Muscle Clean",
  TJ: "Tall Jerk",
  HipS: "Hip Snatch",
  Carry: "Single-Arm Carry",
  CSR: "Chest-Supported Row",
  Pallof: "Pallof Press",
  PDJ: "Pause Dip Jerk",
  JRec: "Jerk Recovery",
  FRM: "Front Rack Mobility",
  DeadBug: "Dead Bug",
  HollowHold: "Hollow Hold",
  AbWheel: "Ab Wheel Rollout",
  FacePull: "Face Pull",
};

function nameOf(abbrev) {
  return state.names[abbrev] || PLAN_ONLY_NAMES[abbrev] || "";
}

function labelOf(abbrev) {
  return exerciseDisplayLabel(abbrev, nameOf(abbrev));
}

// Set counts scale with the week type, but never below one working set: a
// week type is meant to lighten an exercise, not delete it.
function scaledSets(slot) {
  return Math.max(1, Math.round(slot.sets * weekType().volume));
}

// Menus: blocks of options to pick from rather than lists to work through.
// Each is projected at the middle of its pick — technique two or three drills
// at two or three sets (six sets), core three to five exercises at two or
// three sets (ten), a variation one exercise at five sets, and the pause or
// speed squat five sets either way — and scaled by the week type like
// everything else.
const MENUS = {
  technique: { label: "Technique", pick: "2–3", sets: "2–3", projectedSets: 6,
    note: "Pause every catch: hold the receiving position for two seconds before you stand up or recover." },
  core: { label: "Core", pick: "3–5", sets: "2–3", projectedSets: 10 },
  // Pick one and do all five sets of it. The grid marks it as the lift's
  // own code plus "var", coloured by the options' load.
  variation: { label: "Variation", pick: "1", sets: "5", projectedSets: 5, gridSuffix: " var", ownSets: true },
  // The pause front squat, or the fast squat and box jumps together.
  speed: { label: "Pause or speed", pick: "1", sets: "3–5", projectedSets: 5, gridLabel: "Pause/speed", ownSets: true },
};

function menuOf(slot) {
  if (slot.load === "technique") return "technique";
  return MENUS[slot.menu] ? slot.menu : null;
}

function menuBlockSets(menu) {
  return Math.max(1, Math.round(MENUS[menu].projectedSets * weekType().volume));
}

// The sets a slot is counted as in the day's totals. An option on a menu
// carries an even share of the block's projected sets rather than its own.
function countedSets(slot, day) {
  const menu = menuOf(slot);
  if (!menu) return scaledSets(slot);
  const options = (day.slots || []).filter((s) => menuOf(s) === menu).length;
  return menuBlockSets(menu) / options;
}

function scaledPct(slot) {
  if (!slot.pctHi) return null;
  const f = weekType().intensity;
  return { lo: (slot.pctLo || 0) * f, hi: slot.pctHi * f };
}

// Every abbreviation the plan needs a max for, including the `ref` lifts that
// slots are pegged to.
function referencedExercises() {
  const out = new Set();
  for (const day of state.plan.days) {
    for (const slot of day.slots || []) {
      if (slot.ex) out.add(slot.ex);
      if (slot.ref) out.add(slot.ref);
    }
  }
  return [...out];
}

function isBodyweight(abbrev) {
  return classifyEquipment(abbrev, nameOf(abbrev)) === "bodyweight";
}

// The kilograms a slot actually calls for, or null when the log has nothing
// to compute them from.
//
// Percentages always apply to the reference lift's *total* estimated 1RM,
// because that total is what makes a rep hard. The display then converts back
// into the terms the exercise is logged in: a bodyweight movement is written
// as added weight ("+41 kg"), same as everywhere else in the app.
function prescribedLoad(slot) {
  const pct = scaledPct(slot);
  if (!pct) return null;
  const max = state.maxes[slot.ref || slot.ex];
  if (!max) return null;

  let lo = pct.lo * max.oneRM;
  let hi = pct.hi * max.oneRM;
  const bodyweight = isBodyweight(slot.ex);
  if (bodyweight) {
    lo -= BODYWEIGHT_KG;
    hi -= BODYWEIGHT_KG;
  }
  return { lo, hi, bodyweight };
}

function formatLoad(load) {
  if (!load) return null;
  const lo = roundKg(load.lo);
  const hi = roundKg(load.hi);
  if (load.bodyweight && hi <= 0) return "bodyweight";
  const sign = load.bodyweight ? "+" : "";
  const body = lo === hi ? `${hi}` : `${Math.max(lo, 0)}–${hi}`;
  return `${sign}${body} kg`;
}

function formatPctBand(slot) {
  const pct = scaledPct(slot);
  // An accessory carries no band on purpose: it's run to the rep target, not
  // to a percentage. That's a different thing from a band the log can't price.
  if (!pct) return isBodyweight(slot.ex) ? "bodyweight" : "by feel";
  const lo = Math.round(pct.lo * 100);
  const hi = Math.round(pct.hi * 100);
  const band = lo === hi ? `${hi}%` : `${lo}–${hi}%`;
  return slot.ref ? `${band} of ${slot.ref}` : band;
}

// ---------- focus ----------

// What a slot counts as in the day strip and the week grid. See
// ACCESSORY_GROUP above for why there are two taxonomies rather than one.
function focusOf(slot) {
  if (slot.group && slot.group !== ACCESSORY_GROUP) return slot.group;
  const pattern = movementPatternFor(state.dict[slot.ex]);
  return pattern ? MOVEMENT_PATTERN_LABELS[pattern] : ACCESSORY_GROUP;
}

// One entry per movement the day actually trains, carrying the hardest load
// that movement is asked for and what it costs. A day that squats twice —
// heavy front squat and a light pause squat — reads as one Squat focus at
// heavy, because that is what the day does to the legs.
function dayFocuses(day) {
  const byFocus = new Map();
  for (const slot of day.slots || []) {
    const key = focusOf(slot);
    const entry = byFocus.get(key) || { focus: key, load: slot.load, sets: 0, wfu: 0, exercises: [] };
    if ((LOAD_RANK[slot.load] ?? 9) < (LOAD_RANK[entry.load] ?? 9)) entry.load = slot.load;
    entry.sets += countedSets(slot, day);
    entry.wfu += slotFatigue(slot, day);
    entry.exercises.push(slot.ex);
    byFocus.set(key, entry);
  }
  if (day.cardio) {
    byFocus.set(CARDIO_FOCUS, {
      focus: CARDIO_FOCUS,
      load: day.cardio.load || "light",
      sets: 0,
      wfu: 0,
      exercises: [day.cardio.activity || "Cardio"],
      cardio: true,
      optional: Boolean(day.cardio.optional),
    });
  }
  // Hardest first, then most expensive: the heavy work is what the day is
  // for, and it should be the first thing read off the strip.
  return [...byFocus.values()].sort(
    (a, b) => (LOAD_RANK[a.load] ?? 9) - (LOAD_RANK[b.load] ?? 9) || b.wfu - a.wfu
  );
}

// ---------- fatigue accounting ----------
// Same weighted fatigue units the Volume page reports, so the plan's cost and
// the log's cost are the same number and can be compared directly.

function slotFatigue(slot, day) {
  return countedSets(slot, day) * fatigueMultiplier(slot.ex, nameOf(slot.ex));
}

// A slot's reps as a number v2 can read: "1+2" is three reps in the set, and
// anything per side or timed has no load to price.
function plannedReps(slot) {
  const r = String(slot.reps);
  if (/^\d+$/.test(r)) return Number(r);
  if (/^\d+\+\d+$/.test(r)) return r.split("+").reduce((a, b) => a + Number(b), 0);
  // A range ("3–5") counts at its middle, the way menus are projected.
  const range = r.match(/^(\d+)\s*[–-]\s*(\d+)$/);
  if (range) return (Number(range[1]) + Number(range[2])) / 2;
  return null;
}

// The same slot under fatigue v2, which is on trial beside WFU. The planned
// weight -- the middle of the prescribed band, off the max the page shows --
// is read against the max v2 would use for the exercise today, the way a
// logged set of it would be. A slot with no weight to read keeps its WFU.
function slotFatigueV2(slot, day) {
  const base = slotFatigue(slot, day);
  const v2 = state.fatigueV2;
  const tier = classifyFatigueTier(slot.ex, nameOf(slot.ex));
  const mean = v2?.tierMeanEffort[tier];
  const reps = plannedReps(slot);
  const pct = scaledPct(slot);
  const max = state.maxes[slot.ref || slot.ex];
  if (!mean || !reps || !pct || !max) return base;
  const weight = ((pct.lo + pct.hi) / 2) * max.oneRM;
  const own = v2.maxOn(slot.ex, todayIso()) || max.oneRM;
  return (base * fatigueV2Effort(weight, reps, own)) / mean;
}

// Working reps leave out the menus — technique drills and core are a pick
// of a few options, not reps owed — and anything prescribed in seconds or
// per side.
function slotReps(slot) {
  if (menuOf(slot)) return 0;
  return (plannedReps(slot) || 0) * scaledSets(slot);
}

function dayTotals(day) {
  let sets = 0;
  let reps = 0;
  let wfu = 0;
  let wfuV2 = 0;
  for (const slot of day.slots || []) {
    sets += countedSets(slot, day);
    reps += slotReps(slot);
    wfu += slotFatigue(slot, day);
    wfuV2 += slotFatigueV2(slot, day);
  }
  return { sets: Math.round(sets), reps, wfu, wfuV2 };
}

function weekTotals() {
  let sets = 0;
  let reps = 0;
  let wfu = 0;
  let wfuV2 = 0;
  let liftDays = 0;
  let cardio = 0;
  let cardioOptional = 0;
  for (const day of state.plan.days) {
    const totals = dayTotals(day);
    sets += totals.sets;
    reps += totals.reps;
    wfu += totals.wfu;
    wfuV2 += totals.wfuV2;
    if (totals.sets > 0) liftDays += 1;
    if (day.cardio) {
      if (day.cardio.optional) cardioOptional += 1;
      else cardio += 1;
    }
  }
  return { sets, reps, wfu, wfuV2, liftDays, cardio, cardioOptional };
}

// ---------- data ----------

async function loadDictionary() {
  const res = await fetch("/api/dictionary");
  const entries = await res.json();
  registerDictionary(entries);
  state.names = Object.fromEntries(entries.map((e) => [e.abbreviation, e.full_name || ""]));
  state.dict = Object.fromEntries(entries.map((e) => [e.abbreviation, e]));
  return entries;
}

// The whole log, fetched once per page load. The maxes and the recent average
// are both read out of it, which used to take a history request per exercise
// in the plan (34 of them for the default week) on top of this one.
async function loadLog() {
  try {
    const res = await fetch("/api/volume");
    state.log = res.ok ? await res.json() : null;
  } catch {
    state.log = null;
  }
  state.logByExercise = null;
}

// The log's rows for an abbreviation, whatever its capitalization, the way
// the history endpoint matched them.
function logRowsFor(abbrev) {
  if (!state.logByExercise) {
    state.logByExercise = new Map();
    for (const row of state.log || []) {
      const key = row.exercise.toLowerCase();
      if (!state.logByExercise.has(key)) state.logByExercise.set(key, []);
      state.logByExercise.get(key).push(row);
    }
  }
  return state.logByExercise.get(String(abbrev).trim().toLowerCase()) || [];
}

// The spelling the dictionary knows an abbreviation by, else the one it was
// logged under: what its sets are scored as.
function canonicalExercise(abbrev) {
  const lower = String(abbrev).trim().toLowerCase();
  const inDict = Object.keys(state.dict || {}).find((a) => a.toLowerCase() === lower);
  return inDict ?? logRowsFor(abbrev)[0]?.exercise ?? String(abbrev).trim();
}

// Best estimated 1RM for one exercise, over the whole log or the trailing
// window, whichever the "Maxes from" control asks for. Falls back to the
// all-time best when the recent window is empty, so a lift that hasn't come
// up lately still gets a number rather than a dash.
function maxFor(abbrev) {
  const rows = logRowsFor(abbrev);
  if (rows.length === 0) return null;
  const canonical = canonicalExercise(abbrev);
  const fullName = state.dict?.[canonical]?.full_name || null;

  const cutoff = state.basis === "recent" ? daysAgoDate(RECENT_WINDOW_DAYS) : null;
  let best = null;
  let bestRecent = null;
  for (const row of rows) {
    const top = topScorableSetOf(row.sets, canonical, fullName);
    if (!top) continue;
    const entry = { oneRM: top.oneRM, date: row.date, set: top };
    if (!best || top.oneRM > best.oneRM) best = entry;
    const when = parseDateParts(row.date);
    if (cutoff && when && when >= cutoff && (!bestRecent || top.oneRM > bestRecent.oneRM)) {
      bestRecent = entry;
    }
  }
  const chosen = bestRecent || best;
  if (!chosen) return null;
  return { ...chosen, stale: Boolean(cutoff && !bestRecent) };
}

function computeMaxes() {
  state.maxes = Object.fromEntries(referencedExercises().map((ex) => [ex, maxFor(ex)]));
}

// What the log actually says the last four weeks cost, for the plan to be
// read against. Uses the Volume endpoint's per-day set counts rather than
// re-walking every set.
function computeActualLoad() {
  try {
    if (!state.log) throw new Error("no log");
    // Priced over the whole log, which v2 needs; only the window is summed.
    // v2 is only priced while it's switched on, and stays null otherwise.
    const { rows, v2 } = priceVolumeRows(state.log, { v2: fatigueV2Shown() });
    state.fatigueV2 = v2;
    const cutoff = daysAgoDate(ACTUAL_WINDOW_DAYS);
    let wfu = 0;
    let wfuV2 = 0;
    const days = new Set();
    for (const row of rows) {
      const when = parseDateParts(row.date);
      if (!when || when < cutoff) continue;
      wfu += row.wfu;
      wfuV2 += row.wfuV2;
      if (row.wfu > 0) days.add(row.date);
    }
    const weeks = ACTUAL_WINDOW_DAYS / 7;
    state.actualWfuPerWeek = wfu / weeks;
    state.actualWfuV2PerWeek = v2 ? wfuV2 / weeks : null;
    state.actualDaysPerWeek = days.size / weeks;
  } catch {
    state.actualWfuPerWeek = null;
    state.actualWfuV2PerWeek = null;
    state.actualDaysPerWeek = null;
    state.fatigueV2 = null;
  }
}

// ---------- rendering ----------

function setStatus(text, kind) {
  const el = $("#plan-status");
  el.textContent = text || "";
  el.className = kind ? `status ${kind}` : "status";
}

function renderDirtyFlag() {
  $("#plan-dirty").textContent = state.customized ? "customized" : "";
}

function renderChips() {
  for (const btn of document.querySelectorAll(".week-btn")) {
    btn.classList.toggle("chip-active", btn.dataset.week === state.weekType);
  }
  for (const btn of document.querySelectorAll(".basis-btn")) {
    btn.classList.toggle("chip-active", btn.dataset.basis === state.basis);
  }
  $("#edit-toggle").classList.toggle("chip-active", state.editing);
  $("#edit-toggle").textContent = state.editing ? "Done customizing" : "Customize";
}

function renderStats() {
  const totals = weekTotals();
  const actual = state.actualWfuPerWeek;
  const tiles = [
    { value: String(totals.liftDays), label: "days" },
    { value: String(totals.sets), label: "sets" },
    { value: String(Math.round(totals.reps)), label: "reps", detail: "working reps — not technique drills or core" },
    {
      value: round1(totals.wfu).toString(),
      label: "WFU",
      detail: state.fatigueV2 ? `v2: ${round1(totals.wfuV2)} · ${WFU_EXPLAINER_SHORT}` : WFU_EXPLAINER_SHORT,
    },
    {
      value: actual === null ? "—" : round1(actual).toString(),
      label: "recent avg",
      detail:
        actual === null
          ? ""
          : `weighted fatigue units/week, last ${ACTUAL_WINDOW_DAYS} days` +
            (state.actualWfuV2PerWeek === null ? "" : ` · v2: ${round1(state.actualWfuV2PerWeek)}`),
    },
    {
      value: String(totals.cardio),
      label: "runs",
      detail: totals.cardioOptional ? `+${totals.cardioOptional} optional` : "",
    },
  ];
  $("#week-stats").innerHTML = tiles
    .map(
      (t) => `<div class="stat" title="${escapeHtml(t.detail || "")}">
        <span class="stat-value">${escapeHtml(t.value)}</span>
        <span class="stat-label">${escapeHtml(t.label)}</span>
        <span class="stat-detail">${escapeHtml(t.detail || "")}</span>
      </div>`
    )
    .join("");
}

function loadBadge(load) {
  if (!load) return "";
  return `<span class="load-badge load-${escapeHtml(load)}">${escapeHtml(LOAD_LABELS[load] || load)}</span>`;
}

function levelBadge(level) {
  return `<span class="level-badge level-${escapeHtml(level)}">${escapeHtml(level)}</span>`;
}

function maxNote(slot) {
  const key = slot.ref || slot.ex;
  const max = state.maxes[key];
  if (!scaledPct(slot)) return "";
  if (!max) return `no logged 1RM for ${escapeHtml(key)}`;
  const bodyweight = isBodyweight(key);
  const shown = bodyweight ? `+${roundKg(max.oneRM - BODYWEIGHT_KG)} kg` : formatKg(max.oneRM);
  const basis = `${escapeHtml(key)} ≈ ${escapeHtml(shown)} est. 1RM (${escapeHtml(formatShortDate(max.date))})`;
  return max.stale ? `${basis}, older than ${RECENT_WINDOW_DAYS} days` : basis;
}

function slotRowRead(slot) {
  const load = prescribedLoad(slot);
  const weight = formatLoad(load);
  const detail = [maxNote(slot), slot.note || ""]
    .filter(Boolean)
    .join(" · ");
  return `<tr>
    <td class="plan-col-name">
      <a class="exercise-link" href="/lapse.html?exercise=${encodeURIComponent(slot.ex)}">${
        // A priority drill is one picked to fix a weakness: bold, so it's
        // the first thing read in the technique block.
        slot.priority ? "<strong>" : ""
      }${escapeHtml(
        menuOf(slot) === "core" ? nameOf(slot.ex) || slot.ex : labelOf(slot.ex)
      )}${slot.priority ? "</strong>" : ""}</a>
      ${slot.level ? levelBadge(slot.level) : loadBadge(slot.load)}
      <div class="plan-slot-note">${escapeHtml(detail)}</div>
    </td>
    <td class="plan-col-num">${
      // A drill or core menu shares one set range; a pick-one menu's options
      // each keep their own.
      menuOf(slot) && !MENUS[menuOf(slot)].ownSets ? MENUS[menuOf(slot)].sets : scaledSets(slot)
    } × ${escapeHtml(String(slot.reps))}</td>
    <td class="plan-col-num">${escapeHtml(formatPctBand(slot))}</td>
    <td class="plan-col-num plan-weight">${
      weight ? escapeHtml(weight) : scaledPct(slot) ? "—" : ""
    }</td>
  </tr>`;
}

function slotRowEdit(slot, dayIndex, slotIndex) {
  const at = `data-day="${dayIndex}" data-slot="${slotIndex}"`;
  return `<tr class="plan-edit-row">
    <td>
      <input type="text" class="plan-ex" list="weekly-exercise-options" ${at} data-field="ex"
             value="${escapeHtml(slot.ex)}" aria-label="Exercise" />
      <select class="plan-load" ${at} data-field="load" aria-label="Load level">
        ${LOAD_ORDER.map(
          (l) => `<option value="${l}"${l === slot.load ? " selected" : ""}>${LOAD_LABELS[l]}</option>`
        ).join("")}
      </select>
      <input type="text" class="plan-group" ${at} data-field="group"
             value="${escapeHtml(slot.group || "")}" placeholder="group" aria-label="Group" />
      <input type="text" class="plan-note" ${at} data-field="note"
             value="${escapeHtml(slot.note || "")}" placeholder="note" aria-label="Note" />
    </td>
    <td class="plan-col-num">
      <input type="number" class="plan-num" min="1" max="20" ${at} data-field="sets"
             value="${slot.sets}" aria-label="Sets" />
      <span class="muted">×</span>
      <input type="text" inputmode="numeric" class="plan-num" ${at} data-field="reps"
             value="${escapeHtml(String(slot.reps))}" aria-label="Reps" />
    </td>
    <td class="plan-col-num">
      <input type="number" class="plan-num" min="0" max="150" step="1" ${at} data-field="pctLo"
             value="${Math.round((slot.pctLo || 0) * 100)}" aria-label="Lower intensity percent" />
      <span class="muted">–</span>
      <input type="number" class="plan-num" min="0" max="150" step="1" ${at} data-field="pctHi"
             value="${Math.round((slot.pctHi || 0) * 100)}" aria-label="Upper intensity percent" />
      <input type="text" class="plan-ref" list="weekly-exercise-options" ${at} data-field="ref"
             value="${escapeHtml(slot.ref || "")}" placeholder="% of" aria-label="Percent of which lift" />
    </td>
    <td class="plan-col-num">
      <button type="button" class="chip plan-remove" ${at}>Remove</button>
    </td>
  </tr>`;
}

function cardioBlock(day, dayIndex) {
  if (!day.cardio && !state.editing) return "";
  if (!day.cardio) {
    return `<div class="plan-cardio">
      <button type="button" class="chip plan-add-cardio" data-day="${dayIndex}">Add a run / hike</button>
    </div>`;
  }
  const c = day.cardio;
  if (state.editing) {
    const at = `data-day="${dayIndex}"`;
    return `<div class="plan-cardio">
      <input type="text" class="plan-cardio-field" ${at} data-cardio="activity" value="${escapeHtml(c.activity || "")}" placeholder="Run / Hike" aria-label="Activity" />
      <input type="text" class="plan-cardio-field" ${at} data-cardio="detail" value="${escapeHtml(c.detail || "")}" placeholder="30-40 min easy" aria-label="Detail" />
      <input type="text" class="plan-cardio-field plan-cardio-note" ${at} data-cardio="note" value="${escapeHtml(c.note || "")}" placeholder="note" aria-label="Cardio note" />
      <label class="plan-optional"><input type="checkbox" ${at} data-cardio="optional"${c.optional ? " checked" : ""} /> optional</label>
      <button type="button" class="chip plan-remove-cardio" ${at}>Remove</button>
    </div>`;
  }
  const bits = [escapeHtml(c.detail || "")];
  if (c.optional) bits.push("optional");
  return `<div class="plan-cardio">
    <span class="plan-cardio-activity">${escapeHtml(c.activity || "Cardio")}</span>
    ${loadBadge(c.load)}
    <span class="muted">${bits.filter(Boolean).join(" · ")}</span>
    ${c.note ? `<div class="plan-slot-note">${escapeHtml(c.note)}</div>` : ""}
  </div>`;
}

// The day's headline: which movements it trains and how hard. Read before the
// exercise table, and often instead of it — on the way to the gym the useful
// question is "what is today", not "what is set three".
function focusStrip(day) {
  const focuses = dayFocuses(day);
  if (!focuses.length) return "";
  return `<div class="plan-focus-strip">${focuses
    .map((f) => {
      const detail = f.cardio
        ? escapeHtml(f.exercises.join(", ")) + (f.optional ? " · optional" : "")
        : `${f.sets} ${f.sets === 1 ? "set" : "sets"} · ${escapeHtml(f.exercises.join(", "))}`;
      return `<span class="plan-focus load-${escapeHtml(f.load)}${f.cardio ? " plan-focus-cardio" : ""}"
                    title="${escapeHtml(f.focus)} — ${escapeHtml(LOAD_LABELS[f.load] || f.load)} — ${detail}">
        <span class="plan-focus-name">${escapeHtml(f.focus)}</span>
        <span class="plan-focus-load">${escapeHtml(LOAD_LABELS[f.load] || f.load)}</span>
      </span>`;
    })
    .join("")}</div>`;
}

const PLAN_TABLE_HEAD = (weightLabel) =>
  `<thead><tr><th>Exercise</th><th class="plan-col-num">Sets</th><th class="plan-col-num">Intensity</th><th class="plan-col-num">${weightLabel}</th></tr></thead>`;

function editTable(day, dayIndex) {
  const rows = (day.slots || []).map((slot, i) => slotRowEdit(slot, dayIndex, i)).join("");
  return rows ? `<table class="plan-table">${PLAN_TABLE_HEAD("")}<tbody>${rows}</tbody></table>` : "";
}

// Each menu on the day — technique drills, core work — folds into one
// disclosure, placed where its first option sits in the session: these are
// the parts of a day read once and then picked from, and closed they still
// name every option.
function readTables(day, dayIndex) {
  const slots = day.slots || [];
  const parts = [];
  const placed = new Set();
  let pending = [];
  let headed = false;
  const flush = () => {
    if (!pending.length) return;
    parts.push(
      `<table class="plan-table">${headed ? "" : PLAN_TABLE_HEAD("Weight")}<tbody>${pending.join("")}</tbody></table>`
    );
    headed = true;
    pending = [];
  };
  for (const slot of slots) {
    const menu = menuOf(slot);
    if (!menu) {
      pending.push(slotRowRead(slot));
      continue;
    }
    if (placed.has(menu)) continue;
    placed.add(menu);
    flush();
    const options = slots.filter((s) => menuOf(s) === menu);
    const m = MENUS[menu];
    const key = `${dayIndex}:${menu}`;
    const open = state.openMenus.has(key) ? " open" : "";
    parts.push(`<details class="plan-menu plan-menu-${menu}" data-menu="${key}"${open}>
      <summary><span class="plan-menu-label">${escapeHtml(m.label)}</span>
        <span class="plan-menu-pick" title="Pick ${m.pick}, ${m.sets} sets each">pick ${m.pick} × ${m.sets} sets</span>
        <span class="plan-menu-list">${options
          // Drills read by their codes, as they're logged; core by name, since
          // most of it has no code worth knowing.
          .map((t) => {
            const label = escapeHtml(menu === "core" ? nameOf(t.ex) || t.ex : t.ex);
            return t.priority ? `<strong>${label}</strong>` : label;
          })
          .join(" · ")}</span>
        <span class="plan-menu-sets">~${menuBlockSets(menu)} sets</span></summary>
      ${m.note ? `<p class="plan-slot-note" style="margin:0.6rem 0.75rem 0.4rem">${escapeHtml(m.note)}</p>` : ""}
      <table class="plan-table"><tbody>${options.map(slotRowRead).join("")}</tbody></table>
    </details>`);
  }
  flush();
  return parts.join("");
}

function renderDay(day, dayIndex) {
  const totals = dayTotals(day);
  const isRest = Boolean(day.rest) || (day.slots || []).length === 0;
  const meta = isRest
    ? day.note ? "no lifting · stretch" : "no lifting"
    : `${totals.sets} sets · ${round1(totals.wfu)} fatigue units` +
      (state.fatigueV2 ? ` · v2 ${round1(totals.wfuV2)}` : "");

  const table = state.editing ? editTable(day, dayIndex) : readTables(day, dayIndex);

  const editControls = state.editing
    ? `<div class="plan-day-actions">
        <button type="button" class="chip plan-add-slot" data-day="${dayIndex}">Add an exercise</button>
        <button type="button" class="chip plan-toggle-rest" data-day="${dayIndex}">${
          day.rest ? "Make a training day" : "Make a rest day"
        }</button>
        <button type="button" class="chip plan-remove-day" data-day="${dayIndex}">Remove day</button>
      </div>`
    : "";

  // Closed by default so the whole week fits a phone screen as seven
  // headlines: name, what the session is, what it costs and what it trains.
  // Customize opens every day — the editor is no use folded away.
  const open = state.editing || state.openDays.has(dayIndex) ? " open" : "";
  return `<details class="card plan-day${isRest ? " plan-day-rest" : ""}" data-day="${dayIndex}"${open}>
    <summary>
      <div class="plan-day-head">
        <h2 class="plan-day-name">${escapeHtml(day.name)}</h2>
        <span class="plan-day-title">${escapeHtml(day.title || "")}</span>
        <span class="plan-day-meta">${escapeHtml(meta)}</span>
        <span class="plan-day-chevron" aria-hidden="true">\u203A</span>
      </div>
      ${focusStrip(day)}
    </summary>
    ${day.note && !state.editing ? `<p class="plan-slot-note" style="margin:0.6rem 0.75rem 0.4rem">${escapeHtml(day.note)}</p>` : ""}
    ${table}
    ${cardioBlock(day, dayIndex)}
    ${editControls}
  </details>`;
}

// "toggle" doesn't bubble, so it's caught on the way down.
document.addEventListener(
  "toggle",
  (evt) => {
    const el = evt.target;
    if (!el.classList) return;
    let set = null;
    let key = null;
    if (el.classList.contains("plan-menu")) {
      set = state.openMenus;
      key = el.dataset.menu;
    } else if (el.classList.contains("plan-day") && el.dataset.day !== undefined && !state.editing) {
      set = state.openDays;
      key = Number(el.dataset.day);
    }
    if (!set) return;
    if (el.open) set.add(key);
    else set.delete(key);
  },
  true
);

function renderDays() {
  const html = state.plan.days.map((day, i) => renderDay(day, i)).join("");
  const addDay = state.editing
    ? `<section class="card"><button type="button" class="chip" id="plan-add-day">Add a day</button></section>`
    : "";
  $("#week-days").innerHTML = html + addDay;
}

// The week at a glance: one row per movement, one column per day, so where
// the heavy work sits — and how far apart two heavy exposures of the same
// pattern are — is a thing you see rather than a thing you count.
//
// Derived from the plan rather than written out, so a customised week is held
// to the same rule the default was built on: every goal movement gets a
// heavy, a medium and a light exposure, and a gap shows up as an empty cell.
function renderGrid() {
  const days = state.plan.days;
  const rows = new Map();

  const rowFor = (focus) => {
    if (!rows.has(focus)) rows.set(focus, { focus, cells: days.map(() => []), wfu: 0, sets: 0, reps: 0 });
    return rows.get(focus);
  };

  // Each abbreviation is coloured by its own slot's load rather than by the
  // day's headline for that focus: a day that squats heavy and pause-squats
  // light should show both, not average them into one mark.
  days.forEach((day, i) => {
    for (const slot of day.slots || []) {
      const focus = focusOf(slot);
      if (GRID_HIDDEN_FOCUSES.has(focus)) continue;
      const row = rowFor(GRID_ROW_BY_EXERCISE[slot.ex] || gridRowFor(focus));
      row.wfu += slotFatigue(slot, day);
      row.sets += countedSets(slot, day);
      row.reps += slotReps(slot);
      // A menu is marked once for the day, as what it serves — a yellow S or
      // CJ for technique, "Core" for core work — rather than option by
      // option: the grid says where the work lands, the day card what it is.
      const menu = menuOf(slot);
      const menuLabel = !menu
        ? null
        : menu === "technique"
        ? GRID_TECHNIQUE_LABELS[focus]
        : MENUS[menu].gridSuffix
        ? `${GRID_TECHNIQUE_LABELS[focus] || focus}${MENUS[menu].gridSuffix}`
        : MENUS[menu].gridLabel || MENUS[menu].label;
      if (menuLabel) {
        if (!row.cells[i].some((c) => c.menu && c.ex === menuLabel)) {
          row.cells[i].push({ ex: menuLabel, load: slot.load, focus, menu: true });
        }
        continue;
      }
      // One lift on one day is one workout, however many slots its sets are
      // split across (doubles, singles, back-offs): one mark, coloured by the
      // heaviest of them.
      const same = row.cells[i].find((c) => !c.menu && !c.cardio && c.ex === slot.ex);
      if (same) {
        if ((LOAD_RANK[slot.load] ?? 9) < (LOAD_RANK[same.load] ?? 9)) same.load = slot.load;
        continue;
      }
      row.cells[i].push({ ex: slot.ex, load: slot.load, focus });
    }
    if (day.stretch) {
      // Drawn like cardio: not lifting, so no load colour of its own.
      rowFor(gridRowFor(STRETCH_FOCUS)).cells[i].push({ ex: "Stretch", load: "light", cardio: true });
    }
    if (day.cardio) {
      rowFor(CARDIO_FOCUS).cells[i].push({
        ex: day.cardio.activity || "Cardio",
        load: day.cardio.load || "light",
        optional: Boolean(day.cardio.optional),
        cardio: true,
      });
    }
  });

  const ordered = [...rows.values()].sort((a, b) => {
    const ai = FOCUS_ORDER.indexOf(a.focus);
    const bi = FOCUS_ORDER.indexOf(b.focus);
    if (ai !== bi) return (ai < 0 ? FOCUS_ORDER.length : ai) - (bi < 0 ? FOCUS_ORDER.length : bi);
    if (a.focus === ACCESSORY_GROUP) return 1;
    if (b.focus === ACCESSORY_GROUP) return -1;
    if (a.focus === CARDIO_FOCUS) return 1;
    if (b.focus === CARDIO_FOCUS) return -1;
    return b.wfu - a.wfu;
  });

  const table = $("#hml-grid");
  table.querySelector("thead").innerHTML = `<tr>
    <th><span class="grid-wide">Movement</span></th>
    ${days
      .map((d) => {
        const resting = Boolean(d.rest) || !(d.slots || []).length;
        return `<th class="plan-grid-day${resting ? " plan-grid-day-rest" : ""}"${
          resting ? ' title="rest day"' : ""
        }><span class="grid-wide">${escapeHtml(d.name.slice(0, 3))}</span><span class="grid-narrow">${escapeHtml(
          d.name.slice(0, 1)
        )}</span></th>`;
      })
      .join("")}
    <th class="plan-grid-sets">Sets</th>
    <th class="plan-grid-sets" title="working reps — not technique drills or core">Reps</th>
  </tr>`;

  table.querySelector("tbody").innerHTML = ordered
    .map(
      (row) => `<tr>
        <td class="plan-grid-focus" title="${escapeHtml(row.focus)}"><span class="grid-wide">${escapeHtml(
          row.focus
        )}</span><span class="grid-narrow">${escapeHtml(GRID_SHORT_NAMES[row.focus] || row.focus)}</span></td>
        ${row.cells
          .map(
            (cell, i) =>
              `<td class="plan-grid-cell"${
                cell.length
                  ? ` data-detail="${escapeHtml(
                      `${days[i].name} · ${row.focus}: ` +
                        cell
                          .map((c) => `${c.ex} (${LOAD_LABELS[c.load || "light"] || c.load}${c.optional ? ", optional" : ""})`)
                          .join(", ")
                    )}"`
                  : ""
              }>${
                cell.length
                  ? cell
                      .map(
                        (c) =>
                          `<span class="plan-grid-mark load-${escapeHtml(c.load || "light")}${
                            c.cardio ? " plan-grid-mark-cardio" : ""
                          }${c.optional ? " plan-grid-mark-optional" : ""}" title="${escapeHtml(c.ex)}${c.optional ? " (optional)" : ""}">${escapeHtml(c.ex)}</span>`
                      )
                      .join("")
                  : ""
              }</td>`
          )
          .join("")}
        <td class="plan-grid-sets">${Math.round(row.sets) || "—"}</td>
        <td class="plan-grid-sets">${Math.round(row.reps) || "—"}</td>
      </tr>`
    )
    .join("");

  // Projected sets for the week type picked above: per movement in the Sets
  // column, per day along the bottom, the week's total in the corner. Reps
  // are working reps only (slotReps), so menus and timed holds show a dash. The WFU
  // row is each day's fatigue units, with the week's total in the corner.
  let tfoot = table.querySelector("tfoot");
  if (!tfoot) tfoot = table.appendChild(document.createElement("tfoot"));
  const dayTotalsList = days.map((d) => (d.rest ? null : dayTotals(d)));
  const daySets = dayTotalsList.map((t) => (t ? t.sets : 0));
  const weekWfu = weekTotals();
  // Footer rows: sets per day, then fatigue units per day (and v2's, when
  // it's on), each with its week total at the end.
  tfoot.innerHTML = `<tr>
    <td class="plan-grid-focus">Sets</td>
    ${daySets.map((n) => `<td class="plan-grid-cell plan-grid-sets">${n || ""}</td>`).join("")}
    <td class="plan-grid-sets plan-grid-total">${daySets.reduce((a, b) => a + b, 0)}</td>
    <td class="plan-grid-sets plan-grid-total" title="working reps this week">${Math.round(
      dayTotalsList.reduce((n, t) => n + (t ? t.reps : 0), 0)
    )}</td>
  </tr>
${wfuRow("WFU", "wfu", dayTotalsList, weekWfu)}${
    // v2 is only priced while the Fatigue toggle above is on.
    state.fatigueV2 ? wfuRow("WFU v2", "wfuV2", dayTotalsList, weekWfu) : ""
  }`;

  showGridDetail(null);
}

// A fatigue row in the grid's footer: each day's units to one decimal (the
// figure its day card shows) and the week's total at the end. `key` picks
// v1 (wfu) or v2 (wfuV2) out of dayTotals and weekTotals.
function wfuRow(label, key, dayTotalsList, week) {
  const cell = (n, cls) => `<td class="plan-grid-sets${cls}">${n ? round1(n) : ""}</td>`;
  return `
  <tr>
    <td class="plan-grid-focus">${escapeHtml(label)}</td>
    ${dayTotalsList.map((t) => cell(t && t[key], " plan-grid-cell")).join("")}
    ${cell(week[key], " plan-grid-total")}
    <td class="plan-grid-sets"></td>
  </tr>`;
}

// On a phone the marks are dots, so tapping a cell spells out what's in it
// on the line under the grid. Tapping the same cell again clears it.
let gridDetailCell = null;
function showGridDetail(cell) {
  gridDetailCell = cell;
  const el = $("#grid-detail");
  el.textContent = cell ? cell.dataset.detail : "";
  document.querySelectorAll("#hml-grid .plan-grid-cell.is-picked").forEach((c) => c.classList.remove("is-picked"));
  cell?.classList.add("is-picked");
}
$("#hml-grid").addEventListener("click", (e) => {
  const cell = e.target.closest(".plan-grid-cell[data-detail]");
  if (!cell) return;
  showGridDetail(cell === gridDetailCell ? null : cell);
});

function renderExerciseOptions() {
  let list = $("#weekly-exercise-options");
  if (!list) {
    list = document.createElement("datalist");
    list.id = "weekly-exercise-options";
    document.body.appendChild(list);
  }
  list.innerHTML = Object.keys(state.names)
    .sort()
    .map((a) => `<option value="${escapeHtml(a)}">${escapeHtml(labelOf(a))}</option>`)
    .join("");
}

function render() {
  renderChips();
  renderStats();
  renderDays();
  renderGrid();
  renderDirtyFlag();
}

// ---------- editing ----------

function slotAt(dayIndex, slotIndex) {
  return state.plan.days[dayIndex]?.slots?.[slotIndex];
}

async function applyFieldChange(target) {
  const dayIndex = Number(target.dataset.day);
  const field = target.dataset.field;

  if (target.dataset.cardio) {
    const day = state.plan.days[dayIndex];
    if (!day.cardio) return;
    const key = target.dataset.cardio;
    day.cardio[key] = key === "optional" ? target.checked : target.value.trim();
    savePlan();
    render();
    return;
  }

  const slot = slotAt(dayIndex, Number(target.dataset.slot));
  if (!slot || !field) return;

  if (field === "reps" && /^\s*\d+(\s*\+\s*\d+)+\s*$/.test(target.value)) {
    // A complex's reps, one count per lift: "1+2" is a clean then two squats.
    slot.reps = target.value.replace(/\s+/g, "");
  } else if (field === "sets" || field === "reps") {
    const n = Number(target.value);
    if (Number.isFinite(n) && n > 0) slot[field] = Math.round(n);
  } else if (field === "pctLo" || field === "pctHi") {
    const n = Number(target.value);
    slot[field] = Number.isFinite(n) ? n / 100 : 0;
    if (slot.pctLo > slot.pctHi) slot.pctLo = slot.pctHi;
  } else if (field === "ex" || field === "ref") {
    slot[field] = target.value.trim();
    if (field === "ref" && !slot.ref) delete slot.ref;
  } else {
    slot[field] = target.value.trim();
  }

  savePlan();
  // A new abbreviation needs its max read before it can show a weight.
  computeMaxes();
  render();
}

function wireEvents() {
  for (const btn of document.querySelectorAll(".week-btn")) {
    btn.addEventListener("click", () => {
      state.weekType = btn.dataset.week;
      savePrefs();
      render();
    });
  }

  for (const btn of document.querySelectorAll(".basis-btn")) {
    btn.addEventListener("click", async () => {
      state.basis = btn.dataset.basis;
      savePrefs();
      renderChips();
      computeMaxes();
      render();
    });
  }

  $("#edit-toggle").addEventListener("click", () => {
    state.editing = !state.editing;
    setStatus("");
    render();
  });

  $("#plan-reset").addEventListener("click", () => {
    if (!confirm("Throw away your edits and restore the default routine?")) return;
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Nothing stored to remove; the in-memory reset below is what matters.
    }
    state.plan = clone(DEFAULT_PLAN);
    state.customized = false;
    setStatus("Restored the default routine.", "ok");
    computeMaxes();
    render();
  });

  $("#plan-export").addEventListener("click", async () => {
    const text = JSON.stringify(state.plan, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      setStatus("Plan copied to the clipboard as JSON.", "ok");
    } catch {
      // Clipboard access is denied outside a secure context — prompt() at
      // least puts the text somewhere it can be selected by hand.
      window.prompt("Copy this plan:", text);
    }
  });

  $("#plan-import").addEventListener("click", () => {
    const text = window.prompt("Paste a plan as JSON:");
    if (!text) return;
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      setStatus("That isn't valid JSON.", "err");
      return;
    }
    if (!parsed || !Array.isArray(parsed.days)) {
      setStatus("A plan needs a `days` array.", "err");
      return;
    }
    parsed.version = DEFAULT_PLAN.version;
    state.plan = parsed;
    savePlan();
    setStatus("Plan replaced.", "ok");
    computeMaxes();
    render();
  });

  // Every editable control is rendered fresh on each pass, so the handlers
  // are delegated from the container rather than bound per element.
  const days = $("#week-days");

  days.addEventListener("change", (e) => {
    const target = e.target;
    if (target.dataset && (target.dataset.field || target.dataset.cardio)) applyFieldChange(target);
  });

  days.addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    const dayIndex = Number(btn.dataset.day);

    if (btn.classList.contains("plan-remove")) {
      state.plan.days[dayIndex].slots.splice(Number(btn.dataset.slot), 1);
      savePlan();
      render();
    } else if (btn.classList.contains("plan-add-slot")) {
      const day = state.plan.days[dayIndex];
      day.rest = false;
      (day.slots ||= []).push({ ex: "", group: "", load: "medium", sets: 3, reps: 5, pctLo: 0.7, pctHi: 0.8 });
      savePlan();
      render();
    } else if (btn.classList.contains("plan-toggle-rest")) {
      const day = state.plan.days[dayIndex];
      day.rest = !day.rest;
      // A rest day is a stretching day; a training day isn't.
      if (day.rest) {
        day.slots = [];
        day.stretch = true;
        day.note = REST_DAY_NOTE;
      } else {
        delete day.stretch;
        delete day.note;
      }
      savePlan();
      render();
    } else if (btn.classList.contains("plan-remove-day")) {
      state.plan.days.splice(dayIndex, 1);
      savePlan();
      render();
    } else if (btn.classList.contains("plan-add-cardio")) {
      state.plan.days[dayIndex].cardio = { activity: "Run", load: "light", detail: "30-40 min easy" };
      savePlan();
      render();
    } else if (btn.classList.contains("plan-remove-cardio")) {
      delete state.plan.days[dayIndex].cardio;
      savePlan();
      render();
    } else if (btn.id === "plan-add-day") {
      state.plan.days.push({ name: "New day", title: "", note: "", slots: [] });
      savePlan();
      render();
    }
  });
}

// ---------- daily checklist ----------
// The Stretches and Core cards are ticked off as the work gets done. The
// server holds the ticks for today (in the Log's time zone), so every device
// sees the same list; when the day ends it writes what was ticked into the
// Log and the list starts empty again. Each row says what goes in the log:
// data-check is the exercise, data-sets the planned dose, one value per set.
// On the static snapshot the API is read-only, so no boxes are drawn.

function updateChecklistCounts() {
  for (const card of document.querySelectorAll("[data-checklist]")) {
    const boxes = [...card.querySelectorAll(".plan-check")];
    const done = boxes.filter((b) => b.checked).length;
    const count = card.querySelector(".plan-check-count");
    if (count) count.textContent = done ? ` · ${done} done today` : "";
  }
}

function applyChecklist(checked) {
  const done = new Set(checked);
  for (const row of document.querySelectorAll("tr[data-check]")) {
    const box = row.querySelector(".plan-check");
    if (!box) continue;
    box.checked = done.has(row.dataset.check);
    row.classList.toggle("plan-row-done", box.checked);
  }
  updateChecklistCounts();
}

async function setupChecklist() {
  let data;
  try {
    const res = await fetch("/api/checklist");
    if (!res.ok) return;
    data = await res.json();
  } catch {
    return;
  }

  for (const row of document.querySelectorAll("tr[data-check]")) {
    const cell = row.querySelector(".plan-col-name");
    const name = cell.firstChild.textContent.trim();
    const box = document.createElement("input");
    box.type = "checkbox";
    box.className = "plan-check";
    box.setAttribute("aria-label", `${name} done today`);
    cell.prepend(box);
  }
  for (const card of document.querySelectorAll("[data-checklist]")) {
    const note = document.createElement("p");
    note.className = "plan-check-note muted";
    note.textContent =
      "Tick each one as you finish it. Ticks clear every day: after midnight, what was ticked goes into the Log at its planned dose.";
    card.querySelector(".plan-table").after(note);
  }
  applyChecklist(data.checked);

  document.addEventListener("change", async (e) => {
    const box = e.target.closest?.(".plan-check");
    if (!box) return;
    const row = box.closest("tr[data-check]");
    row.classList.toggle("plan-row-done", box.checked);
    updateChecklistCounts();
    try {
      const res = await fetch("/api/checklist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          abbreviation: row.dataset.check,
          fullName: row.dataset.name,
          sets: row.dataset.sets.split(","),
          done: box.checked,
        }),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || "save failed");
      applyChecklist(result.checked);
    } catch (err) {
      box.checked = !box.checked;
      row.classList.toggle("plan-row-done", box.checked);
      updateChecklistCounts();
      alert(`Couldn't save that tick: ${err.message}`);
    }
  });
}

// ---------- boot ----------

const WFU_EXPLAINER_SHORT = "same units as the Volume page";

async function init() {
  loadPrefs();
  loadPlan();
  wireEvents();
  mountFatigueV2Toggle($("#v2-toggle"), () => {
    computeActualLoad();
    render();
  });
  render();
  setupChecklist();

  // All three at once: the log is scored against the dictionary and the
  // rates, but needs neither to download.
  await Promise.all([loadFatigueRates(), loadDictionary(), loadLog()]);
  renderExerciseOptions();
  computeMaxes();
  computeActualLoad();
  render();
}

init();
