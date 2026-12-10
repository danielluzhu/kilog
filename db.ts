import { Database } from "bun:sqlite";

export const db = new Database(`${import.meta.dir}/data/workout.db`, { create: true });
db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");

// Where you are is kept out of workout.db on purpose: that file is published
// (backups/workout.db sits in a public repo, and the static site is built
// from the server's answers). private.db sits beside it, is never committed
// or exported, and is attached so queries can reach both.
db.exec(`ATTACH DATABASE '${import.meta.dir}/data/private.db' AS private`);
db.exec(`
  CREATE TABLE IF NOT EXISTS private.settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  -- Where a workout happened. Keyed by workouts.id, which AUTOINCREMENT
  -- never reuses, so a row left behind by a workout deleted some other way
  -- can't attach itself to a new one.
  CREATE TABLE IF NOT EXISTS private.workout_locations (
    workout_id INTEGER PRIMARY KEY,
    location TEXT NOT NULL
  );
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS workouts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    exercise TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workout_id INTEGER NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
    set_number INTEGER NOT NULL,
    value TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_sets_workout_id ON sets(workout_id);
  CREATE INDEX IF NOT EXISTS idx_workouts_date ON workouts(date);
  -- The dictionary's usage counts and sled check join every exercise to its
  -- workouts, and without this each one scanned the whole table (186ms -> 20ms).
  CREATE INDEX IF NOT EXISTS idx_workouts_exercise ON workouts(exercise, date);

  CREATE TABLE IF NOT EXISTS exercise_dictionary (
    abbreviation TEXT PRIMARY KEY,
    full_name TEXT NOT NULL DEFAULT '',
    sled_weight_kg REAL
  );

  CREATE TABLE IF NOT EXISTS cardio_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    activity TEXT NOT NULL,
    distance_value REAL NOT NULL,
    distance_unit TEXT NOT NULL,
    duration_seconds INTEGER NOT NULL,
    elevation_value REAL,
    elevation_unit TEXT,
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_cardio_date ON cardio_sessions(date);

  -- The Runs page's difficulty tables: one cell per distance band (x_lo, in
  -- miles) and pace band (runs: y_lo in seconds per mile) or elevation-gain
  -- band (hikes: y_lo in feet), keyed by each band's lower edge. A missing
  -- row is a cell not ranked yet. The bands themselves live in server.ts.
  CREATE TABLE IF NOT EXISTS difficulty_grid (
    activity TEXT NOT NULL,
    x_lo REAL NOT NULL,
    y_lo REAL NOT NULL,
    difficulty INTEGER NOT NULL,
    PRIMARY KEY (activity, x_lo, y_lo)
  );

  -- What one counted set costs in weighted fatigue units, per fatigue rate
  -- (the Dictionary's "Default WFU per set" panel). Only rates that have
  -- been changed have a row: a missing one means the built-in default in
  -- public/utils.js still stands, so the defaults have exactly one home and
  -- "reset this rate" is a delete rather than a second copy of the number.
  CREATE TABLE IF NOT EXISTS fatigue_rates (
    name TEXT PRIMARY KEY,
    multiplier REAL NOT NULL
  );
`);

// Columns added after the tables above were first created — CREATE TABLE IF
// NOT EXISTS won't add them to a database that already exists, so each needs
// an explicit guarded ALTER.
const dictColumns = db.query("PRAGMA table_info(exercise_dictionary)").all() as { name: string }[];
if (!dictColumns.some((c) => c.name === "sled_weight_kg")) {
  // NULL means "no per-exercise value set" — the client falls back to its
  // default sled weight rather than treating a missing value as 0kg.
  db.exec("ALTER TABLE exercise_dictionary ADD COLUMN sled_weight_kg REAL");
}
// Exercises are bucketed by movement pattern (Full/Push/Squat/Pulls/Hinge/
// Other), not by muscle. The column started life as `muscle_group`, so an
// existing database gets renamed rather than gaining a second column — the
// values are re-derived by scripts/assign-movement-patterns.ts.
if (
  dictColumns.some((c) => c.name === "muscle_group") &&
  !dictColumns.some((c) => c.name === "movement_pattern")
) {
  db.exec("ALTER TABLE exercise_dictionary RENAME COLUMN muscle_group TO movement_pattern");
} else if (!dictColumns.some((c) => c.name === "movement_pattern")) {
  // NULL means "not assigned by hand" — the client falls back to its
  // keyword-based guess (classifyMovementPattern in public/utils.js).
  db.exec("ALTER TABLE exercise_dictionary ADD COLUMN movement_pattern TEXT");
}
if (!dictColumns.some((c) => c.name === "fatigue_tier")) {
  // NULL means "not overridden" — the client falls back to autoFatigueTier().
  db.exec("ALTER TABLE exercise_dictionary ADD COLUMN fatigue_tier TEXT");
}
if (!dictColumns.some((c) => c.name === "fatigue_multiplier")) {
  // What one counted set of this exercise costs in weighted fatigue units.
  // NULL means "not overridden" — the client falls back to the rate its tier
  // implies (autoFatigueMultiplier in public/utils.js). 0 is a real value
  // (an exercise deliberately priced at nothing), which is why this can't be
  // stored as a 0-means-unset number.
  db.exec("ALTER TABLE exercise_dictionary ADD COLUMN fatigue_multiplier REAL");
}
const workoutColumns = db.query("PRAGMA table_info(workouts)").all() as { name: string }[];
if (!workoutColumns.some((c) => c.name === "fatigue_rating")) {
  // A cardio workout's fatigue in WFU, typed in by hand. NULL means "not
  // rated" — it's priced from its sets like anything else. 0 is a real
  // rating, the same as for the per-exercise rate.
  db.exec("ALTER TABLE workouts ADD COLUMN fatigue_rating REAL");
}
if (!workoutColumns.some((c) => c.name === "difficulty")) {
  // A run's difficulty, 1 (an easy warm-up jog) to 5 (a mile trial), set by
  // hand on the Runs page. NULL means "not set": the page suggests one from
  // the pace and length (runDifficulty in public/cardio.js).
  db.exec("ALTER TABLE workouts ADD COLUMN difficulty INTEGER");
}
// The Routine page's stretch and core checklist: what's been ticked today.
// A day's rows are written into the log as workouts once that day is over
// (flushDailyChecks in server.ts) and then deleted, so the list starts empty
// every morning. Each row carries what to log, so the server needn't know the
// list.
db.exec(`
  CREATE TABLE IF NOT EXISTS daily_checks (
    date TEXT NOT NULL,
    abbreviation TEXT NOT NULL,
    full_name TEXT NOT NULL DEFAULT '',
    sets TEXT NOT NULL,
    PRIMARY KEY (date, abbreviation)
  );
`);
const cardioColumns = db.query("PRAGMA table_info(cardio_sessions)").all() as { name: string }[];
if (!cardioColumns.some((c) => c.name === "difficulty")) {
  // Same as workouts.difficulty, for runs and hikes logged on the Runs page.
  db.exec("ALTER TABLE cardio_sessions ADD COLUMN difficulty INTEGER");
}
