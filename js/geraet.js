/* ============================================================
   Geraete-Build Smartys Player (Tizen, Samsung 192.168.1.128)
   Die Player-ID ist HIER fest verdrahtet - sie gewinnt in
   resolveIdentity() gegen jede Ableitung. Grundregel: IDs
   bestehender Installationen werden NIE geaendert (AES-GCM-AAD).
   ============================================================ */
var SMARTYS_GERAET = {
    id: "FE:B8:69:7B:66:DF"
};

try {
    /* Alt-Daten der vorherigen Tizen-App uebernehmen:
       dort lag das Pairing-Passwort als "player_pairing_pw". */
    if (!localStorage.getItem("player_id")) {
        localStorage.setItem("player_id", SMARTYS_GERAET.id);
    }
    if (!localStorage.getItem("pairing_pw")) {
        var altPw = localStorage.getItem("player_pairing_pw");
        if (altPw) { localStorage.setItem("pairing_pw", altPw); }
    }
    if (!localStorage.getItem("player_id_source")) {
        localStorage.setItem("player_id_source", "geraet");
    }
} catch (eG) { /* Speicher gesperrt - egal */ }

window.SMARTYS_GERAET = SMARTYS_GERAET;
