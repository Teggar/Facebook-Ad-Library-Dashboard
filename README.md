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
- 👩‍⚕️ **Espace praticien** : connexion / inscription praticien, agenda avec coordonnées des patients, gestion des plages horaires hebdomadaires (les créneaux patients sont recalculés en direct), édition du profil, annulation de rendez-vous
- 🌱 **Données de démonstration** : 10 spécialités et 14 praticiens dans plusieurs villes françaises, créées automatiquement au premier démarrage

## Comptes de démonstration

Chaque praticien de démo a un compte : **`prenom.nom@demo.fr`** / mot de passe **`demo123`**
(ex. `sophie.martin@demo.fr`, `claire.dubois@demo.fr`, `elodie.bernard@demo.fr` — accents retirés).

Les comptes patients se créent librement depuis le bouton « S'inscrire ».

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

### Espace praticien (`/api/pro`)

| Méthode | Route | Auth | Description |
|---|---|---|---|
| POST | `/api/pro/register` | — | Créer un compte praticien |
| POST | `/api/pro/login` | — | Connexion praticien (token JWT avec rôle `doctor`) |
| GET | `/api/pro/me` | 👩‍⚕️ | Profil du praticien connecté |
| PUT | `/api/pro/profile` | 👩‍⚕️ | Modifier bio, tarif, adresse, ville, secteur, langues |
| GET | `/api/pro/schedules` | 👩‍⚕️ | Mes plages horaires hebdomadaires |
| POST | `/api/pro/schedules` | 👩‍⚕️ | Ajouter une plage (contrôle de chevauchement) |
| DELETE | `/api/pro/schedules/:id` | 👩‍⚕️ | Supprimer une plage |
| GET | `/api/pro/appointments` | 👩‍⚕️ | Mes rendez-vous avec les coordonnées des patients |
| DELETE | `/api/pro/appointments/:id` | 👩‍⚕️ | Annuler un rendez-vous |

Les tokens patient et praticien sont distincts (claim `role` dans le JWT) : un patient ne peut pas appeler les routes praticien et inversement.

## Structure du projet

```
server/
  index.js    # Serveur Express + routes API patients
  pro.js      # Routes de l'espace praticien
  db.js       # Connexion SQLite + schéma
  seed.js     # Données de démonstration (+ comptes praticiens)
  auth.js     # JWT + middlewares patient / praticien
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
