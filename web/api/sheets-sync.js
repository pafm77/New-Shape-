/**
 * Vercel Serverless Function — Secure Admin-Only Google Sheets Sync Proxy
 *
 * Security controls:
 * 1. Verifies Firebase ID Token on the server via Firebase Identity Toolkit (accounts:lookup)
 *    and enforces Super-Admin email match before reading any remote sheet.
 * 2. Supports server-only environment secrets (GOOGLE_SHEETS_WEBAPP_URL + GOOGLE_SHEETS_SYNC_TOKEN)
 *    so credentials never have to be exposed to the browser bundle.
 * 3. Strictly validates any Apps Script URL against Google's official Apps Script host allowlist
 *    (https://script.google.com/macros/s/<id>/exec) to block SSRF.
 */

const SUPER_ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'pafm77pedrinho77@gmail.com').trim().toLowerCase();
const APPS_SCRIPT_URL_RE = /^https:\/\/script\.google\.com\/macros\/s\/[a-zA-Z0-9_-]+\/exec$/;

async function verifyFirebaseSuperAdmin(idToken) {
  if (!idToken || typeof idToken !== 'string' || idToken.length > 8192) {
    return { ok: false, status: 401, error: 'Token de autenticação em falta.' };
  }
  const apiKey = process.env.FIREBASE_WEB_API_KEY || process.env.VITE_FIREBASE_API_KEY || '';
  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      error: 'FIREBASE_WEB_API_KEY não configurada no servidor.',
    };
  }

  const lookupRes = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    }
  );

  if (!lookupRes.ok) {
    return { ok: false, status: 401, error: 'Sessão Firebase inválida ou expirada.' };
  }

  const payload = await lookupRes.json();
  const user = Array.isArray(payload?.users) ? payload.users[0] : null;
  const email = typeof user?.email === 'string' ? user.email.trim().toLowerCase() : '';
  if (!email || email !== SUPER_ADMIN_EMAIL) {
    return { ok: false, status: 403, error: 'Acesso reservado exclusivamente ao Administrador.' };
  }
  return { ok: true, uid: user.localId, email };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Método não permitido. Usa POST.' });
  }

  const authHeader = req.headers.authorization || '';
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const authCheck = await verifyFirebaseSuperAdmin(idToken);
  if (!authCheck.ok) {
    return res.status(authCheck.status).json({ ok: false, error: authCheck.error });
  }

  let body = {};
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
  } catch {
    return res.status(400).json({ ok: false, error: 'Corpo JSON inválido.' });
  }

  // Health/config probe (never leaks the actual secret token!)
  if (body.action === 'status') {
    return res.status(200).json({
      ok: true,
      serverConfigured: Boolean(
        process.env.GOOGLE_SHEETS_WEBAPP_URL && process.env.GOOGLE_SHEETS_SYNC_TOKEN
      ),
      defaultSheetName: process.env.GOOGLE_SHEETS_TAB_NAME || '',
    });
  }

  const envUrl = (process.env.GOOGLE_SHEETS_WEBAPP_URL || '').trim();
  const envToken = (process.env.GOOGLE_SHEETS_SYNC_TOKEN || '').trim();
  const requestedUrl = typeof body.scriptUrl === 'string' ? body.scriptUrl.trim() : '';
  const requestedToken = typeof body.syncToken === 'string' ? body.syncToken.trim() : '';
  const sheetName =
    typeof body.sheetName === 'string' && body.sheetName.trim()
      ? body.sheetName.trim().slice(0, 100)
      : (process.env.GOOGLE_SHEETS_TAB_NAME || '').trim();

  const targetUrl = requestedUrl || envUrl;
  const targetToken = requestedToken || envToken;

  if (!targetUrl || !APPS_SCRIPT_URL_RE.test(targetUrl)) {
    return res.status(400).json({
      ok: false,
      error:
        'URL do Google Apps Script inválido. Deve começar por https://script.google.com/macros/s/.../exec',
    });
  }

  if (!targetToken || targetToken.length < 8) {
    return res.status(400).json({
      ok: false,
      error: 'Token secreto em falta (mínimo 8 caracteres).',
    });
  }

  try {
    const upstream = await fetch(targetUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        token: targetToken,
        sheetName,
      }),
    });

    const rawText = await upstream.text();
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return res.status(502).json({
        ok: false,
        error:
          'O Google Apps Script não devolveu JSON válido. Confirma que está publicado como Aplicação Web (Executar como: Eu · Acesso: Qualquer pessoa).',
      });
    }

    if (!upstream.ok || !parsed?.ok) {
      return res.status(parsed?.status === 401 ? 401 : 502).json({
        ok: false,
        error: parsed?.error || 'Erro ao ler dados do Google Sheets.',
      });
    }

    return res.status(200).json({
      ok: true,
      viaServerProxy: true,
      sheetName: parsed.sheetName || sheetName,
      availableSheets: Array.isArray(parsed.availableSheets) ? parsed.availableSheets : [],
      headers: Array.isArray(parsed.headers) ? parsed.headers : [],
      rows: Array.isArray(parsed.rows) ? parsed.rows : [],
      fetchedAtMillis: Date.now(),
    });
  } catch (err) {
    return res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Falha de ligação ao Google Apps Script.',
    });
  }
}
