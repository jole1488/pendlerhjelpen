// Felles logikk for varslene. Ingen Netlify-avhengigheter her, så den kan testes lokalt.

export const CLIENT = 'jo-pendlerhjelpen';
const JP = 'https://api.entur.io/journey-planner/v3/graphql';
const MIN = 60000;
const QUERY = `query($from:String!,$to:String!,$dt:DateTime){trip(from:{place:$from},to:{place:$to},numTripPatterns:6,dateTime:$dt){tripPatterns{expectedStartTime expectedEndTime legs{mode aimedStartTime expectedStartTime aimedEndTime expectedEndTime realtime line{publicCode} fromPlace{name} toPlace{name} fromEstimatedCall{cancellation} situations{summary{value language}}}}}}`;

const MODE = {bus: 'Bussen', coach: 'Bussen', rail: 'Toget', metro: 'T-banen', tram: 'Trikken', water: 'Båten'};
const the = m => MODE[m] || 'Avgangen';
const short = n => String(n || '').replace(/ stasjon$/i, '');
const pickText = arr => (arr || []).find(v => /^n/.test(v.language || ''))?.value ?? arr?.[0]?.value ?? '';

// ---------- Tid i Oslo ----------
export function oslo(ms = Date.now()) {
  const f = new Intl.DateTimeFormat('en-GB', {timeZone: 'Europe/Oslo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23'});
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  const wd = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday);
  return {date: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute, wd};
}
// Tidspunkt (ms) for et gitt minutt etter midnatt på samme Oslo-dato som `ms`, pluss `addDays`.
export function osloAt(ms, minute, addDays = 0) {
  const o = oslo(ms);
  let t = ms - (ms % MIN) - o.min * MIN + addDays * 1440 * MIN + minute * MIN;
  t += (minute - oslo(t).min) * MIN;           // retter opp ved overgang til/fra sommertid
  return t;
}
export const hm = ms => new Intl.DateTimeFormat('nb-NO', {timeZone: 'Europe/Oslo', hour: '2-digit', minute: '2-digit'}).format(new Date(ms));

// ---------- Entur ----------
export async function trips(from, to, at, fetchFn = fetch) {
  const r = await fetchFn(JP, {method: 'POST', headers: {'Content-Type': 'application/json', 'ET-Client-Name': CLIENT},
    body: JSON.stringify({query: QUERY, variables: {from, to, dt: new Date(at).toISOString()}})});
  if (!r.ok) throw new Error('Entur ' + r.status);
  const list = (await r.json())?.data?.trip?.tripPatterns || [];
  return list.map(p => {
    const legs = (p.legs || []).filter(l => l.mode !== 'foot').map(l => ({
      mode: l.mode, code: l.line?.publicCode || '', from: l.fromPlace?.name || '', to: l.toPlace?.name || '',
      aimed: +new Date(l.aimedStartTime), start: +new Date(l.expectedStartTime), end: +new Date(l.expectedEndTime),
      cancelled: !!l.fromEstimatedCall?.cancellation,
      notes: (l.situations || []).map(s => pickText(s.summary)).filter(Boolean)}));
    return {start: legs[0]?.start, aimed: legs[0]?.aimed, end: +new Date(p.expectedEndTime), legs,
      notes: [...new Set(legs.flatMap(l => l.notes))]};
  }).filter(t => t.legs.length).sort((a, b) => a.start - b.start);
}
const late = t => Math.max(0, ...t.legs.map(l => Math.round((l.start - l.aimed) / MIN)));

// ---------- Hva skal sendes? ----------
// sub: {route:{from:{id,name},to:{id,name}}, tOut, tHome, days[7], vary, notif:{morning,home,eve,only}, lead, plans:{date:'home'|'early'}, sent:{}}
// Returnerer en liste med {key, title, body} som skal sendes nå. Nøkler som allerede er i sub.sent hoppes over.
export async function due(sub, now = Date.now(), fetchFn = fetch) {
  const o = oslo(now), out = [];
  const commute = wd => sub.vary ? wd < 5 : !!sub.days?.[wd];
  const add = (key, title, body) => { if (!sub.sent?.[key]) out.push({key, title, body}); };
  const plan = sub.plans?.[o.date] || '';

  for (const [dir, t0, on] of [['out', sub.tOut, sub.notif?.morning], ['home', sub.tHome, sub.notif?.home]]) {
    if (!on || !commute(o.wd)) continue;
    if (dir === 'out' && plan === 'home') continue;
    const lead = Math.max(0, sub.lead ?? 10);
    const from0 = dir === 'out' && plan === 'early' ? t0 - 45 : t0 - 10;
    // Bare sjekk Entur rundt reisetiden, ikke hele dagen
    if (o.min < from0 - lead - 5 || o.min > t0 + 60) continue;
    const [a, b] = dir === 'out' ? [sub.route.from, sub.route.to] : [sub.route.to, sub.route.from];
    const list = await trips(a.id, b.id, osloAt(now, from0), fetchFn);
    // Når et varsel er sendt for en avgang, holder vi oss til den avgangen resten av reisen
    const pick = sub.sent?.[`${o.date}:${dir}`];
    const t = pick ? list.find(x => x.aimed === pick) : list.find(x => x.aimed >= osloAt(now, from0) - MIN && x.start > now - MIN);
    if (!t) continue;
    const before = out.length;
    const first = t.legs[0], left = Math.round((first.start - now) / MIN), d = late(t), tag = `${o.date}:${dir}:${first.aimed}`;
    const next = t.legs[1];
    const via = next ? ` Rekker ${the(next.mode).toLowerCase()} ${hm(next.start)} fra ${short(next.from)}.` : ` Fremme ${hm(t.end)}.`;
    if (t.legs.some(l => l.cancelled)) {
      const alt = list.find(x => x !== t && x.start > now && !x.legs.some(l => l.cancelled));
      add(tag + ':cancel', `${the(first.mode)} ${hm(first.aimed)} er innstilt`, alt ? `Ta neste i stedet: ${hm(alt.start)}, fremme ${hm(alt.end)}.` : 'Sjekk appen for andre avganger.');
      if (out.length > before && !pick) out.push({key: `${o.date}:${dir}`, value: first.aimed, silent: true});
      continue;
    }
    if (d >= 5 && left <= lead + 20) add(tag + ':late' + Math.floor(d / 5), `${the(first.mode)} er ${d} min forsinket`, `Går ${hm(first.start)} i stedet for ${hm(first.aimed)}.${via}`);
    if (!sub.notif?.only && left <= lead && left >= -1) add(tag + ':go', `${the(first.mode)} går om ${Math.max(0, left)} min`, `Kl. ${hm(first.start)} fra ${short(first.from)}.${via}${d >= 2 ? ` ${d} min forsinket.` : ' I rute.'}`);
    if (out.length > before && !pick) out.push({key: `${o.date}:${dir}`, value: first.aimed, silent: true});
  }

  // Kveldssjekk kl. 21: bare hvis noe er unormalt i morgen
  if (sub.notif?.eve && o.min >= 21 * 60 && o.min < 21 * 60 + 10) {
    const tm = oslo(now + 1440 * MIN);
    if (commute(tm.wd)) {
      const [m, h] = await Promise.all([
        trips(sub.route.from.id, sub.route.to.id, osloAt(now, sub.tOut - 10, 1), fetchFn),
        trips(sub.route.to.id, sub.route.from.id, osloAt(now, sub.tHome - 10, 1), fetchFn)]);
      const bad = [...m.slice(0, 2), ...h.slice(0, 2)];
      const note = bad.flatMap(t => t.notes)[0];
      const cancel = bad.some(t => t.legs.some(l => l.cancelled));
      if (note || cancel) add(`${o.date}:eve`, 'Avvik på reisen i morgen', (note ? note.replace(/[.!]?$/, '.') : 'Innstilte avganger i morgen tidlig.') + ' Åpne appen for å velge hjemmekontor eller tidligere avgang.');
    }
  }
  return out;
}

// Fjern gamle "sendt"-merker (eldre enn to dager)
export function prune(sent, now = Date.now()) {
  const keep = new Set([oslo(now).date, oslo(now - 1440 * MIN).date]);
  return Object.fromEntries(Object.entries(sent || {}).filter(([k]) => keep.has(k.slice(0, 10))));
}
