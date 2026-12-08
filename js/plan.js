// Düngeplan-Logik: Phasen, Termine und Mengen.
// Reine Funktionen ohne Browser- oder Firebase-Abhängigkeit, damit sie testbar bleiben.
// Alle Mengen in ml Stammlösung (100 g Salz auf 1 L, also 1 ml = 0,1 g).

// Nährstoffziele je Phase in mg/l in der fertigen Gießlösung (Wasser + Dünger).
// Daraus werden die ml Stammlösung berechnet:
//   n  = Stickstoff, bestimmt Hakaphos Blau im Wachstum
//   k  = Kalium, bestimmt Hakaphos Rot in der Blüte
//   p  = Phosphor, bestimmt zusammen mit k die MKP-Menge (nur wenn > 0)
//   ca = Calcium, bestimmt Calcinit bzw. CalMag (abzüglich Calcium im Wasser)
//   n  in der Blüte = Mindestwert: fehlt Stickstoff (z. B. weil hartes Wasser kein Calcinit braucht), kommt etwas Blau dazu
//   mg = Mindestwert Magnesium: liegt Wasser + Hakaphos darunter, kommt Bittersalz dazu
export const STANDARD_ZIELE = {
  photo: {
    w12:         {},
    wachstum:    { n: 100, ca: 80, mg: 25 },
    uebergang:   { n: 70, k: 80, ca: 100, mg: 25 },
    bluete13:    { n: 60, k: 100, ca: 100, mg: 25 },
    hauptbluete: { n: 50, k: 130, p: 50, ca: 80, mg: 25 },
    runter:      { k: 45, ca: 60 },
    wasser:      {},
  },
  auto: {
    w1:          {},
    wachstum:    { n: 90, ca: 80, mg: 25 },
    bluete12:    { n: 60, k: 60, ca: 90, mg: 25 },
    hauptbluete: { n: 45, k: 105, p: 40, ca: 80, mg: 25 },
    runter:      { k: 40, ca: 60 },
    wasser:      {},
  },
};
// Welche Ziele eine Phase hat (für die Eingabe der Grundwerte)
export function zielFelder(typ, key) {
  const z = STANDARD_ZIELE[typ][key];
  return Object.keys(z);
}

// Zusammensetzung der Dünger in Prozent (Etikett)
export const DUENGER = {
  blau:     { name: 'Hakaphos Blau 15-10-15(+2)', n: 15, p2o5: 10, k2o: 15, mgo: 2 },
  rot:      { name: 'Hakaphos Rot 8-12-24(+4)', n: 8, p2o5: 12, k2o: 24, mgo: 4 },
  mkp:      { name: 'MKP 0-52-34', n: 0, p2o5: 52, k2o: 34, mgo: 0 },
  calcinit: { name: 'YaraLiva Calcinit 15,5 % N, 26 % CaO', n: 15.5, cao: 26 },
  bittersalz: { name: 'Bittersalz (Magnesiumsulfat) 16 % MgO', mgo: 16 },
};
// mg Reinnährstoff je ml Stammlösung (100 g/L = 0,1 g Salz je ml = 100 mg)
const P_AUS_P2O5 = 0.4364, K_AUS_K2O = 0.8301, MG_AUS_MGO = 0.6030, CA_AUS_CAO = 0.7147;
function jeMl(d) {
  return {
    n: d.n || 0,
    p: (d.p2o5 || 0) * P_AUS_P2O5,
    k: (d.k2o || 0) * K_AUS_K2O,
    mg: (d.mgo || 0) * MG_AUS_MGO,
    ca: (d.cao || 0) * CA_AUS_CAO,
  };
}
export const JE_ML = Object.fromEntries(Object.entries(DUENGER).map(([k, d]) => [k, jeMl(d)]));
// Canna CalMag: Hersteller nennt keine genauen Gehalte; Annahme ca. 58 mg Calcium je ml
export const CALMAG_CA_JE_ML = 58;
// grobe EC-Erhöhung je ml/L Stammlösung (mS/cm), nur als Anhaltspunkt
export const EC_JE_ML = { blau: 0.10, rot: 0.10, mkp: 0.07, calcinit: 0.12, calmag: 0.3, bittersalz: 0.08 };

// Wird verwendet, solange keine eigenen Wasserwerte eingetragen sind.
export const WASSER_ANNAHME = { ca: 40, mg: 8, ec: 0.5, kh: 7, ph: 7.5 };

export function wasserWirksam(wasser) {
  const w = { ...WASSER_ANNAHME };
  let eigen = false;
  for (const k of Object.keys(w)) {
    const v = wasser && wasser[k];
    if (v !== undefined && v !== null && v !== '' && !isNaN(Number(v))) { w[k] = Number(v); eigen = true; }
  }
  return { ...w, eigen };
}

// Berechnet ml Stammlösung je Liter (ungerundet) aus den Zielen.
export function berechneProLiter(ziel, wasser) {
  const w = wasserWirksam(wasser);
  const J = JE_ML;
  const r = { blau: 0, rot: 0, mkp: 0, calcinit: 0, bittersalz: 0 };
  if (ziel.ca) r.calcinit = Math.max(0, (ziel.ca - w.ca) / J.calcinit.ca);
  // Kalium und Phosphor aus Rot und MKP; was Blau schon mitbringt, wird abgezogen
  const kaliumTeil = () => {
    const k = Math.max(0, (ziel.k || 0) - r.blau * J.blau.k);
    const p = Math.max(0, (ziel.p || 0) - r.blau * J.blau.p);
    r.rot = 0; r.mkp = 0;
    if (!ziel.k) return;
    if (ziel.p) {
      // zwei Gleichungen: K und P aus Rot und MKP
      const det = J.rot.k * J.mkp.p - J.mkp.k * J.rot.p;
      r.rot = (k * J.mkp.p - J.mkp.k * p) / det;
      r.mkp = (J.rot.k * p - k * J.rot.p) / det;
      if (r.mkp < 0) { r.mkp = 0; r.rot = k / J.rot.k; }
      if (r.rot < 0) { r.rot = 0; r.mkp = k / J.mkp.k; }
    } else {
      r.rot = k / J.rot.k;
    }
  };
  if (ziel.n && !ziel.k) {
    // Wachstum: Stickstoff kommt aus Blau
    r.blau = Math.max(0, (ziel.n - r.calcinit * J.calcinit.n) / J.blau.n);
  } else {
    kaliumTeil();
    // Blüte: reicht der Stickstoff aus Rot und Calcinit nicht, etwas Blau dazu (und Rot entsprechend weniger)
    for (let i = 0; i < 6 && ziel.n; i++) {
      const fehlt = ziel.n - (r.calcinit * J.calcinit.n + r.rot * J.rot.n + r.blau * J.blau.n);
      if (fehlt <= 0.5) break;
      r.blau += fehlt / J.blau.n;
      kaliumTeil();
    }
  }
  // Magnesium: was Wasser und Hakaphos nicht bringen, kommt aus Bittersalz
  if (ziel.mg) {
    const mg = w.mg + r.blau * J.blau.mg + r.rot * J.rot.mg;
    r.bittersalz = Math.max(0, (ziel.mg - mg) / J.bittersalz.mg);
  }
  return r;
}

export const BLUETEDAUER = {
  photo: { optionen: [8, 9, 10, 11], standard: 9 },
  auto:  { optionen: [6, 7, 8, 9, 10], standard: 7 },
};

// Feste Bezeichnungen der Phasen (für die Grundwerte-Tabelle).
export const PHASEN_NAMEN = {
  photo: {
    w12: 'Wachstum W1–2', wachstum: 'Wachstum ab W3', uebergang: 'Wachstum Stretch',
    bluete13: 'Blüte W1–3', hauptbluete: 'Hauptblüte', runter: 'Vorletzte Blütewoche', wasser: 'Letzte Blütewoche',
  },
  auto: {
    w1: 'Wachstum W1', wachstum: 'Wachstum ab W2', bluete12: 'Blüte W1–2',
    hauptbluete: 'Hauptblüte', runter: 'Vorletzte Blütewoche', wasser: 'Letzte Blütewoche',
  },
};

const TAG_MS = 86400000;

// 'YYYY-MM-DD' -> ganze Tage seit 1970 (zeitzonenfest)
export function tagAus(iso) {
  if (!iso) return null;
  const [j, m, t] = iso.split('-').map(Number);
  if (!j || !m || !t) return null;
  return Math.round(Date.UTC(j, m - 1, t) / TAG_MS);
}

export function isoAus(tag) {
  return new Date(tag * TAG_MS).toISOString().slice(0, 10);
}

export function heuteIso(jetzt = new Date()) {
  const j = jetzt.getFullYear();
  const m = String(jetzt.getMonth() + 1).padStart(2, '0');
  const t = String(jetzt.getDate()).padStart(2, '0');
  return `${j}-${m}-${t}`;
}

export function datumDe(iso) {
  if (!iso) return '–';
  const [j, m, t] = iso.split('-');
  return `${t}.${m}.${j}`;
}

// Wirksame Eckdaten eines Grows. Fehlende Daten werden geschätzt:
// Solange 12/12 oder die Blütenansätze nicht eingetragen sind, gelten sie frühestens ab morgen,
// damit der Plan nicht von selbst in die Blüte springt.
export function eckdaten(grow, heuteTag = null) {
  const start = tagAus(grow.start) ?? tagAus(grow.umtopf) ?? heuteTag;
  if (start === null) return null;
  let u = tagAus(grow.umtopf);
  let uGeschaetzt = false;
  if (u === null) { u = Math.max(start + 21, heuteTag !== null ? heuteTag + 1 : 0); uGeschaetzt = true; }
  const typ = grow.typ === 'auto' ? 'auto' : 'photo';
  const L = Number(grow.bluetedauer) || BLUETEDAUER[typ].standard;
  let s = null, sGeschaetzt = false;
  if (typ === 'photo') {
    s = tagAus(grow.umstellung);
    if (s === null) { s = Math.max(u + 28, heuteTag !== null ? heuteTag + 1 : 0); sGeschaetzt = true; }
  }
  let b = tagAus(grow.bluete);
  let bGeschaetzt = false;
  if (b === null) {
    b = Math.max(typ === 'photo' ? s + 10 : u + 14, heuteTag !== null ? heuteTag + 1 : 0);
    bGeschaetzt = true;
  }
  return { typ, start, u, s, b, L, uGeschaetzt, sGeschaetzt, bGeschaetzt, ernte: b + 7 * L };
}

function phasenRoh(e) {
  const { typ, u, s, b, L } = e;
  if (typ === 'photo') {
    return [
      { key: 'w12', name: 'Wachstum W1–2: nur Wasser', von: u, bis: Math.min(u + 13, s - 1), ec: '–', hinweis: 'Lightmix ist vorgedüngt. Nur Wasser mit pH 6,2–6,5.' },
      { key: 'wachstum', name: 'Wachstum ab W3', von: u + 14, bis: s - 1, ec: '1,2–1,4', hinweis: 'Bei jeder Gabe düngen.' },
      { key: 'uebergang', name: 'Wachstum Stretch (12/12 bis Blütenansätze)', von: s, bis: b - 1, ec: '1,3–1,5', hinweis: 'Von Blau auf Rot umstellen.' },
      { key: 'bluete13', name: 'Blüte W1–3', von: b, bis: b + 20, ec: '1,3–1,6', hinweis: 'Höchster Calcium-Bedarf.' },
      { key: 'hauptbluete', name: `Blüte W4–W${L - 2} (Hauptblüte)`, von: b + 21, bis: b + 7 * (L - 2) - 1, ec: '1,3–1,6', hinweis: 'MKP dazu.' },
      { key: 'runter', name: `Blüte W${L - 1}: runterfahren`, von: b + 7 * (L - 2), bis: b + 7 * (L - 1) - 1, ec: '0,9–1,1', hinweis: 'Dosis etwa halbieren.' },
      { key: 'wasser', name: `Blüte W${L}: nur Wasser`, von: b + 7 * (L - 1), bis: b + 7 * L - 1, ec: '–', hinweis: 'Nur Wasser mit pH 6,2–6,5.' },
    ];
  }
  return [
    { key: 'w1', name: 'Wachstum W1: nur Wasser', von: u, bis: Math.min(u + 6, b - 1), ec: '–', hinweis: 'Lightmix ist vorgedüngt. Nur Wasser mit pH 6,2–6,5.' },
    { key: 'wachstum', name: 'Wachstum ab W2', von: u + 7, bis: b - 1, ec: '1,0–1,2', hinweis: 'Bei jeder Gabe düngen.' },
    { key: 'bluete12', name: 'Blüte W1–2', von: b, bis: b + 13, ec: '1,2–1,5', hinweis: 'Von Blau auf Rot umstellen.' },
    { key: 'hauptbluete', name: `Blüte W3–W${L - 2} (Hauptblüte)`, von: b + 14, bis: b + 7 * (L - 2) - 1, ec: '1,4–1,6', hinweis: 'MKP dazu.' },
    { key: 'runter', name: `Blüte W${L - 1}: runterfahren`, von: b + 7 * (L - 2), bis: b + 7 * (L - 1) - 1, ec: '0,9–1,1', hinweis: 'Dosis etwa halbieren.' },
    { key: 'wasser', name: `Blüte W${L}: nur Wasser`, von: b + 7 * (L - 1), bis: b + 7 * L - 1, ec: '–', hinweis: 'Nur Wasser mit pH 6,2–6,5.' },
  ];
}

// Mengen pro Kanne (ganze ml) mit Startmenge in Prozent, dazu was in der Lösung landet.
export function mengen(ziel, kanne, calcium, wasser, prozent = 100) {
  const w = wasserWirksam(wasser);
  const k = Number(kanne) || 5;
  const f = (Number(prozent) || 100) / 100;
  const roh = berechneProLiter(ziel, wasser);
  const kan = (x) => Math.round(x * k * f);
  const proKanne = { blau: kan(roh.blau), rot: kan(roh.rot), mkp: kan(roh.mkp), calcinit: kan(roh.calcinit), bittersalz: kan(roh.bittersalz) };
  const caBedarf = roh.calcinit * JE_ML.calcinit.ca; // mg/l Calcium, das zugegeben werden soll
  proKanne.calmag = Math.round(caBedarf * k * f / CALMAG_CA_JE_ML);
  const calmag = calcium === 'calmag';
  proKanne.calcium = calmag ? proKanne.calmag : proKanne.calcinit;
  // tatsächlich zugegeben je Liter (nach Rundung)
  const ist = (x) => x / k;
  const J = JE_ML;
  const b = ist(proKanne.blau), r = ist(proKanne.rot), m = ist(proKanne.mkp), bs = ist(proKanne.bittersalz);
  const c = calmag ? 0 : ist(proKanne.calcinit);
  const cm = calmag ? ist(proKanne.calmag) : 0;
  const loesung = {
    n: Math.round(b * J.blau.n + r * J.rot.n + c * J.calcinit.n),
    p: Math.round(b * J.blau.p + r * J.rot.p + m * J.mkp.p),
    k: Math.round(b * J.blau.k + r * J.rot.k + m * J.mkp.k),
    ca: Math.round(w.ca + c * J.calcinit.ca + cm * CALMAG_CA_JE_ML),
    mg: Math.round(w.mg + b * J.blau.mg + r * J.rot.mg + bs * J.bittersalz.mg),
    ecErwartet: Math.round((w.ec + b * EC_JE_ML.blau + r * EC_JE_ML.rot + m * EC_JE_ML.mkp
      + c * EC_JE_ML.calcinit + cm * EC_JE_ML.calmag + bs * EC_JE_ML.bittersalz) * 10) / 10,
    istGabe: b + r + m + c + cm + bs > 0,
  };
  const rund1 = (x) => Math.round(x * 10) / 10;
  return {
    proLiter: { blau: rund1(b), rot: rund1(r), mkp: rund1(m), calcinit: rund1(ist(proKanne.calcinit)), calmag: rund1(ist(proKanne.calmag)), bittersalz: rund1(bs) },
    proKanne,
    calcium: calmag ? 'calmag' : 'calcinit',
    loesung,
    prozent: Math.round(f * 100),
  };
}

// Vollständiger Plan eines Grows.
export function plan(grow, grundwerte, wasser, heuteTag = null) {
  const e = eckdaten(grow, heuteTag);
  if (!e) return null;
  const gw = (grundwerte && grundwerte.ziele && grundwerte.ziele[e.typ]) || {};
  const phasen = phasenRoh(e).map((p) => {
    const erlaubt = zielFelder(e.typ, p.key);
    const werte = { ...STANDARD_ZIELE[e.typ][p.key] };
    for (const f of erlaubt) if (gw[p.key] && gw[p.key][f] !== undefined && gw[p.key][f] !== null) werte[f] = Number(gw[p.key][f]);
    return {
      ...p,
      entfaellt: p.bis < p.von,
      vonIso: isoAus(p.von),
      bisIso: isoAus(p.bis),
      ziel: werte,
      ...mengen(werte, grow.kanne, grow.calcium, wasser, grow.startProzent ?? 100),
    };
  });
  return { eckdaten: e, phasen };
}

// Status an einem Tag: aktuelle Phase, Woche, Mengen.
export function status(grow, grundwerte, iso, wasser) {
  const t = tagAus(iso);
  const p = plan(grow, grundwerte, wasser, t);
  if (!p) return { zustand: 'keinDatum' };
  const e = p.eckdaten;
  if (t < e.u) return { zustand: 'anzucht', plan: p, tag: t - e.start + 1 };
  const aktiv = p.phasen.filter((x) => !x.entfaellt);
  const phase = aktiv.find((x) => t >= x.von && t <= x.bis);
  if (!phase) return { zustand: 'ernte', plan: p };
  let woche;
  if (e.typ === 'photo' && t < e.s) woche = `Wachstum Woche ${Math.floor((t - e.u) / 7) + 1}`;
  else if (e.typ === 'photo' && t < e.b) woche = `Wachstum Stretch Woche ${Math.floor((t - e.s) / 7) + 1}, Tag ${t - e.s + 1} nach 12/12`;
  else if (e.typ === 'auto' && t < e.b) woche = `Wachstum Woche ${Math.floor((t - e.u) / 7) + 1}`;
  else woche = `Blüte Woche ${Math.floor((t - e.b) / 7) + 1} von ${e.L}`;
  return {
    zustand: 'laeuft',
    plan: p,
    phase,
    woche,
    tagSeitUmtopf: t - e.u + 1,
    tageBisErnte: e.ernte - t,
  };
}

// Plan als eine Zeile pro Woche. Wachstum zählt ab dem Umtopfen, der Übergang ab 12/12,
// die Blüte ab den ersten Blütenansätzen. Angebrochene Wochen werden mit ihren echten Tagen gezeigt.
export function wochen(p) {
  const e = p.eckdaten;
  const zeilen = [];
  for (const ph of p.phasen) {
    if (ph.entfaellt) continue;
    let anker, art;
    if (ph.von < (e.typ === 'photo' ? e.s : e.b)) { anker = e.u; art = 'Wachstum'; }
    else if (e.typ === 'photo' && ph.von < e.b) { anker = e.s; art = 'Wachstum Stretch'; }
    else { anker = e.b; art = 'Blüte'; }
    for (let v = ph.von; v <= ph.bis;) {
      const nr = Math.floor((v - anker) / 7) + 1;
      const wochenEnde = anker + nr * 7 - 1;
      const bis = Math.min(wochenEnde, ph.bis);
      zeilen.push({
        name: `${art} W${nr}`, phase: ph, von: v, bis, vonIso: isoAus(v), bisIso: isoAus(bis),
        proKanne: ph.proKanne, ec: ph.ec, key: ph.key,
      });
      v = bis + 1;
    }
  }
  return zeilen;
}

// Warnung, wenn sich im Topf Salz anreichert.
export function salzWarnung(ecLoesung, ecUntersetzer) {
  const a = Number(ecLoesung), b = Number(ecUntersetzer);
  if (!a || !b) return false;
  return b - a > 1.0;
}

export function zahlDe(x) {
  if (x === null || x === undefined || x === '') return '';
  return String(x).replace('.', ',');
}

// Hinweis zum pH: gemessen wird die fertige Lösung (Leitungswasser plus alle Dünger),
// erst dann wird bei Bedarf gesenkt. Die Karbonathärte sagt, wie viel pH-Minus ungefähr nötig ist.
export function phHinweis(kh) {
  const basis = 'pH erst messen, wenn Leitungswasser und alle Dünger gemischt sind. Liegt er über 6,5, mit pH-Minus auf 6,2–6,5 senken.';
  const k = Number(kh);
  if (kh === null || kh === undefined || kh === '' || isNaN(k)) return basis;
  if (k < 3) return basis + ' Bei weichem Wasser reicht oft wenig, der pH fällt schnell: tropfenweise zugeben.';
  if (k <= 8) return basis + ' Bei mittlerer Karbonathärte meist eine kleine Menge, nach dem Umrühren nachmessen.';
  return basis + ' Bei hoher Karbonathärte ist deutlich mehr pH-Minus nötig: nach der Zugabe kurz warten und nachmessen.';
}


// Erste Blütenansätze gesehen: Blütewoche 1 beginnt an einem Montag.
// Montag bis Mittwoch zählt die laufende Woche schon als Blütewoche 1, ab Donnerstag (Woche mehr als halb um) der nächste Montag.
export function bluetestartAb(iso) {
  const t = tagAus(iso);
  const wt = (t + 3) % 7; // 0 = Montag … 6 = Sonntag (1.1.1970 war ein Donnerstag)
  return isoAus(wt <= 2 ? t - wt : t - wt + 7);
}

export function wochentag(iso) {
  return ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'][(tagAus(iso) + 3) % 7];
}

// ---------- Licht ----------
// DLI (mol/m²/Tag) = PPFD (µmol/m²/s) × Stunden × 3600 / 1 000 000
export function dliAusPpfd(ppfd, stunden) { return ppfd * stunden * 0.0036; }
export function ppfdAusDli(dli, stunden) { return dli / (stunden * 0.0036); }

// PPFD bei einer Dimmstufe aus den gemessenen Punkten der Lampe (linear dazwischen)
export function ppfdBei(lampe, prozent) {
  const pkt = ((lampe && lampe.punkte) || []).filter((x) => x.p > 0 && x.ppfd > 0).sort((a, b) => a.p - b.p);
  const p = Number(prozent);
  if (!pkt.length || !p) return null;
  if (p <= pkt[0].p) return pkt[0].ppfd * p / pkt[0].p;
  for (let i = 1; i < pkt.length; i++) {
    if (p <= pkt[i].p) {
      const a = pkt[i - 1], b = pkt[i];
      return a.ppfd + (b.ppfd - a.ppfd) * (p - a.p) / (b.p - a.p);
    }
  }
  const l = pkt[pkt.length - 1];
  return l.ppfd * p / l.p;
}
