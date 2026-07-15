import jwt from 'jsonwebtoken';
import db from './db.js';

export const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-doctolib-clone';
const TOKEN_TTL = '7d';

export function signToken(entity, role = 'patient') {
  return jwt.sign({ sub: entity.id, email: entity.email, role }, JWT_SECRET, { expiresIn: TOKEN_TTL });
}

export function publicUser(user) {
  const { id, email, first_name, last_name, phone } = user;
  return { id, email, first_name, last_name, phone, role: 'patient' };
}

export function publicDoctor(doctor) {
  const { password_hash, ...rest } = doctor;
  return { ...rest, role: 'doctor' };
}

function verifyToken(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return null;
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch {
    return null;
  }
}

/** Middleware : exige un compte patient valide, attache req.user. */
export function requireAuth(req, res, next) {
  const payload = verifyToken(req);
  if (!payload) return res.status(401).json({ error: 'Authentification requise.' });
  // Les anciens tokens n'ont pas de rôle : on les considère comme patients
  if (payload.role && payload.role !== 'patient') {
    return res.status(403).json({ error: 'Cette action est réservée aux patients.' });
  }
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub);
  if (!user) return res.status(401).json({ error: 'Utilisateur introuvable.' });
  req.user = user;
  next();
}

/** Middleware : exige un compte praticien valide, attache req.doctor. */
export function requireDoctor(req, res, next) {
  const payload = verifyToken(req);
  if (!payload) return res.status(401).json({ error: 'Authentification requise.' });
  if (payload.role !== 'doctor') {
    return res.status(403).json({ error: 'Cette action est réservée aux praticiens.' });
  }
  const doctor = db.prepare('SELECT * FROM doctors WHERE id = ?').get(payload.sub);
  if (!doctor) return res.status(401).json({ error: 'Praticien introuvable.' });
  req.doctor = doctor;
  next();
}
