import express from 'express';
import bcrypt from 'bcryptjs';
import path from 'path';
import { fileURLToPath } from 'url';
import db from './db.js';
import { seedIfEmpty } from './seed.js';
import { signToken, publicUser, requireAuth } from './auth.js';
import { availableSlots, isValidSlot, dateKey } from './slots.js';
import proRouter from './pro.js';

seedIfEmpty();

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));

app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

// ---------- Authentification ----------

app.post('/api/auth/register', (req, res) => {
  const { email, password, first_name, last_name, phone } = req.body || {};
  if (!email || !password || !first_name || !last_name) {
    return res.status(400).json({ error: 'Email, mot de passe, prénom et nom sont obligatoires.' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Adresse email invalide.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Le mot de passe doit contenir au moins 6 caractères.' });
  }
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email.toLowerCase());
  if (existing) return res.status(409).json({ error: 'Un compte existe déjà avec cet email.' });

  const hash = bcrypt.hashSync(password, 10);
  const { lastInsertRowid } = db
    .prepare('INSERT INTO users (email, password_hash, first_name, last_name, phone) VALUES (?, ?, ?, ?, ?)')
    .run(email.toLowerCase(), hash, first_name.trim(), last_name.trim(), phone || null);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(lastInsertRowid);
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'Email et mot de passe requis.' });
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(String(email).toLowerCase());
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Email ou mot de passe incorrect.' });
  }
  res.json({ token: signToken(user), user: publicUser(user) });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

// ---------- Spécialités & praticiens ----------

app.get('/api/specialties', (req, res) => {
  res.json(db.prepare('SELECT * FROM specialties ORDER BY name').all());
});

app.get('/api/cities', (req, res) => {
  res.json(db.prepare('SELECT DISTINCT city FROM doctors ORDER BY city').all().map((r) => r.city));
});

// Colonnes publiques uniquement : jamais d'email ni de mot de passe de praticien ici
const DOCTOR_SELECT = `
  SELECT d.id, d.first_name, d.last_name, d.title, d.specialty_id, d.city, d.address,
         d.bio, d.price, d.sector, d.languages, d.avatar_color,
         s.name AS specialty, s.slug AS specialty_slug, s.icon AS specialty_icon
  FROM doctors d JOIN specialties s ON s.id = d.specialty_id`;

app.get('/api/doctors', (req, res) => {
  const { specialty, city, q } = req.query;
  const where = [];
  const params = [];
  if (specialty) { where.push('s.slug = ?'); params.push(specialty); }
  if (city) { where.push('LOWER(d.city) = LOWER(?)'); params.push(city); }
  if (q) {
    where.push(`(LOWER(d.first_name || ' ' || d.last_name) LIKE ? OR LOWER(s.name) LIKE ?)`);
    const like = `%${String(q).toLowerCase()}%`;
    params.push(like, like);
  }
  const sql = DOCTOR_SELECT + (where.length ? ` WHERE ${where.join(' AND ')}` : '') + ' ORDER BY d.last_name';
  const doctors = db.prepare(sql).all(...params);

  // Prochain créneau disponible pour chaque praticien (14 prochains jours)
  const today = dateKey(new Date());
  for (const d of doctors) {
    const days = availableSlots(d.id, today, 14);
    const firstDay = days.find((x) => x.slots.length > 0);
    d.next_slot = firstDay ? `${firstDay.date} ${firstDay.slots[0]}` : null;
  }
  res.json(doctors);
});

app.get('/api/doctors/:id', (req, res) => {
  const doctor = db.prepare(DOCTOR_SELECT + ' WHERE d.id = ?').get(req.params.id);
  if (!doctor) return res.status(404).json({ error: 'Praticien introuvable.' });
  res.json(doctor);
});

app.get('/api/doctors/:id/slots', (req, res) => {
  const doctor = db.prepare('SELECT id FROM doctors WHERE id = ?').get(req.params.id);
  if (!doctor) return res.status(404).json({ error: 'Praticien introuvable.' });
  const from = /^\d{4}-\d{2}-\d{2}$/.test(req.query.from || '') ? req.query.from : dateKey(new Date());
  const days = Math.min(Math.max(parseInt(req.query.days, 10) || 7, 1), 30);
  res.json(availableSlots(doctor.id, from, days));
});

// ---------- Rendez-vous ----------

app.post('/api/appointments', requireAuth, (req, res) => {
  const { doctor_id, start, reason } = req.body || {};
  const doctor = db.prepare('SELECT * FROM doctors WHERE id = ?').get(doctor_id);
  if (!doctor) return res.status(404).json({ error: 'Praticien introuvable.' });
  if (!isValidSlot(doctor.id, start)) {
    return res.status(400).json({ error: 'Ce créneau n’est pas valide pour ce praticien.' });
  }
  try {
    const { lastInsertRowid } = db
      .prepare('INSERT INTO appointments (user_id, doctor_id, start, reason) VALUES (?, ?, ?, ?)')
      .run(req.user.id, doctor.id, start, reason || null);
    const appt = getAppointment(lastInsertRowid);
    res.status(201).json(appt);
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'Ce créneau vient d’être réservé. Merci d’en choisir un autre.' });
    }
    throw e;
  }
});

function getAppointment(id) {
  return db.prepare(`
    SELECT a.id, a.start, a.reason, a.status, a.created_at,
           d.id AS doctor_id, d.title, d.first_name, d.last_name, d.address, d.city, d.price, d.avatar_color,
           s.name AS specialty
    FROM appointments a
    JOIN doctors d ON d.id = a.doctor_id
    JOIN specialties s ON s.id = d.specialty_id
    WHERE a.id = ?`).get(id);
}

app.get('/api/appointments', requireAuth, (req, res) => {
  const appts = db.prepare(`
    SELECT a.id, a.start, a.reason, a.status, a.created_at,
           d.id AS doctor_id, d.title, d.first_name, d.last_name, d.address, d.city, d.price, d.avatar_color,
           s.name AS specialty
    FROM appointments a
    JOIN doctors d ON d.id = a.doctor_id
    JOIN specialties s ON s.id = d.specialty_id
    WHERE a.user_id = ?
    ORDER BY a.start DESC`).all(req.user.id);
  res.json(appts);
});

app.delete('/api/appointments/:id', requireAuth, (req, res) => {
  const appt = db
    .prepare('SELECT * FROM appointments WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);
  if (!appt) return res.status(404).json({ error: 'Rendez-vous introuvable.' });
  if (appt.status === 'cancelled') return res.status(400).json({ error: 'Ce rendez-vous est déjà annulé.' });
  db.prepare("UPDATE appointments SET status = 'cancelled' WHERE id = ?").run(appt.id);
  res.json(getAppointment(appt.id));
});

// ---------- Espace praticien ----------

app.use('/api/pro', proRouter);

// ---------- Divers ----------

app.use('/api', (req, res) => res.status(404).json({ error: 'Route introuvable.' }));

// Toute autre route sert la SPA
app.get(/.*/, (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`✅ Serveur démarré : http://localhost:${PORT}`);
});
