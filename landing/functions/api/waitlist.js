// Cloudflare Pages Function: POST /api/waitlist
// Stores one sign-up per email in the WAITLIST KV namespace (bind it in the
// Pages project settings, or in wrangler.toml for local dev).
// List sign-ups with: npx wrangler kv key list --binding WAITLIST

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const clip = (value, max) => String(value ?? '').trim().slice(0, max);

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: 'Invalid JSON' }, { status: 400 });
  }

  // Honeypot: real visitors never fill the hidden field. Pretend success.
  if (clip(body.website, 200)) return Response.json({ ok: true });

  const email = clip(body.email, 254).toLowerCase();
  if (!EMAIL.test(email)) {
    return Response.json({ ok: false, error: 'Invalid email' }, { status: 400 });
  }
  if (!env.WAITLIST) {
    return Response.json(
      { ok: false, error: 'WAITLIST binding is not configured' },
      { status: 500 },
    );
  }

  const key = `signup:${email}`;
  const existing = await env.WAITLIST.get(key, 'json');
  // A repeat sign-up keeps earlier answers unless it brings new ones.
  const keep = (field, max) => clip(body[field], max) || existing?.[field] || '';
  const record = {
    email,
    building: keep('building', 2000),
    current: keep('current', 80),
    ref: keep('ref', 500),
    utm_source: keep('utm_source', 100),
    utm_campaign: keep('utm_campaign', 100),
    country: request.cf?.country ?? existing?.country ?? '',
    firstSeen: existing?.firstSeen ?? new Date().toISOString(),
    updated: new Date().toISOString(),
  };
  await env.WAITLIST.put(key, JSON.stringify(record));
  return Response.json({ ok: true });
}

export function onRequest() {
  return new Response('Method not allowed', {
    status: 405,
    headers: { allow: 'POST' },
  });
}
