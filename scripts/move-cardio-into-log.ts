// One-time move of the runs and hikes saved on the old Runs & Hikes form
// (cardio_sessions) into the Log, where every run and hike now lives. Each
// becomes one set of free text on that day's Run ("R") or Hike entry —
// "5.01 km 32:12, 7 m gain, Night Run (Strava)" — keeping its difficulty,
// and its cardio_sessions row is removed so nothing is counted twice.
// Safe to re-run: it only acts on rows still in cardio_sessions.
import { db } from "../db.ts";

const EXERCISE: Record<string, string> = { run: "R", hike: "Hike" };

function clock(total: number) {
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

const sessions = db.query("SELECT * FROM cardio_sessions ORDER BY date, id").all() as any[];

db.transaction(() => {
  for (const c of sessions) {
    const exercise = EXERCISE[c.activity];
    if (!exercise) throw new Error(`unknown activity ${c.activity} on cardio session ${c.id}`);
    const parts = [`${c.distance_value} ${c.distance_unit} ${clock(c.duration_seconds)}`];
    if (c.elevation_value !== null) parts.push(`${c.elevation_value} ${c.elevation_unit} gain`);
    if (c.notes) parts.push(c.notes);
    const text = parts.join(", ");

    let workout = db.query("SELECT id, difficulty FROM workouts WHERE date = ? AND exercise = ?").get(c.date, exercise) as
      | { id: number; difficulty: number | null }
      | null;
    if (!workout) {
      const { lastInsertRowid } = db.prepare("INSERT INTO workouts (date, exercise) VALUES (?, ?)").run(c.date, exercise);
      workout = { id: Number(lastInsertRowid), difficulty: null };
    }
    const next = (db.query("SELECT COALESCE(MAX(set_number), 0) + 1 AS n FROM sets WHERE workout_id = ?").get(workout.id) as { n: number }).n;
    db.prepare("INSERT INTO sets (workout_id, set_number, value) VALUES (?, ?, ?)").run(workout.id, next, text);
    if (c.difficulty !== null && workout.difficulty === null) {
      db.prepare("UPDATE workouts SET difficulty = ? WHERE id = ?").run(c.difficulty, workout.id);
    }
    db.prepare("DELETE FROM cardio_sessions WHERE id = ?").run(c.id);
    console.log(`${c.date} ${exercise}: ${text}${c.difficulty ? ` (difficulty ${c.difficulty})` : ""}`);
  }
})();

console.log(`moved ${sessions.length} into the Log`);
