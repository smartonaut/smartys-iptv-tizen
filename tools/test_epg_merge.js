#!/usr/bin/env node
/* Regression: Provider-Daten behalten, fehlende Sender aus dem Panel ergaenzen. */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const app = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
function extract(name) {
    const start = app.indexOf('function ' + name + '(');
    assert(start >= 0, name + ' fehlt');
    const open = app.indexOf('{', start);
    let depth = 0;
    for (let i = open; i < app.length; i++) {
        if (app[i] === '{') depth++;
        else if (app[i] === '}' && --depth === 0) return app.slice(start, i + 1);
    }
    throw new Error(name + ': Funktionsende fehlt');
}
eval(extract('xmltvZusammenfuehren'));
eval(extract('normName'));
const aliasMatch = app.match(/var EPG_ALIAS = (\{[\s\S]*?\});/);
const EPG_ALIAS = aliasMatch ? eval('(' + aliasMatch[1] + ')') : {};
function treffer(byName, name) {
    const n = normName(name);
    return byName[n] || (EPG_ALIAS[n] && byName[EPG_ALIAS[n]]);
}

const provider = {
    ready: true, geladenUm: 100,
    byId: { providerVox: [{ title: 'Provider VOX' }] },
    byName: { vox: 'providerVox' },
};
const backup = {
    ready: true, geladenUm: 200,
    byId: {
        panelVox: [{ title: 'Panel VOX' }],
        panelSixx: [{ title: 'Panel sixx' }],
        panelVoxup: [{ title: 'Panel VOXup' }],
    },
    byName: { vox: 'panelVox', sixx: 'panelSixx', voxup: 'panelVoxup' },
};
const merged = xmltvZusammenfuehren(provider, backup);
assert.strictEqual(merged.byId[merged.byName.vox][0].title, 'Provider VOX');
assert.strictEqual(merged.byId[merged.byName.sixx][0].title, 'Panel sixx');
assert.strictEqual(merged.byId[merged.byName.voxup][0].title, 'Panel VOXup');
assert.strictEqual(merged.geladenUm, 200);
assert.strictEqual(xmltvZusammenfuehren(provider, null), provider);
assert.strictEqual(xmltvZusammenfuehren({ ready: false }, backup), backup);
eval(extract('epgKanalId'));
global.state = { xmltv: merged };
assert.strictEqual(epgKanalId({ name: 'DE - sixx HD', epg_channel_id: 'provider-unbekannt' }), 'panelSixx');
assert.strictEqual(epgKanalId({ name: 'DE - VOX HD', epg_channel_id: 'providerVox' }), 'providerVox');
console.log('LOOKUP OK: ungueltige Provider-ID blockiert den Namen nicht');
console.log('MERGE OK: Provider hat Vorrang; sixx/VOXup ergaenzt; Panel-Fehler unkritisch');

// Optional: echte Panel-Datei gegen die gemeldeten Sender pruefen.
const xmlPath = process.env.SMARTYS_PANEL_XML;
if (xmlPath) {
    const xml = fs.readFileSync(xmlPath, 'utf8');
    const byName = {};
    const channelRe = /<channel\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/channel>/g;
    let match;
    while ((match = channelRe.exec(xml)) !== null) {
        const dn = /<display-name[^>]*>([\s\S]*?)<\/display-name>/.exec(match[2]);
        if (dn) byName[normName(dn[1].replace(/&amp;/g, '&'))] = match[1];
    }
    const names = [
        'DE - VOX HD', 'DE - VOXup HD', 'DE - sixx HD', 'DE - 3sat HD',
        'DE - arte HD', 'DE - Kabel Eins CLASSICS', 'DE - HGTV HD',
        'DE - Sky Showcase HD', 'DE - Sky Sport News HD',
        'DE - Sky Replay HD', 'DE - Sky Cinema Action HD',
        'DE - Sky Cinema Premieren HD', 'DE - ProSieben MAXX HD',
        'DE - DMAX HD', 'DE - KiKA HD', 'DE - Syfy HD',
        'DE - Deluxe Musik HD', 'DE - E! Entertainment HD', 'DE - n-tv HD',
    ];
    const fehlt = names.filter(name => !treffer(byName, name));
    assert.deepStrictEqual(fehlt, [], 'Ohne Panel-Treffer: ' + fehlt.join(', '));
    console.log('PANEL OK: ' + names.length + ' gemeldete Sender zugeordnet');
    if (!treffer(byName, 'DE - DAZN Bar 1')) {
        console.log('PANEL HINWEIS: DAZN Bar 1 hat dort keinen eigenen Kanaleintrag');
    }
}
