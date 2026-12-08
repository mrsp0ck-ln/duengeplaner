# Düngeplaner

Düngeplan und Gießprotokoll für mineralische Düngung mit Hakaphos Blau/Rot, MKP und Calcinit oder CalMag.
Läuft im Browser, lässt sich auf Handy und PC installieren und funktioniert offline.
Jede Person hat ein eigenes Konto und sieht nur ihre eigenen Daten. Änderungen werden abgeglichen, sobald wieder Internet da ist.

## Was die App kann

- **Heute:** aktuelle Phase, Woche, Mengen pro Kanne für Blau, Rot, MKP und Calcium, EC-Ziel und pH-Hinweis
- **Plan:** alle Phasen mit Datum von/bis, berechnet aus Umtopfdatum, 12/12-Umstellung, ersten Blütenansätzen und Blütedauer
- **Protokoll:** Gaben mit Datum eintragen, Mengen werden für das Datum vorausgefüllt, dazu EC, pH, EC im Untersetzer und Notiz
- **Wasser:** eigene Trinkwasserwerte (Calcium, Magnesium, Leitfähigkeit, Karbonathärte, pH). Die Calcinit-Menge passt sich daran an
- **Grundwerte:** alle Mengen pro Phase änderbar, getrennt für Photoperiode und Autoflower
- Photoperiode (Blütedauer 8–11 Wochen) und Autoflower (6–10 Wochen)

Blütewoche 1 beginnt mit den ersten sichtbaren Blütenansätzen, nicht mit der Lichtumstellung.
Alle Mengen sind ml Stammlösung mit 100 g Salz auf 1 L (1 ml = 0,1 g).

## Einrichtung (einmalig, ca. 15 Minuten)

Ohne Einrichtung läuft die App im **Demo-Modus**: ohne Login, Daten nur auf dem Gerät.

### 1. Firebase-Projekt anlegen (kostenlos)

1. <https://console.firebase.google.com> öffnen, mit dem Google-Konto anmelden, **Projekt erstellen**, Name z. B. `duengeplaner`. Google Analytics wird nicht gebraucht.
2. **Build → Authentication → Jetzt starten**, unter Anmeldeanbieter **E-Mail/Passwort** aktivieren.
3. **Build → Firestore Database → Datenbank erstellen**, Standort `europe-west3 (Frankfurt)`, **Produktionsmodus**.
4. In Firestore den Reiter **Regeln** öffnen, den Inhalt von `firestore.rules` einfügen, `admin@example.com` durch deine eigene E-Mail-Adresse ersetzen (klein geschrieben) und **Veröffentlichen**. Weitere Nutzer schaltest du danach in der App frei: **Einstellungen → Nutzer**.
5. **Projekteinstellungen** (Zahnrad) → **Meine Apps** → Web-Symbol `</>` → App-Name eingeben → **App registrieren**. Den angezeigten Block `firebaseConfig = { … }` kopieren.
6. **Authentication → Einstellungen → Autorisierte Domains → Domain hinzufügen:** `DEINNAME.github.io` (dein GitHub-Benutzername)

### 2. Konfiguration eintragen

In diesem Repository `js/firebase-config.js` öffnen, auf den Stift klicken und `export const firebaseConfig = null;` durch den kopierten Block ersetzen, also `export const firebaseConfig = { apiKey: "…", … };`. Speichern mit **Commit changes**.

Wer das Feedback lesen darf, steht nur in den Firestore-Regeln (`admin@example.com` ersetzen). E-Mail-Adressen gehören nicht in Dateien auf GitHub, denn das Repository ist öffentlich: Die echten Adressen nur in der Firebase-Konsole eintragen.

Die Werte in der Konfiguration sind nicht geheim. Geschützt werden die Daten durch Login und Regeln.

### 3. GitHub Pages einschalten

**Settings → Pages → Build and deployment → Branch `main`, Ordner `/ (root)` → Save.**
Nach ein, zwei Minuten läuft die App unter `https://DEINNAME.github.io/duengeplaner/`.

### 4. Konten anlegen

Jede Person öffnet die App, gibt E-Mail und Passwort ein und tippt **Konto erstellen**. Sie sieht dann „Zugang wartet auf Freischaltung“. Du findest die Anfrage unter **Einstellungen → Nutzer** und klickst **Freischalten**. Dort kannst du Zugänge auch wieder sperren.

### 5. Auf dem Handy installieren

- **Android (Chrome):** Menü ⋮ → **App installieren** bzw. **Zum Startbildschirm hinzufügen**
- **iPhone (Safari):** Teilen-Symbol → **Zum Home-Bildschirm**

Einmal mit Internet öffnen und anmelden, danach geht alles auch offline.

## Updates

Nach Änderungen an den Dateien in `sw.js` die Zeile `const VERSION = 'dp-v1';` hochzählen (`dp-v2` …). Dann holen sich alle Geräte beim nächsten Öffnen mit Internet die neue Version.

## Aufbau

| Datei | Inhalt |
| --- | --- |
| `js/plan.js` | Phasen, Termine, Mengen, Wasser-Berechnung |
| `js/app.js` | Oberfläche |
| `js/store.js` | Speicher: Firebase mit Offline-Cache oder Demo-Modus |
| `js/firebase-config.js` | Firebase-Zugangsdaten |
| `sw.js` | Offline-Cache |
| `firestore.rules` | Zugriffsregeln für Firestore |
