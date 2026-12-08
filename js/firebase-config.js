// Hier die Konfiguration aus der Firebase-Konsole eintragen
// (Projekteinstellungen → Allgemein → Meine Apps → Web-App → SDK-Einrichtung → "Config").
// Solange hier null steht, läuft die App im Demo-Modus: ohne Login, Daten nur auf diesem Gerät.
//
// Beispiel:
// export const firebaseConfig = {
//   apiKey: "AIza...",
//   authDomain: "duengeplaner-xyz.firebaseapp.com",
//   projectId: "duengeplaner-xyz",
//   storageBucket: "duengeplaner-xyz.appspot.com",
//   messagingSenderId: "123456789",
//   appId: "1:123456789:web:abc123"
// };

export const firebaseConfig = null;

// E-Mail-Adresse, die das Feedback aller Nutzer im Reiter Feedback sehen darf (klein geschrieben).
// Dieselbe Adresse in firestore.rules bei "admin" eintragen.
export const adminEmail = '';
