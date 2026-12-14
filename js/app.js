import { firebaseConfig } from './firebase-config.js';
import { firebaseStore, lokalerStore } from './store.js';
import * as P from './plan.js';

const appEl = document.getElementById('app');
const syncEl = document.getElementById('sync');
const abmeldenEl = document.getElementById('abmelden');

const z = {
  store: null,
  user: null,
  grows: [],
  growId: lese('growId'),
  eintraege: [],
  grundwerte: null,
  wasser: null,
  mischZu: lese('mischZu') === '1',
  tab: 'heute', // beim Öffnen immer bei "Heute" des zuletzt gewählten Grows starten
  sync: { ausCache: false, ausstehend: false },
  neuerGrow: false,
  bearbeite: null, // Eintrag, der gerade bearbeitet wird
  meldung: null,
  renderAusstehend: false,
  anzuchtBlau: lese('anzuchtBlau') === '1',
  messwerte: {},
  licht: {},
  feedback: [],
  anfragen: [],
  freigaben: [],
  gesperrte: [],
  zugang: 'pruefe',
  feedbackDanke: false,
  messOffen: null, // Woche, deren Messwert-Eingabe offen ist
};
let abos = [];
let eintragAbo = null;

function lese(k) { try { return localStorage.getItem('dp-' + k); } catch { return null; } }
function merke(k, v) { try { localStorage.setItem('dp-' + k, v); } catch { /* egal */ } }
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const zahl = (x) => P.zahlDe(x);
const heute = () => P.heuteIso();
const aktuellerGrow = () => z.grows.find((g) => g.id === z.growId) || null;
// Admin ist, wer das Feedback lesen darf. Das entscheiden allein die Firestore-Regeln,
// so steht keine Admin-Adresse öffentlich im Code.
const istAdmin = () => z.store && (z.store.modus === 'demo' || z.adminOk);
const istGabe = (e) => e.art !== 'ereignis' && e.art !== 'notiz';
const gaben = () => z.eintraege.filter(istGabe);

// ---------- Darstellung: dunkel ist voreingestellt ----------
function setzeAnsicht(a) {
  document.documentElement.dataset.ansicht = a === 'hell' ? 'hell' : 'dunkel';
  merke('ansicht', document.documentElement.dataset.ansicht);
}
setzeAnsicht(lese('ansicht') || 'dunkel');

// ---------- Start ----------
async function start() {
  // Installieren als App (Chrome/Edge am Desktop und Android bieten das an)
  window.addEventListener('beforeinstallprompt', (ev) => { ev.preventDefault(); z.installEvent = ev; render(); });
  window.addEventListener('appinstalled', () => { z.installEvent = null; z.installiert = true; render(); });
  if ('serviceWorker' in navigator) {
    // Updates: beim Öffnen und beim Zurückkehren zur App nach einer neuen Version schauen,
    // eine neue Version übernimmt sofort und die Seite lädt einmal neu
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
      const pruefe = () => reg.update().catch(() => {});
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') pruefe(); });
      setInterval(pruefe, 30 * 60 * 1000);
    }).catch((e) => console.warn('Service Worker', e));
    let neuGeladen = false;
    const hatteSteuerung = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hatteSteuerung || neuGeladen) return;
      // nicht mitten in einer Eingabe neu laden
      const aktiv = document.activeElement;
      if (aktiv && aktiv.closest && aktiv.closest('form[data-form]')) return;
      neuGeladen = true;
      location.reload();
    });
  }
  window.addEventListener('online', zeigeSync);
  window.addEventListener('offline', zeigeSync);
  try {
    z.store = firebaseConfig
      ? await firebaseStore(firebaseConfig, (s) => { z.sync = s.fehler ? { ...z.sync, ...s } : { ...s, fehler: z.sync && z.sync.fehler }; zeigeSync(); })
      : lokalerStore();
  } catch (e) {
    console.error(e);
    appEl.innerHTML = `<div class="karte"><h1>Keine Verbindung</h1>
      <p>Die App konnte beim ersten Start nicht geladen werden. Einmal mit Internet öffnen, danach funktioniert sie auch offline.</p></div>`;
    return;
  }
  zeigeSync();
  // Kommt man über einen Link aus einer Firebase-E-Mail, zuerst diesen erledigen
  const q = new URLSearchParams(location.search);
  if (q.get('mode') && q.get('oobCode') && z.store.modus === 'firebase') {
    z.aktion = { modus: q.get('mode'), code: q.get('oobCode'), zustand: 'laeuft' };
    history.replaceState(null, '', location.pathname);
    starteAktion();
  }
  // Rückkehr von der Firebase-Bestätigungsseite ("Weiter")
  else if (q.get('bestaetigt')) { z.aktion = { modus: 'verifyEmail', zustand: 'fertig' }; history.replaceState(null, '', location.pathname); }
  else if (q.get('passwort')) {
    z.aktion = { modus: 'resetPassword', zustand: 'fertig' }; history.replaceState(null, '', location.pathname);
    // Nach dem Zurücksetzen ist eine noch gespeicherte alte Sitzung ungültig: abmelden, damit man sich mit dem neuen Passwort anmeldet
    if (z.store.modus === 'firebase') { try { await z.store.abmelden(); } catch (e) { console.warn(e); } }
  }
  z.store.onUser((u) => {
    abos.forEach((f) => f && f()); abos = [];
    if (eintragAbo) { eintragAbo(); eintragAbo = null; }
    z.user = u;
    abmeldenEl.hidden = !u || z.store.modus === 'demo';
    // ohne Anmeldung keine Menüknöpfe zeigen
    const nav = document.querySelector('.kopf-nav'); if (nav) nav.hidden = !u;
    const fb = document.getElementById('feedback'); if (fb) fb.hidden = !u;
    if (!u) { const grund = z.abmeldeGrund || ''; z.abmeldeGrund = null; renderLogin(grund); return; }
    // Zugang prüfen: freigeschaltet (Eintrag in "freigaben") oder Admin (darf Feedback lesen)
    z.adminOk = false; z.zugang = z.store.modus === 'demo' ? 'ok' : 'pruefe';
    let freigabe = null, gesperrt = null, adminAntwort = false, gestartet = false, auto = null;
    // automatische Freischaltung zählt nur mit bestätigter E-Mail (Google-Konten sind immer bestätigt)
    const autoOk = () => auto === true && u.bestaetigt !== false;
    const entscheide = () => {
      // Zugang wurde während der Sitzung entfernt oder gesperrt: automatisch abmelden
      if (gestartet) {
        if (!z.adminOk && z.store.modus !== 'demo' && ((freigabe === false && auto === false) || gesperrt === true)) {
          z.abmeldeGrund = gesperrt === true ? 'Dein Zugang wurde gesperrt.' : 'Dein Zugang wurde vom Admin entfernt.';
          z.store.abmelden().catch(() => {});
        }
        return;
      }
      if (z.adminOk || z.store.modus === 'demo' || ((freigabe === true || autoOk()) && gesperrt === false)) { gestartet = true; z.zugang = 'ok'; starteDaten(); render(true); return; }
      if (gesperrt === true && adminAntwort) { z.zugang = 'gesperrt'; render(true); return; }
      if (freigabe === false && auto !== null && !autoOk() && gesperrt === false && adminAntwort) {
        if (z.zugang !== 'wartet') {
          z.zugang = 'wartet';
          // Neue Anfrage: Admin per ntfy benachrichtigen (ohne E-Mail-Adresse in der Nachricht)
          z.store.sendeAnfrage(u.email || '').then(async (neu) => {
            if (!neu) return;
            const kanal = await z.store.leseNtfy();
            if (kanal) ntfySenden(kanal, 'Jemand wartet auf Freischaltung. Unter Einstellungen → Nutzer freischalten.').catch(() => {});
          }).catch(() => {});
        }
        render(true);
      }
    };
    abos.push(z.store.onFeedback((f) => { z.adminOk = true; adminAntwort = true; z.feedback = f; entscheide(); render(); }, () => { adminAntwort = true; entscheide(); }));
    abos.push(z.store.onFreigabe(u.email || '', (ja) => { freigabe = ja; entscheide(); }, () => { freigabe = false; entscheide(); }));
    abos.push(z.store.onZugang((ja) => { auto = ja; z.autoFreigabe = ja; entscheide(); }, () => { auto = false; entscheide(); }));
    abos.push(z.store.onGesperrt(u.email || '', (ja) => { gesperrt = ja; if (!ja && z.zugang === 'gesperrt') z.zugang = 'pruefe'; entscheide(); }, () => { gesperrt = false; entscheide(); }));
    if (z.store.modus === 'demo') entscheide();
    render(true);
  });
}

// Daten erst laden, wenn der Zugang freigeschaltet ist
function starteDaten() {
    const fehler = (e) => { console.error(e); z.meldung = 'Keine Berechtigung für die Datenbank. Bitte beim Betreiber der App melden.'; render(true); };
    abos.push(z.store.onGrows((liste) => {
      z.grows = liste;
      if (!aktuellerGrow()) waehleGrow(liste[0] ? liste[0].id : null, false);
      // Nach dem Anmelden ist der zuletzt gewählte Grow schon gesetzt, aber sein Protokoll noch nicht abonniert
      else if (!eintragAbo) waehleGrow(z.growId, false);
      render();
    }, fehler));
    abos.push(z.store.onGrundwerte((gw) => { z.grundwerte = gw; z.gwGeladen = true; render(); }, fehler));
    abos.push(z.store.onWasser((w) => { z.wasser = w; z.wasserGeladen = true; render(); }, fehler));
    abos.push(z.store.onMesswerte((m) => { z.messwerte = m || {}; render(); }, fehler));
    abos.push(z.store.onLicht((l) => { z.licht = l || {}; render(); }, fehler));
    if (istAdmin()) {
      abos.push(z.store.onAnfragen((a) => { z.anfragen = a; render(); }, () => {}));
      abos.push(z.store.onFreigaben((f) => { z.freigaben = f; render(); }, () => {}));
      abos.push(z.store.onGesperrte((g) => { z.gesperrte = g; render(); }, () => {}));
      abos.push(z.store.onNtfy((k) => { z.ntfy = k; render(); }, () => {}));
    }
}

function waehleGrow(id, neuZeichnen = true) {
  z.growId = id;
  if (id) merke('growId', id);
  if (eintragAbo) { eintragAbo(); eintragAbo = null; }
  z.eintraege = [];
  z.bearbeite = null;
  if (id) eintragAbo = z.store.onEintraege(id, (liste) => { z.eintraege = liste; render(); });
  if (neuZeichnen) render(true);
}

function zeigeSync() {
  if (!z.store) return;
  let text, art;
  if (z.store.modus === 'demo') { text = 'Demo-Modus'; art = 'demo'; }
  else if (z.sync.fehler) { text = `Speichern fehlgeschlagen (${z.sync.fehler}). Bitte Seite neu laden.`; art = 'fehler'; }
  else if (!navigator.onLine) { text = 'Offline – wird später abgeglichen'; art = 'offline'; }
  else if (z.sync.ausstehend) { text = 'Wird gespeichert …'; art = 'speichert'; }
  else { text = 'Synchronisiert'; art = 'ok'; }
  syncEl.innerHTML = `<span class="punkt ${art}"></span><span class="synctext">${text}</span>`;
  syncEl.title = text;
}

// ---------- Zeichnen ----------
// Während jemand in einem Formular tippt, nicht neu zeichnen (sonst gehen Eingaben verloren).
function render(erzwingen = false) {
  const aktiv = document.activeElement;
  if (!erzwingen && aktiv && aktiv.closest && aktiv.closest('form[data-form]')) {
    z.renderAusstehend = true;
    return;
  }
  z.renderAusstehend = false;
  if (z.aktion) { renderAktion(); return; }
  if (!z.user) { renderLogin(); return; }
  if (z.zugang === 'pruefe') { appEl.innerHTML = '<p class="laedt">Zugang wird geprüft …</p>'; return; }
  if (z.zugang === 'gesperrt') {
    appEl.innerHTML = `<div class="karte anmeldung"><h1>Zugang gesperrt</h1>
      <p>Der Zugang für ${esc(z.user.email || '')} ist gesperrt. Wende dich an die Person, die dir die App gezeigt hat.</p>
      <div class="knopfreihe"><button class="zweit" data-aktion="abmelden">Abmelden</button></div></div>`;
    return;
  }
  if (z.zugang === 'wartet') {
    appEl.innerHTML = `<div class="karte anmeldung"><h1>Fast geschafft</h1>
      <p>Hallo ${esc(z.user.email || '')}, dein Konto ist angelegt. Dein Zugang muss aber noch freigeschaltet werden.</p>
      <p class="klein">Sobald das passiert ist, geht es hier automatisch weiter. Du kannst die Seite offen lassen oder später wiederkommen.</p>
      ${z.user.bestaetigt === false ? `<p class="klein">Wir haben dir außerdem eine E-Mail geschickt, um deine Adresse zu bestätigen. Nichts bekommen? Schau im Spam-Ordner nach oder <button class="link-knopf" data-aktion="bestaetigung">schick sie noch einmal</button>.</p>` : ''}
      ${z.bestaetigungGesendet ? '<p class="hinweis">Die Bestätigungs-E-Mail ist noch einmal unterwegs.</p>' : ''}
      <div class="knopfreihe"><button class="zweit" data-aktion="abmelden">Abmelden</button></div></div>`;
    return;
  }
  renderHaupt();
}
document.addEventListener('focusout', () => {
  setTimeout(() => {
    const aktiv = document.activeElement;
    if (z.renderAusstehend && !(aktiv && aktiv.closest && aktiv.closest('form[data-form]'))) render();
  }, 250);
});

// ---------- Links aus E-Mails ----------
async function starteAktion() {
  const a = z.aktion;
  try {
    if (a.modus === 'verifyEmail') {
      await z.store.aktionAnwenden(a.code);
      a.zustand = 'fertig';
    } else if (a.modus === 'resetPassword') {
      a.email = await z.store.resetPruefen(a.code);
      a.zustand = 'formular';
    } else {
      a.zustand = 'unbekannt';
    }
  } catch (e) {
    console.warn(e);
    a.zustand = 'fehler';
  }
  render(true);
}

function renderAktion() {
  const a = z.aktion;
  const weiter = '<div class="knopfreihe"><button data-aktion="aktion-ende">Weiter</button></div>';
  let html = '';
  if (a.zustand === 'laeuft') html = '<p class="laedt">Einen Moment …</p>';
  else if (a.modus === 'verifyEmail' && a.zustand === 'fertig') {
    html = `<h1>E-Mail-Adresse bestätigt</h1>
      <p>Danke, deine E-Mail-Adresse ist jetzt bestätigt.</p>
      <p>Jetzt muss dein Zugang nur noch vom Admin freigeschaltet werden. Sobald das passiert ist, kannst du den Düngeplaner benutzen. Du kannst dich schon anmelden, dann siehst du direkt, wann es losgeht.</p>${weiter}`;
  } else if (a.modus === 'resetPassword' && a.zustand === 'formular') {
    html = `<form id="resetform" data-form="reset">
      <h1>Neues Passwort</h1>
      <p class="klein">Für ${esc(a.email || '')}</p>
      <label for="pw">Neues Passwort (mindestens 6 Zeichen)</label>
      <input id="pw" name="pw" type="password" autocomplete="new-password" minlength="6" required>
      <label for="pw2">Passwort wiederholen</label>
      <input id="pw2" name="pw2" type="password" autocomplete="new-password" minlength="6" required>
      ${a.meldung ? `<p class="fehler">${esc(a.meldung)}</p>` : ''}
      <div class="knopfreihe"><button type="submit">Passwort speichern</button></div>
    </form>`;
  } else if (a.modus === 'resetPassword' && a.zustand === 'fertig') {
    html = `<h1>Passwort geändert</h1><p>Du kannst dich jetzt mit deinem neuen Passwort anmelden.</p>${weiter}`;
  } else {
    html = `<h1>Link nicht mehr gültig</h1>
      <p>Der Link ist abgelaufen oder wurde schon benutzt. Melde dich einfach an. Brauchst du einen neuen Link, kannst du ihn dort anfordern.</p>${weiter}`;
  }
  appEl.innerHTML = `<div class="karte anmeldung">${html}</div>`;
}

// Anmelden, Registrieren und Passwort vergessen als getrennte Ansichten
function renderLogin(meldung = '', modus = z.loginModus || 'anmelden', gut = false) {
  z.loginModus = modus;
  const msg = meldung ? `<p class="${gut ? 'hinweis' : 'fehler'}">${esc(meldung)}</p>` : '';
  const emailWert = esc(z.loginEmail || '');
  if (modus === 'registrieren') {
    appEl.innerHTML = `<form class="karte anmeldung" id="registrieren">
      <h1>Konto erstellen</h1>
      <label for="email">E-Mail</label>
      <input id="email" name="email" type="email" autocomplete="username" value="${emailWert}" required>
      <label for="pw">Passwort (mindestens 6 Zeichen)</label>
      <input id="pw" name="pw" type="password" autocomplete="new-password" minlength="6" required>
      <label for="pw2">Passwort wiederholen</label>
      <input id="pw2" name="pw2" type="password" autocomplete="new-password" minlength="6" required>
      ${msg}
      <div class="knopfreihe"><button type="submit">Konto erstellen</button></div>
      <p class="klein">Du bekommst eine E-Mail, um deine Adresse zu bestätigen. Danach muss dein Zugang noch freigeschaltet werden.</p>
      <div class="trenner"><span>oder</span></div>
      <button type="button" class="google breit" data-login="google"><span class="g">G</span> Mit Google anmelden</button>
      <p><button type="button" class="link-knopf" data-login="anmelden">Ich habe schon ein Konto: anmelden</button></p>
    </form>`;
    return;
  }
  if (modus === 'vergessen') {
    appEl.innerHTML = `<form class="karte anmeldung" id="vergessen">
      <h1>Passwort vergessen</h1>
      <p class="klein">Gib deine E-Mail-Adresse ein. Du bekommst einen Link, mit dem du ein neues Passwort festlegen kannst.</p>
      <label for="email">E-Mail</label>
      <input id="email" name="email" type="email" autocomplete="username" value="${emailWert}" required>
      ${msg}
      <div class="knopfreihe"><button type="submit">Link schicken</button></div>
      <p><button type="button" class="link-knopf" data-login="anmelden">Zurück zur Anmeldung</button></p>
    </form>`;
    return;
  }
  appEl.innerHTML = `<form class="karte anmeldung" id="login">
    <h1>Anmelden</h1>
    <label for="email">E-Mail</label>
    <input id="email" name="email" type="email" autocomplete="username" value="${emailWert}" required>
    <label for="pw">Passwort</label>
    <input id="pw" name="pw" type="password" autocomplete="current-password" minlength="6" required>
    ${msg}
    <div class="knopfreihe"><button type="submit">Anmelden</button></div>
    <p><button type="button" class="link-knopf" data-login="vergessen">Passwort vergessen?</button></p>
    <div class="trenner"><span>oder</span></div>
    <button type="button" class="google breit" data-login="google"><span class="g">G</span> Mit Google anmelden</button>
    <p class="klein">Ohne eigenes Passwort, auf Handy und PC mit demselben Google-Konto.</p>
    <div class="trenner"><span>Noch kein Konto?</span></div>
    <button type="button" class="zweit breit" data-login="registrieren">Neues Konto mit E-Mail erstellen</button>
  </form>`;
}

const fehlertext = (e) => {
  const c = (e && e.code) || '';
  if (c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('user-not-found')) return z.user ? 'Das bisherige Passwort stimmt nicht.' : 'E-Mail oder Passwort falsch.';
  if (c.includes('email-already-in-use')) return 'Für diese E-Mail gibt es schon ein Konto.';
  if (c.includes('weak-password')) return 'Das Passwort braucht mindestens 6 Zeichen.';
  if (c.includes('invalid-email')) return 'Das sieht nicht nach einer gültigen E-Mail-Adresse aus.';
  if (c.includes('too-many-requests')) return 'Zu viele Versuche. Bitte kurz warten und dann noch einmal probieren.';
  if (c.includes('network')) return 'Keine Internetverbindung. Die erste Anmeldung braucht Internet.';
  return 'Das hat nicht geklappt: ' + (e && e.message ? e.message : c);
};

// Stand dieser Version, wird bei jedem Update angepasst
const STAND = '14.12.2026, 19:35';
const GROW_TABS = [['heute', 'Heute'], ['plan', 'Plan'], ['licht', 'Licht'], ['protokoll', 'Protokoll']];
const EINST_TABS = [['lampen', 'Lampen'], ['wasser', 'Wasser'], ['grundwerte', 'Dünger'], ['konto', 'Konto']];
const einstTabs = () => (istAdmin() && z.store.modus !== 'demo' || z.store.modus === 'demo' ? [...EINST_TABS, ['nutzer', 'Nutzer']] : EINST_TABS);
const istEinst = () => einstTabs().some(([k]) => k === z.tab);

function markiereKopf() {
  const an = (id, aktiv) => { const el = document.getElementById(id); if (el) el.classList.toggle('aktiv-kopf', aktiv); };
  an('anleitung', z.tab === 'anleitung');
  an('einstellungen', istEinst());
  // offene Anfragen als roter Punkt (nur Admin)
  const n = istAdmin() ? z.anfragen.length : 0;
  const knopf = document.getElementById('einstellungen');
  if (knopf) {
    let p = knopf.querySelector('.zaehler');
    if (n && !p) { knopf.insertAdjacentHTML('beforeend', '<span class="zaehler"></span>'); p = knopf.querySelector('.zaehler'); }
    if (p) { if (n) p.textContent = n; else p.remove(); }
  }
}

function renderHaupt() {
  markiereKopf();
  if (!aktuellerGrow() && z.grows.length) { waehleGrow(z.grows[0].id, false); }
  const grow = aktuellerGrow();
  const zeigeNeu = z.neuerGrow || !z.grows.length;
  let html = '';
  if (z.meldung) html += `<div class="hinweis">${esc(z.meldung)}</div>`;

  if (z.tab === 'feedback') {
    html += `<div class="leiste"><button class="zweit" data-aktion="zurueck">‹ Zurück zum Grow</button></div>` + tabFeedback();
    appEl.innerHTML = html;
    return;
  }

  // Anleitung: eigene Seite, kein Teil der Einstellungen
  if (z.tab === 'anleitung') {
    const teil = z.anleitungTeil === 'hintergrund' ? 'hintergrund' : 'stamm';
    html += `<div class="leiste"><button class="zweit" data-aktion="zurueck">‹ Zurück zum Grow</button></div>
      <nav class="tabs gleich"><button data-aktion="anleitung-teil" data-teil="stamm" class="${teil === 'stamm' ? 'aktiv' : ''}">Stammlösungen</button><button data-aktion="anleitung-teil" data-teil="hintergrund" class="${teil === 'hintergrund' ? 'aktiv' : ''}">Hintergrundwissen</button></nav>`
      + (teil === 'hintergrund' ? tabHintergrund() : tabAnleitung());
    appEl.innerHTML = html;
    return;
  }

  // Einstellungen: gelten fürs ganze Konto, eigene Navigation
  if (istEinst()) {
    html += `<div class="leiste"><button class="zweit" data-aktion="zurueck">‹ Zurück zum Grow</button><h1 style="margin:0">Einstellungen</h1></div>
      <div class="leiste"><span class="klein">Darstellung</span><span class="ansicht">
        <button data-aktion="ansicht" data-wert="dunkel" class="${document.documentElement.dataset.ansicht !== 'hell' ? 'an' : ''}">Dunkel</button>
        <button data-aktion="ansicht" data-wert="hell" class="${document.documentElement.dataset.ansicht === 'hell' ? 'an' : ''}">Hell</button></span>
        ${istAlsApp() ? '' : '<button class="zweit mini-breit" data-aktion="installieren">Als App installieren</button>'}</div>
      ${z.installHilfe && !istAlsApp() ? installKarte() : ''}
      <nav class="tabs">${einstTabs().map(([k, t]) => `<button data-tab="${k}" class="${z.tab === k ? 'aktiv' : ''}">${t}${k === 'nutzer' && z.anfragen.length ? `<span class="zaehler">${z.anfragen.length}</span>` : ''}</button>`).join('')}</nav>`;
    if (z.tab === 'lampen') html += tabLampen();
    if (z.tab === 'wasser') html += tabWasser();
    if (z.tab === 'grundwerte') html += tabGrundwerte();
    if (z.tab === 'nutzer') html += tabNutzer();
    if (z.tab === 'konto') html += tabKonto();
    appEl.innerHTML = html;
    return;
  }

  if (z.grows.length) {
    html += `<div class="leiste">
      <select id="growwahl" aria-label="Grow wählen">
        ${z.grows.map((g) => `<option value="${esc(g.id)}" ${g.id === z.growId ? 'selected' : ''}>${esc(g.name || 'Ohne Namen')} (${g.typ === 'auto' ? 'Auto' : 'Photo'})${g.abgeschlossen ? ' ✓' : ''}</option>`).join('')}
      </select>
      ${zeigeNeu ? '' : `<button class="zweit ${z.tab === 'grow' ? 'aktiv-knopf' : ''}" data-tab="grow" title="Daten dieses Grows ändern">Daten ändern</button>`}
      <button class="zweit" data-aktion="neu">+ Neu</button>
    </div>`;
  }

  // Ersteinrichtung: 1. Dünger, 2. Wasser, 3. erster Grow
  const ersterStart = !z.grows.length;
  const duengerOffen = z.gwGeladen && !(z.grundwerte && z.grundwerte.duenger && z.grundwerte.duenger.gefragt);
  const wasserOffen = ersterStart && !duengerOffen && z.wasserGeladen && !(z.wasser && z.wasser.ca != null && z.wasser.ca !== '') && !z.wasserSpaeter;
  if (duengerOffen) {
    html += (ersterStart ? einrichtungSchritte(1) : '') + duengerFrage();
    if (ersterStart) { appEl.innerHTML = html; return; }
  } else if (wasserOffen) {
    html += einrichtungSchritte(2) + tabWasser(true) + `<div class="knopfreihe"><button class="zweit" data-aktion="wasser-spaeter">Später eintragen</button></div>`;
    appEl.innerHTML = html;
    return;
  }

  if (zeigeNeu) {
    if (ersterStart) {
      html += einrichtungSchritte(3);
      const h = P.haerte(z.wasser);
      if (h && h.verschnitt < 100 && P.leitungsAnteil(z.wasser) === 1) html += `<p class="hinweis klein">Dein Wasser ist ${h.stufe} (${zahl(h.gh)} °dH). Empfehlung: ${h.verschnitt} % Leitungswasser und ${100 - h.verschnitt} % Osmose-, Regen- oder destilliertes Wasser. Einstellen kannst du das jederzeit unter Einstellungen → Wasser.</p>`;
    }
    // Bisherige Eingaben bleiben erhalten, auch wenn die Seite zwischendurch neu gezeichnet wird
    html += `<h1>Neuer Grow</h1>` + growFormular({
      typ: 'photo', bluetedauer: P.BLUETEDAUER.photo.standard, calcium: P.calciumQuelle({ calcium: 'auto' }, z.grundwerte) || 'auto', erde: 'unbekannt', kanne: 5, start: heute(), startProzent: 100,
      ...(z.neuEntwurf || {}),
    }, true);
    appEl.innerHTML = html;
    return;
  }

  if (z.tab !== 'grow' && !GROW_TABS.some(([k]) => k === z.tab)) z.tab = 'heute';
  html += `<nav class="tabs gleich">${GROW_TABS.map(([k, t]) => `<button data-tab="${k}" class="${z.tab === k ? 'aktiv' : ''}">${t}</button>`).join('')}</nav>`;

  if (z.tab === 'heute') html += tabHeute(grow);
  if (z.tab === 'plan') html += tabPlan(grow);
  if (z.tab === 'protokoll') html += tabProtokoll(grow);
  if (z.tab === 'grow') html += `<h1>Daten ändern</h1>` + growFormular(grow, false);
  if (z.tab === 'licht') html += tabLicht(grow);
  appEl.innerHTML = html;
}

// Fortschrittsanzeige der Ersteinrichtung
function einrichtungSchritte(n) {
  const s = ['Dünger', 'Wasser', 'Erster Grow'];
  return `<div class="einrichtung">${s.map((t, i) => `<span class="${i + 1 < n ? 'fertig' : i + 1 === n ? 'jetzt' : ''}">${i + 1 < n ? '✓' : `${i + 1}.`} ${t}</span>`).join('<span class="pfeil">›</span>')}</div>`;
}

// Beim ersten Mal fragen, welche Dünger vorhanden sind
const DUENGER_LISTE = [
  ['calcinit', 'YaraLiva Calcinit', 'Calcium'], ['calmag_canna', 'Canna CalMag Agent', 'Calcium'],
  ['calmag_biobizz', 'BioBizz CalMag', 'Calcium'], ['calmag_ghe', 'GHE / Terra Aquatica Calcium Magnesium', 'Calcium'],
  ['bittersalz', 'Bittersalz (Magnesiumsulfat)', 'Magnesium'],
];
function duengerFrage() {
  if (!z.vorratEntwurf) {
    const d = (z.grundwerte && z.grundwerte.duenger) || {};
    z.vorratEntwurf = Object.fromEntries(DUENGER_LISTE.map(([k]) => [k, !!d[k]]));
  }
  return `<div class="karte frage-karte"><h1>Welche Dünger besitzt du neben Hakaphos Blau, Hakaphos Rot und MKP?</h1>
    <p>Hak an, was du davon zu Hause hast. Die App stellt dann für jeden Grow das Passende ein und rechnet die Mengen danach.</p>
    ${DUENGER_LISTE.map(([k, name]) => `<label class="check"><input type="checkbox" data-aktion="vorrat-entwurf" data-duenger="${k}" ${z.vorratEntwurf[k] ? 'checked' : ''}>${esc(name)}</label>`).join('')}
    <p class="klein">Nichts davon? Dann einfach so bestätigen. Ändern kannst du das später unter Einstellungen → Dünger.</p>
    <div class="knopfreihe"><button data-aktion="vorrat-fertig">Passt so</button></div></div>`;
}

function caName(c) { const q = P.CALCIUM_QUELLEN[P.quelleNormal(c)]; return q ? q.name : 'Calcium'; }
// Calcium-Quelle, die ein Grow gerade tatsächlich nutzt (bei "Automatisch" von der App gewählt)
function quelleVon(grow) { return P.calciumQuelle(grow, z.grundwerte); }
// gespeicherte Wahl eines Grows (ohne Rückfall), für "aufgebraucht"
function quelleVonRoh(grow) { const q = P.quelleNormal(grow.calcium); return q === 'auto' ? quelleVon(grow) : q; }

function wasserHinweis() {
  const w = P.wasserWirksam(z.wasser);
  if (w.eigen) return '';
  return `<div class="hinweis">Deine Wasserwerte fehlen noch. Gerechnet wird mit einer Annahme (Calcium ${P.WASSER_ANNAHME.ca} mg/l).
    <button class="link-knopf" data-tab="wasser">Wasserwerte eintragen</button></div>`;
}

function tabHeute(grow) {
  const s = P.status(grow, z.grundwerte, heute(), z.wasser);
  let h = wasserHinweis();
  if (s.zustand === 'keinDatum') return h + `<div class="karte">Trag unter <button class="link-knopf" data-tab="grow">Daten ändern</button> das Startdatum ein.</div>`;
  const e = s.plan.eckdaten;
  const kanne = Number(grow.kanne) || 5;
  let status;
  if (s.zustand === 'anzucht') {
    status = `<div class="karte"><div class="phase">Sämling / Steckling im Zwischentopf</div><div class="woche">Tag ${s.tag}</div>
      <p class="klein">${esc(P.erdeVon(grow).name === P.ERDEN.unbekannt.name ? 'Die Erde' : P.erdeVon(grow).name)} ist vorgedüngt, meist reicht Wasser mit pH 6,2–6,5. Werden die Blätter hell, den Haken in der Blau-Spalte setzen, dann wird beim Gießen schwach Blau mit eingetragen. Umtopfen in den Endtopf, wenn die Wurzeln 3–4 Tage unten sichtbar sind.</p>
      ${heuteGegossen()}</div>`;
  } else if (s.zustand === 'ernte') {
    status = `<div class="karte"><div class="phase">Ernte &amp; Curing</div><p>Die geplante Blütezeit ist vorbei (Ernte ca. ${P.datumDe(P.isoAus(e.ernte))}). Jetzt ernten, trocknen und im Glas reifen lassen (Curing, etwa 3–6 Wochen).</p>
      <p class="klein">Nach dem Trocknen: <button class="link-knopf" data-tab="grow">Ertrag und Bewertung eintragen</button></p></div>`;
  } else {
    const ph = s.phase;
    const k = ph.proKanne;
    const pl = ph.proLiter;
    const dose = (name, wert, proL, klasse = '') => `<div class="dose ${klasse} ${wert ? '' : 'null'}">
        <div class="name">${name}</div><div class="wert">${wert ? `${zahl(wert)}<small> ml</small>` : '–'}</div>
        <div class="einheit">${wert ? `je ${zahl(kanne)} L · ${zahl(proL)} ml/L` : 'nichts'}</div></div>`;
    const geschaetzt = [];
    if (e.sGeschaetzt) geschaetzt.push('Umstellung auf 12/12');
    if (e.bGeschaetzt) geschaetzt.push('erste Blütenansätze');
    const letzte = gaben()[0];
    let letzteHtml = '';
    if (letzte) {
      const tage = P.tagAus(heute()) - P.tagAus(letzte.datum);
      letzteHtml = `<p class="klein">Letzte Gabe: ${P.datumDe(letzte.datum)}${tage === 0 ? ' (heute)' : tage > 0 ? ` (vor ${tage} Tag${tage === 1 ? '' : 'en'})` : ''}</p>`;
    }
    status = `<div class="karte">
      <div class="status-kopf">
        <div><div class="phase">${esc(ph.name)}</div><div class="woche">${esc(s.woche)}</div></div>
        <div class="klein">Ernte ca. ${P.datumDe(P.isoAus(e.ernte))}${e.bGeschaetzt ? ' (geschätzt)' : ''}<br>noch ${s.tageBisErnte} Tage</div>
      </div>
      <div class="dosen ${k.bittersalz ? 'fuenf' : ''}">
        ${dose('Hakaphos Blau', k.blau, pl.blau, 'blau')}
        ${dose('Hakaphos Rot', k.rot, pl.rot, 'rot')}
        ${dose('MKP', k.mkp, pl.mkp, 'mkp')}
        ${ph.calcium ? dose(caName(ph.calcium), k.calcium, pl.calcium, 'ca') : ''}
        ${k.bittersalz ? dose('Bittersalz', k.bittersalz, pl.bittersalz, 'mg') : ''}
      </div>
      ${heuteGegossen()}
      ${letzteHtml}
      ${ph.loesung.istGabe ? `<div class="knopfreihe" style="margin-top:8px">${mengenWahl(grow)}</div>
      <p class="klein">Mehr bei hungrigen Pflanzen (untere Blätter werden früh hell), weniger bei braunen Blattspitzen.</p>` : ''}
      ${geschaetzt.length ? `<p class="klein">Geschätzt, weil noch nicht gemeldet: ${geschaetzt.join(' und ')}.</p>` : ''}
      ${leerKnoepfe(ph)}
      ${P.erdeHinweis(grow) ? `<p class="hinweis klein">${esc(P.erdeHinweis(grow))}</p>` : ''}
      ${lichtHeute(grow)}
    </div>` + mischAnleitung(grow, ph);
  }
  const tipp = P.duengerTipp(z.grundwerte, z.wasser);
  return h + (z.leerMeldung ? `<div class="hinweis">${esc(z.leerMeldung)}</div>` : '') + meldeKarte(grow, 'oben') + status
    + meldeKarte(grow, 'unten')
    + (tipp ? `<p class="klein tipp">💡 ${esc(tipp)}</p>` : '');
}

// Knöpfe, um einen Dünger als aufgebraucht zu melden
function leerKnoepfe(ph) {
  const v = P.vorrat(z.grundwerte);
  const k = [];
  if (ph.calcium && v[ph.calcium]) k.push([ph.calcium, caName(ph.calcium)]);
  if (v.bittersalz) k.push(['bittersalz', 'Bittersalz']);
  if (!k.length) return '';
  return `<p class="klein">Etwas leer? ${k.map(([key, name]) => `<button class="link-knopf" data-aktion="leer" data-duenger="${key}">${esc(name)} ist aufgebraucht</button>`).join(' · ')}</p>`;
}

function lichtHeute(grow) {
  if (!lampeVon(grow)) return '';
  const t = P.tagAus(heute());
  const w = lichtWochen(grow).find((x) => t >= x.von && t <= x.bis);
  if (!w) return '';
  const i = lichtInfo(grow, w);
  if (!i.prozent) return `<p class="klein">Licht: für diese Woche noch nichts geplant. <button class="link-knopf" data-tab="licht">Lichtplan</button></p>`;
  return `<p class="lichtzeile">Licht diese Woche: <b>${i.prozent} %</b> · ${w.std} h · PPFD ca. ${rund(i.ppfd)} · DLI ca. <b>${rund1(i.dli)}</b></p>`;
}

// Schritt-für-Schritt-Anleitung für die Kanne dieser Phase
function mischAnleitung(grow, ph) {
  const kanne = zahl(Number(grow.kanne) || 5);
  const k = ph.proKanne;
  const ca = caName(ph.calcium);
  const mw = messwert(grow, wocheHeute(grow));
  const salze = [];
  if (k.blau) salze.push(`<b class="t-blau">${zahl(k.blau)} ml Hakaphos Blau</b>`);
  if (k.rot) salze.push(`<b class="t-rot">${zahl(k.rot)} ml Hakaphos Rot</b>`);
  if (k.mkp) salze.push(`<b class="t-mkp">${zahl(k.mkp)} ml MKP</b>`);
  const schritte = [];
  schritte.push(`${kanne} L Leitungswasser in die Kanne.`);
  if (salze.length) schritte.push(`${salze.join(', ')} dazugeben und umrühren.`);
  if (k.bittersalz) schritte.push(`<b class="t-mg">${zahl(k.bittersalz)} ml Bittersalz</b> dazugeben und umrühren.`);
  if (k.calcium) schritte.push(`<b class="t-ca">${zahl(k.calcium)} ml ${ca}</b> dazugeben und umrühren.`);
  const mgHinweis = ph.loesung.mgKnapp ? `<p class="hinweis klein">Dein Wasser hat wenig Magnesium (in der Lösung nur ca. ${ph.loesung.mg} mg/l). Mit Bittersalz könnte die App das ausgleichen. Hast du welches, setz unter Einstellungen → Dünger den Haken.</p>` : '';
  schritte.push(`EC und pH messen.${ph.loesung.istGabe ? ` Erwartet: EC ca. ${zahl(ph.loesung.ecErwartet)}.` : ''}${mw ? ` Zuletzt gemessen in dieser Woche: EC ${zahl(mw.ec) || '–'}, pH ${zahl(mw.ph) || '–'}.` : ''}`);
  const vor = P.phVorschlag(z.messwerte._ph, phGruppe(wocheHeute(grow)), Number(grow.kanne) || 5);
  let phSchritt = 'Liegt der pH über 6,5, mit pH-Minus auf 6,2–6,5 senken, umrühren, nachmessen.';
  if (vor && vor.tropfen === 0) phSchritt += ` <span class="phhilfe">Erfahrungswert: Nach dem Mischen lag dein pH zuletzt bei etwa ${zahl(Math.round(vor.phVor * 10) / 10)}, meist ist kein pH-Minus nötig.</span>`;
  else if (vor && vor.tropfen) phSchritt += ` <span class="phhilfe">Erfahrungswert aus deinen letzten ${vor.anzahl} Messungen: etwa <b>${vor.tropfen} Tropfen</b> für ${kanne} L. Trotzdem erst mit weniger anfangen und messen, Pipette und Tropfengröße machen viel aus.</span>`;
  else phSchritt += ' <span class="klein">Trag beim Messen „pH nach dem Mischen“, die Tropfen und „pH danach“ ein, dann schlägt die App nach zwei, drei Mal vor, wie viele Tropfen du ungefähr brauchst.</span>';
  schritte.push(phSchritt);
  const leitung = P.leitungsAnteil(z.wasser);
  if (leitung < 1) {
    const lL = Math.round((Number(grow.kanne) || 5) * leitung * 10) / 10;
    schritte[0] = `${zahl(lL)} L Leitungswasser und ${zahl(Math.round(((Number(grow.kanne) || 5) - lL) * 10) / 10)} L Osmose-, Regen- oder destilliertes Wasser in die Kanne.`;
  }
  if (z.mischZu) return `<div class="karte klappkarte"><button class="klappkopf" data-aktion="misch-klappen"><span>Mischanleitung</span><span>▸ anzeigen</span></button></div>`;
  return `<div class="karte klappkarte"><button class="klappkopf" data-aktion="misch-klappen"><span>Mischanleitung</span><span>▾ einklappen</span></button>
    <ol class="schritte">${schritte.map((x) => `<li>${x}</li>`).join('')}</ol>${mgHinweis}
    <p class="klein"><button class="link-knopf" data-tab="anleitung">So setzt du die Stammlösungen an</button></p>
    <p class="klein">${esc(ph.hinweis)} ${esc(P.phHinweis(z.wasser && z.wasser.kh).replace(/^pH erst messen[^.]*\. Liegt er über 6,5, mit pH-Minus auf 6,2–6,5 senken\.\s*/, ''))}</p>
    ${ph.loesung.istGabe ? `<p class="klein">In der Lösung ca.: N ${ph.loesung.n} · P ${ph.loesung.p} · K ${ph.loesung.k} · Ca ${ph.loesung.ca} · Mg ${ph.loesung.mg} mg/l</p>` : ''}
  </div>`;
}

function heuteGegossen() {
  const grow = aktuellerGrow();
  const t = P.tagAus(heute());
  const p = P.plan(grow, z.grundwerte, z.wasser, t);
  if (!p) return '';
  return `<h2>Gießen diese Woche</h2>${planTabelle(grow, p, t, true)}`;
}

// Meilensteine: alle Knöpfe sichtbar, klickbar erst nach dem vorigen Schritt.
function meldeKarte(grow, wo = 'oben') {
  const schritte = [['umtopf', 'In den Endtopf umgetopft', (d) => `Umgetopft am ${P.datumDe(d)}`]];
  if (grow.typ !== 'auto') schritte.push(['umstellung', 'Licht von 18/6 auf 12/12 umgestellt', (d) => `Licht seit ${P.datumDe(d)} auf 12/12`]);
  schritte.push(['bluete', 'Erste Blütenansätze gesehen', (d) => `Blütewoche 1 ab ${P.wochentag(d)} ${P.datumDe(d)}`]);
  // oben: der nächste fällige Schritt bzw. der Blütestart; unten: alles andere
  let frei = true;
  const zeilen = schritte.map(([f, knopf, fertig]) => {
    if (grow[f]) {
      const blueteTag = f === 'bluete' ? P.tagAus(heute()) - P.tagAus(grow[f]) + 1 : 0;
      return { oben: f === 'bluete', html: `<div class="meilenstein erledigt">✓ ${esc(fertig(grow[f]))}${blueteTag > 0 ? ` · <b>Blütetag ${blueteTag}</b>` : ''} <button class="link-knopf klein" data-aktion="datum-aendern" data-feld="${f}">ändern</button> <button class="link-knopf klein" data-aktion="melden-weg" data-feld="${f}">rückgängig</button></div>` };
    }
    const aktiv = frei; frei = false;
    let info = '';
    if (aktiv && f === 'bluete') {
      const ab = bluetestart(grow);
      info = `<span class="klein">Blütewoche 1 beginnt dann am ${P.wochentag(ab)} ${P.datumDe(ab)}.</span>`;
    }
    return { oben: aktiv, html: `<div class="meilenstein"><button data-aktion="melden" data-feld="${f}" ${aktiv ? '' : 'disabled'}>${knopf}</button>${info}</div>` };
  });
  const teil = zeilen.filter((x) => (wo === 'oben' ? x.oben : !x.oben)).map((x) => x.html).join('');
  if (!teil) return wo === 'unten' ? `<p class="klein">Ein Datum stimmt nicht? <button class="link-knopf" data-tab="grow">Daten ändern</button></p>` : '';
  return `<div class="karte fortschritt">${teil}${wo === 'unten' ? `<p class="klein" style="margin:6px 0 0">Ein Datum stimmt nicht? <button class="link-knopf" data-tab="grow">Daten ändern</button></p>` : ''}</div>`;
}

const kurz = (iso) => P.datumDe(iso).slice(0, 6);

function mengenWahl(grow) {
  const akt = Number(grow.startProzent ?? 100);
  const opt = [];
  for (let p = 50; p <= 150; p += 5) opt.push(`<option value="${p}" ${p === akt ? 'selected' : ''}>${p} %${p === 100 ? ' (berechnet)' : ''}</option>`);
  return `<label class="mengenwahl">Düngermenge <select data-aktion="prozent">${opt.join('')}</select></label>`;
}

// Blütewoche 1: Montags-Regel, aber nie vor der Lichtumstellung bzw. dem Umtopfen
function bluetestart(g) {
  const ab = P.bluetestartAb(heute());
  const frueh = g.typ !== 'auto' ? (g.umstellung || g.umtopf) : g.umtopf;
  return frueh && frueh > ab ? frueh : ab;
}

function frageMeilenstein(f) {
  const g = aktuellerGrow();
  const spaeter = f === 'umtopf' ? (g.umstellung || g.bluete) : f === 'umstellung' ? g.bluete : '';
  return confirm(spaeter ? 'Rückgängig machen? Die späteren Schritte werden dabei auch zurückgesetzt.' : 'Rückgängig machen?');
}

function anzuchtBlauMl(grow) {
  return Math.round(2 * (Number(grow.kanne) || 5) * Number(grow.startProzent ?? 100) / 100);
}

function eintragKurz(e) {
  const teile = [];
  if (Number(e.blau)) teile.push(`Blau ${zahl(e.blau)} ml`);
  if (Number(e.rot)) teile.push(`Rot ${zahl(e.rot)} ml`);
  if (Number(e.mkp)) teile.push(`MKP ${zahl(e.mkp)} ml`);
  if (Number(e.calcium)) teile.push(`${caName(e.calciumQuelle)} ${zahl(e.calcium)} ml`);
  if (Number(e.bittersalz)) teile.push(`Bittersalz ${zahl(e.bittersalz)} ml`);
  return teile.length ? teile.join(' · ') : 'nur Wasser';
}

// Zeilen des Plans: Kopf, Wochen und eingeschobene Gießeinträge. nurAktuell: nur die Woche von heute.
function planTabelle(grow, p, t, nurAktuell = false) {
  const qv = quelleVon(grow);
  const ca = !qv ? 'Calcium' : qv === 'calcinit' ? 'Calcinit' : 'CalMag';
  const e = p.eckdaten;
  const v = (x) => (x ? zahl(x) + ' ml' : '–');
  const mitBitter = P.wochen(p).some((w) => w.proKanne.bittersalz > 0);
  const sp = mitBitter ? 7 : 6;
  const bitterZelle = (x) => (mitBitter ? `<td class="zahl c-mg">${v(x)}</td>` : '');
  const gaben = (von, bis) => z.eintraege
    .filter((x) => { const d = P.tagAus(x.datum); return istGabe(x) && d >= von && d <= bis; })
    .sort((a, b2) => (a.datum || '').localeCompare(b2.datum || '') || (a.gespeichert || 0) - (b2.gespeichert || 0))
    .map((x) => `<tr class="gabe"><td colspan="${sp}">
        <span>↳ ${P.datumDe(x.datum).slice(0, 6)} gegossen: ${esc(eintragKurz(x))}${x.prozent && x.prozent !== 100 ? ` (${x.prozent} %)` : ''}</span>
        <button class="weg" data-aktion="gabe-weg" data-id="${esc(x.id)}" aria-label="Eintrag löschen" title="Eintrag löschen">✕</button>
      </td></tr>`).join('');
  const knopf = (von, bis, name) => `${gemessen(name)}<span class="knoepfe"><button class="mini" data-aktion="giessen" data-von="${von}" data-bis="${bis}">Gießen</button><button class="mini zweit-mini" data-aktion="messen" data-woche="${esc(name)}">Messen</button><button class="mini zweit-mini" data-aktion="notiz" data-woche="${esc(name)}" data-von="${von}">Notiz</button></span>`;
  const messZeile = (name, istGabe) => {
    const mw = messwert(grow, name);
    let html = '';
    if (z.messOffen === name) {
      html = `<tr class="messform"><td colspan="${sp}"><form data-form="messen" id="messform" data-woche="${esc(name)}">
        <span class="klein">Gemessen ${esc(P.anzeige(name))} (alles freiwillig):</span>
        <div class="messfelder">
          <label>EC<input name="ec" inputmode="decimal" placeholder="z. B. 1,4" value="${esc(zahl(mw && mw.ec))}"></label>
          <label>pH nach dem Mischen<input name="phVor" inputmode="decimal" placeholder="z. B. 6,9" value="${esc(zahl(mw && mw.phVor))}"></label>
          <label>Tropfen pH-Minus<input name="tropfen" inputmode="numeric" placeholder="z. B. 15" value="${esc(zahl(mw && mw.tropfen))}"></label>
          <label>pH danach<input name="ph" inputmode="decimal" placeholder="z. B. 6,4" value="${esc(zahl(mw && mw.ph))}"></label>
        </div>
        <p class="klein">Aus „pH nach dem Mischen“, den Tropfen und „pH danach“ lernt die App, wie viele Tropfen du ungefähr brauchst.</p>
        <button type="submit" class="mini">Speichern</button></form></td></tr>`;
    }
    if (z.notizOffen === name) {
      html += `<tr class="messform"><td colspan="${sp}"><form data-form="notiz" id="notizform" data-woche="${esc(name)}">
        <span class="klein">Notiz ${esc(P.anzeige(name))}:</span>
        <textarea name="text" rows="2" placeholder="z. B. gelbe Blattspitzen, getoppt, Ventilator stärker"></textarea>
        <button type="submit" class="mini">Speichern</button></form></td></tr>`;
    }
    return html;
  };
  const gemessen = (name) => {
    const mw = messwert(grow, name);
    return mw ? `<span class="gemessen" title="gemessen am ${P.datumDe(mw.datum)} bei ${mw.prozent} %">gemessen: EC ${zahl(mw.ec) || '–'} · pH ${mw.phVor ? `${zahl(mw.phVor)} → ` : ''}${zahl(mw.ph) || '–'}${mw.tropfen ? ` (${zahl(mw.tropfen)} Tr.)` : ''}</span>` : '';
  };
  const notizen = (name) => z.eintraege.filter((x) => x.art === 'notiz' && x.woche === name)
    .sort((a, b2) => (a.datum || '').localeCompare(b2.datum || ''))
    .map((x) => `<tr class="gabe notizzeile"><td colspan="${sp}"><span>📝 ${P.datumDe(x.datum).slice(0, 6)}: ${esc(x.text)}</span>
      <button class="weg" data-aktion="gabe-weg" data-id="${esc(x.id)}" aria-label="Notiz löschen" title="Notiz löschen">✕</button></td></tr>`).join('');
  let zeilen = '';
  if (e.u > e.start && (!nurAktuell || t < e.u)) {
    zeilen += `<tr class="${t < e.u ? 'aktuell' : ''}">
      <td>Sämling / Steckling (Zwischentopf)<br><span class="klein">${kurz(P.isoAus(e.start))} – ${kurz(P.isoAus(e.u - 1))}${e.uGeschaetzt ? ' (offen)' : ''}</span><br>${knopf(e.start, e.u - 1, 'Anzucht')}</td>
      <td class="zahl c-blau"><label class="haken" title="Beim Gießen in der Anzucht Blau mitgeben"><input type="checkbox" data-aktion="anzucht-blau" ${z.anzuchtBlau ? 'checked' : ''}>${zahl(anzuchtBlauMl(grow))} ml</label></td><td class="zahl c-rot">–</td><td class="zahl c-mkp">–</td><td class="zahl c-ca">–</td>${bitterZelle(0)}<td class="zahl">–</td></tr>`
      + messZeile('Anzucht') + gaben(e.start, e.u - 1) + notizen('Anzucht');
  }
  const alleWochen = P.wochen(p);
  const vergangen = nurAktuell ? [] : alleWochen.filter((w) => w.bis < t);
  const zeigeVergangen = z.planAlle || vergangen.length === 0;
  if (!nurAktuell && vergangen.length && !zeigeVergangen) {
    zeilen = `<tr class="klapp"><td colspan="${sp}"><button class="link-knopf" data-aktion="plan-alle">▸ ${vergangen.length + (e.u > e.start && t >= e.u ? 1 : 0)} vergangene ${vergangen.length === 1 ? 'Woche' : 'Wochen'} anzeigen</button></td></tr>`;
  } else if (!nurAktuell && vergangen.length) {
    zeilen = `<tr class="klapp"><td colspan="${sp}"><button class="link-knopf" data-aktion="plan-alle">▾ Vergangene Wochen ausblenden</button></td></tr>` + zeilen;
  }
  zeilen += alleWochen.filter((w) => (nurAktuell ? (t >= w.von && t <= w.bis) : (zeigeVergangen || w.bis >= t))).map((w) => {
    const aktuell = t >= w.von && t <= w.bis;
    const tage = w.bis - w.von + 1;
    return `<tr class="${aktuell ? 'aktuell' : ''}">
      <td>${esc(P.anzeige(w.name))}<br><span class="klein">${kurz(w.vonIso)} – ${kurz(w.bisIso)}${tage < 7 ? ` (${tage} Tag${tage === 1 ? '' : 'e'})` : ''}</span><br>${knopf(w.von, w.bis, w.name)}</td>
      <td class="zahl c-blau">${v(w.proKanne.blau)}</td><td class="zahl c-rot">${v(w.proKanne.rot)}</td>
      <td class="zahl c-mkp">${v(w.proKanne.mkp)}</td><td class="zahl c-ca">${v(w.proKanne.calcium)}</td>${bitterZelle(w.proKanne.bittersalz)}
      <td class="zahl">${w.phase.loesung.istGabe ? zahl(w.phase.loesung.ecErwartet) : '–'}</td></tr>` + messZeile(w.name) + gaben(w.von, w.bis) + notizen(w.name);
  }).join('');
  if (!nurAktuell) {
    // Einträge, die in keiner Woche mehr liegen (z. B. nach geänderten Daten), nicht verschwinden lassen
    const bereiche = [[e.start, e.u - 1], ...P.wochen(p).map((w) => [w.von, w.bis])];
    const rest = z.eintraege.filter((x) => istGabe(x) && !bereiche.some(([a2, b2]) => { const d = P.tagAus(x.datum); return d >= a2 && d <= b2; }));
    if (rest.length) {
      zeilen += `<tr><td colspan="${sp}" class="klein"><b>Weitere Einträge</b> (außerhalb der jetzigen Wochen)</td></tr>` + rest.map((x) => `<tr class="gabe"><td colspan="${sp}">
        <span>↳ ${P.datumDe(x.datum).slice(0, 6)} gegossen: ${esc(eintragKurz(x))}</span>
        <button class="weg" data-aktion="gabe-weg" data-id="${esc(x.id)}" aria-label="Eintrag löschen">✕</button></td></tr>`).join('');
    }
  }
  return `<div class="tabelle-huelle"><table class="plan ${mitBitter ? 'sieben' : ''}">
      <thead><tr><th>Woche</th><th class="zahl c-blau">Blau</th><th class="zahl c-rot">Rot</th><th class="zahl c-mkp">MKP</th><th class="zahl c-ca">${mitBitter ? ca.replace('Calcinit', 'Calci-<br>nit').replace('CalMag', 'Cal-<br>Mag') : ca}</th>${mitBitter ? '<th class="zahl c-mg">Bitter-<br>salz</th>' : ''}<th class="zahl">EC ca.</th></tr></thead>
      <tbody>${zeilen}</tbody></table></div>`;
}

// Gruppe für die pH-Hilfe: mit Blau (vegetativ) oder mit Rot/MKP (Vorblüte und Blüte)
function phGruppe(name) { return /^(Blüte|Wachstum Stretch)/.test(name || '') ? 'bluete' : 'veg'; }

// Messwerte gelten je Typ und Woche, über alle Grows hinweg (gleiche Stammlösungen, gleiches Wasser)
function messKey(grow, name) { return `${grow.typ === 'auto' ? 'auto' : 'photo'}|${name}`; }
function messwert(grow, name) { return name ? z.messwerte[messKey(grow, name)] || null : null; }
function wocheHeute(grow) {
  const t = P.tagAus(heute());
  const p = P.plan(grow, z.grundwerte, z.wasser, t);
  if (!p) return null;
  if (t < p.eckdaten.u) return 'Anzucht';
  const w = P.wochen(p).find((x) => t >= x.von && t <= x.bis);
  return w ? w.name : null;
}

function tabPlan(grow) {
  const t = P.tagAus(heute());
  const p = P.plan(grow, z.grundwerte, z.wasser, t);
  if (!p) return `<div class="karte">Erst das Startdatum eintragen.</div>`;
  const kanne = zahl(Number(grow.kanne) || 5);
  const e = p.eckdaten;
  return wasserHinweis() + `<div class="karte">
    <div class="status-kopf"><h1>Düngeplan</h1>${mengenWahl(grow)}</div>
    <p class="klein">Mengen in ml Stammlösung (100 g/L) je Kanne mit ${kanne} L, berechnet aus den Nährstoffzielen. „Gießen“ trägt die Gabe ins Protokoll ein: in der aktuellen Woche mit heutigem Datum, sonst mit dem ersten Tag der Woche. In der Anzucht gibt es Blau nur bei Bedarf: Haken setzen, dann wird beim Gießen Blau mit eingetragen. Die Spalte Bittersalz erscheint nur, wenn dein Wasser zu wenig Magnesium hat.</p>
    ${planTabelle(grow, p, t)}
    ${e.uGeschaetzt || e.sGeschaetzt || e.bGeschaetzt ? `<p class="klein">Vorschau mit angenommenen Tagen: ${[e.uGeschaetzt ? 'Umtopfen frühestens morgen' : '', e.sGeschaetzt ? '12/12 vier Wochen nach dem Umtopfen' : '', e.bGeschaetzt ? (e.typ === 'photo' ? 'Blütenansätze 10 Tage nach 12/12' : 'Blütenansätze 2 Wochen nach dem Umtopfen') : ''].filter(Boolean).join(', ')}. Sobald du die echten Tage unter Heute meldest, rückt der Plan an die richtige Stelle.</p>` : ''}
  </div>`;
}

// Ereignis (Meilenstein, Mengenänderung) ins Protokoll schreiben
function ereignis(grow, text) {
  z.store.saveEintrag(grow.id, { art: 'ereignis', datum: heute(), text, gespeichert: Date.now() });
}

// Gabe ins Protokoll schreiben (Mengen so, wie der Plan sie für das Datum vorsieht)
function giessen(grow, datum) {
  const v = vorschlag(grow, datum);
  if (v.phase === 'Anzucht' && z.anzuchtBlau) v.blau = anzuchtBlauMl(grow);
  z.store.saveEintrag(grow.id, {
    datum, phase: v.phase,
    blau: v.blau, rot: v.rot, mkp: v.mkp, calcium: v.calcium, bittersalz: v.bittersalz || 0,
    calciumQuelle: quelleVon(grow),
    prozent: Number(grow.startProzent ?? 100),
    nurWasser: !(v.blau || v.rot || v.mkp || v.calcium || v.bittersalz),
    gespeichert: Date.now(),
  });
}

// Mengen für ein Datum, so wie der Plan sie heute anzeigt (gleiche angenommene Tage)
function vorschlag(grow, datum) {
  const t = P.tagAus(heute());
  const p = P.plan(grow, z.grundwerte, z.wasser, t);
  const d = P.tagAus(datum);
  const leer = (phase) => ({ blau: 0, rot: 0, mkp: 0, calcium: 0, bittersalz: 0, phase });
  if (!p || d === null) return leer('');
  if (d < p.eckdaten.u) return leer('Anzucht');
  const w = P.wochen(p).find((x) => d >= x.von && d <= x.bis);
  if (!w) return leer('nach Ernte');
  return { ...w.proKanne, phase: w.name };
}

function tabProtokoll(grow) {
  const b = z.bearbeite;
  const ca = caName(quelleVon(grow));
  const f = (id, name, wert) => `<div><label for="${id}">${name}</label><input id="${id}" name="${id}" inputmode="decimal" value="${esc(zahl(wert))}"></div>`;
  let formular = '';
  if (b) {
    formular = `<form class="karte" data-form="eintrag" id="eintragform">
    <h1>Eintrag ändern</h1>
    <div class="raster">
      <div><label for="datum">Datum</label><input id="datum" name="datum" type="date" value="${esc(b.datum)}" required></div>
      <div><label>Woche</label><div style="padding:10px 0">${esc(b.phase || '')}</div></div>
    </div>
    <div class="raster">
      ${f('blau', 'Blau (ml)', b.blau)}${f('rot', 'Rot (ml)', b.rot)}${f('mkp', 'MKP (ml)', b.mkp)}${f('calcium', caName(b.calciumQuelle || quelleVon(grow)) + ' (ml)', b.calcium)}${f('bittersalz', 'Bittersalz (ml)', b.bittersalz)}
    </div>
    <div class="raster">
      ${f('liter', 'Gegossen (L)', b.liter)}${f('ecLoesung', 'EC Gießlösung', b.ecLoesung)}${f('phLoesung', 'pH Gießlösung', b.phLoesung)}
    </div>
    <label for="notiz">Notiz</label><textarea id="notiz" name="notiz">${esc(b.notiz || '')}</textarea>
    <div class="knopfreihe">
      <button type="submit">Speichern</button>
      <button type="button" class="zweit" data-aktion="abbrechen">Abbrechen</button>
      <button type="button" class="gefahr" data-aktion="eintrag-loeschen">Löschen</button>
    </div>
  </form>`;
  }
  const sortiert = [...z.eintraege].sort((a, b2) => (b2.datum || '').localeCompare(a.datum || '') || (b2.gespeichert || 0) - (a.gespeichert || 0));
  const liste = sortiert.map((e) => {
    if (e.art === 'notiz') {
      return `<div class="eintrag ereignis">
        <div><span class="datum">${P.datumDe(e.datum)}</span> <span class="klein">📝 ${esc(P.anzeige(e.woche || ''))}: ${esc(e.text)}</span></div>
        <div><button class="weg" data-aktion="gabe-weg" data-id="${esc(e.id)}" aria-label="Notiz löschen">✕</button></div>
      </div>`;
    }
    if (e.art === 'ereignis') {
      return `<div class="eintrag ereignis">
        <div><span class="datum">${P.datumDe(e.datum)}</span> <span class="klein">${esc(e.text)}</span></div>
        <div><button class="weg" data-aktion="gabe-weg" data-id="${esc(e.id)}" aria-label="Eintrag löschen">✕</button></div>
      </div>`;
    }
    const mess = [];
    if (e.liter) mess.push(`${zahl(e.liter)} L gegossen`);
    if (e.ecLoesung) mess.push(`EC ${zahl(e.ecLoesung)}`);
    if (e.phLoesung) mess.push(`pH ${zahl(e.phLoesung)}`);
    return `<div class="eintrag">
      <div><span class="datum">${P.datumDe(e.datum)}</span> <span class="klein">${esc(P.anzeige(e.phase || ''))}${e.prozent && e.prozent !== 100 ? ` · ${e.prozent} %` : ''}</span></div>
      <div><button class="link-knopf klein" data-aktion="bearbeiten" data-id="${esc(e.id)}">Ändern</button></div>
      <div class="details">${esc(eintragKurz(e))}${mess.length ? '<br>' + esc(mess.join(' · ')) : ''}${e.notiz ? '<br>' + esc(e.notiz) : ''}</div>
    </div>`;
  }).join('');
  return formular + `<div class="karte"><h1>Protokoll</h1>
    <p class="klein">Hier steht alles, was du gemacht hast: Gießen aus dem Plan oder unter Heute, gemeldete Schritte und geänderte Düngermengen. Bei Gaben kannst du mit „Ändern“ Liter, EC, pH und eine Notiz ergänzen.</p>
    ${liste || '<p class="klein">Noch nichts gegossen.</p>'}</div>` + verlaufKarte(grow) + erntenKarte();
}

// Verlauf der gemessenen Werte über die Wochen (EC und pH) als kleines Diagramm
function verlaufKarte(grow) {
  const t = P.tagAus(heute());
  const p = P.plan(grow, z.grundwerte, z.wasser, t);
  if (!p) return '';
  const namen = (p.eckdaten.u > p.eckdaten.start ? ['Anzucht'] : []).concat(P.wochen(p).map((w) => w.name));
  const punkte = namen.map((n) => ({ n, m: messwert(grow, n) })).filter((x) => x.m && (x.m.ec || x.m.ph || x.m.phVor));
  if (punkte.length < 2) return `<div class="karte"><h2 style="margin-top:0">Verlauf</h2><p class="klein">Sobald du in mindestens zwei Wochen gemessen hast, siehst du hier EC und pH als Kurve.</p></div>`;
  const kurve = (titel, reihen, min, max, schritt) => {
    const B = 600, H = 150, l = 40, r = 26, o = 10, u = 26;
    const x = (i) => l + (punkte.length === 1 ? 0 : (i * (B - l - r)) / (punkte.length - 1));
    const y = (v) => o + (1 - (v - min) / (max - min)) * (H - o - u);
    let gitter = '';
    for (let v = min; v <= max + 1e-9; v += schritt) gitter += `<line x1="${l}" x2="${B - r}" y1="${y(v)}" y2="${y(v)}" class="gitter"/><text x="${l - 6}" y="${y(v) + 4}" class="achse" text-anchor="end">${zahl(Math.round(v * 10) / 10)}</text>`;
    const beschr = punkte.map((pt, i) => `<text x="${x(i)}" y="${H - 6}" class="achse" text-anchor="middle">${esc(P.anzeige(pt.n).replace('Vorblüte / Stretch', 'Str.').replace('Vegetativ', 'Veg.').replace('Sämling / Steckling', 'Säml.').replace('Blüte W', 'B'))}</text>`).join('');
    const linien = reihen.map((rh) => {
      const pts = punkte.map((pt, i) => (pt.m[rh.feld] ? [x(i), y(Math.min(max, Math.max(min, pt.m[rh.feld])))] : null));
      const d = pts.filter(Boolean).map((q2, i) => `${i ? 'L' : 'M'}${q2[0].toFixed(1)},${q2[1].toFixed(1)}`).join(' ');
      return `<path d="${d}" class="linie ${rh.klasse}"/>` + pts.filter(Boolean).map((q2) => `<circle cx="${q2[0]}" cy="${q2[1]}" r="3.5" class="punkt ${rh.klasse}"/>`).join('');
    }).join('');
    return `<h3>${titel}</h3><svg viewBox="0 0 ${B} ${H}" class="verlauf" role="img" aria-label="${titel}">${gitter}${linien}${beschr}</svg>`;
  };
  const mitVor = punkte.some((pt) => pt.m.phVor);
  return `<div class="karte"><h2 style="margin-top:0">Verlauf</h2>
    ${kurve('EC', [{ feld: 'ec', klasse: 'ec' }], 0, 2.5, 0.5)}
    ${kurve('pH', [{ feld: 'ph', klasse: 'ph' }].concat(mitVor ? [{ feld: 'phVor', klasse: 'phvor' }] : []), 5.5, 7.5, 0.5)}
    <p class="klein"><span class="legende ph"></span> pH zum Gießen${mitVor ? ' · <span class="legende phvor"></span> pH nach dem Mischen (vor pH-Minus)' : ''}. Ziel: 6,2–6,5.</p>
  </div>`;
}

// Alle Ernten im Überblick, um Grows zu vergleichen
function erntenKarte() {
  const liste = z.grows.filter((g) => g.ernteDaten && (g.ernteDaten.gramm || g.ernteDaten.sterne || g.ernteDaten.notiz));
  if (!liste.length) return '';
  return `<div class="karte"><h2 style="margin-top:0">Deine Ernten</h2>
    <div class="tabelle-huelle"><table><thead><tr><th>Grow</th><th>Erde</th><th class="zahl">Ertrag</th><th>Bewertung</th></tr></thead><tbody>
    ${liste.map((g) => `<tr><td>${esc(g.name || '')}<br><span class="klein">${g.ernteDaten.datum ? P.datumDe(g.ernteDaten.datum) : ''}</span></td><td class="klein">${esc(P.erdeVon(g).name)}</td><td class="zahl">${g.ernteDaten.gramm ? `${zahl(g.ernteDaten.gramm)} g` : '–'}</td><td>${g.ernteDaten.sterne ? '★'.repeat(g.ernteDaten.sterne) : '–'}${g.ernteDaten.notiz ? `<br><span class="klein">${esc(g.ernteDaten.notiz)}</span>` : ''}</td></tr>`).join('')}
    </tbody></table></div></div>`;
}

// Neuer Grow: erst fragen, ob er schon läuft, dann nur die nötigen Daten
function neuStandFelder(g, typ) {
  const laeuft = g.laeuft === 'ja';
  const stand = g.stand || 'vegetativ';
  const stände = [['saemling', 'Sämling / Steckling im Zwischentopf'], ['vegetativ', 'Vegetative Phase (im Endtopf)']]
    .concat(typ === 'photo' ? [['stretch', 'Vorblüte / Stretch (schon auf 12/12)']] : [])
    .concat([['bluete', 'Blütephase (Blütenansätze sind da)']]);
  const st = typ === 'auto' && stand === 'stretch' ? 'bluete' : stand;
  const feld = (id, name, pflicht) => `<div><label for="${id}">${name}${pflicht ? '' : ' <span class="klein">(falls bekannt)</span>'}</label><input id="${id}" name="${id}" type="date" value="${esc(g[id] || '')}" ${pflicht ? 'required' : ''}></div>`;
  let felder;
  if (!laeuft) felder = feld('start', 'Start (Keimung / Steckling)', true);
  else if (st === 'saemling') felder = feld('start', 'Start (Keimung / Steckling)', true);
  else if (st === 'vegetativ') felder = feld('start', 'Start (Keimung / Steckling)', false) + feld('umtopf', 'Umtopfen in den Endtopf', true);
  else if (st === 'stretch') felder = feld('start', 'Start (Keimung / Steckling)', false) + feld('umtopf', 'Umtopfen in den Endtopf', false) + feld('umstellung', 'Umstellung auf 12/12', true);
  else felder = feld('start', 'Start (Keimung / Steckling)', false) + feld('umtopf', 'Umtopfen in den Endtopf', false) + (typ === 'photo' ? feld('umstellung', 'Umstellung auf 12/12', false) : '') + feld('bluete', 'Erste Blütenansätze', true);
  return `<label>Läuft der Grow schon?</label>
    <div class="ansicht wahl"><label class="radio"><input type="radio" name="laeuft" value="nein" ${!laeuft ? 'checked' : ''}> Nein, er startet jetzt</label>
      <label class="radio"><input type="radio" name="laeuft" value="ja" ${laeuft ? 'checked' : ''}> Ja, er läuft schon</label></div>
    ${laeuft ? `<label for="stand">Wo steht er gerade?</label><select id="stand" name="stand">${stände.map(([k, n]) => `<option value="${k}" ${st === k ? 'selected' : ''}>${n}</option>`).join('')}</select>` : ''}
    <div class="raster">${felder}</div>
    <p class="klein">${!laeuft ? (typ === 'photo' ? 'Umtopfen, Umstellung auf 12/12 und erste Blütenansätze meldest du später unter Heute mit einem Knopfdruck, sobald es so weit ist.' : 'Umtopfen und erste Blütenansätze meldest du später unter Heute mit einem Knopfdruck, sobald es so weit ist.')
      : 'Pflicht ist nur das Datum der aktuellen Phase. Die übrigen Daten kannst du später unter „Daten ändern“ nachtragen.'}</p>`;
}

function growFormular(g, neu) {
  const typ = g.typ === 'auto' ? 'auto' : 'photo';
  const dauer = P.BLUETEDAUER[typ];
  return `<form class="karte" data-form="grow" id="growform" data-neu="${neu ? '1' : ''}">
    <label for="name">Name (z. B. Sorte oder Durchgang)</label>
    <input id="name" name="name" value="${esc(g.name || '')}" required>
    <div class="raster">
      <div><label for="typ">Typ</label><select id="typ" name="typ">
        <option value="photo" ${typ === 'photo' ? 'selected' : ''}>Photoperiode</option>
        <option value="auto" ${typ === 'auto' ? 'selected' : ''}>Autoflower</option></select></div>
      <div><label for="bluetedauer">Blütedauer laut Züchter</label><select id="bluetedauer" name="bluetedauer">
        ${dauer.optionen.map((w) => `<option value="${w}" ${Number(g.bluetedauer) === w ? 'selected' : ''}>${w} Wochen</option>`).join('')}</select></div>
    </div>
    ${neu ? neuStandFelder(g, typ) : `<div class="raster">
      <div><label for="start">Start (Keimung / Steckling)</label><input id="start" name="start" type="date" value="${esc(g.start || g.umtopf || '')}" required></div>
      <div><label for="umtopf">Umtopfen in den Endtopf</label><input id="umtopf" name="umtopf" type="date" value="${esc(g.umtopf || '')}"></div>
      ${typ === 'photo' ? `<div><label for="umstellung">Umstellung auf 12/12</label><input id="umstellung" name="umstellung" type="date" value="${esc(g.umstellung || '')}"></div>` : ''}
      <div><label for="bluete">Erste Blütenansätze</label><input id="bluete" name="bluete" type="date" value="${esc(g.bluete || '')}"></div>
    </div>
    <p class="klein">Alle Daten lassen sich hier nachträglich korrigieren. Die ersten Blütenansätze sind maßgeblich: frühere Daten passt die App beim Speichern daran an.</p>`}
    <div class="raster">
      <div><label for="erde">Erde <span class="klein" id="erdewochen">(${P.erdeVon(g).wochen} ${P.erdeVon(g).wochen === 1 ? 'Woche' : 'Wochen'} nur Wasser)</span></label><select id="erde" name="erde">
        ${Object.entries(P.ERDEN).map(([k, e]) => `<option value="${k}" ${(g.erde || 'unbekannt') === k ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select></div>
      <div><label for="calcium">Calcium-Quelle</label><select id="calcium" name="calcium">
        ${(() => {
          const v = P.vorrat(z.grundwerte);
          const gew = P.quelleNormal(g.calcium || 'auto');
          const auto = P.calciumQuelle({ calcium: 'auto' }, z.grundwerte);
          const da = Object.entries(P.CALCIUM_QUELLEN).filter(([k]) => v[k] || k === gew);
          return da.map(([k, q]) => `<option value="${k}" ${gew === k ? 'selected' : ''}>${esc(q.name)}${k === auto ? ' (empfohlen)' : ''}${!v[k] ? ' (nicht mehr vorhanden)' : ''}</option>`).join('')
            + `<option value="auto" ${gew === 'auto' || !P.CALCIUM_QUELLEN[gew] ? 'selected' : ''}>${da.length ? 'Automatisch wählen lassen' : 'Keiner vorhanden (nur Leitungswasser)'}</option>`;
        })()}</select></div>
      <div><label for="kanne">Kannengröße (L)</label><input id="kanne" name="kanne" inputmode="decimal" value="${esc(zahl(g.kanne || 5))}"></div>
    </div>

    ${neu ? '' : `<label class="check"><input type="checkbox" name="abgeschlossen" ${g.abgeschlossen ? 'checked' : ''}>Abgeschlossen (geerntet)</label>
    <details class="ernte" ${g.abgeschlossen || (g.ernteDaten && g.ernteDaten.gramm) ? 'open' : ''}><summary>Ernte eintragen</summary>
      <div class="raster">
        <div><label for="ernteDatum">Erntetag</label><input id="ernteDatum" name="ernteDatum" type="date" value="${esc((g.ernteDaten && g.ernteDaten.datum) || '')}"></div>
        <div><label for="ernteGramm">Ertrag getrocknet (g)</label><input id="ernteGramm" name="ernteGramm" inputmode="decimal" value="${esc(zahl(g.ernteDaten && g.ernteDaten.gramm))}"></div>
        <div><label for="ernteSterne">Bewertung</label><select id="ernteSterne" name="ernteSterne"><option value="">–</option>${[1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${g.ernteDaten && Number(g.ernteDaten.sterne) === n ? 'selected' : ''}>${'★'.repeat(n)}${'☆'.repeat(5 - n)}</option>`).join('')}</select></div>
      </div>
      <label for="ernteNotiz">Notiz zur Ernte</label><textarea id="ernteNotiz" name="ernteNotiz" rows="2" placeholder="z. B. Geschmack, Wirkung, was du nächstes Mal anders machst">${esc((g.ernteDaten && g.ernteDaten.notiz) || '')}</textarea>
    </details>`}
    <div class="knopfreihe">
      <button type="submit">${neu ? 'Grow anlegen' : 'Speichern'}</button>${!neu && z.growMeldung ? `<span class="speicherstatus ${z.growMeldung.gut ? 'gut' : 'offen'}">${esc(z.growMeldung.text)}</span>` : ''}
      ${neu && z.grows.length ? '<button type="button" class="zweit" data-aktion="abbrechen-neu">Abbrechen</button>' : ''}
      ${neu ? '' : '<button type="button" class="zweit" data-aktion="export">Sicherung herunterladen</button><button type="button" class="gefahr" data-aktion="grow-loeschen">Grow löschen</button>'}
    </div>
  </form>`;
}

function tabWasser(einrichtung = false) {
  const w = z.wasser || {};
  const ww = P.wasserWirksam(z.wasser);
  // Solange etwas eingetippt und noch nicht gespeichert ist, zeigt das Formular den Entwurf, nicht den Stand vom Server
  const ent = z.wasserEntwurf;
  const f = (id, name, wert, typ = 'text') => `<div><label for="${id}">${name}</label><input id="${id}" name="${id}" ${typ === 'text' ? 'inputmode="decimal"' : `type="${typ}"`} value="${esc(ent && ent[id] !== undefined ? ent[id] : (typ === 'text' ? zahl(wert) : (wert || '')))}"></div>`;
  const st = z.wasserStatus;
  const statusZeile = ent ? '<span class="speicherstatus offen">Noch nicht gespeichert</span>'
    : st === 'speichert' ? '<span class="speicherstatus">Wird gespeichert …</span>'
    : st === 'ok' ? '<span class="speicherstatus gut">✓ Gespeichert und auf allen Geräten verfügbar</span>'
    : st === 'wartet' ? '<span class="speicherstatus offen">Auf diesem Gerät gespeichert, aber noch nicht beim Server angekommen. App offen lassen, bis hier ✓ steht.</span>'
    : st === 'fehler' ? '<span class="speicherstatus fehlt">Speichern fehlgeschlagen. Bitte noch einmal versuchen.</span>' : '';
  const zieleNutzer = (z.grundwerte && z.grundwerte.ziele && z.grundwerte.ziele.photo) || {};
  const vorschau = Object.entries(P.STANDARD_ZIELE.photo).filter(([, v]) => v.ca).map(([k, v]) => {
    const ca = (zieleNutzer[k] && zieleNutzer[k].ca) ?? v.ca;
    const ml = P.berechneProLiter({ ca }, z.wasser).calcinit;
    return `<tr><td>${P.PHASEN_NAMEN.photo[k]}</td><td class="zahl">${ca} mg/l</td><td class="zahl">${zahl(Math.round(ml * 10) / 10)} ml/L</td></tr>`;
  }).join('');
  return `<form class="karte" data-form="wasser" id="wasserform">
    <h1>Mein Leitungswasser</h1>
    <p class="klein">Die Werte stehen in der Trinkwasseranalyse deines Wasserversorgers (meist als PDF auf dessen Website, nach Ort oder Postleitzahl). Nimm die Mittelwerte bzw. Mediane.</p>
    <div class="raster">
      ${f('ca', 'Calcium (mg/l)', w.ca)}${f('mg', 'Magnesium (mg/l)', w.mg)}
      ${f('ecUs', 'Leitfähigkeit (µS/cm)', w.ec ? Math.round(w.ec * 1000) : '')}${f('kh', 'Karbonathärte (°dH)', w.kh)}
      ${f('ph', 'pH-Wert', w.ph)}${f('stand', 'Jahr der Analyse (freiwillig)', w.stand ? String(w.stand).slice(0, 4) : '')}
    </div>
    <p class="klein">Keine Karbonathärte angegeben? Säurekapazität bis pH 4,3 (mmol/l) × 2,8 = °dH. Oder Hydrogencarbonat (mg/l) ÷ 21,8 = °dH.</p>
    ${haerteKarte(w, ent)}
    <div class="knopfreihe"><button type="submit">Wasserwerte speichern</button>${statusZeile}</div>
  </form>
  ${einrichtung ? '' : `<div class="karte"><h2 style="margin-top:0">Was das für die Düngung heißt</h2>
    <p>Calcinit wird so dosiert, dass Wasser plus Calcinit das Calcium-Ziel der Phase erreicht. Mit ${ww.eigen ? 'deinen Werten' : 'der Annahme'} (${zahl(ww.ca)} mg/l Calcium), bei voller Menge:</p>
    <div class="tabelle-huelle"><table><thead><tr><th>Phase (Photoperiode)</th><th class="zahl">Ca-Ziel</th><th class="zahl">Calcinit</th></tr></thead><tbody>${vorschau}</tbody></table></div>
    <p class="klein">${esc(P.phHinweis(ww.kh))}</p>
  </div>`}`;
}

// Härte einordnen und Verschnitt mit Osmose-/Regenwasser anbieten
function haerteKarte(w, ent) {
  const h = P.haerte(w);
  const anteilWert = ent && ent.anteil !== undefined ? ent.anteil : (w.anteil || 100);
  const anteilFeld = `<label for="anteil">Anteil Leitungswasser in der Kanne</label>
    <select id="anteil" name="anteil">${[100, 90, 80, 75, 70, 60, 50, 40, 30, 25, 20].map((a) => `<option value="${a}" ${Number(anteilWert) === a ? 'selected' : ''}>${a === 100 ? '100 % (nur Leitungswasser)' : `${a} % Leitungswasser, ${100 - a} % Osmose-/Regen-/destilliertes Wasser`}</option>`).join('')}</select>
    <p class="klein">Die App rechnet dann mit dem Mischwasser und schreibt die Literangaben in die Mischanleitung.</p>`;
  if (!h) return anteilFeld;
  const vorschlag = h.verschnitt < 100 ? `<p><b>Empfehlung:</b> ${h.verschnitt} % Leitungswasser, ${100 - h.verschnitt} % Osmose-, Regen- oder destilliertes Wasser. Bei 5 L also ${zahl(Math.round(h.verschnitt * 5 / 10) / 10)} L Leitungswasser und ${zahl(Math.round((100 - h.verschnitt) * 5 / 10) / 10)} L anderes Wasser.</p>` : '';
  return `<div class="haerte ${h.stufe === 'sehr hart' ? 'warnung' : ''}">
      <p><b>Dein Wasser: ${zahl(h.gh)} °dH Gesamthärte (${h.stufe})</b>${h.kh != null ? `, Karbonathärte ${zahl(h.kh)} °dH` : ''}. ${h.text}</p>
      ${vorschlag}
    </div>${anteilFeld}`;
}

// ---------- Licht ----------
const lampen = () => (z.licht && z.licht.lampen) || [];
const lampeVon = (grow) => lampen().find((l) => l.id === grow.lampe) || null;
const lichtKey = (grow, name) => `${grow.lampe}|${grow.typ === 'auto' ? 'auto' : 'photo'}|${name}`;
function lichtWochen(grow) {
  const t = P.tagAus(heute());
  const p = P.plan(grow, z.grundwerte, z.wasser, t);
  if (!p) return [];
  const e = p.eckdaten;
  const wachsStd = 18;
  const zeilen = [];
  if (e.u > e.start) zeilen.push({ name: 'Anzucht', von: e.start, bis: e.u - 1, std: wachsStd });
  for (const w of P.wochen(p)) {
    const std = e.typ === 'photo' && w.von >= e.s ? 12 : wachsStd;
    zeilen.push({ name: w.name, von: w.von, bis: w.bis, std });
  }
  return zeilen;
}
function lichtInfo(grow, w) {
  const lampe = lampeVon(grow);
  const prozent = lampe ? (z.licht.plaene || {})[lichtKey(grow, w.name)] : null;
  const ppfd = prozent ? P.ppfdBei(lampe, prozent) : null;
  return { prozent, ppfd, dli: ppfd ? P.dliAusPpfd(ppfd, w.std) : null };
}
const rund = (x) => (x === null || x === undefined ? '–' : zahl(Math.round(x)));
const rund1 = (x) => (x === null || x === undefined ? '–' : zahl(Math.round(x * 10) / 10));

function tabLicht(grow) {
  const ls = lampen();
  const lampe = lampeVon(grow);
  const t = P.tagAus(heute());
  let plan = '';
  if (lampe) {
    const zeilen = lichtWochen(grow).map((w) => {
      const i = lichtInfo(grow, w);
      const aktuell = t >= w.von && t <= w.bis;
      return `<tr class="${aktuell ? 'aktuell' : ''}"><td>${esc(P.anzeige(w.name))}<br><span class="klein">${kurz(P.isoAus(w.von))} – ${kurz(P.isoAus(w.bis))} · ${w.std} h</span></td>
        <td><input name="p|${esc(w.name)}" inputmode="numeric" value="${esc(i.prozent ?? '')}" placeholder="%" class="eng"></td>
        <td class="zahl">${rund(i.ppfd)}</td><td class="zahl"><b>${rund1(i.dli)}</b></td></tr>`;
    }).join('');
    plan = `<form data-form="lichtplan" id="lichtplanform">
      <div class="tabelle-huelle"><table class="plan licht">
        <thead><tr><th>Woche</th><th>Dimmung %</th><th class="zahl">PPFD</th><th class="zahl">DLI</th></tr></thead>
        <tbody>${zeilen}</tbody></table></div>
      <div class="knopfreihe"><button type="submit">Lichtplan speichern</button></div>
      <p class="klein">Der Lichtplan wird für diese Lampe gespeichert und bei späteren Grows mit derselben Lampe wieder vorgeschlagen. PPFD und DLI werden aus deinen Messpunkten der Lampe berechnet (zwischen zwei Punkten linear).</p>
    </form>`;
  }
  return `<div class="karte"><h1>Licht für diesen Grow</h1>
      ${ls.length ? `<label for="lampenwahl">Lampe <button type="button" class="link-knopf klein" data-tab="lampen">Lampen verwalten</button></label><select id="lampenwahl" data-aktion="lampe-waehlen">
        <option value="">– Lampe wählen –</option>
        ${ls.map((l) => `<option value="${esc(l.id)}" ${l.id === grow.lampe ? 'selected' : ''}>${esc(l.name || 'Ohne Namen')}</option>`).join('')}</select>` : '<p>Du hast noch keine Lampe angelegt. <button class="link-knopf" data-tab="lampen">Lampe anlegen</button></p>'}
      ${grow.typ !== 'auto' ? '' : ''}
      <p class="klein">Gerechnet wird in Sämlings- und vegetativer Phase mit 18 Stunden Licht, ab der Umstellung auf 12/12 mit 12 Stunden${grow.typ === 'auto' ? ' (Autoflower: durchgehend 18 Stunden)' : ''}.</p>
      ${plan}
    </div>`;
}

function lampenZeile(x, i) {
  return `<tr>
      <td><input name="p${i}" inputmode="numeric" value="${esc(x.p ?? '')}" placeholder="%" class="eng"></td>
      <td><input name="ppfd${i}" inputmode="decimal" value="${esc(x.ppfd ? Math.round(x.ppfd) : '')}" placeholder="PPFD" class="eng"></td>
      <td><input name="dli${i}" inputmode="decimal" value="${esc(x.ppfd ? zahl(Math.round(P.dliAusPpfd(x.ppfd, 18) * 10) / 10) : '')}" placeholder="DLI" class="eng"></td>
      <td><input name="dlib${i}" inputmode="decimal" value="${esc(x.ppfd ? zahl(Math.round(P.dliAusPpfd(x.ppfd, 12) * 10) / 10) : '')}" placeholder="DLI" class="eng"></td></tr>`;
}

function tabLampen() {
  const ls = lampen();
  const lampenHtml = ls.map((l) => {
    const pkt = [...(l.punkte || [])].sort((a, b) => a.p - b.p);
    while (pkt.length < (l.punkte || []).length + 2) pkt.push({});
    const zeilen = pkt.map((x, i) => lampenZeile(x, i)).join('');
    return `<form class="karte" data-form="lampe" id="lampe-${esc(l.id)}" data-id="${esc(l.id)}">
      <label>Name der Lampe</label><input name="name" value="${esc(l.name || '')}" required>
      <div class="tabelle-huelle"><table class="plan licht">
        <thead><tr><th>Dimmung %</th><th>PPFD</th><th>DLI Vegetativ<br><span class="klein">18 h</span></th><th>DLI Blüte<br><span class="klein">12 h</span></th></tr></thead>
        <tbody>${zeilen}</tbody></table></div>
      <button type="button" class="zweit mini-breit" data-aktion="lampe-zeile">+ Zeile</button>
      <p class="klein">Pro Zeile einen Wert eintragen: PPFD (µmol/m²/s, Mittelwert über die Fläche), den DLI in der vegetativen Phase (18 h Licht) oder den DLI in der Blüte (12 h Licht). Die anderen beiden werden berechnet. Weitere Dimmstufen mit „+ Zeile“.</p>
      <div class="knopfreihe"><button type="submit">Lampe speichern</button><button type="button" class="gefahr" data-aktion="lampe-weg" data-id="${esc(l.id)}">Lampe löschen</button></div>
    </form>`;
  }).join('');
  return `<p class="klein">Deine Lampen gelten für alle Grows. Pro Grow wählst du sie im Reiter Licht aus.</p>
    ${lampenHtml || '<div class="karte"><p>Noch keine Lampe angelegt.</p></div>'}
    <div class="knopfreihe"><button class="zweit" data-aktion="lampe-neu">+ Neue Lampe</button></div>`;
}

// Knopf bzw. Anleitung, um die Seite als App ohne Adresszeile zu installieren
function istAlsApp() {
  return !!(z.installiert || (window.matchMedia && (window.matchMedia('(display-mode: standalone)').matches || window.matchMedia('(display-mode: window-controls-overlay)').matches)) || navigator.standalone);
}
function installKarte() {
  const ua = navigator.userAgent;
  const alsApp = istAlsApp();
  let inhalt;
  if (alsApp || z.installiert) inhalt = '<p>✓ Der Düngeplaner läuft bereits als App.</p>';
  else if (z.installEvent) inhalt = `<p class="klein">Installiert öffnet sich der Düngeplaner in einem eigenen Fenster ohne Adresszeile und bekommt ein eigenes Symbol.</p>
      <div class="knopfreihe"><button data-aktion="installieren">Als App installieren</button></div>`;
  else {
    let weg;
    if (/iPhone|iPad|iPod/.test(ua)) weg = 'In Safari unten auf <b>Teilen</b> tippen, dann <b>Zum Home-Bildschirm</b>.';
    else if (/Edg\//.test(ua)) weg = 'Oben rechts im Menü <b>…</b> auf <b>Apps → Diese Website als App installieren</b>. Ist der Düngeplaner schon installiert, steht er dort unter <b>Apps</b>.';
    else if (/Firefox\//.test(ua)) weg = 'Firefox kann Webseiten am Computer nicht als App installieren. Öffne den Düngeplaner dafür einmal in <b>Chrome</b> oder <b>Edge</b>.';
    else if (/Android/.test(ua)) weg = 'Im Browser-Menü <b>⋮</b> auf <b>App installieren</b> bzw. <b>Zum Startbildschirm hinzufügen</b>.';
    else if (/Chrome\//.test(ua)) weg = 'Rechts in der Adresszeile auf das Symbol <b>Installieren</b> klicken (Bildschirm mit Pfeil) oder im Menü <b>⋮</b> auf <b>Streamen, speichern und teilen → Seite als App installieren</b>. Ist er schon installiert, öffnest du ihn über das Symbol auf dem Desktop bzw. im Startmenü.';
    else if (/Safari\//.test(ua)) weg = 'In Safari im Menü <b>Ablage</b> auf <b>Zum Dock hinzufügen</b>.';
    else weg = 'Nutze dafür am besten Chrome oder Edge.';
    inhalt = `<p class="klein">${weg}</p>`;
  }
  return `<div class="karte"><h2 style="margin-top:0">Als App installieren</h2>${inhalt}</div>`;
}

function tabKonto() {
  return `<div class="karte"><h2 style="margin-top:0">Angemeldet als</h2>
      <p>${esc((z.user && z.user.email) || '')}</p>
      <div class="knopfreihe"><button class="zweit" data-aktion="abmelden">Abmelden</button></div>
      <p class="klein stand">App-Stand: ${STAND}</p></div>
    <form class="karte" data-form="pwneu" id="pwneuform">
      <h2 style="margin-top:0">Passwort ändern</h2>
      <p class="klein">Geht sofort, ohne E-Mail. Zur Sicherheit wird dein bisheriges Passwort abgefragt.</p>
      <label for="pwalt">Bisheriges Passwort</label>
      <input id="pwalt" name="alt" type="password" autocomplete="current-password" required>
      <label for="pwneu1">Neues Passwort (mindestens 6 Zeichen)</label>
      <input id="pwneu1" name="neu" type="password" autocomplete="new-password" minlength="6" required>
      <label for="pwneu2">Neues Passwort wiederholen</label>
      <input id="pwneu2" name="neu2" type="password" autocomplete="new-password" minlength="6" required>
      ${z.pwMeldung ? `<p class="${z.pwMeldung.gut ? 'hinweis' : 'fehler'}">${esc(z.pwMeldung.text)}</p>` : ''}
      <div class="knopfreihe"><button type="submit">Passwort ändern</button></div>
    </form>`;
}

// Nachricht über ntfy.sh verschicken
function ntfySenden(kanal, text) {
  return fetch('https://ntfy.sh/', {
    method: 'POST',
    body: JSON.stringify({ topic: kanal, title: 'Düngeplaner: neue Zugangsanfrage', message: text, tags: ['seedling'], click: location.origin + location.pathname }),
  }).then((r) => { if (!r.ok) throw new Error('ntfy ' + r.status); });
}
function neuerKanal() {
  const z36 = '0123456789abcdefghijklmnopqrstuvwxyz';
  const zufall = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => z36[b % 36]).join('');
  return 'duengeplaner-' + zufall;
}
function ntfyKarte() {
  const kanal = z.ntfyEntwurf ?? z.ntfy ?? '';
  return `<form class="karte" data-form="ntfy" id="ntfyform"><h2 style="margin-top:0">Benachrichtigung bei neuen Anfragen</h2>
    <p class="klein">Über die kostenlose App <b>ntfy</b> bekommst du eine Push-Nachricht aufs Handy, sobald jemand freigeschaltet werden möchte, auch wenn der Düngeplaner zu ist. In der Nachricht steht keine E-Mail-Adresse.</p>
    <ol class="schritte klein">
      <li>App <b>ntfy</b> installieren (Play Store bzw. App Store).</li>
      <li>Hier einen Kanal erzeugen und speichern.</li>
      <li>In ntfy auf <b>+</b> tippen, den Kanalnamen eingeben, Server <b>ntfy.sh</b> lassen, abonnieren.</li>
      <li>Mit „Test senden“ prüfen.</li>
    </ol>
    <label for="ntfykanal">Kanalname</label>
    <div class="leiste"><input id="ntfykanal" name="kanal" value="${esc(kanal)}" placeholder="noch keiner" autocomplete="off" spellcheck="false">
      <button type="button" class="zweit" data-aktion="ntfy-neu">Erzeugen</button></div>
    <p class="klein">Den Namen nicht weitergeben: Wer ihn kennt, kann Nachrichten an diesen Kanal schicken. Ruhezeiten regelt dein Handy („Bitte nicht stören“ bzw. Fokus).</p>
    <div class="knopfreihe"><button type="submit">Speichern</button><button type="button" class="zweit" data-aktion="ntfy-test">Test senden</button>
      ${z.ntfyMeldung ? `<span class="speicherstatus ${z.ntfyMeldung.gut ? 'gut' : 'fehlt'}">${esc(z.ntfyMeldung.text)}</span>` : ''}</div>
  </form>`;
}

function tabNutzer() {
  const datum = (t) => (t ? new Date(t).toLocaleDateString('de-DE') : '');
  const anfragen = z.anfragen.map((a) => `<div class="eintrag">
      <div><span class="datum">${esc(a.email)}</span> <span class="klein">angefragt am ${datum(a.zeit)}</span></div>
      <div class="knoepfe"><button class="mini voll" data-aktion="freischalten" data-email="${esc(a.email)}" data-id="${esc(a.id)}">Freischalten</button>
        <button class="mini zweit-mini" data-aktion="ablehnen" data-id="${esc(a.id)}">Ablehnen</button>
        <button class="mini zweit-mini" data-aktion="sperren" data-email="${esc(a.email)}" data-id="${esc(a.id)}">Sperren</button></div>
    </div>`).join('');
  const freigaben = z.freigaben.map((f) => `<div class="eintrag">
      <div><span class="datum">${esc(f.email)}</span> <span class="klein">seit ${datum(f.zeit)}</span></div>
      <div class="knoepfe"><button class="mini zweit-mini" data-aktion="entfernen" data-email="${esc(f.email)}">Entfernen</button>
        <button class="mini zweit-mini" data-aktion="sperren" data-email="${esc(f.email)}">Sperren</button></div>
    </div>`).join('');
  const gesperrte = z.gesperrte.map((g) => `<div class="eintrag">
      <div><span class="datum">${esc(g.email)}</span> <span class="klein">gesperrt am ${datum(g.zeit)}</span></div>
      <div><button class="mini zweit-mini" data-aktion="entsperren" data-email="${esc(g.email)}">Entsperren</button></div>
    </div>`).join('');
  return `<div class="karte"><h2 style="margin-top:0">Neue Nutzer</h2>
      <label class="check"><input type="checkbox" data-aktion="auto-freigabe" ${z.autoFreigabe ? 'checked' : ''}> Neue Nutzer automatisch freischalten</label>
      <p class="klein">${z.autoFreigabe ? 'An: Jeder mit bestätigter E-Mail-Adresse oder Google-Konto kann die App sofort nutzen. Sperren geht weiterhin.' : 'Aus: Neue Nutzer landen unter „Offene Anfragen“ und warten auf deine Freischaltung.'} Jeder sieht immer nur seine eigenen Daten.</p></div>
    <div class="karte"><h2 style="margin-top:0">Offene Anfragen</h2>
      ${anfragen || '<p class="klein">Keine offenen Anfragen.</p>'}</div>
    <div class="karte"><h2 style="margin-top:0">Freigeschaltet</h2>
      ${freigaben || '<p class="klein">Außer dir ist noch niemand freigeschaltet.</p>'}
      <form data-form="nutzer" id="nutzerform" class="leiste" style="margin-top:12px">
        <input name="email" type="email" placeholder="E-Mail direkt freischalten" required>
        <button type="submit">Hinzufügen</button>
      </form></div>
    <div class="karte"><h2 style="margin-top:0">Gesperrt</h2>
      ${gesperrte || '<p class="klein">Niemand gesperrt.</p>'}</div>
    <div class="karte"><h2 style="margin-top:0">Was die Knöpfe bewirken</h2>
      <ul class="klein">
        <li><b>Ablehnen</b> bzw. <b>Entfernen:</b> Der Zugang ist weg, aber nicht blockiert. Meldet sich die Person wieder an, landet sie erneut bei dir als Anfrage.</li>
        <li><b>Sperren:</b> Die Person kommt nicht mehr rein und kann auch keine neue Anfrage stellen. Ihre Daten bleiben erhalten. <b>Entsperren</b> hebt das auf, danach kann die Person wieder anfragen. Schaltest du eine gesperrte Adresse direkt frei, ist die Sperre automatisch weg.</li>
        <li><b>Ganz löschen</b> (Anmeldedaten und gespeicherte Daten) geht nur in der Firebase-Konsole: Authentication → Nutzer → Konto löschen, und unter Firestore → Daten → users den Ordner der Person. Aus der App heraus ginge das nur mit einem kostenpflichtigen Firebase-Tarif.</li>
      </ul></div>
    ${ntfyKarte()}`;
}

function tabFeedback() {
  const arten = ['Fehler', 'Wunsch', 'Frage', 'Sonstiges'];
  let liste = '';
  if (istAdmin()) {
    const offen = z.feedback.filter((f) => !f.erledigt).length;
    liste = `<div class="karte"><h2 style="margin-top:0">Eingegangenes Feedback (${offen} offen)</h2>
      ${z.feedback.length ? z.feedback.map((f) => `<div class="eintrag ${f.erledigt ? 'erledigt-fb' : ''}">
        <div><span class="datum">${new Date(f.zeit).toLocaleDateString('de-DE')}</span> <span class="klein">${esc(f.art)} · ${esc(f.email || '')}${f.seite ? ' · ' + esc(f.seite) : ''}</span></div>
        <div><button class="link-knopf klein" data-aktion="fb-erledigt" data-id="${esc(f.id)}">${f.erledigt ? 'wieder offen' : 'erledigt'}</button>
          <button class="weg" data-aktion="fb-weg" data-id="${esc(f.id)}" aria-label="Löschen">✕</button></div>
        <div class="details" style="color:var(--text)">${esc(f.text).replace(/\n/g, '<br>')}</div>
      </div>`).join('') : '<p class="klein">Noch kein Feedback.</p>'}
    </div>`;
  }
  return `<form class="karte" data-form="feedback" id="feedbackform">
      <h1>Feedback</h1>
      ${z.feedbackDanke ? '<div class="hinweis">Danke, dein Feedback ist angekommen.</div>' : ''}
      <label for="fbart">Worum geht es?</label>
      <select id="fbart" name="art">${arten.map((a) => `<option>${a}</option>`).join('')}</select>
      <label for="fbtext">Deine Nachricht</label>
      <textarea id="fbtext" name="text" required placeholder="Was ist dir aufgefallen, was wünschst du dir?" style="min-height:120px"></textarea>
      <div class="knopfreihe"><button type="submit">Senden</button></div>
      <p class="klein">Das Feedback wird in der App gespeichert, es geht keine E-Mail raus.${istAdmin() ? '' : ' Nur der Betreiber der App kann es lesen.'}</p>
    </form>${liste}`;
}

// Hintergrundwissen: warum wann wie viel gedüngt wird, mit Quellen
function tabHintergrund() {
  const Q = {
    n_veg: ['Saloner & Bernstein (2020): Stickstoff im Wachstum', 'https://doi.org/10.3389/fpls.2020.572293'],
    npk_bl: ['Bevan, Jones & Zheng (2021): N, P und K in der Blüte', 'https://doi.org/10.3389/fpls.2021.764103'],
    p: ['Shiponi & Bernstein (2021): Phosphor', 'https://doi.org/10.3389/fpls.2021.657323'],
    p_bugbee: ['Westmoreland & Bugbee (2022): hoher Phosphor ohne Mehrertrag', 'https://doi.org/10.3389/fpls.2022.1015652'],
    k_veg: ['Saloner, Sacks & Bernstein (2019): Kalium im Wachstum', 'https://doi.org/10.3389/fpls.2019.01369'],
    k_bl: ['Saloner & Bernstein (2022): Kalium in der Blüte', 'https://doi.org/10.3390/agronomy12051242'],
    mg_veg: ['Morad & Bernstein (2023): Magnesium im Wachstum', 'https://doi.org/10.3390/plants12142676'],
    mg_bl: ['Morad & Bernstein (2025): Magnesium, Cannabinoide und Terpene', 'https://doi.org/10.1186/s42238-025-00358-9'],
    ph: ['Cornell University: Bodenpflege für Cannabis (pH 6–6,5)', 'https://hemp.cals.cornell.edu/resources/reports-factsheets/2022-cornell-hemp-field-day-handouts/high-tunnel-soil-management-for-cannabis-sativa'],
  };
  const nr = Object.fromEntries(Object.keys(Q).map((k, i) => [k, i + 1]));
  const q = (...keys) => `<sup>${keys.map((k) => `[${nr[k]}]`).join('')}</sup>`;
  // Ziele, mit denen die App gerade rechnet (Standard oder eigene Werte)
  const ziel = (key) => {
    const std = P.STANDARD_ZIELE.photo[key] || {};
    const eig = (z.grundwerte && z.grundwerte.ziele && z.grundwerte.ziele.photo && z.grundwerte.ziele.photo[key]) || {};
    return { ...std, ...Object.fromEntries(Object.entries(eig).filter(([, v]) => v !== null && v !== undefined)) };
  };
  const zw = (key, f) => { const v = ziel(key)[f]; return v ? `${v}` : '–'; };
  // Rechnung für den aktuellen Grow
  const grow = aktuellerGrow();
  let deinPlan = '';
  if (grow) {
    const p = P.plan(grow, z.grundwerte, z.wasser, P.tagAus(heute()));
    if (p) {
      const kanne = zahl(Number(grow.kanne) || 5);
      const zeilen = p.phasen.filter((ph) => !ph.entfaellt).map((ph) => {
        const k = ph.proKanne, l = ph.loesung;
        const ml = [k.blau ? `Blau ${k.blau} ml` : '', k.rot ? `Rot ${k.rot} ml` : '', k.mkp ? `MKP ${k.mkp} ml` : '', k.calcium ? `${caName(ph.calcium)} ${k.calcium} ml` : '', k.bittersalz ? `Bittersalz ${k.bittersalz} ml` : ''].filter(Boolean).join(' · ') || 'nur Wasser';
        return `<tr><td>${esc(ph.name)}</td><td>${esc(ml)}</td><td class="zahl">${l.istGabe ? `${l.n} / ${l.p} / ${l.k} / ${l.ca} / ${l.mg}` : `– / – / – / ${l.ca} / ${l.mg}`}</td><td class="zahl">${l.istGabe ? zahl(l.ecErwartet) : '–'}</td></tr>`;
      }).join('');
      deinPlan = `<h2>So rechnet die App gerade für „${esc(grow.name || 'deinen Grow')}“</h2>
        <p class="klein">ml Stammlösung je Kanne mit ${kanne} L bei ${Number(grow.startProzent ?? 100)} %, darunter was dann in der Gießlösung steht (mg/l, inklusive deines Leitungswassers).</p>
        <div class="tabelle-huelle"><table><thead><tr><th>Phase</th><th>ml je Kanne</th><th class="zahl">N / P / K / Ca / Mg</th><th class="zahl">EC</th></tr></thead><tbody>${zeilen}</tbody></table></div>`;
    }
  }
  return `<div class="karte hintergrund"><h1>Hintergrundwissen</h1>
    <p>Für alle, die genauer wissen wollen, warum die App in welcher Woche wie viel vorschlägt. Wer einfach nur gießen will, braucht das hier nicht.</p>

    <h2>Wie die App rechnet</h2>
    <p>Die App denkt nicht in „ml Dünger“, sondern in <b>Nährstoffzielen</b>: so viele Milligramm Stickstoff (N), Phosphor (P), Kalium (K), Calcium (Ca) und Magnesium (Mg) sollen in einem Liter der fertigen Gießlösung stehen. Daraus rechnet sie rückwärts, wie viel von jedem Salz in die Kanne muss.</p>
    <ul>
      <li><b>Stammlösung:</b> 100 g Salz auf 1 L, also 1 ml = 100 mg Salz. Ein Salz mit 15 % Stickstoff bringt je ml genau 15 mg N.</li>
      <li><b>Etiketten umrechnen:</b> Hersteller geben P, K, Ca und Mg als Oxid an. Die App rechnet in reine Nährstoffe um: P₂O₅ × 0,436 = P, K₂O × 0,830 = K, CaO × 0,715 = Ca, MgO × 0,603 = Mg.</li>
      <li><b>Leitungswasser zählt mit:</b> Was dein Wasser an Calcium und Magnesium mitbringt, zieht die App vom Ziel ab. Deshalb brauchst du mit hartem Wasser kaum Calcinit.</li>
      <li><b>Reihenfolge:</b> Calcium-Dünger aus dem Calcium-Ziel, in der vegetativen Phase Blau aus dem Stickstoff, in der Blüte Rot aus dem Kalium und MKP aus dem Phosphor (Rot und MKP zusammen lösen K und P gleichzeitig). Fehlt danach Stickstoff, kommt etwas Blau dazu, fehlt Magnesium, Bittersalz.</li>
      <li><b>Runden:</b> Am Ende auf ganze ml je Kanne, damit man es abmessen kann. Die Prozent-Auswahl skaliert alles gleichmäßig.</li>
    </ul>

    <h2>Die Phasen im Einzelnen</h2>
    <p class="klein">Zielwerte in mg/l (Photoperiode, so wie sie gerade eingestellt sind). „Min.“ heißt: Mindestwert, wird nur aufgefüllt, wenn zu wenig da ist.</p>
    <div class="tabelle-huelle"><table><thead><tr><th>Phase</th><th class="zahl">N</th><th class="zahl">P</th><th class="zahl">K</th><th class="zahl">Ca</th><th class="zahl">Mg (Min.)</th></tr></thead><tbody>
      ${['wachstum', 'uebergang', 'bluete13', 'hauptbluete', 'runter'].map((k) => `<tr><td>${P.PHASEN_NAMEN.photo[k]}</td><td class="zahl">${zw(k, 'n')}${k !== 'wachstum' && ziel(k).n ? ' (Min.)' : ''}</td><td class="zahl">${zw(k, 'p')}</td><td class="zahl">${zw(k, 'k')}</td><td class="zahl">${zw(k, 'ca')}</td><td class="zahl">${zw(k, 'mg')}</td></tr>`).join('')}
    </tbody></table></div>

    <h3>Vordüngung der Erde: nur Wasser</h3>
    <p>Frische Erde ist vorgedüngt. Wie lange das reicht, hängt von der Erde ab (bei Plagron Lightmix etwa eine Woche, bei Floragard Growmix bis zu vier). Zusätzlicher Dünger würde sich jetzt nur als Salz im Topf sammeln und die jungen Wurzeln stressen.</p>

    <h3>Vegetative Phase: Stickstoff im Vordergrund</h3>
    <p>Die Pflanze baut Blätter und Triebe, dafür braucht sie vor allem Stickstoff. Deshalb Hakaphos Blau (15-10-15). In Versuchen mit Topfkultur ohne Erde wuchs medizinisches Cannabis in der vegetativen Phase mit 160 mg/l N am besten, mit 30 mg/l deutlich schlechter${q('n_veg')}. Die App zielt bewusst niedriger (${zw('wachstum', 'n')} mg/l), weil du in vorgedüngter Erde ohne Ablaufwasser gießt: Was die Pflanze nicht aufnimmt, bleibt im Topf. Wer mehr will, stellt die Prozent-Auswahl höher und beobachtet die Blattspitzen.</p>

    <h3>Vorblüte / Stretch (12/12 bis erste Blütenansätze)</h3>
    <p>Nach der Umstellung schießt die Pflanze noch einmal in die Höhe. Sie braucht weiter Stickstoff, aber schon mehr Kalium für die kommende Blüte. Deshalb wechselt die App auf Hakaphos Rot (8-12-24) und hält Stickstoff mit einem Mindestwert von ${zw('uebergang', 'n')} mg/l oben. Kalium ist im Wachstum in Versuchen bis in hohe Bereiche gut vertragen worden, konkurriert aber mit Calcium und Magnesium um die Aufnahme${q('k_veg')}. Deshalb geht Calcium hier hoch.</p>

    <h3>Blütephase Woche 1–3</h3>
    <p>Die Blüten werden angelegt, viele neue Zellen entstehen. Calcium steckt in den Zellwänden und kann in der Pflanze kaum umverteilt werden, neue Triebe brauchen also ständig Nachschub aus dem Gießwasser. Darum steht Calcium hier mit ${zw('bluete13', 'ca')} mg/l am höchsten, Kalium steigt auf ${zw('bluete13', 'k')} mg/l.</p>

    <h3>Hauptblüte (Blütephase ab Woche 4): MKP dazu</h3>
    <p>Jetzt kommt MKP für Phosphor und Kalium. Viele Düngeschemata geben in der Blüte sehr viel Phosphor, teils über 100 mg/l. Die Forschung stützt das kaum: In Versuchen lag der beste Bereich bei etwa 30–90 mg/l P, schon 30 mg/l brachten rund 80 % des Höchstertrags${q('p')}. Ein anderer Versuch fand das Optimum um 59 mg/l${q('npk_bl')}, und mehr Phosphor brachte dort weder mehr Ertrag noch bessere Qualität, sondern landete im Ablaufwasser${q('p_bugbee')}. Die App zielt deshalb auf ${zw('hauptbluete', 'p')} mg/l. Beim Kalium zeigte ein Versuch in der Blüte keinen Mehrertrag durch mehr Kalium${q('npk_bl')}, ein anderer empfiehlt sogar nur 60 mg/l, weil mehr Kalium die Cannabinoid- und Terpengehalte senkte${q('k_bl')}. Die ${zw('hauptbluete', 'k')} mg/l der App liegen also eher großzügig. Stickstoff bleibt mit mindestens ${zw('hauptbluete', 'n')} mg/l im Spiel, denn in der Blüte zeigten Versuche ebenfalls weniger Ertrag bei zu wenig Stickstoff${q('npk_bl')}.</p>

    <h3>Magnesium</h3>
    <p>Magnesium sitzt im Blattgrün. In Versuchen war die Pflanze unter 20 mg/l eingeschränkt und lief bei 35–70 mg/l am besten${q('mg_veg')}. In der Blüte lag das Optimum bei 35 mg/l, auch für Cannabinoide und Terpene; deutlich mehr kostete etwas Ertrag${q('mg_bl')}.</p>
    <p>Calcium und Magnesium konkurrieren an der Wurzel um die Aufnahme. Viel Calcium bei wenig Magnesium führt deshalb schnell zu Magnesiummangel, obwohl „genug“ da wäre. Die App rechnet darum so:</p>
    <ul>
      <li>mindestens <b>${zw('hauptbluete', 'mg')} mg/l</b> Magnesium in vegetativer Phase, Vorblüte und Blütephase,</li>
      <li>und mindestens <b>ein Drittel des Calciums</b> (Calcium zu Magnesium höchstens ${P.CA_JE_MG} : 1). Bei sehr hartem Wasser mit viel Calcium steigt Magnesium also mit,</li>
      <li>aber höchstens <b>${P.MG_HOECHSTENS} mg/l</b>, denn darüber sank in Versuchen der Ertrag${q('mg_bl')}.</li>
      <li>Beim Runterfahren gibt es kein Ziel mehr, gegen Ende braucht die Pflanze weniger.</li>
    </ul>
    <p>Woher das Magnesium kommt, ist egal: Leitungswasser, Hakaphos (beide enthalten etwas Mg), CalMag oder Bittersalz. Die App zählt alles zusammen und ergänzt nur die Lücke.</p>

    <h3>Ende der Blütephase: runterfahren, dann nur Wasser</h3>
    <p>Zum Schluss soll die Pflanze aufbrauchen, was noch im Topf ist, und sich nicht mehr an frischem Dünger satt trinken. Das ist vor allem Erfahrungswissen; dass ein „Spülen“ den Geschmack verbessert, ist wissenschaftlich nicht gut belegt. Weniger Salz im Topf am Ende schadet aber nicht.</p>

    <h3>pH-Wert</h3>
    <p>In Erde nimmt Cannabis Nährstoffe zwischen etwa pH 6 und 6,5 am besten auf${q('ph')}. Leitungswasser mit viel Karbonathärte drückt den pH nach oben, deshalb erst nach dem Mischen messen und dann senken.</p>

    <h3>Wichtig zur Einordnung</h3>
    <p>Fast alle Versuche liefen in erdlosen Substraten oder Hydrokultur mit Ablaufwasser. In vorgedüngter Torferde ohne Ablaufwasser sammelt sich mehr im Topf, deshalb rechnet die App vorsichtiger. Sorten reagieren außerdem unterschiedlich. Die Zielwerte sind ein Startpunkt, kein Gesetz: Messen, beobachten, über die Prozent-Auswahl nachsteuern.</p>

    ${deinPlan}

    <h2>Quellen</h2>
    <ol class="quellen">${Object.entries(Q).map(([, [titel, url]]) => `<li><a href="${url}" target="_blank" rel="noopener">${esc(titel)}</a></li>`).join('')}
      <li>Dünger-Gehalte: Etiketten von Hakaphos Blau und Rot, MKP, YaraLiva Calcinit und Canna CalMag Agent; BioBizz- und GHE-CalMag nach Händlerangaben.</li></ol>
  </div>`;
}

function tabAnleitung() {
  return `<div class="karte"><h1>Stammlösungen ansetzen</h1>
    <p>Jedes Salz bekommt einen eigenen Kanister mit <b>100 g Salz auf 1 Liter</b> Lösung. Dann ist <b>1 ml = 0,1 g Salz</b>, und alle Mengen in der App sind ganze ml.</p>
    <h2>Du brauchst</h2>
    <ul>
      <li>Küchenwaage, am besten auf 1 g genau</li>
      <li>Messbecher mit 1-Liter-Marke, Trichter</li>
      <li>einen Kanister je Salz, beschriftet (Blau, Rot, MKP, Calcinit, ggf. Bittersalz), am besten undurchsichtig</li>
      <li>Pipette oder Spritzen (10 bzw. 20 ml), je Salz eine eigene</li>
      <li>Handschuhe und Schutzbrille</li>
    </ul>
    <h2>So geht's (je Liter)</h2>
    <ol class="schritte">
      <li><b>100 g</b> Salz abwiegen.</li>
      <li>In den Messbecher geben und mit etwa <b>700 ml warmem Wasser</b> (30–40 °C) verrühren, bis alles gelöst und klar ist.</li>
      <li>Mit Wasser <b>bis zur 1-Liter-Marke auffüllen</b>. Nicht einen Liter Wasser zusätzlich dazugeben, sonst stimmt die Stärke nicht.</li>
      <li>Abkühlen lassen und in den beschrifteten Kanister füllen. Für 5 Liter das Ganze fünfmal wiederholen.</li>
      <li>Kanister mit Salz, „100 g/L“ und Datum beschriften.</li>
    </ol>
    <h2>Wichtig</h2>
    <ul>
      <li><b class="t-ca">Calcinit immer allein</b> ansetzen und aufbewahren. Laut Etikett verträgt es sich im Konzentrat nur mit Düngern ohne Phosphat und Sulfat. Mit Hakaphos oder MKP zusammen fällt ein weißer Niederschlag aus, und beides ist für die Pflanze verloren.</li>
      <li><b class="t-mg">Bittersalz</b> (Magnesiumsulfat) brauchst du nur, wenn die App es im Plan anzeigt, also wenn dein Wasser wenig Magnesium hat. Es gibt es günstig in Drogerie, Apotheke oder Gartenmarkt. Auch Bittersalz nie mit Calcinit zusammen ansetzen, sonst bildet sich Gips.</li>
      <li>In der Gießkanne nacheinander zugeben: erst Hakaphos und MKP, umrühren, dann Bittersalz, umrühren, zuletzt Calcinit oder CalMag, umrühren. Verdünnt vertragen sie sich.</li>
      <li>CalMag ist schon flüssig und wird direkt abgemessen, dafür brauchst du keine Stammlösung.</li>
      <li>Vor jedem Abmessen den Kanister kurz schütteln.</li>
      <li>Kühl, dunkel und verschlossen lagern. Bilden sich bei Kälte Kristalle, leicht anwärmen und schütteln. Wird eine Lösung trüb, flockig oder grünlich, neu ansetzen.</li>
      <li>pH-Minus kommt immer zuletzt in die Kanne, erst nach dem Messen und tropfenweise.</li>
    </ul>
    <h2>Sicherheit</h2>
    <p class="klein">Calcinit kann laut Etikett schwere Augenschäden verursachen und ist beim Verschlucken gesundheitsschädlich. Beim Abwiegen und Ansetzen Schutzbrille und Handschuhe tragen, Kanister außer Reichweite von Kindern und Haustieren aufbewahren, dabei nicht essen und trinken.</p>
  <p class="klein stand">App-Stand: ${STAND}</p>
  </div>`;
}

function tabGrundwerte() {
  const nutzer = (z.grundwerte && z.grundwerte.ziele) || {};
  const namen = { n: 'Stickstoff N', p: 'Phosphor P', k: 'Kalium K', ca: 'Calcium Ca' };
  const tabelle = (typ, titel) => {
    const zeilen = Object.keys(P.STANDARD_ZIELE[typ]).map((k) => {
      const std = P.STANDARD_ZIELE[typ][k];
      const eig = (nutzer[typ] && nutzer[typ][k]) || {};
      const felder = P.zielFelder(typ, k);
      const zelle = (f) => felder.includes(f)
        ? `<td><input name="${typ}.${k}.${f}" inputmode="decimal" value="${esc(zahl(eig[f] ?? std[f]))}"></td>`
        : '<td class="zahl klein">–</td>';
      return `<tr><td>${P.PHASEN_NAMEN[typ][k]}</td>${zelle('n')}${zelle('k')}${zelle('p')}${zelle('ca')}${zelle('mg')}</tr>`;
    }).join('');
    return `<h2>${titel}</h2><div class="tabelle-huelle"><table>
      <thead><tr><th>Phase</th><th>N mg/l</th><th>K mg/l</th><th>P mg/l</th><th>Ca mg/l</th><th>Mg mg/l</th></tr></thead>
      <tbody>${zeilen}</tbody></table></div>`;
  };
  const d = P.DUENGER;
  const v = P.vorrat(z.grundwerte);
  const haken = (k, text, hilfe = '') => `<label class="check"><input type="checkbox" data-aktion="vorrat" data-duenger="${k}" ${v[k] ? 'checked' : ''}>${text}${hilfe ? ` <span class="klein">${hilfe}</span>` : ''}</label>`;
  const auto = P.calciumQuelle({ calcium: 'auto' }, z.grundwerte);
  return `<div class="karte"><h1>Meine Dünger</h1>
    <p class="klein">Hakaphos Blau, Hakaphos Rot und MKP braucht die App immer. Hak hier an, was du sonst noch hast. Die App sucht sich dann selbst aus, was am besten passt, und rechnet die Mengen danach.</p>
    <h2>Calcium</h2>
    ${haken('calcinit', 'YaraLiva Calcinit', '(als Stammlösung 100 g/L)')}
    ${haken('calmag_canna', 'Canna CalMag Agent')}
    ${haken('calmag_biobizz', 'BioBizz CalMag')}
    ${haken('calmag_ghe', 'GHE / Terra Aquatica Calcium Magnesium')}
    <h2>Magnesium</h2>
    ${haken('bittersalz', 'Bittersalz (Magnesiumsulfat)', '(als Stammlösung 100 g/L)')}
    <p class="hinweis klein">${auto ? `Die App nimmt jetzt <b>${esc(caName(auto))}</b>${v.bittersalz ? ' und bei Bedarf Bittersalz' : ''}.` : 'Ohne Calcium-Dünger rechnet die App nur mit dem Calcium aus deinem Leitungswasser.'} ${v.bittersalz && v.calcinit ? 'Mit Calcinit und Bittersalz lassen sich Calcium und Magnesium getrennt und am genauesten dosieren.' : !v.bittersalz ? 'Mit Bittersalz könnte sie Magnesium gezielt ergänzen, wenn dein Wasser zu wenig hat.' : ''} Im Grow unter Bearbeiten lässt sich die Calcium-Quelle auch fest einstellen.</p>
    ${P.duengerTipp(z.grundwerte, z.wasser) ? `<p class="klein tipp">💡 ${esc(P.duengerTipp(z.grundwerte, z.wasser))}</p>` : ''}
  </div>
  <form class="karte" data-form="grundwerte" id="grundwerteform">
    <h1>Nährstoffziele</h1>
    <p class="klein">So viel soll in der fertigen Gießlösung stehen (mg pro Liter). Die App rechnet daraus die ml Stammlösung: in der vegetativen Phase Hakaphos Blau aus dem Stickstoff, in der Blüte Hakaphos Rot aus dem Kalium, MKP aus dem Phosphor, Calcinit bzw. CalMag aus dem Calcium abzüglich deines Leitungswassers. Stickstoff in der Blüte und Magnesium sind Mindestwerte: Fehlt etwas, gibt die App etwas Blau bzw. Bittersalz dazu. Magnesium wird außerdem an das Calcium angepasst (Calcium zu Magnesium höchstens 3 : 1, Magnesium höchstens 70 mg/l). Gilt für alle deine Grows. Du musst hier nichts ändern, die Standardwerte passen für die meisten.</p>
    ${tabelle('photo', 'Photoperiode')}
    ${tabelle('auto', 'Autoflower')}
    <div class="knopfreihe"><button type="submit">Speichern</button><button type="button" class="zweit" data-aktion="standard">Standard wiederherstellen</button></div>
  </form>
  <div class="karte"><h2 style="margin-top:0">Gerechnet wird mit</h2>
    <ul class="klein">
      <li>${d.blau.name}</li><li>${d.rot.name}</li><li>${d.mkp.name}</li><li>${d.calcinit.name}</li><li>${d.bittersalz.name} (nur wenn dein Wasser zu wenig Magnesium hat)</li>
      <li>Canna CalMag Agent (5,9 % N, 6,8 % CaO, 2,4 % MgO, 1,258 kg je Liter): je ml ca. ${P.CALMAG_N_JE_ML} mg Stickstoff, ${P.CALMAG_CA_JE_ML} mg Calcium, ${P.CALMAG_MG_JE_ML} mg Magnesium</li>
      <li>BioBizz CalMag (4,2 % CaO, 1,7 % MgO, ohne Stickstoff): je ml ca. 35 mg Calcium, 12 mg Magnesium</li>
      <li>GHE / Terra Aquatica Calcium Magnesium (4 % CaO, 1 % MgO): je ml ca. 34 mg Calcium, 7 mg Magnesium (Dichte geschätzt)</li>
      <li>Stammlösungen mit 100 g Salz auf 1 L, also 1 ml = 0,1 g</li>
    </ul>
  </div>`;
}

// ---------- Eingaben ----------
const zahlAus = (v) => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim().replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  return isNaN(n) ? null : n;
};

appEl.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const form = ev.target;
  const fd = new FormData(form);

  if (form.id === 'pwneuform') {
    if (fd.get('neu') !== fd.get('neu2')) { z.pwMeldung = { text: 'Die beiden neuen Passwörter stimmen nicht überein.' }; render(true); return; }
    try { await z.store.passwortAendern(fd.get('alt'), fd.get('neu')); z.pwMeldung = { text: 'Dein Passwort ist geändert.', gut: true }; }
    catch (e) { z.pwMeldung = { text: fehlertext(e) }; }
    render(true); return;
  }
  if (form.id === 'resetform') {
    const a = z.aktion;
    if (fd.get('pw') !== fd.get('pw2')) { a.meldung = 'Die beiden Passwörter stimmen nicht überein.'; render(true); return; }
    try { await z.store.resetSetzen(a.code, fd.get('pw')); a.zustand = 'fertig'; }
    catch (e) { a.meldung = fehlertext(e); }
    render(true); return;
  }
  if (form.id === 'login') {
    z.loginEmail = (fd.get('email') || '').trim();
    try { await z.store.anmelden(z.loginEmail, fd.get('pw')); }
    catch (e) { renderLogin(fehlertext(e), 'anmelden'); }
    return;
  }
  if (form.id === 'registrieren') {
    z.loginEmail = (fd.get('email') || '').trim();
    if (fd.get('pw') !== fd.get('pw2')) { renderLogin('Die beiden Passwörter stimmen nicht überein.', 'registrieren'); return; }
    try { await z.store.registrieren(z.loginEmail, fd.get('pw')); z.loginModus = 'anmelden'; }
    catch (e) { renderLogin(fehlertext(e), 'registrieren'); }
    return;
  }
  if (form.id === 'vergessen') {
    z.loginEmail = (fd.get('email') || '').trim();
    try { await z.store.passwortVergessen(z.loginEmail); renderLogin('Falls es ein Konto mit dieser Adresse gibt, ist der Link unterwegs. Schau auch im Spam-Ordner nach.', 'anmelden', true); }
    catch (e) { renderLogin(fehlertext(e), 'vergessen'); }
    return;
  }

  if (form.id === 'growform') {
    const neu = form.dataset.neu === '1';
    if (neu) z.neuEntwurf = null;
    const alt = neu ? {} : aktuellerGrow();
    const typ = fd.get('typ');
    const grow = {
      ...alt,
      name: (fd.get('name') || '').trim(),
      typ,
      bluetedauer: Number(fd.get('bluetedauer')) || P.BLUETEDAUER[typ].standard,
      start: fd.get('start') || fd.get('umtopf') || fd.get('umstellung') || fd.get('bluete') || '',
      umtopf: fd.get('umtopf') ?? alt.umtopf ?? '',
      umstellung: typ === 'photo' ? (fd.get('umstellung') ?? alt.umstellung ?? '') : '',
      bluete: fd.get('bluete') ?? alt.bluete ?? '',
      calcium: fd.get('calcium'),
      erde: fd.get('erde') || alt.erde || 'unbekannt',
      startProzent: Number(alt.startProzent ?? 100),
      kanne: zahlAus(fd.get('kanne')) || 5,
      abgeschlossen: neu ? false : fd.get('abgeschlossen') === 'on',
      ...(neu ? {} : { ernteDaten: {
        datum: fd.get('ernteDatum') || '', gramm: zahlAus(fd.get('ernteGramm')),
        sterne: Number(fd.get('ernteSterne')) || null, notiz: (fd.get('ernteNotiz') || '').trim(),
      } }),
    };
    if (neu) delete grow.id;
    // Daten ordnen: die Blütenansätze sind maßgeblich, frühere Daten werden angepasst
    const geordnet = P.ordneDaten(grow);
    Object.assign(grow, geordnet.grow);
    z.growMeldung = { gut: true, text: '✓ Gespeichert.' + (geordnet.hinweise.length ? ' ' + geordnet.hinweise.join(' ') + ' Stimmt ein Datum nicht, korrigier es hier.' : '') };
    const id = z.store.saveGrow(grow);
    z.neuerGrow = false;
    if (neu) { z.tab = 'heute'; merke('tab', 'heute'); waehleGrow(id); }
    else render(true);
    return;
  }

  if (form.id === 'nutzerform') {
    const email = (fd.get('email') || '').trim();
    if (email) z.store.freischalten(email, null);
    render(true); return;
  }
  if (form.id === 'feedbackform') {
    const text = (fd.get('text') || '').trim();
    if (!text) return;
    z.store.sendeFeedback({ art: fd.get('art'), text, zeit: Date.now(), email: (z.user && z.user.email) || '', seite: z.vorFeedback || '' });
    z.feedbackDanke = true;
    render(true); return;
  }
  if (form.dataset.form === 'lampe') {
    const id = form.dataset.id;
    const punkte = [];
    const alt = (lampen().find((x) => x.id === id) || {}).punkte || [];
    const gleich = (a1, b1) => a1 !== null && b1 !== null && Math.abs(a1 - b1) < 0.05;
    for (let i = 0; form.elements['p' + i]; i++) {
      const p = zahlAus(form.elements['p' + i].value);
      const ppfd = zahlAus(form.elements['ppfd' + i].value);
      const d18 = zahlAus(form.elements['dli' + i].value);
      const d12 = zahlAus(form.elements['dlib' + i].value);
      const vorher = alt.find((x) => x.p === p);
      const v = vorher ? { ppfd: Math.round(vorher.ppfd), d18: Math.round(P.dliAusPpfd(vorher.ppfd, 18) * 10) / 10, d12: Math.round(P.dliAusPpfd(vorher.ppfd, 12) * 10) / 10 } : {};
      // geändertes Feld gewinnt; bei neuen Zeilen das erste ausgefüllte
      let neu = null;
      if (ppfd !== null && !gleich(ppfd, v.ppfd ?? null)) neu = ppfd;
      else if (d18 !== null && !gleich(d18, v.d18 ?? null)) neu = P.ppfdAusDli(d18, 18);
      else if (d12 !== null && !gleich(d12, v.d12 ?? null)) neu = P.ppfdAusDli(d12, 12);
      else if (vorher) neu = vorher.ppfd;
      if (p && neu) punkte.push({ p, ppfd: neu });
    }
    const name = (form.elements.name.value || '').trim() || 'Lampe';
    z.store.saveLicht({ ...z.licht, lampen: lampen().map((x) => (x.id === id ? { ...x, name, punkte } : x)) });
    render(true); return;
  }
  if (form.id === 'lichtplanform') {
    const grow = aktuellerGrow();
    const plaene = { ...((z.licht && z.licht.plaene) || {}) };
    for (const [n, v] of fd.entries()) {
      const name = n.slice(2);
      const pz = zahlAus(v);
      if (pz === null) delete plaene[lichtKey(grow, name)]; else plaene[lichtKey(grow, name)] = pz;
    }
    z.store.saveLicht({ ...z.licht, plaene });
    render(true); return;
  }
  if (form.id === 'ntfyform') {
    const kanal = (fd.get('kanal') || '').trim();
    if (kanal && !/^[A-Za-z0-9_-]{8,64}$/.test(kanal)) { z.ntfyMeldung = { text: 'Nur Buchstaben, Zahlen, - und _ (8–64 Zeichen).' }; render(true); return; }
    const ok = await z.store.saveNtfy(kanal);
    z.ntfyEntwurf = null;
    z.ntfyMeldung = ok === false ? { text: 'Speichern fehlgeschlagen. Sind die Firestore-Regeln ergänzt?' } : { text: kanal ? '✓ Gespeichert.' : '✓ Benachrichtigung ausgeschaltet.', gut: true };
    render(true); return;
  }
  if (form.id === 'messform') {
    const grow = aktuellerGrow();
    const name = form.dataset.woche;
    const ec = zahlAus(fd.get('ec')), ph = zahlAus(fd.get('ph')), phVor = zahlAus(fd.get('phVor')), tropfen = zahlAus(fd.get('tropfen'));
    const neu = { ...z.messwerte };
    if (ec === null && ph === null && phVor === null) delete neu[messKey(grow, name)];
    else neu[messKey(grow, name)] = { ec, ph, phVor, tropfen, datum: heute(), prozent: Number(grow.startProzent ?? 100), wasserEc: P.wasserWirksam(z.wasser).ec };
    // Für die pH-Hilfe merken (die letzten 30 Messungen)
    if (phVor !== null) {
      const gruppe = phGruppe(name);
      neu._ph = [...(z.messwerte._ph || []), { datum: heute(), gruppe, liter: Number(grow.kanne) || 5, phVor, tropfen: tropfen || 0, phNach: ph }].slice(-30);
    }
    z.store.saveMesswerte(neu);
    // Messung auch im Protokoll festhalten
    const teile = [ec !== null ? `EC ${zahl(ec)}` : '', phVor !== null ? `pH nach dem Mischen ${zahl(phVor)}` : '', tropfen ? `${zahl(tropfen)} Tropfen pH-Minus` : '', ph !== null ? `pH ${phVor !== null ? 'danach ' : ''}${zahl(ph)}` : ''].filter(Boolean);
    if (teile.length) ereignis(grow, `Gemessen in ${P.anzeige(name)}: ${teile.join(' · ')}`);
    z.messOffen = null;
    render(true); return;
  }
  if (form.id === 'notizform') {
    const grow = aktuellerGrow();
    const text = (fd.get('text') || '').trim();
    if (grow && text) z.store.saveEintrag(grow.id, { art: 'notiz', woche: form.dataset.woche, text, datum: heute(), gespeichert: Date.now() });
    z.notizOffen = null;
    render(true); return;
  }
  if (form.id === 'meldeform') {
    const grow = aktuellerGrow();
    const datum = fd.get('datum');
    if (grow && datum) z.store.saveGrow({ ...grow, [form.dataset.feld]: datum });
    render(true);
    return;
  }

  if (form.id === 'eintragform') {
    const grow = aktuellerGrow();
    const nurWasser = fd.get('nurWasser') === 'on';
    const datum = fd.get('datum');
    const v = vorschlag(grow, datum);
    const eintrag = {
      ...(z.bearbeite || {}),
      datum,
      phase: v.phase,
      nurWasser,
      blau: nurWasser ? 0 : (zahlAus(fd.get('blau')) || 0),
      rot: nurWasser ? 0 : (zahlAus(fd.get('rot')) || 0),
      mkp: nurWasser ? 0 : (zahlAus(fd.get('mkp')) || 0),
      calcium: nurWasser ? 0 : (zahlAus(fd.get('calcium')) || 0),
      bittersalz: nurWasser ? 0 : (zahlAus(fd.get('bittersalz')) || 0),
      calciumQuelle: (z.bearbeite && z.bearbeite.calciumQuelle) || quelleVon(grow),
      liter: zahlAus(fd.get('liter')),
      ecLoesung: zahlAus(fd.get('ecLoesung')),
      phLoesung: zahlAus(fd.get('phLoesung')),
      notiz: (fd.get('notiz') || '').trim(),
      gespeichert: Date.now(),
    };
    z.store.saveEintrag(grow.id, eintrag);
    z.bearbeite = null;
    render(true);
    return;
  }

  if (form.id === 'wasserform') {
    const us = zahlAus(fd.get('ecUs'));
    const gespeichert = z.store.saveWasser({
      ca: zahlAus(fd.get('ca')), mg: zahlAus(fd.get('mg')),
      ec: us === null ? null : Math.round(us) / 1000,
      kh: zahlAus(fd.get('kh')), ph: zahlAus(fd.get('ph')),
      stand: ((fd.get('stand') || '').match(/\d{4}/) || [''])[0],
      anteil: Number(fd.get('anteil')) || 100,
    });
    z.wasserEntwurf = null;
    z.wasserStatus = 'speichert';
    z.meldung = null;
    if (document.activeElement) document.activeElement.blur();
    render(true);
    // Nach 6 Sekunden ohne Bestätigung vom Server Bescheid geben, aber weiter warten
    const zeit = setTimeout(() => { if (z.wasserStatus === 'speichert') { z.wasserStatus = 'wartet'; render(true); } }, 6000);
    const ok = await Promise.resolve(gespeichert);
    clearTimeout(zeit);
    z.wasserStatus = ok === false ? 'fehler' : 'ok';
    render(true);
    return;
  }

  if (form.id === 'grundwerteform') {
    const ziele = { photo: {}, auto: {} };
    for (const [name, wert] of fd.entries()) {
      const [typ, k, feld] = name.split('.');
      ziele[typ][k] = ziele[typ][k] || {};
      ziele[typ][k][feld] = zahlAus(wert) || 0;
    }
    z.store.saveGrundwerte({ ...(z.grundwerte || {}), ziele });
    render(true);
  }
});

function growUngespeichert(ev) {
  const gf = ev.target.closest && ev.target.closest('#growform');
  if (!gf || gf.dataset.neu === '1') return;
  z.growMeldung = { gut: false, text: 'Noch nicht gespeichert – zum Übernehmen auf Speichern tippen.' };
  gf.classList.add('ungespeichert');
  const reihe = gf.querySelector('.knopfreihe');
  const alt = reihe && reihe.querySelector('.speicherstatus');
  if (alt) alt.remove();
  const knopf = reihe && reihe.querySelector('button[type=submit]');
  if (knopf) knopf.insertAdjacentHTML('afterend', `<span class="speicherstatus offen">${z.growMeldung.text}</span>`);
}
appEl.addEventListener('input', growUngespeichert);
function neuEntwurfMerken(ev) {
  const gf = ev.target.closest && ev.target.closest('#growform');
  if (!gf || gf.dataset.neu !== '1') return;
  const g = Object.fromEntries(new FormData(gf).entries());
  z.neuEntwurf = { ...(z.neuEntwurf || {}), ...g, kanne: zahlAus(g.kanne) || 5 };
}
appEl.addEventListener('input', neuEntwurfMerken);
appEl.addEventListener('change', neuEntwurfMerken);
appEl.addEventListener('change', growUngespeichert);
appEl.addEventListener('input', (ev) => {
  const form = ev.target.closest && ev.target.closest('#wasserform');
  if (!form) return;
  const neu = !z.wasserEntwurf;
  z.wasserEntwurf = Object.fromEntries(new FormData(form).entries());
  z.wasserStatus = null;
  if (neu) {
    const knopfreihe = form.querySelector('.knopfreihe');
    const alt = knopfreihe && knopfreihe.querySelector('.speicherstatus');
    if (alt) alt.remove();
    if (knopfreihe) knopfreihe.insertAdjacentHTML('beforeend', '<span class="speicherstatus offen">Noch nicht gespeichert</span>');
  }
});

appEl.addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.dataset && t.dataset.aktion === 'auto-freigabe') {
    z.autoFreigabe = t.checked;
    z.store.saveZugang(t.checked);
    render(true);
    return;
  }
  if (t.dataset && t.dataset.aktion === 'vorrat-entwurf') {
    z.vorratEntwurf = { ...(z.vorratEntwurf || {}), [t.dataset.duenger]: t.checked };
    return;
  }
  if (t.dataset && t.dataset.aktion === 'vorrat') {
    const duenger = { ...P.vorrat(z.grundwerte), [t.dataset.duenger]: t.checked, gefragt: true };
    z.grundwerte = { ...(z.grundwerte || {}), duenger };
    z.store.saveGrundwerte(z.grundwerte);
    render(true);
    return;
  }
  if (t.id === 'growwahl') { waehleGrow(t.value); return; }
  if (t.id === 'erde') { const w = (P.ERDEN[t.value] || P.ERDEN.unbekannt).wochen; const el = document.getElementById('erdewochen'); if (el) el.textContent = `(${w} ${w === 1 ? 'Woche' : 'Wochen'} nur Wasser)`; return; }
  if (t.dataset && (t.dataset.aktion === 'lampe-waehlen' || t.dataset.aktion === 'lichtstunden')) {
    const g = aktuellerGrow();
    if (g) z.store.saveGrow({ ...g, [t.dataset.aktion === 'lampe-waehlen' ? 'lampe' : 'lichtStunden']: t.dataset.aktion === 'lampe-waehlen' ? t.value : Number(t.value) });
    render(true); return;
  }
  if (t.dataset && t.dataset.aktion === 'anzucht-blau') {
    z.anzuchtBlau = t.checked; merke('anzuchtBlau', t.checked ? '1' : '0'); return;
  }
  if (t.dataset && t.dataset.aktion === 'prozent') {
    const g = aktuellerGrow();
    if (g) {
      z.store.saveGrow({ ...g, startProzent: Number(t.value) });
      ereignis(g, `Düngermenge von ${Number(g.startProzent ?? 100)} % auf ${t.value} % geändert`);
    }
    render(true); return;
  }
  if ((t.name === 'laeuft' || t.id === 'stand') && t.form && t.form.id === 'growform') {
    const g = Object.fromEntries(new FormData(t.form).entries());
    z.neuEntwurf = { ...g, kanne: zahlAus(g.kanne) || 5 };
    t.form.outerHTML = growFormular(z.neuEntwurf, true);
    return;
  }
  if (t.id === 'typ') {
    // Formular mit passenden Feldern neu zeichnen, Eingaben übernehmen
    const form = t.form;
    const fd = new FormData(form);
    const g = Object.fromEntries(fd.entries());
    g.typ = t.value;
    g.bluetedauer = P.BLUETEDAUER[t.value].standard;
    const neu = form.dataset.neu === '1';
    if (neu) z.neuEntwurf = { ...g, kanne: zahlAus(g.kanne) || 5 };
    form.outerHTML = growFormular({ ...(neu ? {} : aktuellerGrow()), ...g, kanne: zahlAus(g.kanne) || 5 }, neu);
    return;
  }
  if (t.id === 'datum' && t.form && t.form.id === 'eintragform' && !z.bearbeite) {
    const v = vorschlag(aktuellerGrow(), t.value);
    const form = t.form;
    ['blau', 'rot', 'mkp', 'calcium', 'bittersalz'].forEach((k) => { if (form.elements[k]) form.elements[k].value = zahl(v[k]); });
    document.getElementById('phasename').textContent = v.phase;
  }
  if (t.id === 'nurWasser' && t.checked) {
    ['blau', 'rot', 'mkp', 'calcium', 'bittersalz'].forEach((k) => { if (t.form.elements[k]) t.form.elements[k].value = '0'; });
  }
});

appEl.addEventListener('click', async (ev) => {
  const loginKnopf = ev.target.closest('[data-login]');
  if (loginKnopf) {
    const em = appEl.querySelector('#email'); if (em) z.loginEmail = em.value.trim();
    if (loginKnopf.dataset.login === 'google') {
      z.store.anmeldenGoogle().catch((e) => {
        const c = (e && e.code) || '';
        if (c.includes('popup-closed') || c.includes('cancelled-popup')) return;
        renderLogin(c.includes('operation-not-allowed') ? 'Die Anmeldung mit Google ist noch nicht eingeschaltet.' : 'Anmelden mit Google hat nicht geklappt. Bitte noch einmal versuchen.');
      });
      return;
    }
    renderLogin('', loginKnopf.dataset.login); return;
  }
  const tabKnopf = ev.target.closest('[data-tab]');
  if (tabKnopf) {
    z.tab = tabKnopf.dataset.tab; merke('tab', z.tab);
    z.bearbeite = null;
    z.leerMeldung = null;
    if (z.growMeldung && z.growMeldung.gut) z.growMeldung = null;
    render(true); window.scrollTo(0, 0);
    return;
  }
  const k = ev.target.closest('[data-aktion]');
  if (!k) return;
  const a = k.dataset.aktion;
  const form = k.closest('form');

  if (a === 'bestaetigung') {
    try { await z.store.bestaetigungSenden(); z.bestaetigungGesendet = true; } catch (e) { console.warn(e); }
    render(true); return;
  }
  if (a === 'abmelden') { abmeldenSicher(); return; }
  if (a === 'aktion-ende') { z.aktion = null; z.loginModus = 'anmelden'; render(true); return; }
  if (a === 'neu') { z.neuerGrow = true; z.neuEntwurf = null; render(true); return; }
  if (a === 'abbrechen-neu') { z.neuerGrow = false; render(true); return; }
  if (a === 'heute-giessen') { giessen(aktuellerGrow(), heute()); render(true); return; }
  if (a === 'installieren') {
    // Bietet der Browser das Installieren nicht direkt an, Anleitung für diesen Browser zeigen
    if (!z.installEvent) { z.installHilfe = !z.installHilfe; render(true); return; }
    z.installEvent.prompt();
    try { const r = await z.installEvent.userChoice; if (r && r.outcome === 'accepted') z.installiert = true; } catch (e) { console.warn(e); }
    z.installEvent = null;
    render(true);
    return;
  }
  if (a === 'datum-aendern') {
    // Direkt zu "Daten ändern" und das passende Datumsfeld öffnen
    z.tab = 'grow'; merke('tab', z.tab); render(true);
    const feld = document.getElementById(k.dataset.feld);
    if (feld) { feld.scrollIntoView({ block: 'center' }); feld.focus(); try { feld.showPicker && feld.showPicker(); } catch (e) { /* nicht überall erlaubt */ } }
    return;
  }
  if (a === 'ntfy-neu') { z.ntfyEntwurf = neuerKanal(); z.ntfyMeldung = { text: 'Erzeugt, jetzt noch speichern.', gut: true }; render(true); return; }
  if (a === 'ntfy-test') {
    const feld = document.getElementById('ntfykanal');
    const kanal = ((feld && feld.value) || '').trim();
    if (!kanal) { z.ntfyMeldung = { text: 'Erst einen Kanal erzeugen.' }; render(true); return; }
    try { await ntfySenden(kanal, 'Test: So sieht eine Benachrichtigung aus.'); z.ntfyMeldung = { text: '✓ Test verschickt. Kommt nichts an, Kanalnamen in ntfy prüfen.', gut: true }; }
    catch (e) { z.ntfyMeldung = { text: 'Senden fehlgeschlagen. Internetverbindung prüfen.' }; }
    render(true); return;
  }
  if (a === 'anleitung-teil') { z.anleitungTeil = k.dataset.teil; render(true); window.scrollTo(0, 0); return; }
  if (a === 'vorrat-fertig') {
    const duenger = { ...(z.vorratEntwurf || {}), gefragt: true };
    z.grundwerte = { ...(z.grundwerte || {}), duenger };
    z.store.saveGrundwerte(z.grundwerte);
    // laufende Grows ohne passende Quelle bekommen die Empfehlung fest eingestellt
    const empf = P.calciumQuelle({ calcium: 'auto' }, z.grundwerte);
    for (const g of z.grows) {
      const q = P.quelleNormal(g.calcium);
      if (!g.abgeschlossen && empf && !(P.CALCIUM_QUELLEN[q] && duenger[q])) z.store.saveGrow({ ...g, calcium: empf });
    }
    z.vorratEntwurf = null;
    render(true);
    return;
  }
  if (a === 'leer') {
    const key = k.dataset.duenger;
    const name = key === 'bittersalz' ? 'Bittersalz' : caName(key);
    if (!confirm(`${name} ist aufgebraucht? Die App rechnet dann ohne weiter.`)) return;
    const duenger = { ...P.vorrat(z.grundwerte), [key]: false, gefragt: true };
    z.grundwerte = { ...(z.grundwerte || {}), duenger };
    z.store.saveGrundwerte(z.grundwerte);
    const grow = aktuellerGrow();
    let text = `${name} aufgebraucht.`;
    if (key !== 'bittersalz') {
      const neu = P.calciumQuelle({ calcium: 'auto' }, z.grundwerte);
      for (const g of z.grows) if (!g.abgeschlossen && quelleVonRoh(g) === key) z.store.saveGrow({ ...g, calcium: neu || 'auto' });
      text += neu ? ` Ab jetzt rechnet die App mit ${caName(neu)}.` : ' Es ist kein Calcium-Dünger mehr da, die App rechnet nur noch mit dem Calcium aus dem Leitungswasser.';
    } else {
      text += ' Ab jetzt ohne Bittersalz.';
    }
    if (grow) ereignis(grow, text);
    const tipp = P.duengerTipp(z.grundwerte, z.wasser);
    z.leerMeldung = text + (tipp ? ' ' + tipp : '');
    render(true);
    return;
  }
  if (a === 'giessen') {
    const t = P.tagAus(heute());
    const von = Number(k.dataset.von), bis = Number(k.dataset.bis);
    giessen(aktuellerGrow(), P.isoAus(t >= von && t <= bis ? t : von));
    render(true); return;
  }
  if (a === 'melden') {
    const g = aktuellerGrow(); const f = k.dataset.feld;
    if (g) {
      const wert = f === 'bluete' ? bluetestart(g) : heute();
      z.store.saveGrow({ ...g, [f]: wert });
      ereignis(g, { umtopf: 'In den Endtopf umgetopft', umstellung: 'Licht von 18/6 auf 12/12 umgestellt', bluete: `Erste Blütenansätze gesehen, Blütewoche 1 ab ${P.datumDe(wert)}` }[f]);
    }
    render(true); return;
  }
  if (a === 'melden-weg') {
    const g = aktuellerGrow(); const f = k.dataset.feld;
    // spätere Schritte hängen am früheren: mit zurücknehmen
    const folge = { umtopf: ['umtopf', 'umstellung', 'bluete'], umstellung: ['umstellung', 'bluete'], bluete: ['bluete'] }[f];
    if (g && frageMeilenstein(f)) {
      const neu = { ...g }; folge.forEach((x) => { neu[x] = ''; }); z.store.saveGrow(neu);
      ereignis(g, { umtopf: 'Umtopfen', umstellung: 'Lichtumstellung', bluete: 'Blütebeginn' }[f] + ' rückgängig gemacht');
    }
    render(true); return;
  }
  if (a === 'ansicht') { setzeAnsicht(k.dataset.wert); render(true); return; }
  if (a === 'freischalten') { z.store.freischalten(k.dataset.email, k.dataset.id); render(true); return; }
  if (a === 'ablehnen') { if (confirm('Anfrage ablehnen?')) { z.store.anfrageWeg(k.dataset.id); render(true); } return; }
  if (a === 'sperren') {
    if (confirm(`${k.dataset.email} sperren? Die Person kommt nicht mehr rein und kann keine neue Anfrage stellen. Ihre Daten bleiben erhalten.`)) { z.store.sperren(k.dataset.email, k.dataset.id); render(true); }
    return;
  }
  if (a === 'entfernen') {
    if (confirm(`Zugang für ${k.dataset.email} entfernen? Meldet sich die Person wieder an, erscheint sie erneut als Anfrage.`)) { z.store.entfernen(k.dataset.email); render(true); }
    return;
  }
  if (a === 'entsperren') { z.store.entsperren(k.dataset.email); render(true); return; }
  if (a === 'fb-erledigt') {
    const f = z.feedback.find((x) => x.id === k.dataset.id);
    if (f) z.store.saveFeedback({ ...f, erledigt: !f.erledigt });
    render(true); return;
  }
  if (a === 'fb-weg') {
    if (confirm('Dieses Feedback löschen?')) { z.store.deleteFeedback(k.dataset.id); render(true); }
    return;
  }
  if (a === 'lampe-zeile') {
    const tbody = k.closest('form').querySelector('tbody');
    tbody.insertAdjacentHTML('beforeend', lampenZeile({}, tbody.rows.length));
    tbody.rows[tbody.rows.length - 1].querySelector('input').focus();
    return;
  }
  if (a === 'zurueck') { z.tab = 'heute'; merke('tab', 'heute'); render(true); return; }
  if (a === 'lampe-neu') {
    const l = { ...z.licht, lampen: [...lampen(), { id: Date.now().toString(36), name: 'Neue Lampe', punkte: [] }] };
    z.store.saveLicht(l); render(true); return;
  }
  if (a === 'lampe-weg') {
    if (confirm('Diese Lampe mit ihren Messwerten löschen?')) {
      z.store.saveLicht({ ...z.licht, lampen: lampen().filter((x) => x.id !== k.dataset.id) });
      render(true);
    }
    return;
  }
  if (a === 'messen') { z.messOffen = z.messOffen === k.dataset.woche ? null : k.dataset.woche; z.notizOffen = null; render(true); return; }
  if (a === 'notiz') { z.notizOffen = z.notizOffen === k.dataset.woche ? null : k.dataset.woche; z.messOffen = null; render(true); const t = document.querySelector('#notizform textarea'); if (t) t.focus(); return; }
  if (a === 'wasser-spaeter') { z.wasserSpaeter = true; render(true); return; }
  if (a === 'plan-alle') { z.planAlle = !z.planAlle; render(true); return; }
  if (a === 'misch-klappen') { z.mischZu = !z.mischZu; merke('mischZu', z.mischZu ? '1' : ''); render(true); return; }
  if (a === 'gabe-weg') { z.store.deleteEintrag(z.growId, k.dataset.id); render(true); return; }
  if (a === 'bearbeiten') {
    z.bearbeite = z.eintraege.find((e) => e.id === k.dataset.id) || null;
    z.tab = 'protokoll'; merke('tab', 'protokoll');
    render(true); window.scrollTo(0, 0); return;
  }
  if (a === 'abbrechen') { z.bearbeite = null; render(true); return; }
  if (a === 'eintrag-loeschen') {
    if (z.bearbeite && confirm('Diesen Eintrag löschen?')) {
      z.store.deleteEintrag(z.growId, z.bearbeite.id);
      z.bearbeite = null; render(true);
    }
    return;
  }
  if (a === 'grow-loeschen') {
    const g = aktuellerGrow();
    if (g && confirm(`Grow „${g.name}“ mit allen ${z.eintraege.length} Einträgen löschen? Das lässt sich nicht rückgängig machen.`)) {
      z.store.deleteGrow(g.id, z.eintraege);
      waehleGrow(null);
    }
    return;
  }
  if (a === 'standard') {
    if (confirm('Alle Grundwerte auf den Standard zurücksetzen?')) { z.store.saveGrundwerte({ ...(z.grundwerte || {}), ziele: {} }); render(true); }
    return;
  }
  if (a === 'export') {
    const g = aktuellerGrow();
    const daten = { exportiert: new Date().toISOString(), grow: g, eintraege: z.eintraege, grundwerte: z.grundwerte, wasser: z.wasser };
    const blob = new Blob([JSON.stringify(daten, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = `duengeplaner-${(g.name || 'grow').replace(/[^\wäöüÄÖÜß-]+/g, '_')}-${heute()}.json`;
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
});

abmeldenEl.addEventListener('click', () => z.store && abmeldenSicher());
// Vor dem Abmelden warnen, wenn noch etwas nicht beim Server angekommen ist
function abmeldenSicher() {
  if (z.wasserEntwurf && !confirm('Deine Wasserwerte sind noch nicht gespeichert. Trotzdem abmelden?')) return;
  if (z.sync && z.sync.ausstehend && !confirm('Es sind noch nicht alle Änderungen beim Server angekommen. Trotzdem abmelden?')) return;
  z.wasserEntwurf = null; z.wasserStatus = null;
  z.store.abmelden();
}
const fbEl = document.getElementById('feedback');
if (fbEl) fbEl.addEventListener('click', () => {
  if (!z.user) return;
  if (z.tab === 'feedback') { z.tab = 'heute'; } else { z.vorFeedback = z.tab; z.tab = 'feedback'; z.feedbackDanke = false; }
  merke('tab', z.tab); render(true); window.scrollTo(0, 0);
});
const anlEl = document.getElementById('anleitung');
if (anlEl) anlEl.addEventListener('click', () => {
  if (!z.user) return;
  z.tab = z.tab === 'anleitung' ? 'heute' : 'anleitung'; merke('tab', z.tab); render(true); window.scrollTo(0, 0);
});
const einstEl = document.getElementById('einstellungen');
if (einstEl) einstEl.addEventListener('click', () => {
  if (!z.user) return;
  z.tab = istEinst() ? 'heute' : 'lampen'; merke('tab', z.tab); render(true); window.scrollTo(0, 0);
});

start();
