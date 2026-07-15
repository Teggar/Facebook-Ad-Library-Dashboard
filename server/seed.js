import bcrypt from 'bcryptjs';
import db from './db.js';

/** "Élodie Bernard" -> "elodie.bernard@demo.fr" */
function demoEmail(first, last) {
  const clean = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return `${clean(first)}.${clean(last)}@demo.fr`;
}

export function seedIfEmpty() {
  const count = db.prepare('SELECT COUNT(*) AS n FROM doctors').get().n;
  if (count > 0) {
    backfillDoctorAccounts();
    return;
  }

  const specialties = [
    ['Médecin généraliste', 'medecin-generaliste', '🩺'],
    ['Dentiste', 'dentiste', '🦷'],
    ['Dermatologue', 'dermatologue', '🧴'],
    ['Ophtalmologue', 'ophtalmologue', '👁️'],
    ['Gynécologue', 'gynecologue', '🌸'],
    ['Pédiatre', 'pediatre', '🧸'],
    ['Kinésithérapeute', 'kinesitherapeute', '💪'],
    ['Psychiatre', 'psychiatre', '🧠'],
    ['Cardiologue', 'cardiologue', '❤️'],
    ['ORL', 'orl', '👂'],
  ];
  const insSpec = db.prepare('INSERT INTO specialties (name, slug, icon) VALUES (?, ?, ?)');
  for (const s of specialties) insSpec.run(...s);

  const specId = {};
  for (const row of db.prepare('SELECT id, slug FROM specialties').all()) specId[row.slug] = row.id;

  const colors = ['#0596DE', '#12B76A', '#7A5AF8', '#F04438', '#F79009', '#0E9384', '#DD2590', '#4E5BA6'];
  const doctors = [
    ['Sophie', 'Martin', 'medecin-generaliste', 'Paris', '12 rue de Rivoli, 75001 Paris', 'Médecin généraliste depuis 15 ans, je vous accueille pour tout suivi médical, vaccination et bilan de santé.', 26],
    ['Karim', 'Benali', 'medecin-generaliste', 'Lyon', '8 avenue Jean Jaurès, 69007 Lyon', 'Médecine générale et médecine du sport. Consultations sur rendez-vous uniquement.', 26],
    ['Claire', 'Dubois', 'dentiste', 'Paris', '45 boulevard Haussmann, 75009 Paris', 'Soins dentaires, détartrage, pose de couronnes et implants. Cabinet équipé de matériel de dernière génération.', 60],
    ['Thomas', 'Leroy', 'dentiste', 'Marseille', '3 rue Paradis, 13001 Marseille', 'Chirurgien-dentiste spécialisé en orthodontie adulte et enfant.', 70],
    ['Amina', 'Cherif', 'dermatologue', 'Paris', '22 rue du Faubourg Saint-Honoré, 75008 Paris', 'Dermatologie médicale et esthétique. Dépistage des cancers de la peau, traitement de l’acné.', 55],
    ['Julien', 'Moreau', 'ophtalmologue', 'Lyon', '15 place Bellecour, 69002 Lyon', 'Ophtalmologie générale, suivi de la myopie, dépistage du glaucome. Délais courts.', 65],
    ['Isabelle', 'Rousseau', 'gynecologue', 'Paris', '7 rue de Sèvres, 75006 Paris', 'Gynécologie médicale, suivi de grossesse, contraception, dépistage.', 60],
    ['Nicolas', 'Petit', 'pediatre', 'Toulouse', '31 allées Jean Jaurès, 31000 Toulouse', 'Pédiatre, suivi de la naissance à l’adolescence. Vaccinations et bilans de croissance.', 40],
    ['Laura', 'Garcia', 'kinesitherapeute', 'Marseille', '18 quai du Port, 13002 Marseille', 'Kinésithérapie du sport, rééducation post-opératoire, massages thérapeutiques.', 35],
    ['David', 'Cohen', 'psychiatre', 'Paris', '5 rue Oberkampf, 75011 Paris', 'Psychiatre adulte. Prise en charge de l’anxiété, la dépression et les troubles du sommeil.', 80],
    ['Élodie', 'Bernard', 'cardiologue', 'Bordeaux', '9 cours de l’Intendance, 33000 Bordeaux', 'Cardiologue, bilans cardiaques complets, échographie et épreuve d’effort.', 75],
    ['Marc', 'Nguyen', 'orl', 'Lille', '27 rue Nationale, 59000 Lille', 'ORL et chirurgie cervico-faciale. Troubles de l’audition, sinusites chroniques.', 55],
    ['Sarah', 'Lambert', 'medecin-generaliste', 'Bordeaux', '14 rue Sainte-Catherine, 33000 Bordeaux', 'Médecin de famille, consultations adultes et enfants, téléconsultation possible.', 26],
    ['Antoine', 'Fournier', 'dermatologue', 'Nantes', '2 rue Crébillon, 44000 Nantes', 'Dermatologue, consultations rapides pour lésions suspectes, eczéma et psoriasis.', 55],
  ];

  const insDoc = db.prepare(`INSERT INTO doctors
    (first_name, last_name, specialty_id, city, address, bio, price, avatar_color)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  const insSched = db.prepare(`INSERT INTO schedules
    (doctor_id, weekday, start_time, end_time, slot_minutes) VALUES (?, ?, ?, ?, ?)`);

  doctors.forEach((d, i) => {
    const [first, last, slug, city, address, bio, price] = d;
    const { lastInsertRowid: docId } = insDoc.run(
      first, last, specId[slug], city, address, bio, price, colors[i % colors.length]
    );
    // Lundi (1) à vendredi (5) : matin + après-midi, avec de légères variations
    const slot = slug === 'kinesitherapeute' || slug === 'psychiatre' ? 45 : 30;
    for (let wd = 1; wd <= 5; wd++) {
      if ((i + wd) % 7 === 0) continue; // un jour de repos variable selon le praticien
      insSched.run(docId, wd, '09:00', '12:30', slot);
      insSched.run(docId, wd, '14:00', '18:00', slot);
    }
    // Certains praticiens travaillent le samedi matin
    if (i % 3 === 0) insSched.run(docId, 6, '09:00', '12:00', slot);
  });

  backfillDoctorAccounts();
  console.log(`Base initialisée : ${specialties.length} spécialités, ${doctors.length} praticiens.`);
  console.log('Comptes praticiens de démo : prenom.nom@demo.fr / demo123 (ex : sophie.martin@demo.fr)');
}

/** Donne un compte de connexion (email + mot de passe "demo123") aux praticiens qui n'en ont pas. */
function backfillDoctorAccounts() {
  const missing = db.prepare('SELECT id, first_name, last_name FROM doctors WHERE email IS NULL').all();
  if (!missing.length) return;
  const hash = bcrypt.hashSync('demo123', 10);
  const upd = db.prepare('UPDATE doctors SET email = ?, password_hash = ? WHERE id = ?');
  for (const d of missing) upd.run(demoEmail(d.first_name, d.last_name), hash, d.id);
}
