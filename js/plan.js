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
//   mg = Mindestwert Magnesium; zusätzlich mindestens 1/3 des Calciums in der Lösung (Ca:Mg höchstens 3:1)
export const STANDARD_ZIELE = {
  photo: {
    w12:         {},
    wachstum:    { n: 100, ca: 80, mg: 35 },
    uebergang:   { n: 70, k: 80, ca: 100, mg: 35 },
    bluete13:    { n: 60, k: 100, ca: 100, mg: 35 },
    hauptbluete: { n: 50, k: 130, p: 50, ca: 80, mg: 35 },
    runter:      { k: 45, ca: 60 },
    wasser:      {},
  },
  auto: {
    w1:          {},
    wachstum:    { n: 90, ca: 80, mg: 35 },
    bluete12:    { n: 60, k: 60, ca: 90, mg: 35 },
    hauptbluete: { n: 45, k: 105, p: 40, ca: 80, mg: 35 },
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
// Canna CalMag Agent laut Etikett: 5,9 % N, 6,8 % CaO, 2,4 % MgO, 1 L wiegt 1,258 kg
// -> je ml: 74 mg N, 61 mg Ca, 18 mg Mg
export const CALMAG_CA_JE_ML = 61;
export const CALMAG_MG_JE_ML = 18;
export const CALMAG_N_JE_ML = 74;

// Calcium zu Magnesium höchstens 3 : 1, Magnesium höchstens 70 mg/l
export const CA_JE_MG = 3;
export const MG_HOECHSTENS = 70;

// Mögliche Calcium-Quellen, Gehalte in mg je ml (Calcinit: je ml Stammlösung 100 g/L)
//   BioBizz CalMag: 4,2 % CaO, 1,7 % MgO, ohne Stickstoff, 1 L ca. 1,18 kg
//   GHE / Terra Aquatica CalMag: 4 % CaO, 1 % MgO, Dichte angenommen 1,2 kg/L
export const CALCIUM_QUELLEN = {
  calcinit:       { name: 'Calcinit', lang: 'YaraLiva Calcinit (Stammlösung)', ca: 18.6, mg: 0, n: 15.5, ec: 0.12, stamm: true },
  calmag_canna:   { name: 'Canna CalMag', lang: 'Canna CalMag Agent', ca: CALMAG_CA_JE_ML, mg: CALMAG_MG_JE_ML, n: CALMAG_N_JE_ML, ec: 0.3 },
  calmag_biobizz: { name: 'BioBizz CalMag', lang: 'BioBizz CalMag', ca: 35, mg: 12, n: 0, ec: 0.1 },
  calmag_ghe:     { name: 'GHE CalMag', lang: 'GHE / Terra Aquatica Calcium Magnesium', ca: 34, mg: 7, n: 0, ec: 0.15 },
};
// Was man im Haus hat. Hakaphos Blau, Rot und MKP setzt die App immer voraus.
export const STANDARD_VORRAT = { calcinit: true, calmag_canna: true, calmag_biobizz: false, calmag_ghe: false, bittersalz: false };
export function vorrat(grundwerte) {
  return { ...STANDARD_VORRAT, ...((grundwerte && grundwerte.duenger) || {}) };
}
// Alte Grows speichern 'calmag' für Canna
export function quelleNormal(q) { return q === 'calmag' ? 'calmag_canna' : q; }
// Welche Calcium-Quelle ein Grow nutzt. 'auto' (Standard): die App wählt aus dem, was man hat.
//   Mit Bittersalz und Calcinit: Calcinit (Magnesium kommt dann gezielt über Bittersalz).
//   Sonst ein CalMag, das möglichst viel Magnesium je Calcium mitbringt, zuletzt Calcinit.
export function calciumQuelle(grow, grundwerte) {
  const v = vorrat(grundwerte);
  const gewaehlt = quelleNormal(grow && grow.calcium);
  if (gewaehlt && gewaehlt !== 'auto' && CALCIUM_QUELLEN[gewaehlt] && v[gewaehlt]) return gewaehlt;
  const da = Object.keys(CALCIUM_QUELLEN).filter((k) => v[k]);
  if (!da.length) return null;
  if (v.bittersalz && v.calcinit) return 'calcinit';
  const calmags = da.filter((k) => k !== 'calcinit').sort((a, b) => CALCIUM_QUELLEN[b].mg / CALCIUM_QUELLEN[b].ca - CALCIUM_QUELLEN[a].mg / CALCIUM_QUELLEN[a].ca);
  return calmags[0] || 'calcinit';
}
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
  // Verschnitt mit Osmose-, Regen- oder destilliertem Wasser: nur der Leitungswasser-Anteil bringt Mineralien mit
  const anteil = leitungsAnteil(wasser);
  if (anteil < 1) { w.ca *= anteil; w.mg *= anteil; w.ec *= anteil; w.kh *= anteil; }
  return { ...w, eigen, anteil };
}
export function leitungsAnteil(wasser) {
  const a = wasser && Number(wasser.anteil);
  return a > 0 && a < 100 ? a / 100 : 1;
}

// Härte des Leitungswassers einordnen und, falls nötig, einen Verschnitt vorschlagen
export function haerte(wasser) {
  if (!wasser || wasser.ca == null || wasser.ca === '') return null;
  const ca = Number(wasser.ca) || 0, mg = Number(wasser.mg) || 0;
  const gh = ca / 7.14 + mg / 4.34;
  const kh = wasser.kh != null && wasser.kh !== '' ? Number(wasser.kh) : null;
  let stufe, text;
  if (gh < 4) { stufe = 'sehr weich'; text = 'Geht gut, aber nur mit Calcium-Dünger (Calcinit oder CalMag) und Bittersalz. Der pH-Wert ist kaum abgepuffert: pH-Minus nur tropfenweise.'; }
  else if (gh <= 14) { stufe = gh < 8 ? 'weich' : 'mittel'; text = 'Ideal. Die App gleicht Calcium und Magnesium passend aus.'; }
  else if (gh <= 21) { stufe = 'hart'; text = 'Geht. Calcium-Dünger fällt fast weg, Bittersalz wird wichtig, und du brauchst mehr pH-Minus.'; }
  else { stufe = 'sehr hart'; text = 'Zu viel Calcium und Karbonat: mit Osmose-, Regen- oder destilliertem Wasser verschneiden.'; }
  // Verschnitt: Gesamthärte auf höchstens 14 °dH und Karbonathärte auf höchstens 10 °dH bringen
  const grenzen = [14 / gh];
  if (kh) grenzen.push(10 / kh);
  const anteil = Math.min(1, ...grenzen);
  const verschnitt = anteil < 0.95 ? Math.max(10, Math.floor(anteil * 20) * 5) : 100; // auf 5 % abgerundet
  return { gh: Math.round(gh * 10) / 10, kh, stufe, text, verschnitt };
}

// Berechnet ml Stammlösung je Liter (ungerundet) aus den Zielen.
export function berechneProLiter(ziel, wasser, quelle = 'calcinit', mitBitter = true) {
  const w = wasserWirksam(wasser);
  const J = JE_ML;
  const r = { blau: 0, rot: 0, mkp: 0, calcinit: 0, calcium: 0, bittersalz: 0, mgFehlt: 0 };
  const caFehlt = ziel.ca ? Math.max(0, ziel.ca - w.ca) : 0;
  r.calcinit = caFehlt / J.calcinit.ca;
  const Q = CALCIUM_QUELLEN[quelleNormal(quelle)];
  r.calcium = Q ? caFehlt / Q.ca : 0;
  // Stickstoff und Magnesium, die die Calcium-Quelle schon mitbringt
  const caN = Q ? r.calcium * Q.n : 0;
  const caMg = Q ? r.calcium * Q.mg : 0;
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
    r.blau = Math.max(0, (ziel.n - caN) / J.blau.n);
  } else {
    kaliumTeil();
    // Blüte: reicht der Stickstoff aus Rot und Calcinit nicht, etwas Blau dazu (und Rot entsprechend weniger)
    for (let i = 0; i < 6 && ziel.n; i++) {
      const fehlt = ziel.n - (caN + r.rot * J.rot.n + r.blau * J.blau.n);
      if (fehlt <= 0.5) break;
      r.blau += fehlt / J.blau.n;
      kaliumTeil();
    }
  }
  // Magnesium: was Wasser und Hakaphos nicht bringen, kommt aus Bittersalz
  if (ziel.mg) {
    const mg = w.mg + caMg + r.blau * J.blau.mg + r.rot * J.rot.mg;
    // Magnesium richtet sich auch nach dem Calcium: höchstens 3 Teile Ca auf 1 Teil Mg,
    // aber nie unter dem Mindestwert und nie über 70 mg/l (darüber in Versuchen weniger Ertrag)
    const caLoesung = Math.max(w.ca, ziel.ca || 0);
    const mgZiel = Math.min(MG_HOECHSTENS, Math.max(ziel.mg, caLoesung / CA_JE_MG));
    r.mgZiel = mgZiel;
    r.mgFehlt = Math.max(0, mgZiel - mg);
    if (mitBitter) r.bittersalz = r.mgFehlt / J.bittersalz.mg;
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
    w12: 'Vegetative Phase, Erde noch vorgedüngt (nur Wasser)', wachstum: 'Vegetative Phase', uebergang: 'Vorblüte / Stretch',
    bluete13: 'Blütephase W1–3', hauptbluete: 'Blütephase: Hauptblüte (ab W4)', runter: 'Blütephase: vorletzte Woche (runterfahren)', wasser: 'Blütephase: letzte Woche (nur Wasser)',
  },
  auto: {
    w1: 'Vegetative Phase, Erde noch vorgedüngt (nur Wasser)', wachstum: 'Vegetative Phase', bluete12: 'Blütephase W1–2',
    hauptbluete: 'Blütephase: Hauptblüte (ab W3)', runter: 'Blütephase: vorletzte Woche (runterfahren)', wasser: 'Blütephase: letzte Woche (nur Wasser)',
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
  // Reihenfolge erzwingen: Start ≤ Umtopfen ≤ 12/12 ≤ Blütenansätze. Ein bekanntes späteres Datum gewinnt.
  if (typ === 'photo') {
    if (s > b) s = b;
    if (u > s) u = s;
  } else if (u > b) u = b;
  const start0 = start;
  return { typ, start: Math.min(start0, u), u, s, b, L, uGeschaetzt, sGeschaetzt, bGeschaetzt, ernte: b + 7 * L };
}

// Beim Speichern eines Grows die Daten in eine sinnvolle Reihenfolge bringen.
// Das spätere bekannte Datum ist maßgeblich (wer mittendrin einsteigt, kennt meist nur die Blütenansätze).
// Liefert den angepassten Grow und Hinweise, was geändert wurde.
export function ordneDaten(grow) {
  const g = { ...grow };
  const hinweise = [];
  const de = (iso) => datumDe(iso);
  const photo = g.typ !== 'auto';
  if (g.bluete) {
    if (photo) {
      if (!g.umstellung) { g.umstellung = g.bluete; hinweise.push(`Umstellung auf 12/12 war leer: vorläufig auf den Tag der ersten Blütenansätze (${de(g.bluete)}) gesetzt.`); }
      else if (g.umstellung > g.bluete) { hinweise.push(`Umstellung auf 12/12 lag nach den ersten Blütenansätzen: auf ${de(g.bluete)} vorgezogen.`); g.umstellung = g.bluete; }
    }
    const grenze = photo ? g.umstellung : g.bluete;
    if (!g.umtopf) { g.umtopf = grenze; hinweise.push(`Umtopfen war leer: vorläufig auf ${de(grenze)} gesetzt.`); }
    else if (g.umtopf > grenze) { hinweise.push(`Umtopfen lag nach ${photo ? 'der Umstellung auf 12/12' : 'den ersten Blütenansätzen'}: auf ${de(grenze)} vorgezogen.`); g.umtopf = grenze; }
  } else if (photo && g.umstellung) {
    if (!g.umtopf) { g.umtopf = g.umstellung; hinweise.push(`Umtopfen war leer: vorläufig auf ${de(g.umstellung)} gesetzt.`); }
    else if (g.umtopf > g.umstellung) { hinweise.push(`Umtopfen lag nach der Umstellung auf 12/12: auf ${de(g.umstellung)} vorgezogen.`); g.umtopf = g.umstellung; }
  }
  if (g.start && g.umtopf && g.start > g.umtopf) { hinweise.push(`Start lag nach dem Umtopfen: auf ${de(g.umtopf)} vorgezogen.`); g.start = g.umtopf; }
  return { grow: g, hinweise };
}

function phasenRoh(e, erde = ERDEN.unbekannt) {
  const { typ, u, s, b, L } = e;
  const W = erde.wochen;
  const wasserName = W === 1 ? 'Vegetative Phase W1: nur Wasser' : `Vegetative Phase W1–${W}: nur Wasser`;
  const wasserHinweis = `${erde.name === ERDEN.unbekannt.name ? 'Die Erde' : erde.name} ist vorgedüngt. Nur Wasser mit pH 6,2–6,5.`;
  if (typ === 'photo') {
    return [
      { key: 'w12', name: wasserName, von: u, bis: Math.min(u + 7 * W - 1, s - 1), ec: '–', hinweis: wasserHinweis },
      { key: 'wachstum', name: `Vegetative Phase ab W${W + 1}`, von: u + 7 * W, bis: s - 1, ec: '1,2–1,4', hinweis: 'Bei jeder Gabe düngen.' },
      { key: 'uebergang', name: 'Vorblüte / Stretch (12/12 bis erste Blütenansätze)', von: s, bis: b - 1, ec: '1,3–1,5', hinweis: 'Von Blau auf Rot umstellen.' },
      { key: 'bluete13', name: 'Blütephase W1–3', von: b, bis: b + 20, ec: '1,3–1,6', hinweis: 'Die Blüten werden angelegt.' },
      { key: 'hauptbluete', name: `Blütephase W4–W${L - 2} (Hauptblüte)`, von: b + 21, bis: b + 7 * (L - 2) - 1, ec: '1,3–1,6', hinweis: 'MKP dazu.' },
      { key: 'runter', name: `Blütephase W${L - 1}: runterfahren`, von: b + 7 * (L - 2), bis: b + 7 * (L - 1) - 1, ec: '0,9–1,1', hinweis: 'Dosis etwa halbieren.' },
      { key: 'wasser', name: `Blütephase W${L}: nur Wasser`, von: b + 7 * (L - 1), bis: b + 7 * L - 1, ec: '–', hinweis: 'Nur Wasser mit pH 6,2–6,5.' },
    ];
  }
  return [
    { key: 'w1', name: wasserName, von: u, bis: Math.min(u + 7 * W - 1, b - 1), ec: '–', hinweis: wasserHinweis },
    { key: 'wachstum', name: `Vegetative Phase ab W${W + 1}`, von: u + 7 * W, bis: b - 1, ec: '1,0–1,2', hinweis: 'Bei jeder Gabe düngen.' },
    { key: 'bluete12', name: 'Blütephase W1–2', von: b, bis: b + 13, ec: '1,2–1,5', hinweis: 'Von Blau auf Rot umstellen.' },
    { key: 'hauptbluete', name: `Blütephase W3–W${L - 2} (Hauptblüte)`, von: b + 14, bis: b + 7 * (L - 2) - 1, ec: '1,4–1,6', hinweis: 'MKP dazu.' },
    { key: 'runter', name: `Blütephase W${L - 1}: runterfahren`, von: b + 7 * (L - 2), bis: b + 7 * (L - 1) - 1, ec: '0,9–1,1', hinweis: 'Dosis etwa halbieren.' },
    { key: 'wasser', name: `Blütephase W${L}: nur Wasser`, von: b + 7 * (L - 1), bis: b + 7 * L - 1, ec: '–', hinweis: 'Nur Wasser mit pH 6,2–6,5.' },
  ];
}

// Mengen pro Kanne (ganze ml) mit Startmenge in Prozent, dazu was in der Lösung landet.
export function mengen(ziel, kanne, quelle, wasser, prozent = 100, mitBitter = true) {
  const w = wasserWirksam(wasser);
  const k = Number(kanne) || 5;
  const f = (Number(prozent) || 100) / 100;
  const q = quelleNormal(quelle);
  const Q = CALCIUM_QUELLEN[q];
  const roh = berechneProLiter(ziel, wasser, q, mitBitter);
  const kan = (x) => Math.round(x * k * f);
  const proKanne = { blau: kan(roh.blau), rot: kan(roh.rot), mkp: kan(roh.mkp), calcium: Q ? kan(roh.calcium) : 0, bittersalz: kan(roh.bittersalz) };
  // tatsächlich zugegeben je Liter (nach Rundung)
  const ist = (x) => x / k;
  const J = JE_ML;
  const b = ist(proKanne.blau), r = ist(proKanne.rot), m = ist(proKanne.mkp), bs = ist(proKanne.bittersalz), c = ist(proKanne.calcium);
  const loesung = {
    n: Math.round(b * J.blau.n + r * J.rot.n + (Q ? c * Q.n : 0)),
    p: Math.round(b * J.blau.p + r * J.rot.p + m * J.mkp.p),
    k: Math.round(b * J.blau.k + r * J.rot.k + m * J.mkp.k),
    ca: Math.round(w.ca + (Q ? c * Q.ca : 0)),
    mg: Math.round(w.mg + b * J.blau.mg + r * J.rot.mg + bs * J.bittersalz.mg + (Q ? c * Q.mg : 0)),
    ecErwartet: Math.round((w.ec + b * EC_JE_ML.blau + r * EC_JE_ML.rot + m * EC_JE_ML.mkp
      + (Q ? c * Q.ec : 0) + bs * EC_JE_ML.bittersalz) * 10) / 10,
    istGabe: b + r + m + c + bs > 0,
    // Magnesium unter dem Ziel und kein Bittersalz im Haus
    mgKnapp: !mitBitter && roh.mgFehlt > 3,
  };
  const rund1 = (x) => Math.round(x * 10) / 10;
  return {
    proLiter: { blau: rund1(b), rot: rund1(r), mkp: rund1(m), calcium: rund1(c), bittersalz: rund1(bs) },
    proKanne,
    calcium: q,
    loesung,
    prozent: Math.round(f * 100),
  };
}

// Tipp, was man sich für den nächsten Grow besorgen könnte
export function duengerTipp(grundwerte, wasser) {
  const v = vorrat(grundwerte);
  const w = wasserWirksam(wasser);
  const calmag = ['calmag_canna', 'calmag_biobizz', 'calmag_ghe'].some((k) => v[k]);
  if (w.ca >= 80 && !v.bittersalz) return 'Dein Wasser bringt schon viel Calcium mit, aber wenig Magnesium. Am meisten bringt dir Bittersalz (Magnesiumsulfat, günstig in Drogerie oder Gartenmarkt). Calcium-Dünger brauchst du kaum.';
  if (!v.bittersalz && !calmag) return 'Für den nächsten Grow: Bittersalz (Magnesiumsulfat) besorgen. Es ist günstig und die App ergänzt damit Magnesium genau dann, wenn dein Wasser zu wenig hat.';
  if (!v.calcinit && calmag && !v.bittersalz) return 'Für den nächsten Grow: Calcinit und Bittersalz sind zusammen günstiger als CalMag und lassen sich genauer dosieren, weil Calcium und Magnesium getrennt kommen.';
  if (v.calcinit && calmag && !v.bittersalz) return 'Wenn dein CalMag leer ist: statt neuem CalMag lieber Bittersalz kaufen. Mit Calcinit und Bittersalz dosiert die App Calcium und Magnesium getrennt und am genauesten.';
  if (v.calcinit && !v.bittersalz && !calmag) return 'Für den nächsten Grow: Bittersalz dazukaufen. Calcinit bringt kein Magnesium mit, und dein Wasser allein reicht meist nicht.';
  if (!v.calcinit && !calmag && w.ca < 60) return 'Für den nächsten Grow: Calcinit besorgen. Dein Wasser hat zu wenig Calcium für die Blüte.';
  return '';
}

// Erden: wie lange die Vordüngung reicht (Wochen nur Wasser nach dem Umtopfen) und ob sie
// eigentlich für Düngung ohne Flüssigdünger gedacht ist (organisch stark vorgedüngt).
export const ERDEN = {
  plagron_lightmix:  { name: 'Plagron Lightmix', wochen: 1 },
  biobizz_lightmix:  { name: 'BioBizz Light-Mix', wochen: 2 },
  canna_terra_pro:   { name: 'CANNA Terra Professional', wochen: 1 },
  canna_terra_plus:  { name: 'CANNA Terra Professional Plus', wochen: 1 },
  plagron_growmix:   { name: 'Plagron Growmix', wochen: 3 },
  floragard_growmix: { name: 'Floragard Professional Growmix', wochen: 4 },
  biobizz_allmix:    { name: 'BioBizz All-Mix', wochen: 4, organisch: true },
  plagron_royalmix:  { name: 'Plagron Royalmix', wochen: 6, organisch: true },
  sonnenerde_hanf:   { name: 'Sonnenerde Bio Hanferde', wochen: 6, organisch: true },
  florganics_dope:   { name: 'Florganics Dope Soil', wochen: 6, organisch: true },
  unbekannt:         { name: 'Andere / weiß nicht', wochen: 2 },
};
export function erdeVon(grow) { return ERDEN[grow && grow.erde] || ERDEN.unbekannt; }
// Hinweis zur Erde für Heute und Plan
export function erdeHinweis(grow) {
  const e = erdeVon(grow);
  if (e.organisch) return `${e.name} ist stark organisch vorgedüngt und eigentlich für Düngung ohne Mineralsalze gedacht. Für den Mineraldünger-Plan besser eine leicht vorgedüngte Erde nehmen. Bleibt es dabei: erst ab Woche ${e.wochen + 1} nach dem Umtopfen düngen, mit 50 % anfangen und den EC messen.`;
  return '';
}

// Vollständiger Plan eines Grows.
export function plan(grow, grundwerte, wasser, heuteTag = null) {
  const e = eckdaten(grow, heuteTag);
  if (!e) return null;
  const gw = (grundwerte && grundwerte.ziele && grundwerte.ziele[e.typ]) || {};
  const phasen = phasenRoh(e, erdeVon(grow)).map((p) => {
    const erlaubt = zielFelder(e.typ, p.key);
    const werte = { ...STANDARD_ZIELE[e.typ][p.key] };
    for (const f of erlaubt) if (gw[p.key] && gw[p.key][f] !== undefined && gw[p.key][f] !== null) werte[f] = Number(gw[p.key][f]);
    return {
      ...p,
      entfaellt: p.bis < p.von,
      vonIso: isoAus(p.von),
      bisIso: isoAus(p.bis),
      ziel: werte,
      ...mengen(werte, grow.kanne, calciumQuelle(grow, grundwerte), wasser, grow.startProzent ?? 100, vorrat(grundwerte).bittersalz),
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
  if (e.typ === 'photo' && t < e.s) woche = `Vegetative Phase Woche ${Math.floor((t - e.u) / 7) + 1}`;
  else if (e.typ === 'photo' && t < e.b) woche = `Vorblüte / Stretch Woche ${Math.floor((t - e.s) / 7) + 1}, Tag ${t - e.s + 1} nach 12/12`;
  else if (e.typ === 'auto' && t < e.b) woche = `Vegetative Phase Woche ${Math.floor((t - e.u) / 7) + 1}`;
  else woche = `Blütephase Woche ${Math.floor((t - e.b) / 7) + 1} von ${e.L} · Blütetag ${t - e.b + 1}`;
  return {
    zustand: 'laeuft',
    plan: p,
    phase,
    woche,
    tagSeitUmtopf: t - e.u + 1,
    tageBisErnte: e.ernte - t,
  };
}

// pH-Hilfe: aus eigenen Messungen (pH nach dem Mischen, Tropfen pH-Minus, pH danach) einen Vorschlag ableiten.
// gruppe: 'veg' oder 'bluete' (andere Dünger, anderer Ausgangs-pH). Ziel-pH 6,3.
export function phVorschlag(liste, gruppe, liter, ziel = 6.3) {
  const daten = (liste || []).filter((m) => m.gruppe === gruppe && m.phVor > 0 && m.liter > 0).slice(-6);
  if (daten.length < 2) return null;
  const median = (a) => { const b = [...a].sort((x, y) => x - y); const m = Math.floor(b.length / 2); return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
  const phVor = median(daten.map((m) => m.phVor));
  const raten = daten.filter((m) => m.tropfen > 0 && m.phNach > 0 && m.phNach < m.phVor).map((m) => m.tropfen / (m.liter * (m.phVor - m.phNach)));
  if (phVor <= 6.5) return { anzahl: daten.length, phVor, tropfen: 0 };
  if (!raten.length) return { anzahl: daten.length, phVor, tropfen: null };
  const tropfen = Math.max(1, Math.round(median(raten) * liter * (phVor - ziel)));
  return { anzahl: daten.length, phVor, tropfen };
}

// Anzeigename einer Wochenzeile. Intern bleiben die alten Namen ("Wachstum W3", "Anzucht"),
// weil gespeicherte Messwerte, Lichtpläne und Protokolleinträge daran hängen.
export function anzeige(name) {
  if (!name) return '';
  if (name === 'Anzucht') return 'Sämling / Steckling';
  return String(name)
    .replace(/^Wachstum Stretch W(\d+)/, 'Vorblüte / Stretch W$1')
    .replace(/^Wachstum W(\d+)/, 'Vegetativ W$1')
    .replace(/^Blüte W(\d+)/, 'Blüte W$1');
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
