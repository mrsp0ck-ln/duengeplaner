'use strict';
// Teil 3 von 3 der App (aufgeteilt, damit jede Datei klein bleibt). Geladen von js/app.js.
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

// ---------- Kurzes Vibrieren bei Knöpfen (abschaltbar unter Einstellungen → Konto) ----------
let iosSchalter = null;
function haptik(art = 'tipp') {
  if (lese('haptik') === '0') return;
  try {
    if (typeof navigator.vibrate === 'function') { navigator.vibrate(art === 'weg' ? [15, 70, 15] : 20); return; }
    // iPhone: Safari kann nicht vibrieren, ein versteckter Schalter löst aber die Taptic Engine aus (ab iOS 17.5, nur beim Antippen)
    if (!/iPhone|iPad|iPod/.test(navigator.userAgent) && !(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return;
    if (!iosSchalter) {
      iosSchalter = document.createElement('label');
      iosSchalter.setAttribute('aria-hidden', 'true');
      iosSchalter.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
      const box = document.createElement('input');
      box.type = 'checkbox'; box.setAttribute('switch', ''); box.tabIndex = -1;
      iosSchalter.appendChild(box);
      document.body.appendChild(iosSchalter);
    }
    iosSchalter.click();
    if (art === 'weg') setTimeout(() => iosSchalter && iosSchalter.click(), 90);
  } catch { /* Vibration ist nur ein Extra */ }
}
const HAPTIK_TIPP = new Set(['heute-giessen', 'giessen', 'messen', 'notiz', 'bearbeiten', 'melden', 'leer', 'datum-aendern', 'sicherung-export']);
const HAPTIK_WEG = new Set(['gabe-weg', 'eintrag-loeschen', 'grow-loeschen', 'melden-weg', 'lampe-weg', 'fb-weg', 'entfernen']);

appEl.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const form = ev.target;
  const fd = new FormData(form);
  haptik();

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
  if (t.dataset && t.dataset.aktion === 'haptik-schalter') { merke('haptik', t.checked ? '1' : '0'); if (t.checked) haptik(); return; }
  if (t.id === 'importdatei') { sicherungEinlesen(t.files && t.files[0]); t.value = ''; return; }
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
    if (loginKnopf.dataset.login === 'lokal-start') { merke('nurLokal', '1'); location.reload(); return; }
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
  if (HAPTIK_TIPP.has(a)) haptik();
  else if (HAPTIK_WEG.has(a)) haptik('weg');
  const form = k.closest('form');

  if (a === 'bestaetigung') {
    try { await z.store.bestaetigungSenden(); z.bestaetigungGesendet = true; } catch (e) { console.warn(e); }
    render(true); return;
  }
  if (a === 'abmelden') { abmeldenSicher(); return; }
  if (a === 'sicherung-export') { sicherungHerunterladen(); return; }
  if (a === 'sicherung-import') { const f = appEl.querySelector('#importdatei'); if (f) f.click(); return; }
  if (a === 'konto-wechsel') {
    if (!confirm('Zur Anmeldung wechseln? Deine Daten bleiben auf diesem Gerät und können nach der Anmeldung ins Konto übernommen werden.')) return;
    merke('nurLokal', '0'); location.reload(); return;
  }
  if (a === 'lokal-uebernehmen') {
    const s = lokaleSicherung();
    if (s) { const n = sicherungEinspielen(s); merke('lokalUebernommen', '1'); z.sicherungMeldung = { gut: true, text: `Übernommen: ${n.grows} Grow${n.grows === 1 ? '' : 's'} mit ${n.eintraege} Einträgen.` }; }
    render(true); return;
  }
  if (a === 'lokal-ignorieren') { merke('lokalUebernommen', '1'); render(true); return; }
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
  if (a === 'misch-klappen') { z.mischZu = !z.mischZu; merke('mischZu', z.mischZu ? '1' : '0'); render(true); return; }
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

// ---------- Sicherung herunterladen und einlesen ----------
function datei(name, inhalt) {
  const blob = new Blob([inhalt], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = name;
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function sicherungHerunterladen() {
  try {
    const daten = await z.store.exportiere();
    datei(`duengeplaner-sicherung-${heute()}.json`, JSON.stringify({ app: 'duengeplaner', format: 1, exportiert: new Date().toISOString(), stand: STAND, daten }, null, 2));
    merke('letzteSicherung', heute());
    z.sicherungMeldung = { gut: true, text: `Sicherung mit ${daten.grows.length} Grow${daten.grows.length === 1 ? '' : 's'} heruntergeladen.` };
  } catch (e) {
    console.error(e);
    z.sicherungMeldung = { gut: false, text: 'Die Sicherung hat nicht geklappt. Bitte mit Internetverbindung noch einmal versuchen.' };
  }
  render(true);
}
// Schreibt eine Sicherung über die normalen Speicherfunktionen in den aktuellen Speicher (Gerät oder Konto)
function sicherungEinspielen(d) {
  let eintraege = 0;
  for (const g of d.grows || []) {
    if (!g || !g.id) continue;
    const { eintraege: liste, ...grow } = g;
    z.store.saveGrow(grow);
    for (const e of liste || []) { if (e && e.id) { z.store.saveEintrag(g.id, e); eintraege++; } }
  }
  if (d.grundwerte) z.store.saveGrundwerte(d.grundwerte);
  if (d.wasser) z.store.saveWasser(d.wasser);
  if (d.messwerte) z.store.saveMesswerte(d.messwerte);
  if (d.licht) z.store.saveLicht(d.licht);
  return { grows: (d.grows || []).filter((g) => g && g.id).length, eintraege };
}
function sicherungEinlesen(file) {
  if (!file) return;
  const leser = new FileReader();
  leser.onload = () => {
    let roh;
    try { roh = JSON.parse(leser.result); } catch { z.sicherungMeldung = { gut: false, text: 'Die Datei ist keine gültige Sicherung.' }; render(true); return; }
    let d = null;
    if (roh && roh.app === 'duengeplaner' && roh.daten && Array.isArray(roh.daten.grows)) d = roh.daten;
    // ältere Sicherung eines einzelnen Grows (Knopf unter "Daten ändern")
    else if (roh && roh.grow && roh.grow.id) d = { grows: [{ ...roh.grow, eintraege: roh.eintraege || [] }], grundwerte: roh.grundwerte, wasser: roh.wasser };
    if (!d) { z.sicherungMeldung = { gut: false, text: 'Die Datei ist keine Sicherung vom Düngeplaner.' }; render(true); return; }
    const anzahlE = d.grows.reduce((n, g) => n + ((g && g.eintraege) || []).length, 0);
    if (!confirm(`Sicherung einlesen: ${d.grows.length} Grow${d.grows.length === 1 ? '' : 's'} mit ${anzahlE} Einträgen. Grows mit gleicher Kennung werden überschrieben, die Einstellungen ersetzt. Fortfahren?`)) return;
    const n = sicherungEinspielen(d);
    z.sicherungMeldung = { gut: true, text: `Eingelesen: ${n.grows} Grow${n.grows === 1 ? '' : 's'} mit ${n.eintraege} Einträgen.` };
    render(true);
  };
  leser.readAsText(file);
}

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
