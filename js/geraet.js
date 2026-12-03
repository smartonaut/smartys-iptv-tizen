/* ============================================================
   Geraete-Build Smartys Player — Vorlage
   ============================================================
   HIER GEHOERT KEINE PLAYER-ID HINEIN.

   Diese Datei wird in jedes oeffentliche Paket gebaut. Eine fest
   eingetragene ID gewinnt in resolveIdentity() gegen jede Ableitung
   und erzeugt auf JEDEM TV dieselbe Player-ID (Kollision: ein
   Panel-Datensatz fuer alle Geraete, Pairing schlaegt fehl).

   Regel: IDs bestehender Installationen werden NIE geaendert
   (AES-GCM-AAD haengt an der ID). Sie stehen deshalb im localStorage
   bzw. im Identitaets-Spiegel des Geraets — nicht in dieser Datei.

   Wer fuer ein einzelnes Geraet eine ID erzwingen MUSS, setzt sie nur
   in einem lokalen Build, der nie veroeffentlicht wird, und prueft vor
   dem Upload:
       unzip -p <paket>.wgt js/geraet.js | grep -E 'id:[[:space:]]*"[0-9A-F:]+'
   Ein Treffer bedeutet: Paket NICHT hochladen.
   ============================================================ */
var SMARTYS_GERAET = {};

try {
    /* Alt-Daten der vorherigen Tizen-App uebernehmen:
       dort lag das Pairing-Passwort als "player_pairing_pw". */
    if (!localStorage.getItem("pairing_pw")) {
        var altPw = localStorage.getItem("player_pairing_pw");
        if (altPw) { localStorage.setItem("pairing_pw", altPw); }
    }
} catch (eG) { /* Speicher gesperrt - egal */ }

window.SMARTYS_GERAET = SMARTYS_GERAET;
