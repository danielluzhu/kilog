import { timingSafeEqual } from "node:crypto";
import { db } from "./db.ts";
import { normalizeDate } from "./lib/dates.ts";
import { countSets } from "./lib/setCount.ts";
import { fatigueV2Prices, noteFatigueWrite } from "./lib/fatigueV2.ts";

const PORT = Number(process.env.PORT ?? 3000);

function json(data: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(data), {
    ...init,
    headers: { "Content-Type": "application/json", ...init.headers },
  });
}

function badRequest(message: string) {
  return json({ error: message }, { status: 400 });
}

// ---------- exercise abbreviations ----------

// An abbreviation is the same exercise however it gets capitalized: "Fsq"
// typed in a hurry is the same front squat as "FSQ", and letting the two
// coexist splits an exercise's history in half — two dictionary entries, two
// Lapse charts, two sets of PRs. So anything naming an exercise resolves to
// the casing already on file, and only a genuinely new abbreviation is stored
// as typed. The dictionary is the primary source (every logged exercise gets
// an entry), with `workouts` as a fallback for anything logged before that
// was true.
function canonicalExercise(exercise: string) {
  const typed = exercise.trim();
  if (!typed) return typed;

  const known = db
    .query(
      `SELECT name FROM (
         SELECT abbreviation AS name, 0 AS source FROM exercise_dictionary WHERE abbreviation = ? COLLATE NOCASE
         UNION ALL
         SELECT exercise AS name, 1 AS source FROM workouts WHERE exercise = ? COLLATE NOCASE
       ) ORDER BY source LIMIT 1`
    )
    .get(typed, typed) as { name: string } | null;

  return known?.name ?? typed;
}

// ---------- workouts ----------

// Groups workouts by day (newest day first); within a day, exercises stay in
// the order they were logged. Pagination is in units of days, not rows, so
// "load more" always reveals whole days at a time.
function listWorkoutsGrouped(url: URL) {
  const search = url.searchParams.get("search")?.trim();
  const dayLimit = Math.min(Number(url.searchParams.get("limit") ?? 14), 90);
  const dayOffset = Number(url.searchParams.get("offset") ?? 0);

  const where = search ? "WHERE exercise LIKE ? OR date LIKE ?" : "";
  const searchParams = search ? [`%${search}%`, `%${search}%`] : [];

  const totalDays = (
    db.query(`SELECT COUNT(DISTINCT date) as c FROM workouts ${where}`).get(...searchParams) as {
      c: number;
    }
  ).c;
  const totalWorkouts = (
    db.query(`SELECT COUNT(*) as c FROM workouts ${where}`).get(...searchParams) as { c: number }
  ).c;

  const dateRows = db
    .query(
      `SELECT DISTINCT date FROM workouts ${where} ORDER BY date DESC LIMIT ? OFFSET ?`
    )
    .all(...searchParams, dayLimit, dayOffset) as { date: string }[];

  if (dateRows.length === 0) return { days: [], totalDays, totalWorkouts };

  const dates = dateRows.map((r) => r.date);
  const datePlaceholders = dates.map(() => "?").join(",");
  const extraFilter = search ? "AND (exercise LIKE ? OR date LIKE ?)" : "";

  const workouts = db
    .query(
      `SELECT id, date, exercise, fatigue_rating FROM workouts
       WHERE date IN (${datePlaceholders}) ${extraFilter}
       ORDER BY date DESC, id ASC`
    )
    .all(...dates, ...searchParams) as {
    id: number;
    date: string;
    exercise: string;
    fatigue_rating: number | null;
  }[];

  const ids = workouts.map((w) => w.id);
  const setRows = ids.length
    ? (db
        .query(
          `SELECT workout_id, set_number, value FROM sets WHERE workout_id IN (${ids
            .map(() => "?")
            .join(",")}) ORDER BY set_number`
        )
        .all(...ids) as { workout_id: number; set_number: number; value: string }[])
    : [];

  const dictRows = db.query("SELECT abbreviation, full_name FROM exercise_dictionary").all() as {
    abbreviation: string;
    full_name: string;
  }[];
  const dict = new Map(dictRows.map((d) => [d.abbreviation, d.full_name]));

  const setsByWorkout = new Map<number, string[]>();
  for (const s of setRows) {
    if (!setsByWorkout.has(s.workout_id)) setsByWorkout.set(s.workout_id, []);
    setsByWorkout.get(s.workout_id)!.push(s.value);
  }

  // v2 is priced against the whole log, so the page is looked up in it rather
  // than priced on its own — and only when asked for, since it's off on the
  // Log by default. A failure costs the Log its v2 numbers, which it then
  // leaves out, not the page.
  let v2: Map<number, number> | null = null;
  if (url.searchParams.get("fatigueV2") === "1") {
    try {
      v2 = fatigueV2Prices(() => ({
        rows: listVolume(),
        dictionary: listDictionary(),
        rates: listFatigueRates(),
      })).byId;
    } catch (err) {
      console.error("fatigue v2 pricing failed:", err);
    }
  }

  // Where each workout happened, only for a caller that asks: the static
  // export doesn't, so the published site never carries them.
  const withLocations = url.searchParams.get("locations") === "1";
  const locations = new Map<number, string>();
  if (withLocations && ids.length) {
    const rows = db
      .query(`SELECT workout_id, location FROM private.workout_locations WHERE workout_id IN (${ids.map(() => "?").join(",")})`)
      .all(...ids) as { workout_id: number; location: string }[];
    for (const r of rows) locations.set(r.workout_id, r.location);
  }

  const workoutsByDate = new Map<string, any[]>();
  for (const w of workouts) {
    if (!workoutsByDate.has(w.date)) workoutsByDate.set(w.date, []);
    workoutsByDate.get(w.date)!.push({
      id: w.id,
      exercise: w.exercise,
      exerciseName: dict.get(w.exercise) || null,
      sets: setsByWorkout.get(w.id) ?? [],
      fatigueRating: w.fatigue_rating,
      ...(withLocations ? { location: locations.get(w.id) ?? null } : {}),
      ...(v2 ? { fatigueV2: v2.get(w.id) ?? 0 } : {}),
    });
  }

  const days = dates
    .filter((date) => workoutsByDate.has(date))
    .map((date) => {
      const dayWorkouts = workoutsByDate.get(date)!;
      if (!v2) return { date, workouts: dayWorkouts };
      const fatigueV2 = dayWorkouts.reduce((sum, w) => sum + w.fatigueV2, 0);
      return { date, workouts: dayWorkouts, fatigueV2 };
    });

  return { days, totalDays, totalWorkouts };
}

// One exercise on one day is one workout. Logging the same exercise again
// later that day appends to the existing row rather than creating a second
// one — two rows for the same session would split the day's sets, and every
// per-workout calculation (top set, estimated 1RM, the Lapse chart's
// one-point-per-session) would only ever see one half of the work.
// Returns the workout id, the canonical exercise, and the sets it now holds,
// in order.
function appendSetsToWorkout(date: string, typedExercise: string, sets: string[]) {
  const exercise = canonicalExercise(typedExercise);
  const existing = db
    .query("SELECT id FROM workouts WHERE date = ? AND exercise = ? ORDER BY id LIMIT 1")
    .get(date, exercise) as { id: number } | null;

  const workoutId =
    existing?.id ??
    (db.prepare("INSERT INTO workouts (date, exercise) VALUES (?, ?)").run(date, exercise)
      .lastInsertRowid as number);

  const startAt = existing
    ? ((db.query("SELECT COALESCE(MAX(set_number), 0) n FROM sets WHERE workout_id = ?").get(workoutId) as {
        n: number;
      }).n)
    : 0;

  const insertSet = db.prepare("INSERT INTO sets (workout_id, set_number, value) VALUES (?, ?, ?)");
  sets.forEach((value, i) => insertSet.run(workoutId, startAt + i + 1, value));

  db.prepare("INSERT OR IGNORE INTO exercise_dictionary (abbreviation, full_name) VALUES (?, '')").run(
    exercise
  );

  const allSets = (
    db.query("SELECT value FROM sets WHERE workout_id = ? ORDER BY set_number").all(workoutId) as {
      value: string;
    }[]
  ).map((r) => r.value);

  return { id: workoutId, exercise, sets: allSets };
}

function createWorkout(body: any) {
  const date = normalizeDate(String(body?.date ?? "").trim());
  const exercise = String(body?.exercise ?? "").trim();
  const sets: string[] = Array.isArray(body?.sets)
    ? body.sets.map((s: unknown) => String(s ?? "").trim()).filter((s: string) => s !== "")
    : [];

  if (!date || !exercise) throw new Error("date and exercise are required");
  const fatigueRating = parseFatigueRating(body);
  const location = parseLocation(body);

  const {
    id,
    exercise: savedExercise,
    sets: allSets,
  } = db.transaction(() => {
    const saved = appendSetsToWorkout(date, exercise, sets);
    if (fatigueRating !== undefined) {
      db.prepare("UPDATE workouts SET fatigue_rating = ? WHERE id = ?").run(fatigueRating, saved.id);
    }
    if (location !== undefined) setWorkoutLocation(saved.id, location);
    return saved;
  })();

  return { id, date, exercise: savedExercise, sets: allSets };
}

// Where a workout happened, kept in private.db (see db.ts). Absent leaves it
// alone; "" or null clears it.
function parseLocation(body: any): string | null | undefined {
  if (!body || !Object.prototype.hasOwnProperty.call(body, "location")) return undefined;
  const v = String(body.location ?? "").trim();
  if (v.length > 80) throw new Error("location must be at most 80 characters");
  return v || null;
}

function setWorkoutLocation(id: number, location: string | null) {
  if (location === null) db.prepare("DELETE FROM private.workout_locations WHERE workout_id = ?").run(id);
  else
    db.prepare(
      `INSERT INTO private.workout_locations (workout_id, location) VALUES (?, ?)
       ON CONFLICT(workout_id) DO UPDATE SET location = excluded.location`
    ).run(id, location);
}

// A cardio workout's fatigue, in WFU, typed in by hand. Same present-vs-absent
// contract as the dictionary's fields: absent leaves the stored rating alone,
// null or "" clears it, and 0 is a rating.
const MAX_FATIGUE_RATING = 50;

function parseFatigueRating(body: any): number | null | undefined {
  if (!body || !Object.prototype.hasOwnProperty.call(body, "fatigueRating")) return undefined;
  const raw = body.fatigueRating;
  if (raw === null || String(raw).trim() === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) throw new Error("fatigueRating must be a number of 0 or more");
  if (n > MAX_FATIGUE_RATING) throw new Error(`fatigueRating must be at most ${MAX_FATIGUE_RATING}`);
  return n;
}

function updateWorkout(id: number, body: any) {
  const date = normalizeDate(String(body?.date ?? "").trim());
  const typedExercise = String(body?.exercise ?? "").trim();
  const sets: string[] = Array.isArray(body?.sets)
    ? body.sets.map((s: unknown) => String(s ?? "").trim()).filter((s: string) => s !== "")
    : [];
  if (!date || !typedExercise) throw new Error("date and exercise are required");
  const fatigueRating = parseFatigueRating(body);
  const location = parseLocation(body);

  const exists = db.query("SELECT id FROM workouts WHERE id = ?").get(id);
  if (!exists) throw new Error("not found");

  // Retyping an abbreviation in a different case ("Fsq" over "FSQ") means the
  // same exercise, not a new one — and because the collision check below is
  // case-sensitive, resolving it here is also what makes such an edit fold
  // into the day's existing workout instead of sitting beside it.
  const exercise = canonicalExercise(typedExercise);

  return db.transaction(() => {
    db.prepare("UPDATE workouts SET date = ?, exercise = ? WHERE id = ?").run(date, exercise, id);
    if (fatigueRating !== undefined) {
      db.prepare("UPDATE workouts SET fatigue_rating = ? WHERE id = ?").run(fatigueRating, id);
    }
    if (location !== undefined) setWorkoutLocation(id, location);
    db.prepare("DELETE FROM sets WHERE workout_id = ?").run(id);
    const insertSet = db.prepare("INSERT INTO sets (workout_id, set_number, value) VALUES (?, ?, ?)");
    sets.forEach((value, i) => insertSet.run(id, i + 1, value));

    // Retargeting a row's date/exercise onto a day that already logs that
    // exercise would recreate the split this app just merged away, so the
    // two collapse into one workout (this row keeps the sets of both).
    const collisions = db
      .query("SELECT id FROM workouts WHERE date = ? AND exercise = ? AND id != ? ORDER BY id")
      .all(date, exercise, id) as { id: number }[];

    let finalSets = sets;
    if (collisions.length > 0) {
      // A rating on a row folded in survives the merge, unless this one has
      // its own.
      db.prepare(
        `UPDATE workouts SET fatigue_rating = (
           SELECT fatigue_rating FROM workouts
            WHERE id IN (${collisions.map((c) => c.id).join(",")}) AND fatigue_rating IS NOT NULL
            ORDER BY id LIMIT 1)
         WHERE id = ? AND fatigue_rating IS NULL`
      ).run(id);
      // Likewise a location.
      const folded = collisions.map((c) => c.id).join(",");
      db.prepare(
        `INSERT OR IGNORE INTO private.workout_locations (workout_id, location)
         SELECT ?, location FROM private.workout_locations
          WHERE workout_id IN (${folded}) ORDER BY workout_id LIMIT 1`
      ).run(id);
      db.prepare(`DELETE FROM private.workout_locations WHERE workout_id IN (${folded})`).run();
      for (const c of collisions) {
        const extra = (
          db.query("SELECT value FROM sets WHERE workout_id = ? ORDER BY set_number").all(c.id) as {
            value: string;
          }[]
        ).map((r) => r.value);
        finalSets = finalSets.concat(extra);
        db.prepare("DELETE FROM workouts WHERE id = ?").run(c.id);
      }
      db.prepare("DELETE FROM sets WHERE workout_id = ?").run(id);
      finalSets.forEach((value, i) => insertSet.run(id, i + 1, value));
    }

    return { id, date, exercise, sets: finalSets };
  })();
}

// Bulk-imports workout rows pasted/uploaded from a spreadsheet (date,
// exercise, set1, set2, ... per row) — same shape as migrate.ts's xlsx
// import, but driven by the request body instead of the static xlsx file.
// Rows missing a date or exercise are skipped rather than rejecting the
// whole batch, since a bad paste shouldn't lose the good rows alongside it.
function bulkCreateWorkouts(body: any) {
  const rows: any[] = Array.isArray(body?.rows) ? body.rows : [];

  let imported = 0;
  let skipped = 0;
  let mergedIntoExisting = 0;

  db.transaction(() => {
    for (const row of rows) {
      const date = normalizeDate(String(row?.date ?? "").trim());
      const exercise = String(row?.exercise ?? "").trim();
      const sets: string[] = Array.isArray(row?.sets)
        ? row.sets.map((s: unknown) => String(s ?? "").trim()).filter((s: string) => s !== "")
        : [];
      if (!date || !exercise) {
        skipped++;
        continue;
      }

      // Same rule as single-entry logging: a repeat of an exercise already
      // logged that day extends it instead of starting a second row. Also
      // makes re-pasting an overlapping range additive rather than duplicating.
      const alreadyLogged = db
        .query("SELECT 1 FROM workouts WHERE date = ? AND exercise = ? COLLATE NOCASE LIMIT 1")
        .get(date, exercise);
      if (alreadyLogged) mergedIntoExisting++;

      appendSetsToWorkout(date, exercise, sets);
      imported++;
    }
  })();

  return { imported, skipped, mergedIntoExisting };
}

function deleteWorkout(id: number) {
  const result = db.prepare("DELETE FROM workouts WHERE id = ?").run(id);
  if (result.changes === 0) throw new Error("not found");
  db.prepare("DELETE FROM private.workout_locations WHERE workout_id = ?").run(id);
}

// One lean row per logged workout for the Volume chart: enough to bucket by
// date and classify by exercise, without shipping every set value. The
// fatigue-tier classification itself stays client-side (public/utils.js), so
// there's only ever one copy of those rules.
function listVolume() {
  // Set values are concatenated on a separator no set value contains, since
  // a single value can hold commas. They ship with the count: fatigue v2
  // prices each set by its weight, which a count can't carry. Workouts with
  // no counted set ship too -- a session of misses costs something under v2
  // -- and the charts drop them themselves.
  const rows = db
    .query(
      `SELECT w.id, w.date, w.exercise, d.full_name AS exerciseName,
              d.movement_pattern AS movementPattern, d.fatigue_tier AS fatigueTier,
              d.fatigue_multiplier AS fatigueMultiplier, w.fatigue_rating AS fatigueRating,
              -- In set order: a bare rep count takes the weight of the set
              -- before it, so v2 reads the sets in the order they were done.
              (SELECT GROUP_CONCAT(value, char(31))
                 FROM (SELECT value FROM sets WHERE workout_id = w.id ORDER BY set_number)) AS setValues
       FROM workouts w
       LEFT JOIN exercise_dictionary d ON d.abbreviation = w.exercise
       ORDER BY w.date, w.id`
    )
    .all() as ({ setValues: string | null } & Record<string, unknown>)[];

  return rows.map(({ setValues, ...row }) => {
    const sets = setValues === null ? [] : setValues.split("\x1f");
    return { ...row, sets, setCount: countSets(sets) };
  });
}

// ---------- exercise dictionary ----------

function listDictionary() {
  return db
    .query(
      `SELECT
         d.abbreviation,
         d.full_name,
         d.sled_weight_kg,
         d.movement_pattern,
         d.fatigue_tier,
         d.fatigue_multiplier,
         COUNT(w.id) as usage_count,
         MAX(w.date) as last_used,
         -- A sled set is "S+..." or "S25+..." — the second form names the
         -- machine's own carriage weight inline, so GLOB matches the digits
         -- LIKE can't. LIKE is already case-insensitive here; GLOB isn't,
         -- hence the upper().
         EXISTS (
           SELECT 1 FROM workouts sw
           JOIN sets ss ON ss.workout_id = sw.id
           WHERE sw.exercise = d.abbreviation
             AND (ss.value LIKE 'S+%' OR upper(ss.value) GLOB 'S[0-9]*+*')
         ) as uses_sled
       FROM exercise_dictionary d
       LEFT JOIN workouts w ON w.exercise = d.abbreviation
       GROUP BY d.abbreviation
       ORDER BY usage_count DESC, last_used DESC, d.abbreviation COLLATE NOCASE`
    )
    .all();
}

// Parses a sled weight off a request body. Returns `undefined` when the
// caller didn't mention the field at all (leave it alone), or `null` for an
// explicit clear (fall back to the client's default sled weight).
function parseSledWeight(body: any): number | null | undefined {
  if (!(body && Object.prototype.hasOwnProperty.call(body, "sledWeightKg"))) return undefined;
  const raw = body.sledWeightKg;
  if (raw === null || String(raw).trim() === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) throw new Error("sledWeightKg must be a non-negative number");
  return n;
}

// Same present-vs-absent contract as parseSledWeight: `undefined` means the
// caller didn't mention it, `null` means clear it back to the auto guess.
const MOVEMENT_PATTERNS = ["full", "push", "squat", "pulls", "hinge", "leg", "core", "other"];

function parseMovementPattern(body: any): string | null | undefined {
  if (!(body && Object.prototype.hasOwnProperty.call(body, "movementPattern"))) return undefined;
  const raw = body.movementPattern;
  if (raw === null || String(raw).trim() === "") return null;
  const v = String(raw).trim().toLowerCase();
  if (!MOVEMENT_PATTERNS.includes(v))
    throw new Error(`movementPattern must be one of: ${MOVEMENT_PATTERNS.join(", ")}`);
  return v;
}

const FATIGUE_TIERS = ["complex", "compound", "isolation", "technique", "cardio", "stretch"];

function parseFatigueTier(body: any): string | null | undefined {
  if (!(body && Object.prototype.hasOwnProperty.call(body, "fatigueTier"))) return undefined;
  const raw = body.fatigueTier;
  if (raw === null || String(raw).trim() === "") return null;
  const v = String(raw).trim().toLowerCase();
  if (!FATIGUE_TIERS.includes(v)) throw new Error(`fatigueTier must be one of: ${FATIGUE_TIERS.join(", ")}`);
  return v;
}

// The WFU cost of one counted set, overriding whatever the tier would price
// it at. Same present-vs-absent contract as the fields above: `undefined`
// leaves it alone, `null` hands the exercise back to its tier's rate.
//
// The tier rates run 0 to 2, so the ceiling is deliberately low: 15 typed
// for 1.5 would otherwise quietly bill one set as a whole session.
const MAX_FATIGUE_MULTIPLIER = 10;

function parseFatigueMultiplier(body: any): number | null | undefined {
  if (!(body && Object.prototype.hasOwnProperty.call(body, "fatigueMultiplier"))) return undefined;
  const raw = body.fatigueMultiplier;
  if (raw === null || String(raw).trim() === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0)
    throw new Error("fatigueMultiplier must be a non-negative number");
  if (n > MAX_FATIGUE_MULTIPLIER)
    throw new Error(`fatigueMultiplier must be at most ${MAX_FATIGUE_MULTIPLIER}`);
  return n;
}

function upsertDictionaryEntry(body: any) {
  const typedAbbreviation = String(body?.abbreviation ?? "").trim();
  // Same present-vs-absent contract as every other field here: omitting
  // `fullName` leaves the existing name alone. Sending an empty string still
  // clears it, so the name editor can blank a name on purpose — but a caller
  // that only means to set a tag can't wipe one by accident.
  const hasFullName = !!body && Object.prototype.hasOwnProperty.call(body, "fullName");
  const fullName = hasFullName ? String(body.fullName ?? "").trim() : undefined;
  if (!typedAbbreviation) throw new Error("abbreviation is required");

  // Naming "Fsq" names the existing "FSQ" rather than starting a second entry
  // for the same exercise.
  const abbreviation = canonicalExercise(typedAbbreviation);

  const sledWeightKg = parseSledWeight(body);
  const movementPattern = parseMovementPattern(body);
  const fatigueTier = parseFatigueTier(body);
  const fatigueMultiplier = parseFatigueMultiplier(body);

  db.prepare(
    `INSERT INTO exercise_dictionary (abbreviation, full_name) VALUES (?, ?)
     ON CONFLICT(abbreviation) DO NOTHING`
  ).run(abbreviation, fullName ?? "");
  if (fullName !== undefined) {
    db.prepare("UPDATE exercise_dictionary SET full_name = ? WHERE abbreviation = ?").run(
      fullName,
      abbreviation
    );
  }

  // Only touched when the caller actually sent the field — the name-only
  // callers (Lapse title, day panel) must not clear a configured sled weight.
  if (sledWeightKg !== undefined) {
    db.prepare("UPDATE exercise_dictionary SET sled_weight_kg = ? WHERE abbreviation = ?").run(
      sledWeightKg,
      abbreviation
    );
  }
  if (movementPattern !== undefined) {
    db.prepare("UPDATE exercise_dictionary SET movement_pattern = ? WHERE abbreviation = ?").run(
      movementPattern,
      abbreviation
    );
  }
  if (fatigueTier !== undefined) {
    db.prepare("UPDATE exercise_dictionary SET fatigue_tier = ? WHERE abbreviation = ?").run(
      fatigueTier,
      abbreviation
    );
  }
  if (fatigueMultiplier !== undefined) {
    db.prepare("UPDATE exercise_dictionary SET fatigue_multiplier = ? WHERE abbreviation = ?").run(
      fatigueMultiplier,
      abbreviation
    );
  }

  return { abbreviation, fullName, sledWeightKg, movementPattern, fatigueTier, fatigueMultiplier };
}

// ---------- fatigue rates ----------
// The per-set WFU cost of each kind of work. The built-in numbers live in
// public/utils.js and are not duplicated here: this table only ever holds
// the ones that have been changed, so the response is a sparse patch the
// client lays over its own defaults.

const FATIGUE_RATE_NAMES = [
  "cleanAndJerk",
  "olympic",
  "compound",
  "isolation",
  "technique",
  "intervals",
  "uncounted",
  "stretch",
];

function listFatigueRates() {
  const rows = db.query("SELECT name, multiplier FROM fatigue_rates").all() as {
    name: string;
    multiplier: number;
  }[];
  return Object.fromEntries(rows.map((r) => [r.name, r.multiplier]));
}

// `multiplier` of null (or "") deletes the row, which puts the rate back to
// its built-in value — the same "clear the box to hand it back" contract the
// per-exercise rate uses.
function setFatigueRate(body: any) {
  const name = String(body?.name ?? "").trim();
  if (!FATIGUE_RATE_NAMES.includes(name))
    throw new Error(`name must be one of: ${FATIGUE_RATE_NAMES.join(", ")}`);

  const raw = body?.multiplier;
  if (raw === null || raw === undefined || String(raw).trim() === "") {
    db.prepare("DELETE FROM fatigue_rates WHERE name = ?").run(name);
    return { name, multiplier: null };
  }

  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) throw new Error("multiplier must be a non-negative number");
  if (n > MAX_FATIGUE_MULTIPLIER)
    throw new Error(`multiplier must be at most ${MAX_FATIGUE_MULTIPLIER}`);

  db.prepare(
    `INSERT INTO fatigue_rates (name, multiplier) VALUES (?, ?)
     ON CONFLICT(name) DO UPDATE SET multiplier = excluded.multiplier`
  ).run(name, n);
  return { name, multiplier: n };
}

function bulkUpsertDictionary(body: any) {
  const entries: { abbreviation: string; fullName: string }[] = Array.isArray(body?.entries)
    ? body.entries
    : [];
  let count = 0;
  const stmt = db.prepare(
    `INSERT INTO exercise_dictionary (abbreviation, full_name) VALUES (?, ?)
     ON CONFLICT(abbreviation) DO UPDATE SET full_name = excluded.full_name`
  );
  db.transaction(() => {
    for (const e of entries) {
      const typed = String(e?.abbreviation ?? "").trim();
      const fullName = String(e?.fullName ?? "").trim();
      if (!typed) continue;
      const abbreviation = canonicalExercise(typed);
      stmt.run(abbreviation, fullName);
      count++;
    }
  })();
  return { imported: count };
}

function deleteDictionaryEntry(abbreviation: string) {
  const result = db.prepare("DELETE FROM exercise_dictionary WHERE abbreviation = ?").run(
    abbreviation
  );
  if (result.changes === 0) throw new Error("not found");
}

// Folds every same-day pair of workouts for one exercise into a single row,
// the way logging already does — needed after reassigning workouts onto
// another abbreviation, since both sides may have logged the same day.
// Earliest row (by id, i.e. insertion order) keeps the merged sets.
// Returns how many rows were absorbed. Caller supplies the transaction.
function foldSameDayWorkouts(exercise: string) {
  const dupeDates = db
    .query(
      `SELECT date FROM workouts WHERE exercise = ? GROUP BY date HAVING COUNT(*) > 1`
    )
    .all(exercise) as { date: string }[];

  const selectSets = db.prepare("SELECT value FROM sets WHERE workout_id = ? ORDER BY set_number");
  const insertSet = db.prepare("INSERT INTO sets (workout_id, set_number, value) VALUES (?, ?, ?)");
  let absorbed = 0;

  for (const { date } of dupeDates) {
    const ids = (
      db.query("SELECT id FROM workouts WHERE date = ? AND exercise = ? ORDER BY id").all(date, exercise) as {
        id: number;
      }[]
    ).map((r) => r.id);

    const values = ids.flatMap((id) => (selectSets.all(id) as { value: string }[]).map((r) => r.value));

    // `sets` cascades on workout delete, so the redundant rows go first and
    // the keeper is then rewritten with the full, renumbered list.
    for (const id of ids.slice(1)) db.prepare("DELETE FROM workouts WHERE id = ?").run(id);
    db.prepare("DELETE FROM sets WHERE workout_id = ?").run(ids[0]);
    values.forEach((value, i) => insertSet.run(ids[0], i + 1, value));
    absorbed += ids.length - 1;
  }

  return absorbed;
}

// Folds one or more "duplicate" abbreviations into a single canonical one:
// every logged workout under the merged-away abbreviations is reassigned to
// `keep`, and their exercise_dictionary rows are removed. `keep`'s own row is
// preserved (optionally renaming it via `fullName` in the same transaction).
function mergeDictionaryEntries(body: any) {
  const keep = String(body?.keep ?? "").trim();
  if (!keep) throw new Error("keep is required");

  const merge: string[] = Array.isArray(body?.merge)
    ? [...new Set(body.merge.map((s: unknown) => String(s ?? "").trim()).filter(Boolean))]
    : [];
  const toMerge = merge.filter((m) => m !== keep);
  if (toMerge.length === 0) throw new Error("select at least one other abbreviation to merge");

  const keepExists = db.query("SELECT 1 FROM exercise_dictionary WHERE abbreviation = ?").get(keep);
  if (!keepExists) throw new Error(`"${keep}" is not a known abbreviation`);

  // A blank "full name" box on the merge panel means "keep what's there" —
  // treating it as an instruction to clear the name silently destroyed the
  // kept exercise's name whenever the field was left empty.
  const rawFullName = body?.fullName !== undefined ? String(body.fullName).trim() : "";
  const fullName = rawFullName === "" ? undefined : rawFullName;

  let workoutsReassigned = 0;
  let workoutsFolded = 0;
  db.transaction(() => {
    if (fullName !== undefined) {
      db.prepare("UPDATE exercise_dictionary SET full_name = ? WHERE abbreviation = ?").run(
        fullName,
        keep
      );
    }
    for (const m of toMerge) {
      const result = db.prepare("UPDATE workouts SET exercise = ? WHERE exercise = ?").run(keep, m);
      workoutsReassigned += result.changes;
      db.prepare("DELETE FROM exercise_dictionary WHERE abbreviation = ?").run(m);
    }
    // Both abbreviations may have been logged on the same day — one session,
    // so one row.
    workoutsFolded = foldSameDayWorkouts(keep);
  })();

  return { keep, merged: toMerge, workoutsReassigned, workoutsFolded };
}

// ---------- exercise history (Lapse tab) ----------

function exerciseHistory(typedAbbreviation: string) {
  // A Lapse link or bookmark written with different capitalization still
  // opens the exercise it names, rather than an empty chart.
  const abbreviation = canonicalExercise(typedAbbreviation);
  const workouts = db
    .query("SELECT id, date FROM workouts WHERE exercise = ? COLLATE NOCASE ORDER BY date ASC, id ASC")
    .all(abbreviation) as { id: number; date: string }[];

  const ids = workouts.map((w) => w.id);
  const setRows = ids.length
    ? (db
        .query(
          `SELECT workout_id, set_number, value FROM sets WHERE workout_id IN (${ids
            .map(() => "?")
            .join(",")}) ORDER BY set_number`
        )
        .all(...ids) as { workout_id: number; set_number: number; value: string }[])
    : [];

  const setsByWorkout = new Map<number, string[]>();
  for (const s of setRows) {
    if (!setsByWorkout.has(s.workout_id)) setsByWorkout.set(s.workout_id, []);
    setsByWorkout.get(s.workout_id)!.push(s.value);
  }

  const history = workouts.map((w) => ({
    id: w.id,
    date: w.date,
    sets: setsByWorkout.get(w.id) ?? [],
  }));

  const dictRow = db
    .query("SELECT full_name FROM exercise_dictionary WHERE abbreviation = ?")
    .get(abbreviation) as { full_name: string } | null;

  return {
    abbreviation,
    fullName: dictRow?.full_name || null,
    history,
    timesLogged: history.length,
    firstDate: history[0]?.date ?? null,
    lastDate: history[history.length - 1]?.date ?? null,
  };
}

// Every workout logged on one specific day, with each exercise's dictionary
// name attached — powers the "click a date" expanded day panel.
function workoutsOnDate(date: string) {
  const workouts = db
    .query("SELECT id, exercise FROM workouts WHERE date = ? ORDER BY id ASC")
    .all(date) as { id: number; exercise: string }[];

  const ids = workouts.map((w) => w.id);
  const setRows = ids.length
    ? (db
        .query(
          `SELECT workout_id, set_number, value FROM sets WHERE workout_id IN (${ids
            .map(() => "?")
            .join(",")}) ORDER BY set_number`
        )
        .all(...ids) as { workout_id: number; set_number: number; value: string }[])
    : [];

  const dictRows = db.query("SELECT abbreviation, full_name FROM exercise_dictionary").all() as {
    abbreviation: string;
    full_name: string;
  }[];
  const dict = new Map(dictRows.map((d) => [d.abbreviation, d.full_name]));

  const setsByWorkout = new Map<number, string[]>();
  for (const s of setRows) {
    if (!setsByWorkout.has(s.workout_id)) setsByWorkout.set(s.workout_id, []);
    setsByWorkout.get(s.workout_id)!.push(s.value);
  }

  return {
    date,
    workouts: workouts.map((w) => ({
      id: w.id,
      exercise: w.exercise,
      exerciseName: dict.get(w.exercise) || null,
      sets: setsByWorkout.get(w.id) ?? [],
    })),
  };
}

// ---------- cardio (runs & hikes) ----------

const CARDIO_ACTIVITIES = new Set(["run", "hike"]);
const DISTANCE_UNITS = new Set(["mi", "km"]);
const ELEVATION_UNITS = new Set(["ft", "m"]);

function listCardioGrouped(url: URL) {
  const search = url.searchParams.get("search")?.trim();
  const limit = Math.min(Number(url.searchParams.get("limit") ?? 20), 200);
  const offset = Number(url.searchParams.get("offset") ?? 0);

  // ?activity=run or hike narrows the list to one kind; anything else is all.
  const activity = url.searchParams.get("activity");
  const clauses: string[] = [];
  const searchParams: string[] = [];
  if (activity && CARDIO_ACTIVITIES.has(activity)) {
    clauses.push("activity = ?");
    searchParams.push(activity);
  }
  if (search) {
    clauses.push("(activity LIKE ? OR date LIKE ? OR notes LIKE ?)");
    searchParams.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";

  const total = (
    db.query(`SELECT COUNT(*) as c FROM cardio_sessions ${where}`).get(...searchParams) as {
      c: number;
    }
  ).c;

  const sessions = db
    .query(
      `SELECT id, date, activity, distance_value, distance_unit, duration_seconds,
              elevation_value, elevation_unit, notes
       FROM cardio_sessions ${where}
       ORDER BY date DESC, id DESC LIMIT ? OFFSET ?`
    )
    .all(...searchParams, limit, offset);

  return { sessions, total };
}

function readCardioBody(body: any) {
  const date = normalizeDate(String(body?.date ?? "").trim());
  const activity = String(body?.activity ?? "").trim().toLowerCase();
  const distanceValue = Number(body?.distanceValue);
  const distanceUnit = String(body?.distanceUnit ?? "").trim().toLowerCase();
  const durationSeconds = Number(body?.durationSeconds);
  const hasElevation = body?.elevationValue !== undefined && body?.elevationValue !== null && body?.elevationValue !== "";
  const elevationValue = hasElevation ? Number(body.elevationValue) : null;
  const elevationUnit = hasElevation ? String(body?.elevationUnit ?? "").trim().toLowerCase() : null;
  const notes = String(body?.notes ?? "").trim();

  if (!date) throw new Error("date is required");
  if (!CARDIO_ACTIVITIES.has(activity)) throw new Error("activity must be 'run' or 'hike'");
  if (!Number.isFinite(distanceValue) || distanceValue <= 0) throw new Error("distance is required");
  if (!DISTANCE_UNITS.has(distanceUnit)) throw new Error("distance unit must be 'mi' or 'km'");
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) throw new Error("duration is required");
  if (hasElevation) {
    if (!Number.isFinite(elevationValue) || (elevationValue as number) < 0) {
      throw new Error("elevation must be a non-negative number");
    }
    if (!elevationUnit || !ELEVATION_UNITS.has(elevationUnit)) {
      throw new Error("elevation unit must be 'ft' or 'm'");
    }
  }

  return { date, activity, distanceValue, distanceUnit, durationSeconds, elevationValue, elevationUnit, notes };
}

function createCardio(body: any) {
  const c = readCardioBody(body);
  const { lastInsertRowid } = db
    .prepare(
      `INSERT INTO cardio_sessions
         (date, activity, distance_value, distance_unit, duration_seconds, elevation_value, elevation_unit, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(c.date, c.activity, c.distanceValue, c.distanceUnit, c.durationSeconds, c.elevationValue, c.elevationUnit, c.notes);

  return { id: lastInsertRowid, ...c };
}

function updateCardio(id: number, body: any) {
  const c = readCardioBody(body);
  const exists = db.query("SELECT id FROM cardio_sessions WHERE id = ?").get(id);
  if (!exists) throw new Error("not found");

  db.prepare(
    `UPDATE cardio_sessions
     SET date = ?, activity = ?, distance_value = ?, distance_unit = ?, duration_seconds = ?,
         elevation_value = ?, elevation_unit = ?, notes = ?
     WHERE id = ?`
  ).run(c.date, c.activity, c.distanceValue, c.distanceUnit, c.durationSeconds, c.elevationValue, c.elevationUnit, c.notes, id);

  return { id, ...c };
}

function deleteCardio(id: number) {
  const result = db.prepare("DELETE FROM cardio_sessions WHERE id = ?").run(id);
  if (result.changes === 0) throw new Error("not found");
}

// ---------- all runs ----------
// Every run, wherever it was logged: the Log's run exercises (their sets are
// free text like "1 mile 7:30", read on the page) and the runs saved on the
// Runs page. Small enough to send whole; the page filters and sorts.

// A Log exercise is a run if it's the Run entry or its name says so.
const RUN_NAME = /\b(run|running|jog|jogging|mile|miles)\b/i;

function runExercises(): Map<string, string> {
  const rows = db.query("SELECT abbreviation, full_name FROM exercise_dictionary").all() as {
    abbreviation: string;
    full_name: string;
  }[];
  const runs = new Map<string, string>();
  for (const r of rows) {
    if (r.abbreviation === "R" || RUN_NAME.test(r.full_name)) runs.set(r.abbreviation, r.full_name);
  }
  return runs;
}

function listRuns() {
  const exercises = runExercises();
  const abbrevs = [...exercises.keys()];
  const logged = abbrevs.length
    ? (db
        .query(
          `SELECT id, date, exercise, difficulty FROM workouts
           WHERE exercise IN (${abbrevs.map(() => "?").join(", ")})`
        )
        .all(...abbrevs) as { id: number; date: string; exercise: string; difficulty: number | null }[])
    : [];
  const setsByWorkout = new Map<number, string[]>();
  if (logged.length) {
    const sets = db
      .query(
        `SELECT workout_id, value FROM sets
         WHERE workout_id IN (${logged.map(() => "?").join(", ")})
         ORDER BY workout_id, set_number`
      )
      .all(...logged.map((w) => w.id)) as { workout_id: number; value: string }[];
    for (const s of sets) {
      const list = setsByWorkout.get(s.workout_id) ?? [];
      list.push(s.value);
      setsByWorkout.set(s.workout_id, list);
    }
  }

  const sessions = db
    .query(
      `SELECT id, date, distance_value, distance_unit, duration_seconds, notes, difficulty
       FROM cardio_sessions WHERE activity = 'run'`
    )
    .all() as {
    id: number;
    date: string;
    distance_value: number;
    distance_unit: string;
    duration_seconds: number;
    notes: string;
    difficulty: number | null;
  }[];

  const runs = [
    ...logged.map((w) => ({
      source: "log",
      id: w.id,
      date: w.date,
      exercise: w.exercise,
      exerciseName: exercises.get(w.exercise) || null,
      sets: setsByWorkout.get(w.id) ?? [],
      difficulty: w.difficulty,
    })),
    ...sessions.map((c) => ({
      source: "cardio",
      id: c.id,
      date: c.date,
      distanceValue: c.distance_value,
      distanceUnit: c.distance_unit,
      durationSeconds: c.duration_seconds,
      notes: c.notes,
      difficulty: c.difficulty,
    })),
  ].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id));

  return { runs };
}

const RUN_SOURCES: Record<string, string> = { log: "workouts", cardio: "cardio_sessions" };
const MAX_DIFFICULTY = 5;

function setRunDifficulty(body: any) {
  const table = RUN_SOURCES[String(body?.source ?? "")];
  const id = Number(body?.id);
  if (!table) throw new Error("source must be 'log' or 'cardio'");
  if (!Number.isInteger(id)) throw new Error("id is required");
  const raw = body?.difficulty;
  const difficulty = raw === null || raw === undefined || raw === "" ? null : Number(raw);
  if (difficulty !== null && !(Number.isInteger(difficulty) && difficulty >= 1 && difficulty <= MAX_DIFFICULTY)) {
    throw new Error(`difficulty must be a whole number from 1 to ${MAX_DIFFICULTY}, or empty`);
  }
  const result = db.prepare(`UPDATE ${table} SET difficulty = ? WHERE id = ?`).run(difficulty, id);
  if (result.changes === 0) throw new Error("not found");
  return { source: body.source, id, difficulty };
}

// ---------- difficulty tables ----------
// A grid per activity on the Runs page: distance across, and speed (runs) or
// elevation gain (hikes) up the side. Each cell holds the difficulty for
// anything that lands in it, and a run with no difficulty of its own takes
// its cell's. Bands are keyed by their lower edge.
//   Runs: miles x pace. A pace band (lo, hi] — "slower than 7:30" puts a
//   7:30 run in the band above. Distance bands are [lo, hi).
//   Hikes: miles x feet of gain, both [lo, hi).
const DIFFICULTY_GRIDS = {
  run: { x: [0, 1.5, 3, 5, 7, 10], y: [0, 360, 390, 420, 450, 480, 540, 600] },
  hike: { x: [0, 2, 4, 6, 8, 12], y: [0, 500, 1000, 2000, 3000, 4500] },
} as const;

// First filled in from the rules the table started with: under 1.5 mi and slower than
// 7:30/mi is a 1; slower than 8:00/mi and under 5 mi is a 2.
const DIFFICULTY_GRID_SEED: [string, number, number, number][] = [
  ...[450, 480, 540, 600].map((y) => ["run", 0, y, 1] as [string, number, number, number]),
  ...[1.5, 3].flatMap((x) => [480, 540, 600].map((y) => ["run", x, y, 2] as [string, number, number, number])),
];
if (!db.query("SELECT 1 FROM difficulty_grid LIMIT 1").get()) {
  const insert = db.prepare("INSERT INTO difficulty_grid (activity, x_lo, y_lo, difficulty) VALUES (?, ?, ?, ?)");
  for (const row of DIFFICULTY_GRID_SEED) insert.run(...row);
}

function getDifficultyGrids() {
  const rows = db.query("SELECT activity, x_lo, y_lo, difficulty FROM difficulty_grid").all() as {
    activity: string;
    x_lo: number;
    y_lo: number;
    difficulty: number;
  }[];
  return Object.fromEntries(
    Object.entries(DIFFICULTY_GRIDS).map(([activity, bands]) => [
      activity,
      {
        x: bands.x,
        y: bands.y,
        cells: rows
          .filter((r) => r.activity === activity)
          .map((r) => ({ x: r.x_lo, y: r.y_lo, difficulty: r.difficulty })),
      },
    ])
  );
}

function setDifficultyCell(body: any) {
  const activity = String(body?.activity ?? "") as keyof typeof DIFFICULTY_GRIDS;
  const bands = DIFFICULTY_GRIDS[activity];
  if (!bands) throw new Error("activity must be 'run' or 'hike'");
  const x = Number(body?.x);
  const y = Number(body?.y);
  if (!(bands.x as readonly number[]).includes(x)) throw new Error("x must be a distance band's lower edge");
  if (!(bands.y as readonly number[]).includes(y)) throw new Error("y must be a band's lower edge");
  const raw = body?.difficulty;
  const difficulty = raw === null || raw === undefined || raw === "" ? null : Number(raw);
  if (difficulty !== null && !(Number.isInteger(difficulty) && difficulty >= 1 && difficulty <= MAX_DIFFICULTY)) {
    throw new Error(`difficulty must be a whole number from 1 to ${MAX_DIFFICULTY}, or empty`);
  }
  if (difficulty === null) {
    db.prepare("DELETE FROM difficulty_grid WHERE activity = ? AND x_lo = ? AND y_lo = ?").run(activity, x, y);
  } else {
    db.prepare(
      `INSERT INTO difficulty_grid (activity, x_lo, y_lo, difficulty) VALUES (?, ?, ?, ?)
       ON CONFLICT(activity, x_lo, y_lo) DO UPDATE SET difficulty = excluded.difficulty`
    ).run(activity, x, y, difficulty);
  }
  return { activity, x, y, difficulty };
}

// ---------- settings (private) ----------
// Your current location: a place name and its time zone, set on the Log and
// kept until you change it. The time zone is where "today" ends (see
// todayIso in public/utils.js); the name pre-fills where a workout happened.
// Stored in private.db, never in the published workout.db.

function getSetting(key: string) {
  const row = db.query("SELECT value FROM private.settings WHERE key = ?").get(key) as { value: string } | null;
  return row ? JSON.parse(row.value) : null;
}

function getSettings() {
  return { location: getSetting("location") };
}

function isTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function saveSettings(body: any) {
  if (body && Object.prototype.hasOwnProperty.call(body, "location")) {
    const loc = body.location;
    if (loc === null) {
      db.prepare("DELETE FROM private.settings WHERE key = 'location'").run();
    } else {
      const name = String(loc?.name ?? "").trim();
      const timeZone = String(loc?.timeZone ?? "").trim();
      if (!name) throw new Error("location needs a name");
      if (name.length > 80) throw new Error("location name must be at most 80 characters");
      if (!isTimeZone(timeZone)) throw new Error(`unknown time zone: ${timeZone}`);
      db.prepare(
        `INSERT INTO private.settings (key, value) VALUES ('location', ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`
      ).run(JSON.stringify({ name, timeZone }));
    }
  }
  return getSettings();
}

// ---------- daily checklist ----------
// The Routine page's stretches and core work, ticked off as they're done.
// Ticks belong to today in the Log's time zone (the location setting,
// Pacific without one), and once that day is over they're appended to the
// log as ordinary workouts and cleared, which is what resets the list.

const DEFAULT_TIME_ZONE = "America/Los_Angeles";

function logTodayIso() {
  const tz = getSetting("location")?.timeZone;
  const timeZone = tz && isTimeZone(tz) ? tz : DEFAULT_TIME_ZONE;
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(new Date())
      .map((part) => [part.type, part.value])
  );
  return `${p.year}-${p.month}-${p.day}`;
}

function getChecklist() {
  flushDailyChecks();
  const date = logTodayIso();
  const rows = db
    .query("SELECT abbreviation FROM daily_checks WHERE date = ?")
    .all(date) as { abbreviation: string }[];
  return { date, checked: rows.map((r) => r.abbreviation) };
}

function setChecklistItem(body: any) {
  const abbreviation = String(body?.abbreviation ?? "").trim();
  if (!abbreviation || abbreviation.length > 40) throw new Error("abbreviation is required");
  const date = logTodayIso();
  if (body?.done) {
    const fullName = String(body?.fullName ?? "").trim().slice(0, 80);
    const sets: string[] = Array.isArray(body?.sets)
      ? body.sets.map((s: unknown) => String(s ?? "").trim()).filter((s: string) => s !== "").slice(0, 10)
      : [];
    if (!sets.length) throw new Error("sets are required");
    db.prepare(
      `INSERT INTO daily_checks (date, abbreviation, full_name, sets) VALUES (?, ?, ?, ?)
       ON CONFLICT(date, abbreviation) DO UPDATE SET full_name = excluded.full_name, sets = excluded.sets`
    ).run(date, abbreviation, fullName, JSON.stringify(sets));
  } else {
    db.prepare("DELETE FROM daily_checks WHERE date = ? AND abbreviation = ?").run(date, abbreviation);
  }
  return getChecklist();
}

// Moves every finished day's ticks into the log. Safe to call often: it does
// nothing until a day has ended, and each day goes in exactly once because
// its rows are deleted in the same transaction.
function flushDailyChecks() {
  const today = logTodayIso();
  const rows = db
    .query("SELECT date, abbreviation, full_name, sets FROM daily_checks WHERE date < ? ORDER BY date, rowid")
    .all(today) as { date: string; abbreviation: string; full_name: string; sets: string }[];
  if (!rows.length) return;
  const location = getSetting("location")?.name ?? null;
  db.transaction(() => {
    for (const row of rows) {
      const saved = appendSetsToWorkout(row.date, row.abbreviation, JSON.parse(row.sets));
      if (row.full_name) {
        db.prepare(
          "UPDATE exercise_dictionary SET full_name = ? WHERE abbreviation = ? AND full_name = ''"
        ).run(row.full_name, saved.exercise);
      }
      if (location) {
        db.prepare("INSERT OR IGNORE INTO private.workout_locations (workout_id, location) VALUES (?, ?)").run(
          saved.id,
          location
        );
      }
    }
    db.prepare("DELETE FROM daily_checks WHERE date < ?").run(today);
  })();
  noteFatigueWrite();
  console.log(`Logged ${rows.length} checklist item(s) from before ${today}`);
}

// ---------- auth ----------

// The log is personal, so any publicly-reachable deployment sets KILOG_PASSWORD
// and everything behind it requires HTTP Basic auth. Left unset (the local
// default) the check is skipped entirely, so running on localhost is unchanged.
const PASSWORD = process.env.KILOG_PASSWORD ?? "";

function authorized(req: Request) {
  if (!PASSWORD) return true;

  const header = req.headers.get("authorization");
  if (!header?.startsWith("Basic ")) return false;

  let decoded: string;
  try {
    decoded = atob(header.slice("Basic ".length));
  } catch {
    return false;
  }

  // Any username is accepted; only the password half is checked.
  const supplied = decoded.slice(decoded.indexOf(":") + 1);
  const a = Buffer.from(supplied);
  const b = Buffer.from(PASSWORD);
  return a.length === b.length && timingSafeEqual(a, b);
}

// ---------- server ----------

// Text responses go out gzipped when the browser takes it. The full log the
// fatigue numbers are priced from is 858KB of JSON and 80KB compressed, and
// on a phone that download was most of the wait. Level 4 rather than the
// default 6: within a few KB of it, at two-thirds of the time.
const COMPRESSIBLE_TYPES = /^(application\/json|text\/|application\/javascript|image\/svg)/;
const MIN_COMPRESSED_BYTES = 1024;

async function compressed(req: Request, res: Response): Promise<Response> {
  const type = res.headers.get("Content-Type") ?? "";
  if (!COMPRESSIBLE_TYPES.test(type) || res.headers.has("Content-Encoding")) return res;
  if (!/\bgzip\b/.test(req.headers.get("Accept-Encoding") ?? "")) return res;
  const body = new Uint8Array(await res.arrayBuffer());
  const headers = new Headers(res.headers);
  headers.append("Vary", "Accept-Encoding");
  if (body.length < MIN_COMPRESSED_BYTES) return new Response(body, { status: res.status, headers });
  headers.set("Content-Encoding", "gzip");
  headers.delete("Content-Length");
  return new Response(Bun.gzipSync(body, { level: 4 }), { status: res.status, headers });
}

// Static files. Without any caching headers every page load downloaded all
// of its scripts, styles and icons again, ~85KB, which on a phone signal was
// most of the wait. Code (HTML, scripts, styles) is still checked on every
// load so an update shows up at once, but an unchanged file is answered with
// a bodiless 304. The icons and the font never change, so the browser keeps those for a
// week without asking.
const KEPT_A_WEEK = /\.(png|ico|woff2)$/;

function staticResponse(req: Request, filePath: string, file: ReturnType<typeof Bun.file>): Response {
  // Weak: the gzipped and plain bodies share it.
  const etag = `W/"${file.size.toString(36)}-${file.lastModified.toString(36)}"`;
  const headers = {
    ETag: etag,
    "Cache-Control": KEPT_A_WEEK.test(filePath) ? "public, max-age=604800" : "no-cache",
  };
  if (req.headers.get("If-None-Match") === etag) return new Response(null, { status: 304, headers });
  return new Response(file, { headers });
}

async function route(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const { pathname } = url;

  if (!authorized(req)) {
    return new Response("Unauthorized", {
      status: 401,
      headers: { "WWW-Authenticate": 'Basic realm="kilog", charset="UTF-8"' },
    });
  }

  try {
    if (pathname === "/api/workouts" && req.method === "GET") {
      return json(listWorkoutsGrouped(url));
    }
    if (pathname === "/api/volume" && req.method === "GET") {
      return json(listVolume());
    }
    if (pathname === "/api/workouts" && req.method === "POST") {
      return json(createWorkout(await req.json()), { status: 201 });
    }
    if (pathname === "/api/workouts/bulk" && req.method === "POST") {
      return json(bulkCreateWorkouts(await req.json()));
    }
    const workoutMatch = pathname.match(/^\/api\/workouts\/(\d+)$/);
    if (workoutMatch && req.method === "PUT") {
      return json(updateWorkout(Number(workoutMatch[1]), await req.json()));
    }
    if (workoutMatch && req.method === "DELETE") {
      deleteWorkout(Number(workoutMatch[1]));
      return json({ ok: true });
    }
    const dateMatch = pathname.match(/^\/api\/workouts\/on\/(\d{4}-\d{2}-\d{2})$/);
    if (dateMatch && req.method === "GET") {
      return json(workoutsOnDate(dateMatch[1]));
    }

    if (pathname === "/api/settings" && req.method === "GET") {
      return json(getSettings());
    }
    if (pathname === "/api/settings" && req.method === "POST") {
      return json(saveSettings(await req.json()));
    }
    if (pathname === "/api/cardio" && req.method === "GET") {
      return json(listCardioGrouped(url));
    }
    if (pathname === "/api/cardio" && req.method === "POST") {
      return json(createCardio(await req.json()), { status: 201 });
    }
    const cardioMatch = pathname.match(/^\/api\/cardio\/(\d+)$/);
    if (cardioMatch && req.method === "PUT") {
      return json(updateCardio(Number(cardioMatch[1]), await req.json()));
    }
    if (cardioMatch && req.method === "DELETE") {
      deleteCardio(Number(cardioMatch[1]));
      return json({ ok: true });
    }

    if (pathname === "/api/checklist" && req.method === "GET") {
      return json(getChecklist());
    }
    if (pathname === "/api/checklist" && req.method === "POST") {
      return json(setChecklistItem(await req.json()));
    }

    if (pathname === "/api/runs" && req.method === "GET") {
      return json(listRuns());
    }
    if (pathname === "/api/runs/difficulty" && req.method === "POST") {
      return json(setRunDifficulty(await req.json()));
    }

    if (pathname === "/api/difficulty-grid" && req.method === "GET") {
      return json(getDifficultyGrids());
    }
    if (pathname === "/api/difficulty-grid" && req.method === "POST") {
      return json(setDifficultyCell(await req.json()));
    }

    if (pathname === "/api/fatigue-rates" && req.method === "GET") {
      return json(listFatigueRates());
    }
    if (pathname === "/api/fatigue-rates" && req.method === "POST") {
      return json(setFatigueRate(await req.json()));
    }

    if (pathname === "/api/dictionary" && req.method === "GET") {
      return json(listDictionary());
    }
    if (pathname === "/api/dictionary" && req.method === "POST") {
      return json(upsertDictionaryEntry(await req.json()), { status: 201 });
    }
    if (pathname === "/api/dictionary/bulk" && req.method === "POST") {
      return json(bulkUpsertDictionary(await req.json()));
    }
    if (pathname === "/api/dictionary/merge" && req.method === "POST") {
      return json(mergeDictionaryEntries(await req.json()));
    }
    const historyMatch = pathname.match(/^\/api\/exercises\/([^/]+)\/history$/);
    if (historyMatch && req.method === "GET") {
      return json(exerciseHistory(decodeURIComponent(historyMatch[1])));
    }
    const dictMatch = pathname.match(/^\/api\/dictionary\/([^/]+)$/);
    if (dictMatch && req.method === "DELETE") {
      deleteDictionaryEntry(decodeURIComponent(dictMatch[1]));
      return json({ ok: true });
    }

    // static files
    let filePath = pathname === "/" ? "/index.html" : pathname;
    if (!filePath.includes(".")) filePath += ".html";
    const file = Bun.file(`${import.meta.dir}/public${filePath}`);
    if (await file.exists()) return staticResponse(req, filePath, file);

    return new Response("Not found", { status: 404 });
  } catch (err: any) {
    const message = err?.message ?? "Internal error";
    const status = message === "not found" ? 404 : 400;
    return json({ error: message }, { status });
  }
}

const server = Bun.serve({
  port: PORT,
  hostname: "0.0.0.0",
  async fetch(req) {
    const res = await route(req);
    if (req.method !== "GET") noteFatigueWrite();
    return compressed(req, res);
  },
});

// The day can end with no one looking at the site, so the checklist is also
// swept on a timer rather than only when the page next asks for it.
flushDailyChecks();
setInterval(() => {
  try {
    flushDailyChecks();
  } catch (err) {
    console.error("checklist flush failed", err);
  }
}, 5 * 60 * 1000);

console.log(`Kilog server running at http://localhost:${server.port}`);
