import * as webpush from 'web-push';
import {getStore} from '@netlify/blobs';
import {createHash} from 'node:crypto';

export const store = () => getStore('varsler');
export const keyOf = endpoint => createHash('sha256').update(String(endpoint)).digest('hex').slice(0, 32);

export function vapid() {
  const pub = process.env.VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return null;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'https://pendlerhjelpen.netlify.app', pub, priv);
  return pub;
}

// Sender ett varsel. Returnerer 'ok', 'gone' (abonnementet finnes ikke lenger) eller 'error'.
export async function send(subscription, msg) {
  try {
    await webpush.sendNotification(subscription, JSON.stringify(msg), {TTL: 600, urgency: 'high'});
    return 'ok';
  } catch (e) {
    if (e?.statusCode === 404 || e?.statusCode === 410) return 'gone';
    console.error('push feilet', e?.statusCode, e?.body || e?.message);
    return 'error';
  }
}
