// Startet die App: lädt Bibliotheken und danach die drei Teile der Oberfläche.
// Die Teile sind normale Skripte und teilen sich ihre Variablen und Funktionen.
import { firebaseConfig } from './firebase-config.js';
import { firebaseStore, lokalerStore, lokaleSicherung } from './store.js';
import * as P from './plan.js';

Object.assign(window, { firebaseConfig, firebaseStore, lokalerStore, lokaleSicherung, P });

const TEILE = ['js/app-1.js', 'js/app-2.js', 'js/app-3.js'];
for (const teil of TEILE) {
  await new Promise((fertig, fehler) => {
    const s = document.createElement('script');
    s.src = teil;
    s.onload = fertig;
    s.onerror = () => fehler(new Error('Konnte ' + teil + ' nicht laden'));
    document.head.appendChild(s);
  });
}
