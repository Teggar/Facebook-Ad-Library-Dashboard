import express from 'express';
import bcrypt from 'bcryptjs';
import db from './db.js';
import { signToken, publicDoctor, requireDoctor } from './auth.js';

const router = express.Router();

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const AVATAR_COLORS = ['#0596DE', '#12B76A', '#7A5AF8', '#F04438', '#F79009', '#0E9384', '#DD2590', '#4E5BA6'];

function doctorWithSpecialty(id) {
  return db.prepare(`
    SELECT d.*, s.name AS specialty, s.slug AS specialty_slug, s.icon AS specialty_icon
    FROM doctors d JOIN specialties s ON s.id = d.specialty_id WHERE d.id = ?`).get(id);
}

// ---------- Compte praticien ----------

router.post('/register', (req, res) => {
  const { email, password, first_name, last_name, specialty_id, city, address, bio, price } = req.body || {};
  if (!email || !password || !first_name || !last_name || !specialty_id || !city || !address) {
    return res.status(400).json({ error: 'Email, mot de passe, prénom, nom, spécialité, ville et adresse sont obligatoires.' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Adresse email invalide.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Le mot de passe doit contenir au moins 6 caractères.' });
  }
  const specialty = db.prepare('SELECT id FROM specialties WHERE id = ?').get(specialty_id);
  if (!specialty) return res.status(400).json({ error: 'Spécialité inconnue.' });
  const existing = db.prepare('SELECT id FROM doctors WHERE email = ?').get(email.toLowerCase());
  if (existing) return res.status(409).json({ error: 'Un compte praticien existe déjà avec cet email.' });

  const priceNum = Math.min(Math.max(parseInt(price, 10) || 25, 5), 500);
  const color = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
  const { lastInsertRowid } = db.prepare(`
    INSERT INTO doctors (email, password_hash, first_name, last_name, specialty_id, city, address, bio, price, avatar_color)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(email.toLowerCase(), bcrypt.hashSync(password, 10), first_name.trim(), last_name.trim(),
         specialty.id, city.trim(), address.trim(), bio || null, priceNum, color);
  const doctor = doctorWithSpecialty(lastInsertRowid);
  res.status(201).json({ token: signToken(doctor, 'doctor'), doctor: publicDoctor(doctor) });
});

router.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'Email et mot de passe requis.' });
  const doctor = db.prepare('SELECT * FROM doctors WHERE email = ?').get(String(email).toLowerCase());
  if (!doctor || !doctor.password_hash || !bcrypt.compareSync(password, doctor.password_hash)) {
    return res.status(401).json({ error: 'Email ou mot de passe incorrect.' });
  }
  res.json({ token: signToken(doctor, 'doctor'), doctor: publicDoctor(doctorWithSpecialty(doctor.id)) });
});

router.get('/me', requireDoctor, (req, res) => {
  res.json({ doctor: publicDoctor(doctorWithSpecialty(req.doctor.id)) });
});

router.put('/profile', requireDoctor, (req, res) => {
  const { bio, price, address, city, sector, languages } = req.body || {};
  const updates = {
    bio: bio !== undefined ? String(bio).slice(0, 1000) : req.doctor.bio,
    price: price !== undefined ? Math.min(Math.max(parseInt(price, 10) || req.doctor.price, 5), 500) : req.doctor.price,
    address: address ? String(address).trim() : req.doctor.address,
    city: city ? String(city).trim() : req.doctor.city,
    sector: sector ? String(sector).trim() : req.doctor.sector,
    languages: languages ? String(languages).trim() : req.doctor.languages,
  };
  db.prepare('UPDATE doctors SET bio = ?, price = ?, address = ?, city = ?, sector = ?, languages = ? WHERE id = ?')
    .run(updates.bio, updates.price, updates.address, updates.city, updates.sector, updates.languages, req.doctor.id);
  res.json({ doctor: publicDoctor(doctorWithSpecialty(req.doctor.id)) });
});

// ---------- Horaires hebdomadaires ----------

router.get('/schedules', requireDoctor, (req, res) => {
  res.json(db.prepare('SELECT * FROM schedules WHERE doctor_id = ? ORDER BY weekday, start_time').all(req.doctor.id));
});

router.post('/schedules', requireDoctor, (req, res) => {
  const { weekday, start_time, end_time, slot_minutes } = req.body || {};
  const wd = parseInt(weekday, 10);
  const slot = parseInt(slot_minutes, 10) || 30;
  if (!(wd >= 0 && wd <= 6)) return res.status(400).json({ error: 'Jour de la semaine invalide.' });
  if (!TIME_RE.test(start_time || '') || !TIME_RE.test(end_time || '')) {
    return res.status(400).json({ error: 'Heures invalides (format attendu : HH:MM).' });
  }
  if (start_time >= end_time) return res.status(400).json({ error: 'L’heure de fin doit être après l’heure de début.' });
  if (slot < 5 || slot > 120) return res.status(400).json({ error: 'La durée d’un créneau doit être entre 5 et 120 minutes.' });

  const overlap = db.prepare(
    'SELECT id FROM schedules WHERE doctor_id = ? AND weekday = ? AND start_time < ? AND end_time > ?'
  ).get(req.doctor.id, wd, end_time, start_time);
  if (overlap) return res.status(409).json({ error: 'Cette plage chevauche une plage horaire existante ce jour-là.' });

  const { lastInsertRowid } = db.prepare(
    'INSERT INTO schedules (doctor_id, weekday, start_time, end_time, slot_minutes) VALUES (?, ?, ?, ?, ?)'
  ).run(req.doctor.id, wd, start_time, end_time, slot);
  res.status(201).json(db.prepare('SELECT * FROM schedules WHERE id = ?').get(lastInsertRowid));
});

router.delete('/schedules/:id', requireDoctor, (req, res) => {
  const sched = db.prepare('SELECT * FROM schedules WHERE id = ? AND doctor_id = ?').get(req.params.id, req.doctor.id);
  if (!sched) return res.status(404).json({ error: 'Plage horaire introuvable.' });
  db.prepare('DELETE FROM schedules WHERE id = ?').run(sched.id);
  res.json({ deleted: sched.id });
});

// ---------- Rendez-vous du praticien ----------

router.get('/appointments', requireDoctor, (req, res) => {
  const appts = db.prepare(`
    SELECT a.id, a.start, a.reason, a.status, a.created_at,
           u.first_name AS patient_first_name, u.last_name AS patient_last_name,
           u.email AS patient_email, u.phone AS patient_phone
    FROM appointments a
    JOIN users u ON u.id = a.user_id
    WHERE a.doctor_id = ?
    ORDER BY a.start DESC`).all(req.doctor.id);
  res.json(appts);
});

router.delete('/appointments/:id', requireDoctor, (req, res) => {
  const appt = db.prepare('SELECT * FROM appointments WHERE id = ? AND doctor_id = ?').get(req.params.id, req.doctor.id);
  if (!appt) return res.status(404).json({ error: 'Rendez-vous introuvable.' });
  if (appt.status === 'cancelled') return res.status(400).json({ error: 'Ce rendez-vous est déjà annulé.' });
  db.prepare("UPDATE appointments SET status = 'cancelled' WHERE id = ?").run(appt.id);
  res.json({ id: appt.id, status: 'cancelled' });
});

export default router;
