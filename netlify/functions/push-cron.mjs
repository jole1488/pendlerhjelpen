// Kjører hvert minutt og sender varsler som er klare.
import {store, vapid, send} from '../lib/push.mjs';
import {due, prune} from '../lib/core.mjs';

export default async () => {
  if (!vapid()) { console.log('VAPID-nøkler mangler, sender ingenting'); return; }
  const db = store(), now = Date.now();
  const {blobs} = await db.list();
  for (const {key} of blobs) {
    try {
      const sub = await db.get(key, {type: 'json'});
      if (!sub?.subscription) continue;
      const msgs = await due(sub, now);
      if (!msgs.length) continue;
      let gone = false;
      sub.sent = prune(sub.sent, now);
      for (const m of msgs) {
        if (m.silent) { sub.sent[m.key] = m.value; continue; }
        const r = await send(sub.subscription, {title: m.title, body: m.body, tag: m.key.split(':').slice(0, 3).join(':')});
        if (r === 'gone') { gone = true; break; }
        if (r === 'ok') sub.sent[m.key] = now;
      }
      if (gone) await db.delete(key); else await db.setJSON(key, sub);
    } catch (e) { console.error('feil for abonnent', key.slice(0, 6), e?.message); }
  }
};

export const config = {schedule: '* * * * *'};
