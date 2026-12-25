'use strict';
// Teil 2 von 3 der App (aufgeteilt, damit jede Datei klein bleibt). Geladen von js/app.js.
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
  // Einträge nach Phase trennen (neueste zuerst)
  let letztePhase = null;
  const liste = sortiert.map((e) => {
    const ph = protokollPhase(grow, e.datum);
    const kopf = ph.name !== letztePhase ? `<div class="phasen-kopf ph-${ph.klasse}">${ph.name}</div>` : '';
    letztePhase = ph.name;
    return kopf + eintragHtml(e);
  }).join('');
  return formular + `<div class="karte"><h1>Protokoll</h1>
    <p class="klein">Hier steht alles, was du gemacht hast: Gießen aus dem Plan oder unter Heute, gemeldete Schritte und geänderte Düngermengen. Bei Gaben kannst du mit „Ändern“ Liter, EC, pH und eine Notiz ergänzen.</p>
    ${liste || '<p class="klein">Noch nichts gegossen.</p>'}</div>` + verlaufKarte(grow) + erntenKarte();
}

// Zu welcher Phase ein Datum gehört (für die Trennung im Protokoll)
function protokollPhase(grow, iso) {
  const p = P.plan(grow, z.grundwerte, z.wasser, P.tagAus(heute()));
  const d = P.tagAus(iso);
  if (!p || d === null) return { name: 'Ohne Phase', klasse: 'ohne' };
  const e = p.eckdaten;
  if (d < e.u) return { name: 'Sämling / Steckling', klasse: 'anzucht' };
  if (d < (e.typ === 'photo' ? e.s : e.b)) return { name: 'Wachstum', klasse: 'wachstum' };
  if (d < e.b) return { name: 'Vorblüte / Stretch', klasse: 'stretch' };
  if (d <= e.ernte) return { name: 'Blüte', klasse: 'bluete' };
  return { name: 'Ernte & Curing', klasse: 'ernte' };
}

function eintragHtml(e) {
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
      <div><span class="datum">${P.datumDe(e.datum)}</span> <span class="klein">${esc(wocheKurz(aktuellerGrow(), P.tagAus(e.datum)) || P.anzeige(e.phase || ''))}${e.prozent && e.prozent !== 100 ? ` · ${e.prozent} %` : ''}</span></div>
      <div><button class="link-knopf klein" data-aktion="bearbeiten" data-id="${esc(e.id)}">Ändern</button></div>
      <div class="details">${esc(eintragKurz(e))}${mess.length ? '<br>' + esc(mess.join(' · ')) : ''}${e.notiz ? '<br>' + esc(e.notiz) : ''}</div>
    </div>`;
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

// Sicherung: alles in eine Datei schreiben und wieder einlesen
function sicherungKarte() {
  const lokal = z.store.modus === 'lokal';
  const letzte = lese('letzteSicherung');
  const m = z.sicherungMeldung;
  return `<div class="karte"><h2 style="margin-top:0">Sicherung</h2>
    <p class="klein">${lokal
      ? 'Ohne Konto liegen deine Daten nur auf diesem Gerät. Lade ab und zu eine Sicherung herunter und heb sie gut auf, zum Beispiel in deiner Cloud oder per Mail an dich selbst.'
      : 'Lädt alle deine Grows, Einträge und Einstellungen als Datei herunter. Eine Sicherung, auch aus der Nutzung ohne Konto, kannst du hier wieder einlesen.'}</p>
    ${lokal ? `<p class="klein">Letzte Sicherung: <b>${letzte ? P.datumDe(letzte) : 'noch keine'}</b></p>` : ''}
    <div class="knopfreihe">
      <button type="button" data-aktion="sicherung-export">Sicherung herunterladen</button>
      <button type="button" class="zweit" data-aktion="sicherung-import">Sicherung einlesen</button>
    </div>
    <input type="file" id="importdatei" accept=".json,application/json" hidden>
    <p class="klein">Beim Einlesen werden Grows mit gleicher Kennung überschrieben, andere bleiben erhalten. Dünger-, Wasser- und Lampen-Einstellungen werden durch die aus der Datei ersetzt.</p>
    ${m ? `<p class="${m.gut ? 'hinweis' : 'fehler'}">${esc(m.text)}</p>` : ''}
  </div>`;
}

// Nach dem Anmelden: liegen auf dem Gerät noch Daten aus der Nutzung ohne Konto?
function lokalUebernehmenKarte() {
  if (z.store.modus !== 'firebase' || lese('lokalUebernommen') === '1') return '';
  const s = lokaleSicherung();
  if (!s) return '';
  return `<div class="karte hinweis-karte"><h2 style="margin-top:0">Daten von diesem Gerät übernehmen?</h2>
    <p class="klein">Auf diesem Gerät liegen noch ${s.grows.length} Grow${s.grows.length === 1 ? '' : 's'} aus der Nutzung ohne Konto. Du kannst sie in dein Konto übernehmen, dann sind sie auch auf deinen anderen Geräten da.</p>
    <div class="knopfreihe"><button type="button" data-aktion="lokal-uebernehmen">In mein Konto übernehmen</button>
    <button type="button" class="zweit" data-aktion="lokal-ignorieren">Nicht übernehmen</button></div></div>`;
}

// Bedienung: Vibration bei Knöpfen
function bedienKarte() {
  return `<div class="karte"><h2 style="margin-top:0">Bedienung</h2>
    <label class="haken-zeile"><input type="checkbox" data-aktion="haptik-schalter" ${lese('haptik') === '0' ? '' : 'checked'}> Vibration bei Knöpfen (Gießen, Speichern, Ändern, Löschen)</label>
    <p class="klein">Klappt auf Android-Handys. Auf dem iPhone nur ab iOS 17.5 und nicht bei jedem Knopf, weil Safari keine richtige Vibration erlaubt.</p></div>`;
}

function tabKonto() {
  if (z.store.modus === 'lokal') {
    return `<div class="karte"><h2 style="margin-top:0">Ohne Konto</h2>
      <p>Du nutzt den Düngeplaner ohne Anmeldung. Deine Daten liegen nur auf diesem Gerät und werden nicht abgeglichen.</p>
      <p class="klein stand">App-Stand: ${STAND}</p></div>
      ${sicherungKarte()}${bedienKarte()}
      <div class="karte"><h2 style="margin-top:0">Doch ein Konto nutzen</h2>
      <p class="klein">Mit Konto sind deine Daten auf Handy und PC gleich und gehen nicht verloren, wenn ein Gerät kaputtgeht. Nach der Anmeldung kannst du die Daten von diesem Gerät mit einem Klick übernehmen.</p>
      <div class="knopfreihe"><button type="button" class="zweit" data-aktion="konto-wechsel">Anmelden oder Konto erstellen</button></div></div>`;
  }
  return `${lokalUebernehmenKarte()}<div class="karte"><h2 style="margin-top:0">Angemeldet als</h2>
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
    </form>
    ${sicherungKarte()}${bedienKarte()}`;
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
