// Düngeplan-Logik: Phasen, Termine und Mengen.
// Reine Funktionen ohne Browser- oder Firebase-Abhängigkeit, damit sie testbar bleiben.
// Alle Mengen in ml Stammlösung (100 g Salz auf 1 L, also 1 ml = 0,1 g).

export const STOFFE = ['blau', 'rot', 'mkp'];

// Grundwerte je Phase: Hakaphos und MKP in ml pro Liter Gießwasser,
// caZiel = Calcium in mg/l, das in der fertigen Lösung stehen soll (Wasser + Calcinit).
export const STANDARD_GRUNDWERTE = {
  photo: {
    w12:         { blau: 0, rot: 0, mkp: 0, caZiel: 0 },
    wachstum:    { blau: 5, rot: 0, mkp: 0, caZiel: 80 },
    uebergang:   { blau: 0, rot: 6, mkp: 0, caZiel: 100 },
    bluete13:    { blau: 0, rot: 7, mkp: 0, caZiel: 100 },
    hauptbluete: { blau: 0, rot: 8, mkp: 2, caZiel: 80 },
    runter:      { blau: 0, rot: 4, mkp: 0, caZiel: 60 },
    wasser:      { blau: 0, rot: 0, mkp: 0, caZiel: 0 },
  },
  auto: {
    w1:          { blau: 0, rot: 0, mkp: 0, caZiel: 0 },
    wachstum:    { blau: 4, rot: 0, mkp: 0, caZiel: 80 },
    bluete12:    { blau: 0, rot: 5, mkp: 0, caZiel: 90 },
    hauptbluete: { blau: 0, rot: 6, mkp: 1, caZiel: 80 },
    runter:      { blau: 0, rot: 3, mkp: 0, caZiel: 60 },
    wasser:      { blau: 0, rot: 0, mkp: 0, caZiel: 0 },
  },
};

// Nährstoffe je ml Stammlösung (100 g/L, also 0,1 g Salz):
// Calcinit 26 % CaO = 18,6 % Ca; Hakaphos Blau 2 % MgO, Rot 4 % MgO (MgO x 0,603 = Mg).
export const CA_JE_ML_CALCINIT = 18.6;
export const MG_JE_ML = { blau: 1.2, rot: 2.4 };
// grobe EC-Erhöhung je ml/L Stammlösung (mS/cm), nur als Anhaltspunkt
export const EC_JE_ML = { blau: 0.10, rot: 0.10, mkp: 0.07, calcinit: 0.12 };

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

// Calcinit-Menge (ml/L, ganze ml) aus Calcium-Ziel und Calcium im Wasser.
export function calcinitAusZiel(caZiel, caWasser) {
  if (!caZiel) return 0;
  return Math.max(0, Math.round((caZiel - caWasser) / CA_JE_ML_CALCINIT));
}

export const BLUETEDAUER = {
  photo: { optionen: [8, 9, 10, 11], standard: 9 },
  auto:  { optionen: [6, 7, 8, 9, 10], standard: 7 },
};

// Feste Bezeichnungen der Phasen (für die Grundwerte-Tabelle).
export const PHASEN_NAMEN = {
  photo: {
    w12: 'Wachstum W1–2', wachstum: 'Wachstum ab W3', uebergang: 'Übergang 12/12 bis Blütenansätze',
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

// Wirksame Eckdaten eines Grows, fehlende Daten werden geschätzt.
export function eckdaten(grow) {
  const u = tagAus(grow.umtopf);
  if (u === null) return null;
  const typ = grow.typ === 'auto' ? 'auto' : 'photo';
  const L = Number(grow.bluetedauer) || BLUETEDAUER[typ].standard;
  let s = null, sGeschaetzt = false;
  if (typ === 'photo') {
    s = tagAus(grow.umstellung);
    if (s === null) { s = u + 28; sGeschaetzt = true; }
  }
  let b = tagAus(grow.bluete);
  let bGeschaetzt = false;
  if (b === null) {
    b = typ === 'photo' ? s + 10 : u + 14;
    bGeschaetzt = true;
  }
  return { typ, u, s, b, L, sGeschaetzt, bGeschaetzt, ernte: b + 7 * L };
}

function phasenRoh(e) {
  const { typ, u, s, b, L } = e;
  if (typ === 'photo') {
    return [
      { key: 'w12', name: 'Wachstum W1–2: nur Wasser', von: u, bis: u + 13, ec: '–', hinweis: 'Lightmix ist vorgedüngt. Nur Wasser mit pH 6,2–6,5.' },
      { key: 'wachstum', name: 'Wachstum ab W3', von: u + 14, bis: s - 1, ec: '1,2–1,4', hinweis: 'Bei jeder Gabe düngen.' },
      { key: 'uebergang', name: 'Übergang 12/12 bis Blütenansätze', von: s, bis: b - 1, ec: '1,4–1,6', hinweis: 'Von Blau auf Rot umstellen.' },
      { key: 'bluete13', name: 'Blüte W1–3 (Streckphase)', von: b, bis: b + 20, ec: '1,5–1,8', hinweis: 'Höchster Calcium-Bedarf.' },
      { key: 'hauptbluete', name: `Blüte W4–W${L - 2} (Hauptblüte)`, von: b + 21, bis: b + 7 * (L - 2) - 1, ec: '1,6–1,8', hinweis: 'MKP dazu.' },
      { key: 'runter', name: `Blüte W${L - 1}: runterfahren`, von: b + 7 * (L - 2), bis: b + 7 * (L - 1) - 1, ec: '1,0–1,2', hinweis: 'Dosis etwa halbieren.' },
      { key: 'wasser', name: `Blüte W${L}: nur Wasser`, von: b + 7 * (L - 1), bis: b + 7 * L - 1, ec: '–', hinweis: 'Nur Wasser mit pH 6,2–6,5.' },
    ];
  }
  return [
    { key: 'w1', name: 'Wachstum W1: nur Wasser', von: u, bis: u + 6, ec: '–', hinweis: 'Lightmix ist vorgedüngt. Nur Wasser mit pH 6,2–6,5.' },
    { key: 'wachstum', name: 'Wachstum ab W2', von: u + 7, bis: b - 1, ec: '1,0–1,2', hinweis: 'Bei jeder Gabe düngen.' },
    { key: 'bluete12', name: 'Blüte W1–2 (Streckphase)', von: b, bis: b + 13, ec: '1,2–1,5', hinweis: 'Von Blau auf Rot umstellen.' },
    { key: 'hauptbluete', name: `Blüte W3–W${L - 2} (Hauptblüte)`, von: b + 14, bis: b + 7 * (L - 2) - 1, ec: '1,4–1,6', hinweis: 'MKP dazu.' },
    { key: 'runter', name: `Blüte W${L - 1}: runterfahren`, von: b + 7 * (L - 2), bis: b + 7 * (L - 1) - 1, ec: '0,9–1,1', hinweis: 'Dosis etwa halbieren.' },
    { key: 'wasser', name: `Blüte W${L}: nur Wasser`, von: b + 7 * (L - 1), bis: b + 7 * L - 1, ec: '–', hinweis: 'Nur Wasser mit pH 6,2–6,5.' },
  ];
}

// Mengen pro Liter und pro Kanne. CalMag: 1 ml entspricht etwa 3 ml Calcinit-Stammlösung.
export function mengen(werte, kanne, calcium, wasser) {
  const w = wasserWirksam(wasser);
  const k = Number(kanne) || 5;
  const r = (x) => Math.round(x * k * 10) / 10;
  const proLiter = {
    blau: werte.blau || 0,
    rot: werte.rot || 0,
    mkp: werte.mkp || 0,
    calcinit: calcinitAusZiel(werte.caZiel, w.ca),
  };
  const calcinitKanne = r(proLiter.calcinit);
  const istGabe = proLiter.blau + proLiter.rot + proLiter.mkp + proLiter.calcinit > 0;
  const ca = w.ca + proLiter.calcinit * CA_JE_ML_CALCINIT;
  const mg = w.mg + proLiter.blau * MG_JE_ML.blau + proLiter.rot * MG_JE_ML.rot;
  const ec = w.ec + proLiter.blau * EC_JE_ML.blau + proLiter.rot * EC_JE_ML.rot
    + proLiter.mkp * EC_JE_ML.mkp + proLiter.calcinit * EC_JE_ML.calcinit;
  return {
    proLiter: { ...proLiter, calmag: Math.round(proLiter.calcinit / 3 * 10) / 10 },
    proKanne: {
      blau: r(proLiter.blau),
      rot: r(proLiter.rot),
      mkp: r(proLiter.mkp),
      calcium: calcium === 'calmag' ? Math.round(calcinitKanne / 3) : calcinitKanne,
    },
    calcium: calcium === 'calmag' ? 'calmag' : 'calcinit',
    loesung: {
      ca: Math.round(ca),
      mg: Math.round(mg),
      ecErwartet: Math.round(ec * 10) / 10,
      istGabe,
    },
  };
}

// Vollständiger Plan eines Grows.
export function plan(grow, grundwerte, wasser) {
  const e = eckdaten(grow);
  if (!e) return null;
  const gw = (grundwerte && grundwerte[e.typ]) || STANDARD_GRUNDWERTE[e.typ];
  const phasen = phasenRoh(e).map((p) => {
    const werte = { ...STANDARD_GRUNDWERTE[e.typ][p.key], ...(gw[p.key] || {}) };
    return {
      ...p,
      entfaellt: p.bis < p.von,
      vonIso: isoAus(p.von),
      bisIso: isoAus(p.bis),
      ...mengen(werte, grow.kanne, grow.calcium, wasser),
    };
  });
  return { eckdaten: e, phasen };
}

// Status an einem Tag: aktuelle Phase, Woche, Mengen.
export function status(grow, grundwerte, iso, wasser) {
  const p = plan(grow, grundwerte, wasser);
  if (!p) return { zustand: 'keinDatum' };
  const t = tagAus(iso);
  const e = p.eckdaten;
  if (t < e.u) return { zustand: 'vorUmtopfen', plan: p, tageBis: e.u - t };
  const aktiv = p.phasen.filter((x) => !x.entfaellt);
  const phase = aktiv.find((x) => t >= x.von && t <= x.bis);
  if (!phase) return { zustand: 'ernte', plan: p };
  let woche;
  if (e.typ === 'photo' && t < e.s) woche = `Wachstum Woche ${Math.floor((t - e.u) / 7) + 1}`;
  else if (e.typ === 'photo' && t < e.b) woche = `Übergang Tag ${t - e.s + 1}`;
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

// Hinweis zum pH-Senken aus der Karbonathärte des Wassers.
export function phHinweis(kh) {
  const k = Number(kh);
  if (!k && k !== 0) return 'pH der fertigen Lösung auf 6,2–6,5 einstellen.';
  if (k < 3) return 'Weiches Wasser: nur wenig pH-Minus nötig, Ziel 6,2–6,5. Vorsicht, der pH fällt schnell.';
  if (k <= 8) return 'Mittlere Karbonathärte: pH-Minus nach Messung zugeben, Ziel 6,2–6,5.';
  return 'Hohe Karbonathärte: deutlich mehr pH-Minus nötig, Ziel 6,2–6,5. Nach der Zugabe kurz warten und nachmessen.';
}
