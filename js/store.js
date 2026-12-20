// Datenspeicher: Firebase (mit Offline-Cache) oder lokaler Demo-Modus.
// Beide haben dieselben Methoden, die App merkt keinen Unterschied.

const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';

function neueId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// ---------- Firebase ----------
export async function firebaseStore(config, onStatus) {
  const { initializeApp } = await import(FB + 'firebase-app.js');
  const authMod = await import(FB + 'firebase-auth.js');
  const fs = await import(FB + 'firebase-firestore.js');

  const app = initializeApp(config);
  const auth = authMod.getAuth(app);
  auth.languageCode = 'de'; // E-Mails von Firebase auf Deutsch
  // Nach dem Klick in der E-Mail führt "Weiter" zurück in die App
  const zurueck = (parameter) => ({ url: location.origin + location.pathname + '?' + parameter });
  const db = fs.initializeFirestore(app, {
    localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }),
  });

  let uid = null;
  const pfad = (...teile) => ['users', uid, ...teile].join('/');
  const meldeStatus = (snap) => onStatus && onStatus({
    ausCache: snap.metadata.fromCache,
    ausstehend: snap.metadata.hasPendingWrites,
  });
  // Schreibvorgänge nicht abwarten: offline werden sie erst später bestätigt.
  // Liefert true, sobald der Server das Speichern bestätigt hat, sonst false.
  const schreib = (p) => p.then(() => true).catch((err) => {
    console.error('Speichern fehlgeschlagen', err);
    onStatus && onStatus({ fehler: (err && err.code) || 'unbekannt' });
    return false;
  });

  return {
    modus: 'firebase',
    onUser(cb) {
      return authMod.onAuthStateChanged(auth, (u) => {
        uid = u ? u.uid : null;
        cb(u ? { uid: u.uid, email: u.email, bestaetigt: u.emailVerified } : null);
      });
    },
    anmelden: (email, pw) => authMod.signInWithEmailAndPassword(auth, email, pw),
    // Anmelden mit Google: erst als Fenster, wenn der Browser das blockiert, per Weiterleitung
    anmeldenGoogle: async () => {
      const anbieter = new authMod.GoogleAuthProvider();
      anbieter.setCustomParameters({ prompt: 'select_account' });
      try { await authMod.signInWithPopup(auth, anbieter); }
      catch (e) {
        const c = (e && e.code) || '';
        if (c.includes('popup-blocked') || c.includes('operation-not-supported')) await authMod.signInWithRedirect(auth, anbieter);
        else throw e;
      }
    },
    registrieren: async (email, pw) => {
      const r = await authMod.createUserWithEmailAndPassword(auth, email, pw);
      try { await authMod.sendEmailVerification(r.user, zurueck('bestaetigt=1')); } catch (e) { console.warn('Bestätigungsmail', e); }
      return r;
    },
    bestaetigungSenden: () => authMod.sendEmailVerification(auth.currentUser, zurueck('bestaetigt=1')),
    // Links aus den E-Mails (eigene Aktions-URL): Adresse bestätigen, Passwort neu setzen
    aktionAnwenden: async (code) => { await authMod.applyActionCode(auth, code); if (auth.currentUser) await auth.currentUser.reload(); },
    resetPruefen: (code) => authMod.verifyPasswordResetCode(auth, code),
    resetSetzen: (code, pw) => authMod.confirmPasswordReset(auth, code, pw),
    // Passwort ändern, während man angemeldet ist: altes Passwort prüfen, neues setzen, keine E-Mail nötig
    passwortAendern: async (alt, neu) => {
      const u = auth.currentUser;
      await authMod.reauthenticateWithCredential(u, authMod.EmailAuthProvider.credential(u.email, alt));
      await authMod.updatePassword(u, neu);
    },
    passwortVergessen: (email) => authMod.sendPasswordResetEmail(auth, email, zurueck('passwort=neu')),
    abmelden: () => authMod.signOut(auth),

    onGrows(cb, onFehler) {
      const q = fs.query(fs.collection(db, pfad('grows')), fs.orderBy('erstellt', 'desc'));
      return fs.onSnapshot(q, { includeMetadataChanges: true }, (snap) => {
        meldeStatus(snap);
        cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      }, onFehler);
    },
    onEintraege(growId, cb, onFehler) {
      const q = fs.query(fs.collection(db, pfad('grows', growId, 'eintraege')), fs.orderBy('datum', 'desc'));
      return fs.onSnapshot(q, { includeMetadataChanges: true }, (snap) => {
        meldeStatus(snap);
        cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      }, onFehler);
    },
    onGrundwerte(cb, onFehler) {
      return fs.onSnapshot(fs.doc(db, pfad('einstellungen', 'grundwerte')), (snap) => {
        cb(snap.exists() ? snap.data() : null);
      }, onFehler);
    },
    saveGrow(grow) {
      const id = grow.id || neueId();
      const { id: _weg, ...daten } = grow;
      if (!daten.erstellt) daten.erstellt = Date.now();
      schreib(fs.setDoc(fs.doc(db, pfad('grows', id)), daten));
      return id;
    },
    async deleteGrow(id, eintraege) {
      for (const e of eintraege || []) schreib(fs.deleteDoc(fs.doc(db, pfad('grows', id, 'eintraege', e.id))));
      schreib(fs.deleteDoc(fs.doc(db, pfad('grows', id))));
    },
    saveEintrag(growId, eintrag) {
      const id = eintrag.id || neueId();
      const { id: _weg, ...daten } = eintrag;
      schreib(fs.setDoc(fs.doc(db, pfad('grows', growId, 'eintraege', id)), daten));
      return id;
    },
    deleteEintrag(growId, id) {
      schreib(fs.deleteDoc(fs.doc(db, pfad('grows', growId, 'eintraege', id))));
    },
    saveGrundwerte(gw) {
      schreib(fs.setDoc(fs.doc(db, pfad('einstellungen', 'grundwerte')), gw));
    },
    onMesswerte(cb, onFehler) {
      return fs.onSnapshot(fs.doc(db, pfad('einstellungen', 'messwerte')), (snap) => {
        cb(snap.exists() ? snap.data() : {});
      }, onFehler);
    },
    saveMesswerte(m) {
      schreib(fs.setDoc(fs.doc(db, pfad('einstellungen', 'messwerte')), m));
    },
    // Feedback liegt außerhalb der Nutzerdaten, damit der Admin alles an einer Stelle sieht
    sendeFeedback(f) {
      const id = neueId();
      schreib(fs.setDoc(fs.doc(db, 'feedback/' + id), { ...f, uid }));
    },
    onFeedback(cb, onFehler) {
      const q = fs.query(fs.collection(db, 'feedback'), fs.orderBy('zeit', 'desc'));
      return fs.onSnapshot(q, (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), onFehler);
    },
    saveFeedback(f) {
      const { id, ...d } = f;
      schreib(fs.setDoc(fs.doc(db, 'feedback/' + id), d));
    },
    deleteFeedback(id) { schreib(fs.deleteDoc(fs.doc(db, 'feedback/' + id))); },
    // ---- Zugang: Freigaben und Anfragen
    onFreigabe(email, cb, onFehler) {
      return fs.onSnapshot(fs.doc(db, 'freigaben/' + email.toLowerCase()), (snap) => cb(snap.exists()), onFehler);
    },
    // Liefert true, wenn die Anfrage neu ist (dann wird der Admin benachrichtigt)
    async sendeAnfrage(email) {
      const ref = fs.doc(db, 'anfragen/' + uid);
      let neu = true;
      try { neu = !(await fs.getDoc(ref)).exists(); } catch (e) { /* offline: trotzdem senden */ }
      schreib(fs.setDoc(ref, { email: email.toLowerCase(), zeit: Date.now() }));
      return neu;
    },
    // Kanal für Push-Nachrichten an den Admin (ntfy), steht in der Datenbank statt im öffentlichen Code
    async leseNtfy() {
      try { const d = await fs.getDoc(fs.doc(db, 'admin/ntfy')); return d.exists() ? (d.data().kanal || '') : ''; } catch (e) { return ''; }
    },
    onNtfy(cb, onFehler) {
      return fs.onSnapshot(fs.doc(db, 'admin/ntfy'), (snap) => cb(snap.exists() ? (snap.data().kanal || '') : ''), onFehler);
    },
    saveNtfy(kanal) { return schreib(fs.setDoc(fs.doc(db, 'admin/ntfy'), { kanal })); },
    // Neue Nutzer automatisch freischalten (nur mit bestätigter E-Mail, siehe Regeln)
    onZugang(cb, onFehler) {
      return fs.onSnapshot(fs.doc(db, 'admin/zugang'), (snap) => cb(snap.exists() && snap.data().automatisch === true), onFehler);
    },
    saveZugang(automatisch) { return schreib(fs.setDoc(fs.doc(db, 'admin/zugang'), { automatisch })); },
    onAnfragen(cb, onFehler) {
      return fs.onSnapshot(fs.collection(db, 'anfragen'), (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.zeit || 0) - (a.zeit || 0))), onFehler);
    },
    onFreigaben(cb, onFehler) {
      return fs.onSnapshot(fs.collection(db, 'freigaben'), (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.email || '').localeCompare(b.email || ''))), onFehler);
    },
    freischalten(email, anfrageId) {
      const e = email.toLowerCase();
      schreib(fs.setDoc(fs.doc(db, 'freigaben/' + e), { email: e, zeit: Date.now() }));
      schreib(fs.deleteDoc(fs.doc(db, 'gesperrt/' + e)));
      if (anfrageId) schreib(fs.deleteDoc(fs.doc(db, 'anfragen/' + anfrageId)));
    },
    onGesperrt(email, cb, onFehler) {
      return fs.onSnapshot(fs.doc(db, 'gesperrt/' + email.toLowerCase()), (snap) => cb(snap.exists()), onFehler);
    },
    onGesperrte(cb, onFehler) {
      return fs.onSnapshot(fs.collection(db, 'gesperrt'), (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), onFehler);
    },
    entfernen(email) { schreib(fs.deleteDoc(fs.doc(db, 'freigaben/' + email.toLowerCase()))); },
    sperren(email, anfrageId) {
      const e = email.toLowerCase();
      schreib(fs.setDoc(fs.doc(db, 'gesperrt/' + e), { email: e, zeit: Date.now() }));
      schreib(fs.deleteDoc(fs.doc(db, 'freigaben/' + e)));
      if (anfrageId) schreib(fs.deleteDoc(fs.doc(db, 'anfragen/' + anfrageId)));
    },
    entsperren(email) { schreib(fs.deleteDoc(fs.doc(db, 'gesperrt/' + email.toLowerCase()))); },
    anfrageWeg(id) { schreib(fs.deleteDoc(fs.doc(db, 'anfragen/' + id))); },
    onLicht(cb, onFehler) {
      return fs.onSnapshot(fs.doc(db, pfad('einstellungen', 'licht')), (snap) => {
        cb(snap.exists() ? snap.data() : {});
      }, onFehler);
    },
    saveLicht(l) {
      schreib(fs.setDoc(fs.doc(db, pfad('einstellungen', 'licht')), l));
    },
    onWasser(cb, onFehler) {
      return fs.onSnapshot(fs.doc(db, pfad('einstellungen', 'wasser')), (snap) => {
        cb(snap.exists() ? snap.data() : null);
      }, onFehler);
    },
    saveWasser(w) {
      return schreib(fs.setDoc(fs.doc(db, pfad('einstellungen', 'wasser')), w));
    },
    // Alle eigenen Daten für eine Sicherungsdatei einsammeln
    async exportiere() {
      const doku = async (name) => { const d = await fs.getDoc(fs.doc(db, pfad('einstellungen', name))); return d.exists() ? d.data() : null; };
      const gs = await fs.getDocs(fs.collection(db, pfad('grows')));
      const grows = [];
      for (const g of gs.docs) {
        const es = await fs.getDocs(fs.collection(db, pfad('grows', g.id, 'eintraege')));
        grows.push({ id: g.id, ...g.data(), eintraege: es.docs.map((e) => ({ id: e.id, ...e.data() })) });
      }
      return { grows, grundwerte: await doku('grundwerte'), wasser: await doku('wasser'), messwerte: await doku('messwerte'), licht: await doku('licht') };
    },
  };
}

// ---------- Ohne Konto: Daten nur auf diesem Gerät ----------
// modus 'demo': Vorschau ohne Firebase (alles freigeschaltet)
// modus 'lokal': Nutzer hat bewusst "ohne Anmeldung nutzen" gewählt
export const LOKAL_KEY = 'duengeplaner-lokal';
export function lokalerStore(modus = 'demo') {
  const KEY = modus === 'lokal' ? LOKAL_KEY : 'duengeplaner-demo';
  const lese = () => {
    try { return JSON.parse(localStorage.getItem(KEY)) || { grows: {}, eintraege: {}, grundwerte: null }; }
    catch { return { grows: {}, eintraege: {}, grundwerte: null }; }
  };
  let daten = lese();
  const hoerer = new Set();
  const speichern = () => {
    try { localStorage.setItem(KEY, JSON.stringify(daten)); } catch { /* Speicher voll oder gesperrt */ }
    hoerer.forEach((f) => f());
  };
  const abo = (f) => { hoerer.add(f); f(); return () => hoerer.delete(f); };

  return {
    modus,
    onUser(cb) { cb({ uid: modus, email: modus === 'lokal' ? 'Ohne Konto (nur dieses Gerät)' : 'Demo-Modus (nur dieses Gerät)' }); return () => {}; },
    anmelden: async () => {}, registrieren: async () => {}, passwortVergessen: async () => {}, bestaetigungSenden: async () => {},
    aktionAnwenden: async () => {}, resetPruefen: async () => 'demo@beispiel.de', resetSetzen: async () => {}, passwortAendern: async () => {},
    abmelden: async () => {},
    onGrows(cb) {
      return abo(() => cb(Object.entries(daten.grows).map(([id, g]) => ({ id, ...g }))
        .sort((a, b) => (b.erstellt || 0) - (a.erstellt || 0))));
    },
    onEintraege(growId, cb) {
      return abo(() => cb(Object.entries(daten.eintraege[growId] || {}).map(([id, e]) => ({ id, ...e }))
        .sort((a, b) => (b.datum || '').localeCompare(a.datum || ''))));
    },
    onGrundwerte(cb) { return abo(() => cb(daten.grundwerte)); },
    saveGrow(grow) {
      const id = grow.id || neueId();
      const { id: _weg, ...d } = grow;
      if (!d.erstellt) d.erstellt = Date.now();
      daten.grows[id] = d; speichern(); return id;
    },
    deleteGrow(id) { delete daten.grows[id]; delete daten.eintraege[id]; speichern(); },
    saveEintrag(growId, eintrag) {
      const id = eintrag.id || neueId();
      const { id: _weg, ...d } = eintrag;
      daten.eintraege[growId] = daten.eintraege[growId] || {};
      daten.eintraege[growId][id] = d; speichern(); return id;
    },
    deleteEintrag(growId, id) { delete (daten.eintraege[growId] || {})[id]; speichern(); },
    saveGrundwerte(gw) { daten.grundwerte = gw; speichern(); },
    onWasser(cb) { return abo(() => cb(daten.wasser || null)); },
    onLicht(cb) { return abo(() => cb(daten.licht || {})); },
    onFreigabe(email, cb) { cb(true); return () => {}; },
    sendeAnfrage: async () => false,
    leseNtfy: async () => daten.ntfy || '',
    onNtfy(cb) { return abo(() => cb(daten.ntfy || '')); },
    saveNtfy(kanal) { daten.ntfy = kanal; speichern(); return Promise.resolve(true); },
    onZugang(cb) { return abo(() => cb(!!daten.automatisch)); },
    saveZugang(a) { daten.automatisch = a; speichern(); return Promise.resolve(true); },
    anmeldenGoogle: async () => {},
    onAnfragen(cb) { return abo(() => cb(Object.entries(daten.anfragen || {}).map(([id, a]) => ({ id, ...a })))); },
    onFreigaben(cb) { return abo(() => cb(Object.entries(daten.freigaben || {}).map(([id, a]) => ({ id, ...a })))); },
    freischalten(email, anfrageId) {
      const e = email.toLowerCase();
      daten.freigaben = { ...(daten.freigaben || {}), [e]: { email: e, zeit: Date.now() } };
      const g = { ...(daten.gesperrt || {}) }; delete g[e]; daten.gesperrt = g;
      if (anfrageId) { const a = { ...(daten.anfragen || {}) }; delete a[anfrageId]; daten.anfragen = a; }
      speichern();
    },
    onGesperrt(email, cb) { cb(false); return () => {}; },
    onGesperrte(cb) { return abo(() => cb(Object.entries(daten.gesperrt || {}).map(([id, a]) => ({ id, ...a })))); },
    entfernen(email) { const f = { ...(daten.freigaben || {}) }; delete f[email.toLowerCase()]; daten.freigaben = f; speichern(); },
    sperren(email, anfrageId) {
      const e = email.toLowerCase();
      const f = { ...(daten.freigaben || {}) }; delete f[e]; daten.freigaben = f;
      daten.gesperrt = { ...(daten.gesperrt || {}), [e]: { email: e, zeit: Date.now() } };
      if (anfrageId) { const a = { ...(daten.anfragen || {}) }; delete a[anfrageId]; daten.anfragen = a; }
      speichern();
    },
    entsperren(email) { const g = { ...(daten.gesperrt || {}) }; delete g[email.toLowerCase()]; daten.gesperrt = g; speichern(); },
    anfrageWeg(id) { const a = { ...(daten.anfragen || {}) }; delete a[id]; daten.anfragen = a; speichern(); },
    sendeFeedback(f) { const id = neueId(); daten.feedback = { ...(daten.feedback || {}), [id]: f }; speichern(); },
    onFeedback(cb) { return abo(() => cb(Object.entries(daten.feedback || {}).map(([id, f]) => ({ id, ...f })).sort((a, b) => (b.zeit || 0) - (a.zeit || 0)))); },
    saveFeedback(f) { const { id, ...d } = f; daten.feedback = { ...(daten.feedback || {}), [id]: d }; speichern(); },
    deleteFeedback(id) { const f = { ...(daten.feedback || {}) }; delete f[id]; daten.feedback = f; speichern(); },
    saveLicht(l) { daten.licht = l; speichern(); },
    onMesswerte(cb) { return abo(() => cb(daten.messwerte || {})); },
    saveMesswerte(m) { daten.messwerte = m; speichern(); },
    saveWasser(w) { daten.wasser = w; speichern(); return Promise.resolve(true); },
    async exportiere() { return datenAlsSicherung(daten); },
  };
}

// Gespeicherte Daten von "ohne Konto" in dasselbe Format wie beim Export bringen
export function datenAlsSicherung(d) {
  const grows = Object.entries(d.grows || {}).map(([id, g]) => ({
    id, ...g, eintraege: Object.entries((d.eintraege || {})[id] || {}).map(([eid, e]) => ({ id: eid, ...e })),
  }));
  return { grows, grundwerte: d.grundwerte || null, wasser: d.wasser || null, messwerte: d.messwerte || null, licht: d.licht || null };
}
// Liegen auf diesem Gerät noch Daten aus der Nutzung ohne Konto?
export function lokaleSicherung() {
  try {
    const d = JSON.parse(localStorage.getItem(LOKAL_KEY));
    if (!d || !Object.keys(d.grows || {}).length) return null;
    return datenAlsSicherung(d);
  } catch { return null; }
}
