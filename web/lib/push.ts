import * as webpush from "web-push";
import { q } from "./db";

const SUBJECT = "mailto:" + (process.env.CONTACT_EMAIL ?? "nogometdokle@gmail.com").trim();

// VAPID ključeve generira aplikacija jednom i čuva ih u bazi (privatni ključ nikad ne napušta poslužitelj).
export async function vapid(): Promise<{ publicKey: string; privateKey: string }> {
  let r = await q<{ public_key: string; private_key: string }>("select public_key, private_key from push_config where id = 1");
  if (!r[0]) {
    const k = webpush.generateVAPIDKeys();
    await q("insert into push_config(id, public_key, private_key) values (1, $1, $2) on conflict (id) do nothing", [k.publicKey, k.privateKey]);
    r = await q<{ public_key: string; private_key: string }>("select public_key, private_key from push_config where id = 1");
  }
  return { publicKey: r[0].public_key, privateKey: r[0].private_key };
}

export type Sub = { endpoint: string; p256dh: string; auth: string };

export async function sendAll(subs: Sub[], payload: { title: string; body: string; url: string }) {
  const k = await vapid();
  webpush.setVapidDetails(SUBJECT, k.publicKey, k.privateKey);
  const data = JSON.stringify(payload);
  let sent = 0, failed = 0;
  const dead: string[] = [];
  for (let i = 0; i < subs.length; i += 25) {
    await Promise.all(subs.slice(i, i + 25).map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, data, { TTL: 6 * 3600 });
        sent++;
      } catch (e) {
        failed++;
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) dead.push(s.endpoint);
      }
    }));
  }
  if (dead.length) await q("delete from push_subs where endpoint = any($1)", [dead]);
  return { sent, failed, removed: dead.length };
}

// Personalizirano slanje: svaka pretplata dobiva vlastiti sadržaj.
export async function sendEach(items: { sub: Sub; payload: { title: string; body: string; url: string } }[]) {
  const k = await vapid();
  webpush.setVapidDetails(SUBJECT, k.publicKey, k.privateKey);
  let sent = 0, failed = 0;
  const dead: string[] = [];
  for (let i = 0; i < items.length; i += 25) {
    await Promise.all(items.slice(i, i + 25).map(async ({ sub, payload }) => {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload), { TTL: 3 * 3600 });
        sent++;
      } catch (e) {
        failed++;
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) dead.push(sub.endpoint);
      }
    }));
  }
  if (dead.length) await q("delete from push_subs where endpoint = any($1)", [dead]);
  return { sent, failed, removed: dead.length };
}
