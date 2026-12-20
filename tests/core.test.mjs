import {due, oslo, osloAt, prune} from '../netlify/lib/core.mjs';
import assert from 'node:assert/strict';
const MIN = 60000;
const at = (date, hhmm) => { const [h, m] = hhmm.split(':').map(Number); return osloAt(Date.parse(date + 'T12:00:00Z'), h * 60 + m); };
// Mock Entur: buss 37 hver 15. min fra 07:13, tog 6 min etter
function mockFetch({late = 0, cancelIdx = -1, note = null} = {}) {
  return async (url, opt) => {
    const v = JSON.parse(opt.body).variables, base = Date.parse(v.dt);
    const pats = [0, 1, 2, 3].map(i => {
      const s = base + (3 + i * 15) * MIN, d = i === 0 ? late * MIN : 0;
      const leg = (mode, code, a, b, st, en, extra = {}) => ({mode, aimedStartTime: new Date(st).toISOString(), expectedStartTime: new Date(st + d).toISOString(),
        aimedEndTime: new Date(en).toISOString(), expectedEndTime: new Date(en + d).toISOString(), realtime: true, line: {publicCode: code},
        fromPlace: {name: a}, toPlace: {name: b}, fromEstimatedCall: {cancellation: i === cancelIdx}, situations: note && i === 0 ? [{summary: [{value: note, language: 'no'}]}] : [], ...extra});
      return {expectedStartTime: new Date(s).toISOString(), expectedEndTime: new Date(s + 46 * MIN).toISOString(),
        legs: [leg('bus', '37', 'Torshov', 'Jernbanetorget', s, s + 10 * MIN), leg('rail', 'R13', 'Oslo S', 'Drammen stasjon', s + 16 * MIN, s + 46 * MIN)]};
    });
    return {ok: true, json: async () => ({data: {trip: {tripPatterns: pats}}})};
  };
}
const sub = () => ({route: {from: {id: 'A', name: 'Torshov'}, to: {id: 'B', name: 'Drammen stasjon'}}, tOut: 450, tHome: 960,
  days: [true, true, true, true, true, false, false], vary: false, notif: {morning: true, home: true, eve: true, only: false}, lead: 10, plans: {}, sent: {}});
const MON = '2026-12-21';
assert.equal(oslo(at(MON, '07:18')).min, 438);
// Første buss: dt = 07:20 (tOut-10), buss 07:23
let s = sub(), r;
r = await due(s, at(MON, '07:12'), mockFetch()); assert.equal(r.length, 0, 'for tidlig');
r = await due(s, at(MON, '07:13'), mockFetch()); console.log(r);
assert.ok(r.find(m => /Bussen går om 10 min/.test(m.title)));
for (const m of r) s.sent[m.key] = m.silent ? m.value : 1;
r = await due(s, at(MON, '07:14'), mockFetch()); assert.equal(r.length, 0, 'ikke dobbelt');
r = await due(s, at(MON, '07:40'), mockFetch()); assert.equal(r.length, 0, 'ikke neste buss');
// Forsinkelse
s = sub(); r = await due(s, at(MON, '07:05'), mockFetch({late: 7})); console.log(r.map(m => m.title + ' | ' + m.body));
assert.ok(r.find(m => /forsinket/.test(m.title)));
// Innstilt
s = sub(); r = await due(s, at(MON, '07:05'), mockFetch({cancelIdx: 0})); console.log(r.map(m => m.title + ' | ' + m.body));
assert.ok(r.find(m => /innstilt/.test(m.title)));
// Hjemmekontor i dag: ingen morgenvarsel
s = sub(); s.plans[MON] = 'home'; r = await due(s, at(MON, '07:13'), mockFetch()); assert.equal(r.length, 0);
// Helg: ingenting
s = sub(); r = await due(s, at('2026-12-19', '07:13'), mockFetch()); assert.equal(r.length, 0);
// Ettermiddag 15:53 (dt 15:50, buss 15:53, lead 10 -> 15:43)
s = sub(); r = await due(s, at(MON, '15:43'), mockFetch()); console.log(r.map(m => m.title + ' | ' + m.body)); assert.ok(r.find(m => /går om 10/.test(m.title)));
// Bare ved avvik: ingen vanlig varsel
s = sub(); s.notif.only = true; r = await due(s, at(MON, '07:13'), mockFetch()); assert.equal(r.length, 0);
// Kveldssjekk søndag 21:00 med avvik for mandag
s = sub(); r = await due(s, at('2026-12-20', '21:02'), mockFetch({note: 'Buss for tog Asker–Drammen'})); console.log(r); assert.ok(r.find(m => /i morgen/.test(m.title)));
s = sub(); r = await due(s, at('2026-12-20', '21:02'), mockFetch()); assert.equal(r.length, 0, 'ingen kveldsvarsel når normalt');
// Fredag kveld -> lørdag: ingen
s = sub(); r = await due(s, at('2026-12-25', '21:02'), mockFetch({note: 'x'})); assert.equal(r.length, 0);
// Sommertid
assert.equal(oslo(osloAt(Date.parse('2026-07-01T12:00:00Z'), 450)).min, 450);
assert.deepEqual(Object.keys(prune({'2026-12-01:out': 1, [MON + ':out']: 2}, at(MON, '08:00'))), [MON + ':out']);
console.log('ALLE TESTER OK');
