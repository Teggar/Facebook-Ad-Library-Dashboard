import db from './db.js';

/** "09:00" -> minutes depuis minuit */
function toMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function pad(n) {
  return String(n).padStart(2, '0');
}

/** Date locale -> "YYYY-MM-DD" */
export function dateKey(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Génère les créneaux disponibles d'un praticien sur `days` jours à partir de `fromDate`.
 * Retourne [{ date: "YYYY-MM-DD", slots: ["09:00", ...] }, ...]
 */
export function availableSlots(doctorId, fromDate, days) {
  const schedules = db
    .prepare('SELECT weekday, start_time, end_time, slot_minutes FROM schedules WHERE doctor_id = ?')
    .all(doctorId);

  const from = new Date(`${fromDate}T00:00:00`);
  const until = new Date(from);
  until.setDate(until.getDate() + days);

  const booked = new Set(
    db.prepare(
      `SELECT start FROM appointments
       WHERE doctor_id = ? AND status = 'confirmed' AND start >= ? AND start < ?`
    ).all(doctorId, `${dateKey(from)} 00:00`, `${dateKey(until)} 00:00`)
      .map((r) => r.start)
  );

  const now = new Date();
  const result = [];
  for (let i = 0; i < days; i++) {
    const day = new Date(from);
    day.setDate(day.getDate() + i);
    const key = dateKey(day);
    const daySchedules = schedules.filter((s) => s.weekday === day.getDay());
    const slots = [];
    for (const s of daySchedules) {
      for (let t = toMinutes(s.start_time); t + s.slot_minutes <= toMinutes(s.end_time); t += s.slot_minutes) {
        const time = `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
        const startStr = `${key} ${time}`;
        const slotDate = new Date(`${key}T${time}:00`);
        if (slotDate <= now) continue; // pas de créneau dans le passé
        if (booked.has(startStr)) continue;
        slots.push(time);
      }
    }
    slots.sort();
    result.push({ date: key, slots });
  }
  return result;
}

/** Vérifie qu'un créneau "YYYY-MM-DD HH:MM" correspond bien à la grille horaire du praticien. */
export function isValidSlot(doctorId, start) {
  const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})$/.exec(start);
  if (!m) return false;
  const [, date, time] = m;
  const day = new Date(`${date}T${time}:00`);
  if (Number.isNaN(day.getTime()) || day <= new Date()) return false;

  const schedules = db
    .prepare('SELECT start_time, end_time, slot_minutes FROM schedules WHERE doctor_id = ? AND weekday = ?')
    .all(doctorId, day.getDay());

  const t = toMinutes(time);
  return schedules.some(
    (s) =>
      t >= toMinutes(s.start_time) &&
      t + s.slot_minutes <= toMinutes(s.end_time) &&
      (t - toMinutes(s.start_time)) % s.slot_minutes === 0
  );
}
