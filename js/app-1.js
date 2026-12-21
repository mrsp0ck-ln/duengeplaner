'use strict';
// Teil 1 von 3 der App (aufgeteilt, damit jede Datei klein bleibt). Geladen von js/app.js.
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
  mischZu: lese('mischZu') !== '0', // Mischanleitung ist zugeklappt, bis man sie aufklappt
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
// Ohne Konto (bewusst gewählt) oder Demo: kein Login, keine Freischaltung
const ohneKonto = () => z.store && z.store.modus !== 'firebase';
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
    // Wer "ohne Anmeldung nutzen" gewählt hat, bekommt den Gerätespeicher, Firebase wird gar nicht geladen
    const nurLokal = firebaseConfig && lese('nurLokal') === '1';
    z.store = firebaseConfig && !nurLokal
      ? await firebaseStore(firebaseConfig, (s) => { z.sync = s.fehler ? { ...z.sync, ...s } : { ...s, fehler: z.sync && z.sync.fehler }; zeigeSync(); })
      : lokalerStore(nurLokal ? 'lokal' : 'demo');
    // Browser bitten, die Daten nicht von selbst zu löschen (vor allem Safari räumt sonst auf)
    if (nurLokal && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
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
    abmeldenEl.hidden = !u || ohneKonto();
    // ohne Anmeldung keine Menüknöpfe zeigen
    const nav = document.querySelector('.kopf-nav'); if (nav) nav.hidden = !u;
    // Feedback geht nur mit Konto an den Betreiber
    const fb = document.getElementById('feedback'); if (fb) fb.hidden = !u || z.store.modus === 'lokal';
    if (!u) { const grund = z.abmeldeGrund || ''; z.abmeldeGrund = null; renderLogin(grund); return; }
    // Zugang prüfen: freigeschaltet (Eintrag in "freigaben") oder Admin (darf Feedback lesen)
    z.adminOk = false; z.zugang = ohneKonto() ? 'ok' : 'pruefe';
    let freigabe = null, gesperrt = null, adminAntwort = false, gestartet = false, auto = null;
    // automatische Freischaltung zählt nur mit bestätigter E-Mail (Google-Konten sind immer bestätigt)
    const autoOk = () => auto === true && u.bestaetigt !== false;
    const entscheide = () => {
      // Zugang wurde während der Sitzung entfernt oder gesperrt: automatisch abmelden
      if (gestartet) {
        if (!z.adminOk && !ohneKonto() && ((freigabe === false && auto === false) || gesperrt === true)) {
          z.abmeldeGrund = gesperrt === true ? 'Dein Zugang wurde gesperrt.' : 'Dein Zugang wurde vom Admin entfernt.';
          z.store.abmelden().catch(() => {});
        }
        return;
      }
      if (z.adminOk || ohneKonto() || ((freigabe === true || autoOk()) && gesperrt === false)) { gestartet = true; z.zugang = 'ok'; starteDaten(); render(true); return; }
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
    // Ohne Konto gibt es keinen Admin und keine Freischaltung
    if (z.store.modus === 'lokal') { entscheide(); return; }
    abos.push(z.store.onFeedback((f) => { z.adminOk = true; adminAntwort = true; z.feedback = f; entscheide(); render(); }, () => { adminAntwort = true; entscheide(); }));
    abos.push(z.store.onFreigabe(u.email || '', (ja) => { freigabe = ja; entscheide(); }, () => { freigabe = false; entscheide(); }));
    abos.push(z.store.onZugang((ja) => { auto = ja; z.autoFreigabe = ja; entscheide(); }, () => { auto = false; entscheide(); }));
    abos.push(z.store.onGesperrt(u.email || '', (ja) => { gesperrt = ja; if (!ja && z.zugang === 'gesperrt') z.zugang = 'pruefe'; entscheide(); }, () => { gesperrt = false; entscheide(); }));
    if (ohneKonto()) entscheide();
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
  else if (z.store.modus === 'lokal') { text = 'Nur auf diesem Gerät'; art = 'lokal'; }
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
  if (modus === 'lokal') {
    appEl.innerHTML = `<div class="karte anmeldung">
      <h1>Ohne Konto nutzen</h1>
      <p>Du kannst den Düngeplaner auch ohne Anmeldung nutzen. Das solltest du wissen:</p>
      <ul class="klein">
        <li>Deine Daten liegen <b>nur auf diesem Gerät</b> in diesem Browser. Handy und PC gleichen sich nicht ab.</li>
        <li>Löschst du die Browserdaten oder geht das Gerät kaputt, sind die Daten weg. Speichere deshalb ab und zu eine <b>Sicherung</b> unter Einstellungen → Konto.</li>
        <li>Auf dem iPhone die App am besten über „Zum Home-Bildschirm“ installieren. Sonst kann Safari die Daten löschen, wenn du die Seite ein paar Wochen nicht öffnest.</li>
        <li>Später ein Konto anlegen geht jederzeit. Deine Sicherung kannst du dann ins Konto übernehmen.</li>
      </ul>
      <div class="knopfreihe"><button type="button" data-login="lokal-start">Verstanden, ohne Konto starten</button></div>
      <p><button type="button" class="link-knopf" data-login="anmelden">Zurück zur Anmeldung</button></p>
    </div>`;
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
    ${firebaseConfig ? `<div class="trenner"><span>Lieber ohne Konto?</span></div>
    <button type="button" class="zweit breit" data-login="lokal">Ohne Anmeldung nutzen</button>
    <p class="klein">Daten bleiben nur auf diesem Gerät, ohne Abgleich zwischen Handy und PC.</p>` : ''}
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
const STAND = '21.12.2026, 11:49';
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

// Ohne Konto: alle 30 Tage an eine Sicherung erinnern
function sicherungErinnerung() {
  if (z.store.modus !== 'lokal' || !z.grows.length) return '';
  const letzte = lese('letzteSicherung');
  if (letzte && (Date.parse(heute()) - Date.parse(letzte)) / 864e5 < 30) return '';
  return `<div class="karte hinweis-karte"><b>Deine Daten liegen nur auf diesem Gerät.</b>
    <span class="klein">${letzte ? 'Die letzte Sicherung ist über einen Monat her.' : 'Du hast noch keine Sicherung gemacht.'}</span>
    <div class="knopfreihe"><button type="button" data-aktion="sicherung-export">Jetzt sichern</button></div></div>`;
}

function tabHeute(grow) {
  const s = P.status(grow, z.grundwerte, heute(), z.wasser);
  let h = sicherungErinnerung() + wasserHinweis();
  if (s.zustand === 'keinDatum') return h + `<div class="karte">Trag unter <button class="link-knopf" data-tab="grow">Daten ändern</button> das Startdatum ein.</div>`;
  const e = s.plan.eckdaten;
  const t = P.tagAus(heute());
  const kanne = Number(grow.kanne) || 5;
  const woche = wocheHeute(grow);
  const ernte = `<div class="klein">Ernte ca. ${P.datumDe(P.isoAus(e.ernte))}${e.bGeschaetzt ? ' (geschätzt)' : ''}${s.tageBisErnte > 0 ? ` · noch ${s.tageBisErnte} Tage` : ''}</div>`;
  let status;
  let anleitung = '';
  if (s.zustand === 'ernte') {
    status = `<div class="karte"><div class="phase">Ernte &amp; Curing</div><p>Die geplante Blütezeit ist vorbei (Ernte ca. ${P.datumDe(P.isoAus(e.ernte))}). Jetzt ernten, trocknen und im Glas reifen lassen (Curing, etwa 3–6 Wochen).</p>
      <p class="klein">Nach dem Trocknen: <button class="link-knopf" data-tab="grow">Ertrag und Bewertung eintragen</button></p></div>`;
  } else if (s.zustand === 'anzucht') {
    const blau = z.anzuchtBlau ? anzuchtBlauMl(grow) : 0;
    status = `<div class="karte heute-karte">
      <div class="heute-kopf"><h1>Sämling / Steckling <span class="bt">Tag ${s.tag}</span></h1>${ernte}</div>
      <div class="dosen">${kachel('Hakaphos Blau', blau, blau / kanne, 'blau', kanne)}${kachel('Hakaphos Rot', 0, 0, 'rot', kanne)}</div>
      <label class="klein haken-zeile"><input type="checkbox" data-aktion="anzucht-blau" ${z.anzuchtBlau ? 'checked' : ''}> Etwas Blau mitgeben (wenn die Blätter hell werden)</label>
      <p class="klein">Die Erde ist vorgedüngt, meist reicht Wasser mit pH 6,2–6,5. Umtopfen, wenn die Wurzeln 3–4 Tage unten sichtbar sind.</p>
      ${giessReihe(grow, woche)}
    </div>`;
    anleitung = anzuchtAnleitung(grow, blau);
  } else {
    const ph = s.phase;
    const k = ph.proKanne;
    const pl = ph.proLiter;
    const v = P.vorrat(z.grundwerte);
    const mw = messwert(grow, woche);
    const gemessen = mw ? ` · gemessen: EC ${zahl(mw.ec) || '–'} · pH ${mw.phVor ? `${zahl(mw.phVor)} → ` : ''}${zahl(mw.ph) || '–'}${mw.tropfen ? ` (${zahl(mw.tropfen)} Tr.)` : ''}` : '';
    status = `<div class="karte heute-karte">
      <div class="heute-kopf"><h1>${heuteTitel(grow, e, t)}</h1>${ernte}</div>
      ${ph.loesung.istGabe ? `<div class="mengenzeile">${mengenWahl(grow)}</div>` : ''}
      <div class="dosen ${k.bittersalz ? 'fuenf' : ''}">
        ${kachel('Hakaphos Blau', k.blau, pl.blau, 'blau', kanne)}
        ${kachel('Hakaphos Rot', k.rot, pl.rot, 'rot', kanne)}
        ${kachel('MKP', k.mkp, pl.mkp, 'mkp', kanne)}
        ${ph.calcium ? kachel(caName(ph.calcium), k.calcium, pl.calcium, 'ca', kanne, v[ph.calcium] ? ph.calcium : '') : ''}
        ${k.bittersalz ? kachel('Bittersalz', k.bittersalz, pl.bittersalz, 'mg', kanne, v.bittersalz ? 'bittersalz' : '') : ''}
      </div>
      ${ph.loesung.istGabe || mw ? `<p class="messzeile">${ph.loesung.istGabe ? `EC ca. ${zahl(ph.loesung.ecErwartet)}` : 'Nur Wasser'}${gemessen}</p>` : ''}
      ${giessReihe(grow, woche)}
    </div>`;
    anleitung = mischAnleitung(grow, ph);
  }
  const hinweise = [];
  if (P.erdeHinweis(grow)) hinweise.push(`<p class="klein">${esc(P.erdeHinweis(grow))}</p>`);
  if (s.zustand === 'laeuft') hinweise.push(lichtHeute(grow));
  const tipp = P.duengerTipp(z.grundwerte, z.wasser);
  if (tipp) hinweise.push(`<p class="klein tipp">💡 ${esc(tipp)}</p>`);
  return h + (z.leerMeldung ? `<div class="hinweis">${esc(z.leerMeldung)}</div>` : '') + status
    + meldeKarte(grow)
    + hinweise.join('')
    + anleitung;
}

// Gießanleitung in der Anzucht: Wasser, bei Bedarf etwas Blau, pH prüfen
function anzuchtAnleitung(grow, blau) {
  const kanne = zahl(Number(grow.kanne) || 5);
  const schritte = [`${kanne} L Leitungswasser in die Kanne.`];
  if (blau) schritte.push(`<b class="t-blau">${zahl(blau)} ml Hakaphos Blau</b> dazugeben und umrühren.`);
  schritte.push('pH messen. Liegt er über 6,5, mit pH-Minus auf 6,2–6,5 senken, umrühren, nachmessen.');
  schritte.push('Langsam rund um die Pflanze gießen, bis etwas unten herausläuft.');
  return klappKarte(`<ol class="schritte">${schritte.map((x) => `<li>${x}</li>`).join('')}</ol>`);
}
function klappKarte(inhalt) {
  if (z.mischZu) return `<div class="karte klappkarte"><button class="klappkopf" data-aktion="misch-klappen"><span>Gießanleitung</span><span>▸ anzeigen</span></button></div>`;
  return `<div class="karte klappkarte"><button class="klappkopf" data-aktion="misch-klappen"><span>Gießanleitung</span><span>▾ einklappen</span></button>${inhalt}</div>`;
}

// Überschrift: Blütewoche und Blütetag, vorher Wachstum oder Stretch
function heuteTitel(grow, e, t) {
  const w = (ab) => Math.floor((t - ab) / 7) + 1;
  if (t >= e.b) return `Blütewoche ${w(e.b)} <span class="bt">BT ${t - e.b + 1}</span>${e.bGeschaetzt ? ' <span class="bt klein">(geschätzt)</span>' : ''}`;
  if (e.typ === 'photo' && t >= e.s) return `Stretch Woche ${w(e.s)} <span class="bt">Tag ${t - e.s + 1} nach 12/12</span>`;
  return `Wachstum Woche ${w(e.u)} <span class="bt">Tag ${t - e.u + 1} im Endtopf</span>`;
}

// Kurzname der Woche zu einem Datum, z. B. BW3
function wocheKurz(grow, d) {
  const p = P.plan(grow, z.grundwerte, z.wasser, P.tagAus(heute()));
  if (!p) return '';
  const e = p.eckdaten;
  const w = (ab) => Math.floor((d - ab) / 7) + 1;
  if (d < e.u) return 'Anzucht';
  if (d >= e.b) return `BW${w(e.b)}`;
  if (e.typ === 'photo' && d >= e.s) return `Stretch W${w(e.s)}`;
  return `Wachstum W${w(e.u)}`;
}

// Eine Kachel: Dünger, Menge je Kanne, darunter ml/L; bei tauschbaren Düngern „leer?“
function kachel(name, wert, proL, klasse, kanne, leerKey = '') {
  return `<div class="dose ${klasse} ${wert ? '' : 'null'}">
    <div class="name">${esc(name)}</div><div class="wert">${wert ? `${zahl(wert)}<small> ml</small>` : '–'}</div>
    <div class="einheit">${wert ? `je ${zahl(kanne)} L · ${zahl(proL)} ml/L` : 'nichts'}</div>
    ${wert && leerKey ? `<button class="link-knopf leer-link" data-aktion="leer" data-duenger="${leerKey}">leer?</button>` : ''}</div>`;
}

// Gießen, Messen, Notiz für die Woche von heute, dazu die letzten Gaben
function giessReihe(grow, woche) {
  // Nur Gaben der laufenden Woche; gab es diese Woche noch keine, die letzte Gabe davor
  const alle = gaben().sort((a, b) => (b.datum || '').localeCompare(a.datum || ''));
  const dieseWoche = wocheKurz(grow, P.tagAus(heute()));
  const inWoche = alle.filter((x) => wocheKurz(grow, P.tagAus(x.datum)) === dieseWoche);
  const letzte = inWoche.length ? inWoche : alle.slice(0, 1);
  return `<div class="giessreihe">
      <button class="giessen-gross" data-aktion="heute-giessen">Gießen</button>
      ${woche ? `<button class="zweit" data-aktion="messen" data-woche="${esc(woche)}">Messen</button>
      <button class="zweit" data-aktion="notiz" data-woche="${esc(woche)}">Notiz</button>` : ''}
    </div>
    ${woche && z.messOffen === woche ? `<div class="formhuelle">${messForm(grow, woche)}</div>` : ''}
    ${woche && z.notizOffen === woche ? `<div class="formhuelle">${notizForm(woche)}</div>` : ''}
    ${letzte.length ? `<div class="gabenliste">${letzte.map((x) => `<div class="gabe-kurz"><span>${P.datumDe(x.datum).slice(0, 6)} gegossen · ${esc(wocheKurz(grow, P.tagAus(x.datum)))}${x.prozent && x.prozent !== 100 ? ` · ${x.prozent} %` : ''}</span>
      <span class="gabe-knoepfe"><button class="link-knopf" data-aktion="bearbeiten" data-id="${esc(x.id)}">ändern</button>
      <button class="weg" data-aktion="gabe-weg" data-id="${esc(x.id)}" aria-label="Eintrag löschen" title="Eintrag löschen">✕</button></span></div>`).join('')}</div>` : ''}`;
}

// Eingabe der Messwerte und Notizen (im Plan und auf Heute)
function messForm(grow, name) {
  const mw = messwert(grow, name);
  return `<form data-form="messen" id="messform" data-woche="${esc(name)}">
    <span class="klein">Gemessen ${esc(P.anzeige(name))} (alles freiwillig):</span>
    <div class="messfelder">
      <label>EC<input name="ec" inputmode="decimal" placeholder="z. B. 1,4" value="${esc(zahl(mw && mw.ec))}"></label>
      <label>pH nach dem Mischen<input name="phVor" inputmode="decimal" placeholder="z. B. 6,9" value="${esc(zahl(mw && mw.phVor))}"></label>
      <label>Tropfen pH-Minus<input name="tropfen" inputmode="numeric" placeholder="z. B. 15" value="${esc(zahl(mw && mw.tropfen))}"></label>
      <label>pH danach<input name="ph" inputmode="decimal" placeholder="z. B. 6,4" value="${esc(zahl(mw && mw.ph))}"></label>
    </div>
    <p class="klein">Aus „pH nach dem Mischen“, den Tropfen und „pH danach“ lernt die App, wie viele Tropfen du ungefähr brauchst.</p>
    <button type="submit" class="mini">Speichern</button></form>`;
}
function notizForm(name) {
  return `<form data-form="notiz" id="notizform" data-woche="${esc(name)}">
    <span class="klein">Notiz ${esc(P.anzeige(name))}:</span>
    <textarea name="text" rows="2" placeholder="z. B. gelbe Blattspitzen, getoppt, Ventilator stärker"></textarea>
    <button type="submit" class="mini">Speichern</button></form>`;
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
  return klappKarte(`<ol class="schritte">${schritte.map((x) => `<li>${x}</li>`).join('')}</ol>${mgHinweis}
    <p class="klein"><button class="link-knopf" data-tab="anleitung">So setzt du die Stammlösungen an</button></p>
    <p class="klein">${esc(ph.hinweis)} ${esc(P.phHinweis(z.wasser && z.wasser.kh).replace(/^pH erst messen[^.]*\. Liegt er über 6,5, mit pH-Minus auf 6,2–6,5 senken\.\s*/, ''))}</p>
    ${ph.loesung.istGabe ? `<p class="klein">In der Lösung ca.: N ${ph.loesung.n} · P ${ph.loesung.p} · K ${ph.loesung.k} · Ca ${ph.loesung.ca} · Mg ${ph.loesung.mg} mg/l</p>` : ''}`);
}

// Meilensteine: offene Schritte bleiben sichtbar, bis man sie antippt; erledigte stehen unter „Daten ändern“
function meldeKarte(grow) {
  const schritte = [['umtopf', 'In den Endtopf umgetopft']];
  if (grow.typ !== 'auto') schritte.push(['umstellung', 'Licht von 18/6 auf 12/12 umgestellt']);
  schritte.push(['bluete', 'Erste Blütenansätze gesehen']);
  let frei = true;
  const offen = schritte.filter(([f]) => !grow[f]).map(([f, knopf]) => {
    const aktiv = frei; frei = false;
    let info = '';
    if (aktiv && f === 'bluete') {
      const ab = bluetestart(grow);
      info = `<span class="klein">Blütewoche 1 beginnt dann am ${P.wochentag(ab)} ${P.datumDe(ab)}.</span>`;
    }
    return `<div class="meilenstein"><button data-aktion="melden" data-feld="${f}" ${aktiv ? '' : 'disabled'}>${knopf}</button>${info}</div>`;
  });
  const fuss = `<p class="klein" style="margin:6px 0 0">Ein Datum stimmt nicht? <button class="link-knopf" data-tab="grow">Daten ändern</button></p>`;
  if (!offen.length) return `<p class="klein">Ein Datum stimmt nicht? <button class="link-knopf" data-tab="grow">Daten ändern</button></p>`;
  return `<div class="karte fortschritt">${offen.join('')}${fuss}</div>`;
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
  // Spalte für Calcium nur, wenn es einen Calcium-Dünger gibt
  const mitCa = !!qv;
  const sp = 5 + (mitBitter ? 1 : 0) + (mitCa ? 1 : 0);
  const caZelle = (x) => (mitCa ? `<td class="zahl c-ca">${v(x)}</td>` : '');
  const bitterZelle = (x) => (mitBitter ? `<td class="zahl c-mg">${v(x)}</td>` : '');
  const gaben = (von, bis) => z.eintraege
    .filter((x) => { const d = P.tagAus(x.datum); return istGabe(x) && d >= von && d <= bis; })
    .sort((a, b2) => (a.datum || '').localeCompare(b2.datum || '') || (a.gespeichert || 0) - (b2.gespeichert || 0))
    .map((x) => `<tr class="gabe"><td colspan="${sp}">
        <span>↳ ${P.datumDe(x.datum).slice(0, 6)} gegossen: ${esc(eintragKurz(x))}${x.prozent && x.prozent !== 100 ? ` (${x.prozent} %)` : ''}</span>
        <button class="weg" data-aktion="gabe-weg" data-id="${esc(x.id)}" aria-label="Eintrag löschen" title="Eintrag löschen">✕</button>
      </td></tr>`).join('');
  const knopf = (von, bis, name) => `${gemessen(name)}<span class="knoepfe"><button class="mini" data-aktion="giessen" data-von="${von}" data-bis="${bis}">Gießen</button><button class="mini zweit-mini" data-aktion="messen" data-woche="${esc(name)}">Messen</button><button class="mini zweit-mini" data-aktion="notiz" data-woche="${esc(name)}" data-von="${von}">Notiz</button></span>`;
  const messZeile = (name) => {
    let html = '';
    if (z.messOffen === name) html = `<tr class="messform"><td colspan="${sp}">${messForm(grow, name)}</td></tr>`;
    if (z.notizOffen === name) html += `<tr class="messform"><td colspan="${sp}">${notizForm(name)}</td></tr>`;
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
      <td class="zahl c-blau"><label class="haken" title="Beim Gießen in der Anzucht Blau mitgeben"><input type="checkbox" data-aktion="anzucht-blau" ${z.anzuchtBlau ? 'checked' : ''}>${zahl(anzuchtBlauMl(grow))} ml</label></td><td class="zahl c-rot">–</td><td class="zahl c-mkp">–</td>${caZelle(0)}${bitterZelle(0)}<td class="zahl">–</td></tr>`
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
      <td class="zahl c-mkp">${v(w.proKanne.mkp)}</td>${caZelle(w.proKanne.calcium)}${bitterZelle(w.proKanne.bittersalz)}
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
  return `<div class="tabelle-huelle"><table class="plan ${sp === 7 ? 'sieben' : ''}">
      <thead><tr><th>Woche</th><th class="zahl c-blau">Blau</th><th class="zahl c-rot">Rot</th><th class="zahl c-mkp">MKP</th>${mitCa ? `<th class="zahl c-ca">${mitBitter ? ca.replace('Calcinit', 'Calci-<br>nit').replace('CalMag', 'Cal-<br>Mag') : ca}</th>` : ''}${mitBitter ? '<th class="zahl c-mg">Bitter-<br>salz</th>' : ''}<th class="zahl">EC ca.</th></tr></thead>
      <tbody>${zeilen}</tbody></table></div>`;
}
