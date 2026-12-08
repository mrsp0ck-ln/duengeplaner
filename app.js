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
  tab: lese('tab') || 'heute',
  sync: { ausCache: false, ausstehend: false },
  neuerGrow: false,
  bearbeite: null, // Eintrag, der gerade bearbeitet wird
  meldung: null,
  renderAusstehend: false,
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

// ---------- Start ----------
async function start() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service Worker', e));
  }
  window.addEventListener('online', zeigeSync);
  window.addEventListener('offline', zeigeSync);
  try {
    z.store = firebaseConfig
      ? await firebaseStore(firebaseConfig, (s) => { z.sync = s; zeigeSync(); })
      : lokalerStore();
  } catch (e) {
    console.error(e);
    appEl.innerHTML = `<div class="karte"><h1>Keine Verbindung</h1>
      <p>Die App konnte beim ersten Start nicht geladen werden. Einmal mit Internet öffnen, danach funktioniert sie auch offline.</p></div>`;
    return;
  }
  zeigeSync();
  z.store.onUser((u) => {
    abos.forEach((f) => f && f()); abos = [];
    if (eintragAbo) { eintragAbo(); eintragAbo = null; }
    z.user = u;
    abmeldenEl.hidden = !u || z.store.modus === 'demo';
    if (!u) { renderLogin(); return; }
    const fehler = (e) => { console.error(e); z.meldung = 'Keine Berechtigung für die Datenbank. Ist deine E-Mail in den Firestore-Regeln eingetragen?'; render(true); };
    abos.push(z.store.onGrows((liste) => {
      z.grows = liste;
      if (!aktuellerGrow()) waehleGrow(liste[0] ? liste[0].id : null, false);
      render();
    }, fehler));
    abos.push(z.store.onGrundwerte((gw) => { z.grundwerte = gw; render(); }, fehler));
    abos.push(z.store.onWasser((w) => { z.wasser = w; render(); }, fehler));
  });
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
  if (z.store.modus === 'demo') { syncEl.textContent = 'Demo-Modus'; return; }
  if (!navigator.onLine) syncEl.textContent = '● Offline – wird später abgeglichen';
  else if (z.sync.ausstehend) syncEl.textContent = '● Wird gespeichert …';
  else syncEl.textContent = '● Synchronisiert';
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
  if (!z.user) { renderLogin(); return; }
  renderHaupt();
}
document.addEventListener('focusout', () => {
  setTimeout(() => {
    const aktiv = document.activeElement;
    if (z.renderAusstehend && !(aktiv && aktiv.closest && aktiv.closest('form[data-form]'))) render();
  }, 250);
});

function renderLogin(fehler = '') {
  appEl.innerHTML = `
  <form class="karte anmeldung" id="login">
    <h1>Anmelden</h1>
    <label for="email">E-Mail</label>
    <input id="email" type="email" autocomplete="username" required>
    <label for="pw">Passwort</label>
    <input id="pw" type="password" autocomplete="current-password" minlength="6" required>
    ${fehler ? `<p class="fehler">${esc(fehler)}</p>` : ''}
    <div class="knopfreihe">
      <button type="submit">Anmelden</button>
      <button type="button" class="zweit" data-aktion="registrieren">Konto erstellen</button>
      <button type="button" class="link-knopf klein" data-aktion="vergessen">Passwort vergessen</button>
    </div>
    <p class="klein">Nur freigeschaltete E-Mail-Adressen können Daten speichern.</p>
  </form>`;
}

const fehlertext = (e) => {
  const c = (e && e.code) || '';
  if (c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('user-not-found')) return 'E-Mail oder Passwort falsch.';
  if (c.includes('email-already-in-use')) return 'Für diese E-Mail gibt es schon ein Konto.';
  if (c.includes('weak-password')) return 'Das Passwort braucht mindestens 6 Zeichen.';
  if (c.includes('network')) return 'Keine Internetverbindung. Die erste Anmeldung braucht Internet.';
  return 'Das hat nicht geklappt: ' + (e && e.message ? e.message : c);
};

function renderHaupt() {
  if (!aktuellerGrow() && z.grows.length) { waehleGrow(z.grows[0].id, false); }
  const grow = aktuellerGrow();
  const zeigeNeu = z.neuerGrow || !z.grows.length;
  let html = '';
  if (z.meldung) html += `<div class="hinweis">${esc(z.meldung)}</div>`;

  if (z.grows.length) {
    html += `<div class="leiste">
      <select id="growwahl" aria-label="Grow wählen">
        ${z.grows.map((g) => `<option value="${esc(g.id)}" ${g.id === z.growId ? 'selected' : ''}>${esc(g.name || 'Ohne Namen')} · ${g.typ === 'auto' ? 'Autoflower' : 'Photoperiode'}${g.abgeschlossen ? ' (abgeschlossen)' : ''}</option>`).join('')}
      </select>
      <button class="zweit" data-aktion="neu">+ Neu</button>
    </div>`;
  }

  if (zeigeNeu) {
    html += `<h1>Neuer Grow</h1>` + growFormular({
      typ: 'photo', bluetedauer: P.BLUETEDAUER.photo.standard, calcium: 'calcinit', kanne: 5, start: heute(),
    }, true);
    appEl.innerHTML = html;
    return;
  }

  const tabs = [['heute', 'Heute'], ['plan', 'Plan'], ['protokoll', 'Protokoll'], ['grow', 'Grow'], ['wasser', 'Wasser'], ['grundwerte', 'Grundwerte']];
  if (!tabs.some(([k]) => k === z.tab)) z.tab = 'heute';
  html += `<nav class="tabs">${tabs.map(([k, t]) => `<button data-tab="${k}" class="${z.tab === k ? 'aktiv' : ''}">${t}</button>`).join('')}</nav>`;

  if (z.tab === 'heute') html += tabHeute(grow);
  if (z.tab === 'plan') html += tabPlan(grow);
  if (z.tab === 'protokoll') html += tabProtokoll(grow);
  if (z.tab === 'grow') html += `<h1>Grow-Daten</h1>` + growFormular(grow, false);
  if (z.tab === 'wasser') html += tabWasser();
  if (z.tab === 'grundwerte') html += tabGrundwerte();
  appEl.innerHTML = html;
}

function caName(c) { return c === 'calmag' ? 'CalMag' : 'Calcinit'; }

function wasserHinweis() {
  const w = P.wasserWirksam(z.wasser);
  if (w.eigen) return '';
  return `<div class="hinweis">Deine Wasserwerte fehlen noch. Gerechnet wird mit einer Annahme (Calcium ${P.WASSER_ANNAHME.ca} mg/l).
    <button class="link-knopf" data-tab="wasser">Wasserwerte eintragen</button></div>`;
}

function tabHeute(grow) {
  const s = P.status(grow, z.grundwerte, heute(), z.wasser);
  let h = wasserHinweis();
  if (s.zustand === 'keinDatum') return h + `<div class="karte">Trag im Reiter <button class="link-knopf" data-tab="grow">Grow</button> das Startdatum ein.</div>`;
  const e = s.plan.eckdaten;
  if (s.zustand === 'anzucht') {
    return h + `<div class="karte"><div class="phase">Anzucht im Zwischentopf</div><div class="woche">Tag ${s.tag}</div>
      <p>Lightmix ist vorgedüngt, meist reicht Wasser mit pH 6,2–6,5. Werden die Blätter hell, schwach mit Hakaphos Blau düngen: 2 ml/L (${zahl(2 * (Number(grow.kanne) || 5))} ml je ${zahl(Number(grow.kanne) || 5)} L), ohne Calcium.</p>
      <p class="klein">Umtopfen in den Endtopf, wenn die Wurzeln 3–4 Tage unten sichtbar sind.</p>
      <div class="knopfreihe"><button data-aktion="gabe">Gabe eintragen</button></div></div>` + meldeKarte(grow);
  }
  if (s.zustand === 'ernte') return h + `<div class="karte"><div class="phase">Erntezeit</div><p>Die geplante Blütezeit ist vorbei (Ernte ca. ${P.datumDe(P.isoAus(e.ernte))}).</p></div>`;

  const ph = s.phase;
  const k = ph.proKanne;
  const pl = ph.proLiter;
  const kanne = Number(grow.kanne) || 5;
  const dose = (name, wert, proL, klasse = '') => `<div class="dose ${klasse} ${wert ? '' : 'null'}">
      <div class="name">${name}</div><div class="wert">${wert ? zahl(wert) : '–'}</div>
      <div class="einheit">${wert ? `ml je ${zahl(kanne)} L · ${zahl(proL)} ml/L` : 'nichts'}</div></div>`;
  const geschaetzt = [];
  if (e.sGeschaetzt) geschaetzt.push('Umstellung auf 12/12');
  if (e.bGeschaetzt) geschaetzt.push('erste Blütenansätze');

  const letzte = z.eintraege[0];
  let letzteHtml = '';
  if (letzte) {
    const tage = P.tagAus(heute()) - P.tagAus(letzte.datum);
    letzteHtml = `<p class="klein">Letzte Gabe: ${P.datumDe(letzte.datum)}${tage === 0 ? ' (heute)' : tage > 0 ? ` (vor ${tage} Tag${tage === 1 ? '' : 'en'})` : ''}</p>`;
    if (P.salzWarnung(letzte.ecLoesung, letzte.ecUntersetzer)) {
      letzteHtml += `<div class="hinweis">Beim letzten Gießen lag die EC im Untersetzer deutlich über der Gießlösung. Die nächste Gabe nur mit Wasser (pH 6,2–6,5), danach normal weiter.</div>`;
    }
  }

  return h + `<div class="karte">
    <div class="status-kopf">
      <div><div class="phase">${esc(ph.name)}</div><div class="woche">${esc(s.woche)}</div></div>
      <div class="klein">Ernte ca. ${P.datumDe(P.isoAus(e.ernte))}${e.bGeschaetzt ? ' (geschätzt)' : ''}<br>noch ${s.tageBisErnte} Tage</div>
    </div>
    <div class="dosen">
      ${dose('Hakaphos Blau', k.blau, pl.blau, 'blau')}
      ${dose('Hakaphos Rot', k.rot, pl.rot, 'rot')}
      ${dose('MKP', k.mkp, pl.mkp)}
      ${dose(caName(ph.calcium), k.calcium, ph.calcium === 'calmag' ? pl.calmag : pl.calcinit)}
    </div>
    <div class="werte">
      <div>EC-Ziel<b>${ph.ec}</b></div>
      ${ph.loesung.istGabe ? `<div>EC erwartet ca.<b>${zahl(ph.loesung.ecErwartet)}</b></div>
      <div>Calcium in Lösung<b>ca. ${ph.loesung.ca} mg/l</b></div>
      <div>Magnesium in Lösung<b>ca. ${ph.loesung.mg} mg/l</b></div>` : ''}
    </div>
    <p>${esc(ph.hinweis)}</p>
    <p class="klein">${esc(P.phHinweis(z.wasser && z.wasser.kh))}</p>
    ${ph.loesung.istGabe ? `<p class="klein">Reihenfolge: Leitungswasser, Hakaphos und MKP, umrühren, dann ${caName(ph.calcium)}, umrühren. Jetzt EC und pH messen, erst danach den pH bei Bedarf senken.</p>` : ''}
    ${geschaetzt.length ? `<p class="klein">Geschätzt, weil noch nicht eingetragen: ${geschaetzt.join(' und ')}.</p>` : ''}
    ${letzteHtml}
    <div class="knopfreihe"><button data-aktion="gabe">Gabe eintragen</button></div>
  </div>` + meldeKarte(grow);
}

// Umstellung auf 12/12 bzw. erste Blütenansätze melden, sobald es so weit ist.
function meldeKarte(grow) {
  let feld = null, frage = '', text = '';
  if (!grow.umtopf) {
    feld = 'umtopf'; frage = 'In den Endtopf umgetopft?';
    text = 'Ab diesem Tag zählen die Wachstumswochen. Die ersten zwei Wochen gibt es nur Wasser, danach Hakaphos Blau.';
  } else if (grow.typ !== 'auto' && !grow.umstellung) {
    feld = 'umstellung'; frage = 'Auf 12/12 umgestellt?';
    text = 'Trag den Tag ein, an dem du das Licht umgestellt hast. Ab dann rechnet der Plan mit der Übergangsphase (Hakaphos Rot).';
  } else if (!grow.bluete) {
    feld = 'bluete'; frage = 'Erste Blütenansätze zu sehen?';
    text = 'Ab diesem Tag zählt Blütewoche 1, und daraus ergibt sich der Erntetermin.';
  }
  if (!feld) return '';
  return `<form class="karte" data-form="melden" id="meldeform" data-feld="${feld}">
    <h2 style="margin-top:0">${frage}</h2>
    <p class="klein">${text}</p>
    <div class="leiste"><input type="date" name="datum" value="${heute()}" required><button type="submit">Melden</button></div>
  </form>`;
}

const kurz = (iso) => P.datumDe(iso).slice(0, 6);

function tabPlan(grow) {
  const t = P.tagAus(heute());
  const p = P.plan(grow, z.grundwerte, z.wasser, t);
  if (!p) return `<div class="karte">Erst das Startdatum eintragen.</div>`;
  const kanne = zahl(Number(grow.kanne) || 5);
  const ca = caName(grow.calcium);
  const e = p.eckdaten;
  const v = (x) => (x ? zahl(x) : '–');
  const anzucht = e.u > e.start ? `<tr class="${t < e.u ? 'aktuell' : ''}">
      <td>Anzucht (Zwischentopf)<br><span class="klein">${kurz(P.isoAus(e.start))} – ${kurz(P.isoAus(e.u - 1))}${e.uGeschaetzt ? ' (offen)' : ''}</span></td>
      <td class="zahl">(${zahl(2 * (Number(grow.kanne) || 5))})</td><td class="zahl">–</td><td class="zahl">–</td><td class="zahl">–</td><td class="zahl">–</td></tr>` : '';
  const zeilen = anzucht + P.wochen(p).map((w) => {
    const aktuell = t >= w.von && t <= w.bis;
    const tage = w.bis - w.von + 1;
    return `<tr class="${aktuell ? 'aktuell' : ''}">
      <td>${esc(w.name)}<br><span class="klein">${kurz(w.vonIso)} – ${kurz(w.bisIso)}${tage < 7 ? ` (${tage} Tag${tage === 1 ? '' : 'e'})` : ''}</span></td>
      <td class="zahl">${v(w.proKanne.blau)}</td><td class="zahl">${v(w.proKanne.rot)}</td>
      <td class="zahl">${v(w.proKanne.mkp)}</td><td class="zahl">${v(w.proKanne.calcium)}</td>
      <td class="zahl">${w.ec}</td></tr>`;
  }).join('');
  return wasserHinweis() + `<div class="karte">
    <h1>Düngeplan</h1>
    <p class="klein">Mengen in ml Stammlösung (100 g/L) je Kanne mit ${kanne} L. Die aktuelle Woche ist markiert. In Klammern: nur bei Bedarf.</p>
    <div class="tabelle-huelle"><table>
      <thead><tr><th>Abschnitt</th><th class="zahl">Blau</th><th class="zahl">Rot</th><th class="zahl">MKP</th><th class="zahl">${ca}</th><th class="zahl">EC-Ziel</th></tr></thead>
      <tbody>${zeilen}</tbody></table></div>
    ${e.uGeschaetzt || e.sGeschaetzt || e.bGeschaetzt ? `<p class="klein">Vorschau mit angenommenen Tagen: ${[e.uGeschaetzt ? 'Umtopfen frühestens morgen' : '', e.sGeschaetzt ? '12/12 vier Wochen nach dem Umtopfen' : '', e.bGeschaetzt ? (e.typ === 'photo' ? 'Blütenansätze 10 Tage nach 12/12' : 'Blütenansätze 2 Wochen nach dem Umtopfen') : ''].filter(Boolean).join(', ')}. Sobald du die echten Tage im Reiter Heute meldest, rückt der Plan an die richtige Stelle.</p>` : ''}
  </div>`;
}

function vorschlag(grow, datum) {
  const s = P.status(grow, z.grundwerte, datum, z.wasser);
  if (s.zustand !== 'laeuft') return { blau: 0, rot: 0, mkp: 0, calcium: 0, phase: s.zustand === 'ernte' ? 'nach Ernte' : 'Anzucht' };
  return { ...s.phase.proKanne, phase: s.phase.name };
}

function tabProtokoll(grow) {
  const b = z.bearbeite;
  const datum = b ? b.datum : heute();
  const v = b || { ...vorschlag(grow, datum), liter: '' };
  const ca = caName(grow.calcium);
  const f = (id, name, wert, extra = '') => `<div><label for="${id}">${name}</label><input id="${id}" name="${id}" inputmode="decimal" value="${esc(zahl(wert))}" ${extra}></div>`;
  const liste = z.eintraege.map((e) => {
    const teile = [];
    if (e.nurWasser) teile.push('nur Wasser');
    else {
      if (Number(e.blau)) teile.push(`Blau ${zahl(e.blau)}`);
      if (Number(e.rot)) teile.push(`Rot ${zahl(e.rot)}`);
      if (Number(e.mkp)) teile.push(`MKP ${zahl(e.mkp)}`);
      if (Number(e.calcium)) teile.push(`${caName(e.calciumQuelle)} ${zahl(e.calcium)}`);
      if (teile.length) teile[teile.length - 1] += ' ml';
    }
    const mess = [];
    if (e.liter) mess.push(`${zahl(e.liter)} L gegossen`);
    if (e.ecLoesung) mess.push(`EC ${zahl(e.ecLoesung)}`);
    if (e.phLoesung) mess.push(`pH ${zahl(e.phLoesung)}`);
    if (e.ecUntersetzer) mess.push(`EC Untersetzer ${zahl(e.ecUntersetzer)}`);
    return `<div class="eintrag">
      <div><span class="datum">${P.datumDe(e.datum)}</span> <span class="klein">${esc(e.phase || '')}</span></div>
      <div><button class="link-knopf klein" data-aktion="bearbeiten" data-id="${esc(e.id)}">Ändern</button></div>
      <div class="details">${esc(teile.join(', '))}${mess.length ? '<br>' + esc(mess.join(' · ')) : ''}${e.notiz ? '<br>' + esc(e.notiz) : ''}</div>
      ${P.salzWarnung(e.ecLoesung, e.ecUntersetzer) ? '<div class="warnung">EC im Untersetzer hoch: nächste Gabe nur Wasser.</div>' : ''}
    </div>`;
  }).join('');

  return `<form class="karte" data-form="eintrag" id="eintragform">
    <h1>${b ? 'Eintrag ändern' : 'Gabe eintragen'}</h1>
    <div class="raster">
      <div><label for="datum">Datum</label><input id="datum" name="datum" type="date" value="${esc(datum)}" required></div>
      <div><label>Phase</label><div id="phasename" style="padding:10px 0">${esc(v.phase || '')}</div></div>
    </div>
    <label class="check"><input type="checkbox" name="nurWasser" id="nurWasser" ${b && b.nurWasser ? 'checked' : ''}>Nur Wasser (ohne Dünger)</label>
    <div class="raster">
      ${f('blau', 'Blau (ml)', v.blau)}${f('rot', 'Rot (ml)', v.rot)}${f('mkp', 'MKP (ml)', v.mkp)}${f('calcium', ca + ' (ml)', v.calcium)}
    </div>
    <p class="klein">Mengen sind für eine Kanne mit ${zahl(Number(grow.kanne) || 5)} L vorausgefüllt und lassen sich ändern.</p>
    <div class="raster">
      ${f('liter', 'Gegossen (L)', v.liter)}${f('ecLoesung', 'EC Gießlösung', v.ecLoesung)}${f('phLoesung', 'pH Gießlösung', v.phLoesung)}${f('ecUntersetzer', 'EC Untersetzer', v.ecUntersetzer)}
    </div>
    <label for="notiz">Notiz</label><textarea id="notiz" name="notiz">${esc(v.notiz || '')}</textarea>
    <div class="knopfreihe">
      <button type="submit">Speichern</button>
      ${b ? `<button type="button" class="zweit" data-aktion="abbrechen">Abbrechen</button><button type="button" class="gefahr" data-aktion="eintrag-loeschen">Löschen</button>` : ''}
    </div>
  </form>
  <div class="karte"><h2 style="margin-top:0">Verlauf</h2>${liste || '<p class="klein">Noch keine Einträge.</p>'}</div>`;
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
    <div class="raster">
      <div><label for="start">Start (Steckling gesetzt bzw. Keimung)</label><input id="start" name="start" type="date" value="${esc(g.start || g.umtopf || '')}" required></div>
      ${!neu ? `<div><label for="umtopf">Umtopfen in den Endtopf</label><input id="umtopf" name="umtopf" type="date" value="${esc(g.umtopf || '')}"></div>` : ''}
      ${!neu && typ === 'photo' ? `<div><label for="umstellung">Umstellung auf 12/12</label><input id="umstellung" name="umstellung" type="date" value="${esc(g.umstellung || '')}"></div>` : ''}
      ${!neu ? `<div><label for="bluete">Erste Blütenansätze (= Blütewoche 1)</label><input id="bluete" name="bluete" type="date" value="${esc(g.bluete || '')}"></div>` : ''}
    </div>
    <p class="klein">${neu ? (typ === 'photo' ? 'Umtopfen, Umstellung auf 12/12 und erste Blütenansätze meldest du später im Reiter Heute, sobald es so weit ist.' : 'Umtopfen und erste Blütenansätze meldest du später im Reiter Heute, sobald es so weit ist.') : 'Hier lassen sich alle Daten nachträglich korrigieren.'}</p>
    <div class="raster">
      <div><label for="calcium">Calcium-Quelle</label><select id="calcium" name="calcium">
        <option value="calcinit" ${g.calcium !== 'calmag' ? 'selected' : ''}>Calcinit</option>
        <option value="calmag" ${g.calcium === 'calmag' ? 'selected' : ''}>Canna CalMag</option></select></div>
      <div><label for="kanne">Kannengröße (L)</label><input id="kanne" name="kanne" inputmode="decimal" value="${esc(zahl(g.kanne || 5))}"></div>
    </div>
    ${neu ? '' : `<label class="check"><input type="checkbox" name="abgeschlossen" ${g.abgeschlossen ? 'checked' : ''}>Abgeschlossen (geerntet)</label>`}
    <div class="knopfreihe">
      <button type="submit">${neu ? 'Grow anlegen' : 'Speichern'}</button>
      ${neu && z.grows.length ? '<button type="button" class="zweit" data-aktion="abbrechen-neu">Abbrechen</button>' : ''}
      ${neu ? '' : '<button type="button" class="zweit" data-aktion="export">Sicherung herunterladen</button><button type="button" class="gefahr" data-aktion="grow-loeschen">Grow löschen</button>'}
    </div>
  </form>`;
}

function tabWasser() {
  const w = z.wasser || {};
  const ww = P.wasserWirksam(z.wasser);
  const f = (id, name, wert, typ = 'text') => `<div><label for="${id}">${name}</label><input id="${id}" name="${id}" ${typ === 'text' ? 'inputmode="decimal"' : `type="${typ}"`} value="${esc(typ === 'text' ? zahl(wert) : (wert || ''))}"></div>`;
  const vorschau = Object.entries(P.STANDARD_GRUNDWERTE.photo).filter(([, v]) => v.caZiel).map(([k]) => {
    const ziel = ((z.grundwerte && z.grundwerte.photo && z.grundwerte.photo[k]) || P.STANDARD_GRUNDWERTE.photo[k]).caZiel;
    return `<tr><td>${P.PHASEN_NAMEN.photo[k]}</td><td class="zahl">${ziel} mg/l</td><td class="zahl">${P.calcinitAusZiel(ziel, ww.ca)} ml/L</td></tr>`;
  }).join('');
  return `<form class="karte" data-form="wasser" id="wasserform">
    <h1>Mein Leitungswasser</h1>
    <p class="klein">Die Werte stehen in der Trinkwasseranalyse deines Wasserversorgers (meist als PDF auf dessen Website, nach Ort oder Postleitzahl). Nimm die Mittelwerte bzw. Mediane.</p>
    <div class="raster">
      ${f('ca', 'Calcium (mg/l)', w.ca)}${f('mg', 'Magnesium (mg/l)', w.mg)}
      ${f('ecUs', 'Leitfähigkeit (µS/cm)', w.ec ? Math.round(w.ec * 1000) : '')}${f('kh', 'Karbonathärte (°dH)', w.kh)}
      ${f('ph', 'pH-Wert', w.ph)}${f('stand', 'Stand der Analyse', w.stand, 'date')}
    </div>
    <label for="quelle">Wasserversorger / Gebiet</label><input id="quelle" name="quelle" value="${esc(w.quelle || '')}">
    <label for="link">Link zur Analyse (PDF)</label><input id="link" name="link" type="url" value="${esc(w.link || '')}" placeholder="https://…">
    ${w.link ? `<p class="klein"><a href="${esc(w.link)}" target="_blank" rel="noopener">Analyse öffnen</a></p>` : ''}
    <p class="klein">Keine Karbonathärte angegeben? Säurekapazität bis pH 4,3 (mmol/l) × 2,8 = °dH.</p>
    <div class="knopfreihe"><button type="submit">Speichern</button></div>
  </form>
  <div class="karte"><h2 style="margin-top:0">Was das für die Düngung heißt</h2>
    <p>Calcinit wird so dosiert, dass Wasser plus Calcinit das Calcium-Ziel der Phase erreicht. Mit ${ww.eigen ? 'deinen Werten' : 'der Annahme'} (${zahl(ww.ca)} mg/l Calcium):</p>
    <div class="tabelle-huelle"><table><thead><tr><th>Phase (Photoperiode)</th><th class="zahl">Ca-Ziel</th><th class="zahl">Calcinit</th></tr></thead><tbody>${vorschau}</tbody></table></div>
    <p class="klein">${esc(P.phHinweis(ww.kh))} CalMag statt Calcinit: etwa ein Drittel der ml-Menge. Die Ziele lassen sich unter Grundwerte ändern.</p>
  </div>`;
}

function tabGrundwerte() {
  const tabelle = (typ, titel) => {
    const gw = { ...P.STANDARD_GRUNDWERTE[typ], ...((z.grundwerte && z.grundwerte[typ]) || {}) };
    const zeilen = Object.keys(P.STANDARD_GRUNDWERTE[typ]).map((k) => {
      const w = { ...P.STANDARD_GRUNDWERTE[typ][k], ...(gw[k] || {}) };
      const inp = (feld) => `<td><input name="${typ}.${k}.${feld}" inputmode="decimal" value="${esc(zahl(w[feld]))}"></td>`;
      return `<tr><td>${P.PHASEN_NAMEN[typ][k]}</td>${inp('blau')}${inp('rot')}${inp('mkp')}${inp('caZiel')}</tr>`;
    }).join('');
    return `<h2>${titel}</h2><div class="tabelle-huelle"><table>
      <thead><tr><th>Phase</th><th>Blau ml/L</th><th>Rot ml/L</th><th>MKP ml/L</th><th>Ca-Ziel mg/l</th></tr></thead>
      <tbody>${zeilen}</tbody></table></div>`;
  };
  return `<form class="karte" data-form="grundwerte" id="grundwerteform">
    <h1>Grundwerte</h1>
    <p class="klein">Hakaphos und MKP in ml Stammlösung (100 g/L) pro Liter Gießwasser. Das Ca-Ziel ist das Calcium in der fertigen Lösung; Calcinit wird daraus und aus deinen Wasserwerten berechnet. Gilt für alle deine Grows.</p>
    ${tabelle('photo', 'Photoperiode')}
    ${tabelle('auto', 'Autoflower')}
    <div class="knopfreihe"><button type="submit">Speichern</button><button type="button" class="zweit" data-aktion="standard">Standard wiederherstellen</button></div>
  </form>`;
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

  if (form.id === 'login') {
    try { await z.store.anmelden(fd.get('email') || form.email.value, form.pw.value); }
    catch (e) { renderLogin(fehlertext(e)); }
    return;
  }

  if (form.id === 'growform') {
    const neu = form.dataset.neu === '1';
    const alt = neu ? {} : aktuellerGrow();
    const typ = fd.get('typ');
    const grow = {
      ...alt,
      name: (fd.get('name') || '').trim(),
      typ,
      bluetedauer: Number(fd.get('bluetedauer')) || P.BLUETEDAUER[typ].standard,
      start: fd.get('start') || '',
      umtopf: fd.get('umtopf') ?? alt.umtopf ?? '',
      umstellung: typ === 'photo' ? (fd.get('umstellung') ?? alt.umstellung ?? '') : '',
      bluete: fd.get('bluete') ?? alt.bluete ?? '',
      calcium: fd.get('calcium'),
      kanne: zahlAus(fd.get('kanne')) || 5,
      abgeschlossen: neu ? false : fd.get('abgeschlossen') === 'on',
    };
    if (neu) delete grow.id;
    const id = z.store.saveGrow(grow);
    z.neuerGrow = false;
    if (neu) { z.tab = 'heute'; merke('tab', 'heute'); waehleGrow(id); }
    else render(true);
    return;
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
      calciumQuelle: grow.calcium === 'calmag' ? 'calmag' : 'calcinit',
      liter: zahlAus(fd.get('liter')),
      ecLoesung: zahlAus(fd.get('ecLoesung')),
      phLoesung: zahlAus(fd.get('phLoesung')),
      ecUntersetzer: zahlAus(fd.get('ecUntersetzer')),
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
    z.store.saveWasser({
      ca: zahlAus(fd.get('ca')), mg: zahlAus(fd.get('mg')),
      ec: us === null ? null : Math.round(us) / 1000,
      kh: zahlAus(fd.get('kh')), ph: zahlAus(fd.get('ph')),
      stand: fd.get('stand') || '', quelle: (fd.get('quelle') || '').trim(), link: (fd.get('link') || '').trim(),
    });
    z.meldung = null;
    render(true);
    return;
  }

  if (form.id === 'grundwerteform') {
    const gw = { photo: {}, auto: {} };
    for (const [name, wert] of fd.entries()) {
      const [typ, k, feld] = name.split('.');
      gw[typ][k] = gw[typ][k] || {};
      gw[typ][k][feld] = zahlAus(wert) || 0;
    }
    z.store.saveGrundwerte(gw);
    render(true);
  }
});

appEl.addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.id === 'growwahl') { waehleGrow(t.value); return; }
  if (t.id === 'typ') {
    // Formular mit passenden Feldern neu zeichnen, Eingaben übernehmen
    const form = t.form;
    const fd = new FormData(form);
    const g = Object.fromEntries(fd.entries());
    g.typ = t.value;
    g.bluetedauer = P.BLUETEDAUER[t.value].standard;
    const neu = form.dataset.neu === '1';
    form.outerHTML = growFormular({ ...(neu ? {} : aktuellerGrow()), ...g, kanne: zahlAus(g.kanne) || 5 }, neu);
    return;
  }
  if (t.id === 'datum' && t.form && t.form.id === 'eintragform' && !z.bearbeite) {
    const v = vorschlag(aktuellerGrow(), t.value);
    const form = t.form;
    ['blau', 'rot', 'mkp', 'calcium'].forEach((k) => { form.elements[k].value = zahl(v[k]); });
    document.getElementById('phasename').textContent = v.phase;
  }
  if (t.id === 'nurWasser' && t.checked) {
    ['blau', 'rot', 'mkp', 'calcium'].forEach((k) => { t.form.elements[k].value = '0'; });
  }
});

appEl.addEventListener('click', async (ev) => {
  const tabKnopf = ev.target.closest('[data-tab]');
  if (tabKnopf) {
    z.tab = tabKnopf.dataset.tab; merke('tab', z.tab);
    z.bearbeite = null;
    render(true); window.scrollTo(0, 0);
    return;
  }
  const k = ev.target.closest('[data-aktion]');
  if (!k) return;
  const a = k.dataset.aktion;
  const form = k.closest('form');

  if (a === 'registrieren' || a === 'vergessen') {
    const email = form.email.value.trim();
    if (!email) { renderLogin('Bitte zuerst die E-Mail eintragen.'); return; }
    try {
      if (a === 'registrieren') await z.store.registrieren(email, form.pw.value);
      else { await z.store.passwortVergessen(email); renderLogin('Wir haben dir eine E-Mail zum Zurücksetzen geschickt.'); }
    } catch (e) { renderLogin(fehlertext(e)); }
    return;
  }
  if (a === 'neu') { z.neuerGrow = true; render(true); return; }
  if (a === 'abbrechen-neu') { z.neuerGrow = false; render(true); return; }
  if (a === 'gabe') { z.tab = 'protokoll'; merke('tab', 'protokoll'); z.bearbeite = null; render(true); return; }
  if (a === 'bearbeiten') {
    z.bearbeite = z.eintraege.find((e) => e.id === k.dataset.id) || null;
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
    if (confirm('Alle Grundwerte auf den Standard zurücksetzen?')) { z.store.saveGrundwerte(P.STANDARD_GRUNDWERTE); render(true); }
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

abmeldenEl.addEventListener('click', () => z.store && z.store.abmelden());

start();
