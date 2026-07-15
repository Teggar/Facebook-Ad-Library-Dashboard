/* Doctolib Clone — SPA frontend */

const app = document.getElementById('app');

// ---------- État & API ----------

const state = {
  token: localStorage.getItem('token'),
  user: JSON.parse(localStorage.getItem('user') || 'null'),
  specialties: [],
  cities: [],
  pendingBooking: null, // { doctor, date, time } en attente de connexion/confirmation
};

async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && state.token) logout(false);
    throw new Error(data.error || 'Une erreur est survenue.');
  }
  return data;
}

// ---------- Utilitaires ----------

const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function parseStart(start) {
  // "YYYY-MM-DD HH:MM" -> Date locale
  return new Date(start.replace(' ', 'T') + ':00');
}

function fmtDate(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

function fmtStart(start) {
  const d = parseStart(start);
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} à ${start.slice(11)}`;
}

function initials(doc) {
  return (doc.first_name[0] + doc.last_name[0]).toUpperCase();
}

function dateKey(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

let toastTimer;
function toast(message, type = 'success') {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.className = `toast ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 3500);
}

// ---------- Authentification ----------

function setSession(token, user) {
  state.token = token;
  state.user = user;
  localStorage.setItem('token', token);
  localStorage.setItem('user', JSON.stringify(user));
  renderNav();
}

function logout(redirect = true) {
  state.token = null;
  state.user = null;
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  renderNav();
  if (redirect) location.hash = '#/';
}

function isDoctor() {
  return state.user?.role === 'doctor';
}

function renderNav() {
  const logged = !!state.user;
  const doctor = isDoctor();
  document.getElementById('btn-login').classList.toggle('hidden', logged);
  document.getElementById('btn-register').classList.toggle('hidden', logged);
  document.getElementById('btn-logout').classList.toggle('hidden', !logged);
  document.getElementById('nav-appointments').classList.toggle('hidden', !logged || doctor);
  document.getElementById('nav-pro').classList.toggle('hidden', logged);
  document.getElementById('nav-pro-dashboard').classList.toggle('hidden', !doctor);
  const navUser = document.getElementById('nav-user');
  navUser.classList.toggle('hidden', !logged);
  if (logged) {
    navUser.textContent = doctor
      ? `${state.user.title} ${state.user.first_name} ${state.user.last_name}`
      : `${state.user.first_name} ${state.user.last_name}`;
  }
}

function openAuth(tab = 'login') {
  document.getElementById('auth-modal').classList.remove('hidden');
  switchAuthTab(tab);
}

function closeAuth() {
  document.getElementById('auth-modal').classList.add('hidden');
  document.getElementById('auth-error').classList.add('hidden');
}

function switchAuthTab(tab) {
  document.getElementById('tab-login').classList.toggle('active', tab === 'login');
  document.getElementById('tab-register').classList.toggle('active', tab === 'register');
  document.getElementById('form-login').classList.toggle('hidden', tab !== 'login');
  document.getElementById('form-register').classList.toggle('hidden', tab !== 'register');
  document.getElementById('auth-error').classList.add('hidden');
}

async function handleAuthSubmit(form, endpoint) {
  const body = Object.fromEntries(new FormData(form).entries());
  try {
    const data = await api(`/api/auth/${endpoint}`, { method: 'POST', body: JSON.stringify(body) });
    setSession(data.token, data.user);
    closeAuth();
    form.reset();
    toast(`Bienvenue ${data.user.first_name} !`);
    if (state.pendingBooking) openBookingModal();
  } catch (e) {
    const err = document.getElementById('auth-error');
    err.textContent = e.message;
    err.classList.remove('hidden');
  }
}

// ---------- Réservation ----------

function startBooking(doctor, date, time) {
  if (isDoctor()) {
    toast('Connectez-vous avec un compte patient pour réserver un créneau.', 'error');
    return;
  }
  state.pendingBooking = { doctor, date, time };
  if (!state.user) {
    toast('Connectez-vous pour prendre rendez-vous.', 'error');
    openAuth('login');
    return;
  }
  openBookingModal();
}

function openBookingModal() {
  const { doctor, date, time } = state.pendingBooking;
  document.getElementById('booking-summary').innerHTML = `
    <div class="line"><strong>${esc(doctor.title)} ${esc(doctor.first_name)} ${esc(doctor.last_name)}</strong> — ${esc(doctor.specialty)}</div>
    <div class="line">📅 ${esc(fmtDate(date))} à <strong>${esc(time)}</strong></div>
    <div class="line">📍 ${esc(doctor.address)}</div>
    <div class="line">💶 ${esc(String(doctor.price))} € — ${esc(doctor.sector || '')}</div>`;
  document.getElementById('booking-error').classList.add('hidden');
  document.getElementById('booking-modal').classList.remove('hidden');
}

function closeBooking() {
  document.getElementById('booking-modal').classList.add('hidden');
  state.pendingBooking = null;
}

async function confirmBooking(form) {
  const { doctor, date, time } = state.pendingBooking;
  const reason = new FormData(form).get('reason');
  try {
    await api('/api/appointments', {
      method: 'POST',
      body: JSON.stringify({ doctor_id: doctor.id, start: `${date} ${time}`, reason }),
    });
    closeBooking();
    form.reset();
    toast('Rendez-vous confirmé ✅');
    location.hash = '#/rendez-vous';
  } catch (e) {
    const err = document.getElementById('booking-error');
    err.textContent = e.message;
    err.classList.remove('hidden');
    router(); // rafraîchit les créneaux si le créneau vient d'être pris
  }
}

// ---------- Vues ----------

async function loadRefData() {
  if (!state.specialties.length) {
    [state.specialties, state.cities] = await Promise.all([api('/api/specialties'), api('/api/cities')]);
  }
}

function searchBarHtml(selected = {}) {
  const specOptions = state.specialties
    .map((s) => `<option value="${esc(s.slug)}" ${selected.specialty === s.slug ? 'selected' : ''}>${esc(s.name)}</option>`)
    .join('');
  const cityOptions = state.cities
    .map((c) => `<option value="${esc(c)}" ${selected.city === c ? 'selected' : ''}>${esc(c)}</option>`)
    .join('');
  return `
    <form class="searchbar" id="search-form">
      <div class="field">
        <label>Spécialité</label>
        <select name="specialty"><option value="">Toutes les spécialités</option>${specOptions}</select>
      </div>
      <div class="field">
        <label>Où ?</label>
        <select name="city"><option value="">Toutes les villes</option>${cityOptions}</select>
      </div>
      <button type="submit" class="btn btn-primary btn-search">Rechercher</button>
    </form>`;
}

function bindSearchForm() {
  const form = document.getElementById('search-form');
  if (!form) return;
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const params = new URLSearchParams();
    if (fd.get('specialty')) params.set('specialty', fd.get('specialty'));
    if (fd.get('city')) params.set('city', fd.get('city'));
    location.hash = `#/recherche?${params.toString()}`;
  });
}

async function viewHome() {
  await loadRefData();
  app.innerHTML = `
    <section class="hero">
      <div class="container">
        <h1>Réservez une consultation<br>chez un professionnel de santé</h1>
        <p>Prenez rendez-vous en ligne, gratuitement et à tout moment.</p>
        ${searchBarHtml()}
      </div>
    </section>
    <section class="section">
      <div class="container">
        <h2>Recherchez par spécialité</h2>
        <div class="spec-grid">
          ${state.specialties.map((s) => `
            <button class="spec-card" data-slug="${esc(s.slug)}">
              <span class="icon">${s.icon}</span> ${esc(s.name)}
            </button>`).join('')}
        </div>
      </div>
    </section>`;
  bindSearchForm();
  app.querySelectorAll('.spec-card').forEach((btn) =>
    btn.addEventListener('click', () => (location.hash = `#/recherche?specialty=${btn.dataset.slug}`))
  );
}

async function viewSearch(params) {
  await loadRefData();
  const qs = new URLSearchParams();
  if (params.get('specialty')) qs.set('specialty', params.get('specialty'));
  if (params.get('city')) qs.set('city', params.get('city'));
  const doctors = await api(`/api/doctors?${qs.toString()}`);

  const specName = state.specialties.find((s) => s.slug === params.get('specialty'))?.name;
  const title = [specName || 'Tous les praticiens', params.get('city')].filter(Boolean).join(' — ');

  app.innerHTML = `
    <section class="hero" style="padding: 28px 0 36px;">
      <div class="container">${searchBarHtml({ specialty: params.get('specialty'), city: params.get('city') })}</div>
    </section>
    <div class="container">
      <div class="results-header">
        <h2>${esc(title)}</h2>
        <span class="count">${doctors.length} praticien${doctors.length > 1 ? 's' : ''} disponible${doctors.length > 1 ? 's' : ''}</span>
      </div>
      ${doctors.length === 0 ? `
        <div class="empty-state"><div class="big">🔍</div>Aucun praticien ne correspond à votre recherche.</div>` : ''}
      ${doctors.map((d) => `
        <article class="doctor-card">
          <div class="avatar" style="background:${esc(d.avatar_color)}">${esc(initials(d))}</div>
          <div class="doctor-info">
            <h3><a href="#/praticien/${d.id}">${esc(d.title)} ${esc(d.first_name)} ${esc(d.last_name)}</a></h3>
            <div class="specialty">${d.specialty_icon} ${esc(d.specialty)}</div>
            <div class="address">📍 ${esc(d.address)}</div>
            <div class="meta">${esc(d.sector)} · ${esc(String(d.price))} €</div>
          </div>
          <div class="doctor-side">
            ${d.next_slot
              ? `<span class="next-slot">Prochain créneau : ${esc(fmtStart(d.next_slot))}</span>`
              : '<span class="next-slot none">Aucune disponibilité prochainement</span>'}
            <a href="#/praticien/${d.id}" class="btn btn-primary">Prendre rendez-vous</a>
          </div>
        </article>`).join('')}
    </div>`;
  bindSearchForm();
}

async function viewDoctor(id, params) {
  const doctor = await api(`/api/doctors/${id}`);
  const from = params.get('from') || dateKey(new Date());
  const slots = await api(`/api/doctors/${id}/slots?from=${from}&days=7`);

  const today = dateKey(new Date());
  const prevDate = new Date(from + 'T00:00:00');
  prevDate.setDate(prevDate.getDate() - 7);
  const nextDate = new Date(from + 'T00:00:00');
  nextDate.setDate(nextDate.getDate() + 7);
  const prevKey = dateKey(prevDate) < today ? today : dateKey(prevDate);

  app.innerHTML = `
    <div class="doctor-hero">
      <div class="container doctor-hero-inner">
        <div class="avatar" style="background:${esc(doctor.avatar_color)}">${esc(initials(doctor))}</div>
        <div>
          <h1>${esc(doctor.title)} ${esc(doctor.first_name)} ${esc(doctor.last_name)}</h1>
          <div class="specialty" style="color:var(--blue);font-weight:600">${doctor.specialty_icon} ${esc(doctor.specialty)}</div>
          <div class="address" style="color:var(--muted);font-size:0.9rem">📍 ${esc(doctor.address)}</div>
        </div>
      </div>
    </div>
    <div class="container section">
      <div class="slots-card">
        <h3>Choisissez un créneau</h3>
        <div class="week-nav">
          <button id="week-prev" ${from <= today ? 'disabled' : ''}>← Semaine précédente</button>
          <button id="week-next">Semaine suivante →</button>
        </div>
        <div class="slots-grid">
          ${slots.map((day) => `
            <div class="slot-day">
              <div class="day-name">${esc(DAYS[new Date(day.date + 'T00:00:00').getDay()].slice(0, 3))}.</div>
              <div class="day-date">${new Date(day.date + 'T00:00:00').getDate()} ${esc(MONTHS[new Date(day.date + 'T00:00:00').getMonth()].slice(0, 4))}.</div>
              ${day.slots.length
                ? day.slots.map((t) => `<button class="slot-btn" data-date="${esc(day.date)}" data-time="${esc(t)}">${esc(t)}</button>`).join('')
                : '<span class="slot-empty">—</span>'}
            </div>`).join('')}
        </div>
      </div>
      <div class="bio-card">
        <h3>Présentation</h3>
        <p>${esc(doctor.bio || 'Aucune présentation disponible.')}</p>
        <div class="tags">
          <span class="tag">💶 ${esc(String(doctor.price))} €</span>
          <span class="tag">${esc(doctor.sector)}</span>
          <span class="tag">🗣 ${esc(doctor.languages)}</span>
          <span class="tag">📍 ${esc(doctor.city)}</span>
        </div>
      </div>
    </div>`;

  document.getElementById('week-prev').addEventListener('click', () => {
    location.hash = `#/praticien/${id}?from=${prevKey}`;
  });
  document.getElementById('week-next').addEventListener('click', () => {
    location.hash = `#/praticien/${id}?from=${dateKey(nextDate)}`;
  });
  app.querySelectorAll('.slot-btn').forEach((btn) =>
    btn.addEventListener('click', () => startBooking(doctor, btn.dataset.date, btn.dataset.time))
  );
}

async function viewAppointments() {
  if (!state.user) {
    openAuth('login');
    location.hash = '#/';
    return;
  }
  const appts = await api('/api/appointments');
  const now = new Date();
  const upcoming = appts.filter((a) => a.status === 'confirmed' && parseStart(a.start) >= now);
  const past = appts.filter((a) => !(a.status === 'confirmed' && parseStart(a.start) >= now));

  const card = (a, cancellable) => `
    <article class="appt-card ${a.status}">
      <div class="appt-when">
        <div class="date">${esc(fmtDate(a.start.slice(0, 10)))}</div>
        <div class="time">${esc(a.start.slice(11))}</div>
      </div>
      <div class="avatar" style="background:${esc(a.avatar_color)}">${esc((a.first_name[0] + a.last_name[0]).toUpperCase())}</div>
      <div class="appt-doc">
        <div class="name">${esc(a.title)} ${esc(a.first_name)} ${esc(a.last_name)}</div>
        <div class="spec">${esc(a.specialty)}</div>
        <div class="addr">📍 ${esc(a.address)}</div>
        ${a.reason ? `<div class="addr">Motif : ${esc(a.reason)}</div>` : ''}
      </div>
      <span class="appt-status ${a.status}">${a.status === 'confirmed' ? 'Confirmé' : 'Annulé'}</span>
      ${cancellable ? `<button class="btn btn-danger btn-cancel" data-id="${a.id}">Annuler</button>` : ''}
    </article>`;

  app.innerHTML = `
    <div class="container section">
      <h2 style="color:var(--navy);margin-bottom:18px">Mes rendez-vous</h2>
      ${appts.length === 0 ? `
        <div class="empty-state">
          <div class="big">📅</div>
          Vous n'avez aucun rendez-vous pour le moment.<br><br>
          <a href="#/" class="btn btn-primary">Trouver un praticien</a>
        </div>` : ''}
      ${upcoming.length ? `<h3 style="margin-bottom:12px">À venir</h3>${upcoming.map((a) => card(a, true)).join('')}` : ''}
      ${past.length ? `<h3 style="margin:22px 0 12px">Passés ou annulés</h3>${past.map((a) => card(a, false)).join('')}` : ''}
    </div>`;

  app.querySelectorAll('.btn-cancel').forEach((btn) =>
    btn.addEventListener('click', async () => {
      if (!confirm('Voulez-vous vraiment annuler ce rendez-vous ?')) return;
      try {
        await api(`/api/appointments/${btn.dataset.id}`, { method: 'DELETE' });
        toast('Rendez-vous annulé.');
        viewAppointments();
      } catch (e) {
        toast(e.message, 'error');
      }
    })
  );
}

// ---------- Espace praticien ----------

async function viewPro() {
  if (isDoctor()) {
    location.hash = '#/pro/agenda';
    return;
  }
  await loadRefData();
  app.innerHTML = `
    <div class="pro-hero">
      <div class="container">
        <h1>Espace praticien</h1>
        <p>Gérez votre agenda, vos horaires de consultation et votre profil.</p>
      </div>
    </div>
    <div class="container section">
      <div class="demo-hint">💡 Comptes de démonstration : <strong>prenom.nom@demo.fr</strong> / mot de passe <strong>demo123</strong> (ex : sophie.martin@demo.fr)</div>
      <div class="pro-auth-grid">
        <div class="pro-card">
          <h3>Se connecter</h3>
          <p id="pro-login-error" class="form-error hidden"></p>
          <form id="form-pro-login">
            <label>Email <input type="email" name="email" required autocomplete="email"></label>
            <label>Mot de passe <input type="password" name="password" required autocomplete="current-password"></label>
            <button type="submit" class="btn btn-primary btn-block">Se connecter</button>
          </form>
        </div>
        <div class="pro-card">
          <h3>Créer un compte praticien</h3>
          <p id="pro-register-error" class="form-error hidden"></p>
          <form id="form-pro-register">
            <div class="form-row">
              <label>Prénom <input type="text" name="first_name" required></label>
              <label>Nom <input type="text" name="last_name" required></label>
            </div>
            <label>Spécialité
              <select name="specialty_id" required>
                ${state.specialties.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}
              </select>
            </label>
            <div class="form-row">
              <label>Ville <input type="text" name="city" required></label>
              <label>Tarif (€) <input type="number" name="price" min="5" max="500" value="25" required></label>
            </div>
            <label>Adresse du cabinet <input type="text" name="address" required placeholder="12 rue Exemple, 75001 Paris"></label>
            <label>Présentation (facultatif) <textarea name="bio" maxlength="1000"></textarea></label>
            <label>Email <input type="email" name="email" required autocomplete="email"></label>
            <label>Mot de passe (6 caractères min.) <input type="password" name="password" required minlength="6" autocomplete="new-password"></label>
            <button type="submit" class="btn btn-primary btn-block">Créer mon compte</button>
          </form>
        </div>
      </div>
    </div>`;

  const bindProForm = (formId, errorId, endpoint) => {
    document.getElementById(formId).addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(e.target).entries());
      try {
        const data = await api(`/api/pro/${endpoint}`, { method: 'POST', body: JSON.stringify(body) });
        setSession(data.token, data.doctor);
        toast(`Bienvenue ${data.doctor.title} ${data.doctor.last_name} !`);
        location.hash = '#/pro/agenda';
      } catch (err) {
        const el = document.getElementById(errorId);
        el.textContent = err.message;
        el.classList.remove('hidden');
      }
    });
  };
  bindProForm('form-pro-login', 'pro-login-error', 'login');
  bindProForm('form-pro-register', 'pro-register-error', 'register');
}

function proShell(activeTab, contentHtml) {
  const tabs = [
    ['agenda', 'Agenda'],
    ['horaires', 'Mes horaires'],
    ['profil', 'Mon profil'],
  ];
  return `
    <div class="container section">
      <h2 style="color:var(--navy);margin-bottom:14px">Espace praticien</h2>
      <nav class="pro-tabs">
        ${tabs.map(([slug, label]) =>
          `<a href="#/pro/${slug}" class="pro-tab ${slug === activeTab ? 'active' : ''}">${label}</a>`).join('')}
      </nav>
      ${contentHtml}
    </div>`;
}

function requireDoctorView() {
  if (isDoctor()) return true;
  location.hash = '#/pro';
  return false;
}

async function viewProAgenda() {
  if (!requireDoctorView()) return;
  const appts = await api('/api/pro/appointments');
  const now = new Date();
  const upcoming = appts
    .filter((a) => a.status === 'confirmed' && parseStart(a.start) >= now)
    .sort((a, b) => a.start.localeCompare(b.start));
  const past = appts.filter((a) => !(a.status === 'confirmed' && parseStart(a.start) >= now));

  const card = (a, cancellable) => `
    <article class="appt-card ${a.status}">
      <div class="appt-when">
        <div class="date">${esc(fmtDate(a.start.slice(0, 10)))}</div>
        <div class="time">${esc(a.start.slice(11))}</div>
      </div>
      <div class="appt-patient">
        <div class="name">🧍 ${esc(a.patient_first_name)} ${esc(a.patient_last_name)}</div>
        <div class="contact">✉️ ${esc(a.patient_email)}${a.patient_phone ? ` · 📞 ${esc(a.patient_phone)}` : ''}</div>
        ${a.reason ? `<div class="contact">Motif : ${esc(a.reason)}</div>` : ''}
      </div>
      <span class="appt-status ${a.status}">${a.status === 'confirmed' ? 'Confirmé' : 'Annulé'}</span>
      ${cancellable ? `<button class="btn btn-danger btn-cancel" data-id="${a.id}">Annuler</button>` : ''}
    </article>`;

  app.innerHTML = proShell('agenda', `
    ${appts.length === 0 ? `
      <div class="empty-state"><div class="big">📅</div>Aucun rendez-vous pour le moment.<br>
      Vérifiez que vos horaires de consultation sont bien renseignés dans l'onglet « Mes horaires ».</div>` : ''}
    ${upcoming.length ? `<h3 style="margin-bottom:12px">À venir (${upcoming.length})</h3>${upcoming.map((a) => card(a, true)).join('')}` : ''}
    ${past.length ? `<h3 style="margin:22px 0 12px">Passés ou annulés</h3>${past.map((a) => card(a, false)).join('')}` : ''}
  `);

  app.querySelectorAll('.btn-cancel').forEach((btn) =>
    btn.addEventListener('click', async () => {
      if (!confirm('Annuler ce rendez-vous ? Le patient le verra comme annulé.')) return;
      try {
        await api(`/api/pro/appointments/${btn.dataset.id}`, { method: 'DELETE' });
        toast('Rendez-vous annulé.');
        viewProAgenda();
      } catch (e) {
        toast(e.message, 'error');
      }
    })
  );
}

async function viewProSchedules() {
  if (!requireDoctorView()) return;
  const schedules = await api('/api/pro/schedules');
  const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

  app.innerHTML = proShell('horaires', `
    <div class="pro-card">
      <h3>Mes plages de consultation</h3>
      <p style="color:var(--muted);font-size:0.85rem;margin-bottom:14px">
        Les créneaux proposés aux patients sont générés automatiquement à partir de ces plages.
      </p>
      ${schedules.length === 0
        ? '<div class="empty-state" style="padding:30px"><div class="big">🗓</div>Aucune plage horaire : les patients ne peuvent pas réserver.</div>'
        : `<table class="sched-table">
            <thead><tr><th>Jour</th><th>De</th><th>À</th><th>Durée créneau</th><th></th></tr></thead>
            <tbody>
              ${WEEKDAY_ORDER.flatMap((wd) => schedules.filter((s) => s.weekday === wd)).map((s) => `
                <tr>
                  <td>${DAYS[s.weekday]}</td>
                  <td>${esc(s.start_time)}</td>
                  <td>${esc(s.end_time)}</td>
                  <td>${s.slot_minutes} min</td>
                  <td><button class="btn btn-danger btn-del-sched" data-id="${s.id}">Supprimer</button></td>
                </tr>`).join('')}
            </tbody>
          </table>`}
      <h3 style="margin-top:10px">Ajouter une plage</h3>
      <p id="sched-error" class="form-error hidden"></p>
      <form id="form-sched" class="sched-form">
        <label>Jour
          <select name="weekday">
            ${WEEKDAY_ORDER.map((wd) => `<option value="${wd}">${DAYS[wd]}</option>`).join('')}
          </select>
        </label>
        <label>De <input type="time" name="start_time" value="09:00" required></label>
        <label>À <input type="time" name="end_time" value="12:30" required></label>
        <label>Durée créneau (min)
          <select name="slot_minutes">
            ${[15, 20, 30, 45, 60].map((m) => `<option value="${m}" ${m === 30 ? 'selected' : ''}>${m} min</option>`).join('')}
          </select>
        </label>
        <button type="submit" class="btn btn-primary">Ajouter</button>
      </form>
    </div>`);

  document.getElementById('form-sched').addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target).entries());
    try {
      await api('/api/pro/schedules', { method: 'POST', body: JSON.stringify(body) });
      toast('Plage horaire ajoutée.');
      viewProSchedules();
    } catch (err) {
      const el = document.getElementById('sched-error');
      el.textContent = err.message;
      el.classList.remove('hidden');
    }
  });

  app.querySelectorAll('.btn-del-sched').forEach((btn) =>
    btn.addEventListener('click', async () => {
      if (!confirm('Supprimer cette plage horaire ? Les rendez-vous déjà pris sont conservés.')) return;
      try {
        await api(`/api/pro/schedules/${btn.dataset.id}`, { method: 'DELETE' });
        toast('Plage supprimée.');
        viewProSchedules();
      } catch (e) {
        toast(e.message, 'error');
      }
    })
  );
}

async function viewProProfile() {
  if (!requireDoctorView()) return;
  const { doctor } = await api('/api/pro/me');

  app.innerHTML = proShell('profil', `
    <div class="pro-card" style="max-width:560px">
      <h3>${esc(doctor.title)} ${esc(doctor.first_name)} ${esc(doctor.last_name)} — ${esc(doctor.specialty || '')}</h3>
      <p id="profile-error" class="form-error hidden"></p>
      <form id="form-profile">
        <label>Présentation <textarea name="bio" maxlength="1000">${esc(doctor.bio || '')}</textarea></label>
        <div class="form-row">
          <label>Tarif (€) <input type="number" name="price" min="5" max="500" value="${doctor.price}"></label>
          <label>Secteur <input type="text" name="sector" value="${esc(doctor.sector)}"></label>
        </div>
        <label>Adresse du cabinet <input type="text" name="address" value="${esc(doctor.address)}"></label>
        <div class="form-row">
          <label>Ville <input type="text" name="city" value="${esc(doctor.city)}"></label>
          <label>Langues <input type="text" name="languages" value="${esc(doctor.languages)}"></label>
        </div>
        <button type="submit" class="btn btn-primary">Enregistrer</button>
      </form>
    </div>`);

  document.getElementById('form-profile').addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target).entries());
    try {
      const data = await api('/api/pro/profile', { method: 'PUT', body: JSON.stringify(body) });
      setSession(state.token, data.doctor);
      toast('Profil mis à jour ✅');
    } catch (err) {
      const el = document.getElementById('profile-error');
      el.textContent = err.message;
      el.classList.remove('hidden');
    }
  });
}

// ---------- Routeur ----------

async function router() {
  const hash = location.hash || '#/';
  const [path, query] = hash.slice(1).split('?');
  const params = new URLSearchParams(query || '');
  try {
    if (path === '/' || path === '') await viewHome();
    else if (path === '/recherche') await viewSearch(params);
    else if (path.startsWith('/praticien/')) await viewDoctor(path.split('/')[2], params);
    else if (path === '/rendez-vous') await viewAppointments();
    else if (path === '/pro') await viewPro();
    else if (path === '/pro/agenda') await viewProAgenda();
    else if (path === '/pro/horaires') await viewProSchedules();
    else if (path === '/pro/profil') await viewProProfile();
    else await viewHome();
  } catch (e) {
    app.innerHTML = `<div class="container section"><div class="empty-state"><div class="big">⚠️</div>${esc(e.message)}</div></div>`;
  }
  window.scrollTo(0, 0);
}

// ---------- Initialisation ----------

window.addEventListener('hashchange', router);

document.getElementById('btn-login').addEventListener('click', () => openAuth('login'));
document.getElementById('btn-register').addEventListener('click', () => openAuth('register'));
document.getElementById('btn-logout').addEventListener('click', () => logout());
document.getElementById('auth-close').addEventListener('click', closeAuth);
document.getElementById('tab-login').addEventListener('click', () => switchAuthTab('login'));
document.getElementById('tab-register').addEventListener('click', () => switchAuthTab('register'));
document.getElementById('form-login').addEventListener('submit', (e) => {
  e.preventDefault();
  handleAuthSubmit(e.target, 'login');
});
document.getElementById('form-register').addEventListener('submit', (e) => {
  e.preventDefault();
  handleAuthSubmit(e.target, 'register');
});
document.getElementById('booking-close').addEventListener('click', closeBooking);
document.getElementById('form-booking').addEventListener('submit', (e) => {
  e.preventDefault();
  confirmBooking(e.target);
});
document.querySelectorAll('.modal-backdrop').forEach((el) =>
  el.addEventListener('click', (e) => {
    if (e.target === el) el.classList.add('hidden');
  })
);

// Vérifie que la session stockée est toujours valide
if (state.token) {
  const check = isDoctor()
    ? api('/api/pro/me').then((d) => (state.user = d.doctor))
    : api('/api/auth/me').then((d) => (state.user = d.user));
  check.then(renderNav).catch(() => {});
}

renderNav();
router();
