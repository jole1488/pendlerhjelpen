// /api/push/key | subscribe | unsubscribe | test
import {store, keyOf, vapid, send} from '../lib/push.mjs';

const json = (data, status = 200) => new Response(JSON.stringify(data), {status, headers: {'Content-Type': 'application/json', 'Cache-Control': 'no-store'}});
const clean = s => ({
  route: {from: {id: String(s.route?.from?.id || ''), name: String(s.route?.from?.name || '').slice(0, 80)},
          to: {id: String(s.route?.to?.id || ''), name: String(s.route?.to?.name || '').slice(0, 80)}},
  tOut: +s.tOut || 450, tHome: +s.tHome || 960,
  days: Array.from({length: 7}, (_, i) => !!s.days?.[i]), vary: !!s.vary,
  notif: {morning: !!s.notif?.morning, home: !!s.notif?.home, eve: !!s.notif?.eve, only: !!s.notif?.only},
  lead: Math.min(30, Math.max(0, +s.lead || 0)),
  plans: Object.fromEntries(Object.entries(s.plans || {}).filter(([k, v]) => /^\d{4}-\d\d-\d\d$/.test(k) && ['home', 'early', ''].includes(v)).slice(-7))
});

export default async (req) => {
  const action = new URL(req.url).pathname.split('/').pop();
  const pub = vapid();
  if (action === 'key') return pub ? json({key: pub}) : json({error: 'Varsler er ikke satt opp på serveren ennå.'}, 503);
  if (req.method !== 'POST') return json({error: 'Bruk POST'}, 405);
  if (!pub) return json({error: 'Varsler er ikke satt opp på serveren ennå.'}, 503);
  let body; try { body = await req.json(); } catch { return json({error: 'Ugyldig forespørsel'}, 400); }
  const sub = body?.subscription;
  if (!sub?.endpoint || !/^https:\/\//.test(sub.endpoint) || !sub.keys?.p256dh || !sub.keys?.auth) return json({error: 'Mangler abonnement'}, 400);
  const k = keyOf(sub.endpoint), db = store();

  if (action === 'subscribe') {
    const settings = clean(body.settings || {});
    if (!settings.route.from.id || !settings.route.to.id) return json({error: 'Mangler rute'}, 400);
    const old = await db.get(k, {type: 'json'});
    await db.setJSON(k, {subscription: {endpoint: sub.endpoint, keys: {p256dh: sub.keys.p256dh, auth: sub.keys.auth}}, ...settings, sent: old?.sent || {}, updated: Date.now()});
    return json({ok: true});
  }
  if (action === 'unsubscribe') { await db.delete(k); return json({ok: true}); }
  if (action === 'test') {
    const r = await send(sub, {title: 'Testvarsel fra Pendlerhjelpen', body: 'Varslene virker. Slik ser det ut når bussen eller toget snart går.', tag: 'test'});
    if (r === 'gone') await db.delete(k);
    return r === 'ok' ? json({ok: true}) : json({error: r === 'gone' ? 'Abonnementet er utløpt. Slå varsler av og på igjen.' : 'Klarte ikke å sende varselet.'}, 502);
  }
  return json({error: 'Ukjent handling'}, 404);
};

export const config = {path: '/api/push/*'};
