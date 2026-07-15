# Doctolib Clone 🩺

Clone éducatif de Doctolib : prise de rendez-vous médicaux en ligne, avec un backend fonctionnel (API REST + base de données SQLite).

> Démo éducative — non affiliée à Doctolib SAS. Aucune donnée médicale réelle.

## Fonctionnalités

- 🔍 **Recherche de praticiens** par spécialité et par ville
- 👨‍⚕️ **Fiches praticiens** : présentation, tarif, secteur, adresse
- 📅 **Créneaux en temps réel** : générés à partir des horaires hebdomadaires de chaque praticien, moins les rendez-vous déjà pris et les créneaux passés
- 🔐 **Authentification** : inscription / connexion (mots de passe hachés bcrypt, sessions JWT)
- ✅ **Prise de rendez-vous** avec motif de consultation, protection contre la double réservation d'un même créneau
- 🗂 **Espace « Mes rendez-vous »** : rendez-vous à venir, passés, annulation en un clic
- 🌱 **Données de démonstration** : 10 spécialités et 14 praticiens dans plusieurs villes françaises, créées automatiquement au premier démarrage

## Démarrage

```bash
npm install
npm start
```

Puis ouvrir http://localhost:3000

En développement (redémarrage automatique) : `npm run dev`

## Stack technique

| Couche | Technologie |
|---|---|
| Backend | Node.js + Express 5 |
| Base de données | SQLite (better-sqlite3) |
| Authentification | JWT + bcryptjs |
| Frontend | HTML / CSS / JavaScript vanilla (SPA avec routage par hash) |

## API REST

| Méthode | Route | Auth | Description |
|---|---|---|---|
| POST | `/api/auth/register` | — | Créer un compte |
| POST | `/api/auth/login` | — | Se connecter (retourne un token JWT) |
| GET | `/api/auth/me` | ✅ | Profil de l'utilisateur connecté |
| GET | `/api/specialties` | — | Liste des spécialités |
| GET | `/api/cities` | — | Liste des villes |
| GET | `/api/doctors?specialty=&city=&q=` | — | Recherche de praticiens (+ prochain créneau) |
| GET | `/api/doctors/:id` | — | Fiche d'un praticien |
| GET | `/api/doctors/:id/slots?from=YYYY-MM-DD&days=7` | — | Créneaux disponibles |
| POST | `/api/appointments` | ✅ | Réserver un créneau `{ doctor_id, start, reason }` |
| GET | `/api/appointments` | ✅ | Mes rendez-vous |
| DELETE | `/api/appointments/:id` | ✅ | Annuler un rendez-vous |

## Structure du projet

```
server/
  index.js    # Serveur Express + routes API
  db.js       # Connexion SQLite + schéma
  seed.js     # Données de démonstration
  auth.js     # JWT + middleware d'authentification
  slots.js    # Génération des créneaux disponibles
public/
  index.html  # Coquille de la SPA
  css/style.css
  js/app.js   # Routage, vues, appels API
data/         # Base SQLite (créée au démarrage, non versionnée)
```

## Configuration

Variables d'environnement optionnelles :

- `PORT` — port du serveur (défaut : 3000)
- `JWT_SECRET` — secret de signature des tokens (⚠️ à définir en production)
