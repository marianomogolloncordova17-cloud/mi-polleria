function getLimaDateObj(nowMs = Date.now()) {
  return new Date(nowMs - 5 * 60 * 60 * 1000);
}

export function getLimaDateYYYYMMDD(nowMs = Date.now()) {
  const d = getLimaDateObj(nowMs);
  const pad = (n) => (n < 10 ? "0" : "") + n;
  return (
    d.getUTCFullYear() +
    "-" +
    pad(d.getUTCMonth() + 1) +
    "-" +
    pad(d.getUTCDate())
  );
}

export function getLimaTimeHHMM(nowMs = Date.now()) {
  const d = getLimaDateObj(nowMs);
  const pad = (n) => (n < 10 ? "0" : "") + n;
  return pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes());
}

export function getLimaTimeISO(nowMs = Date.now()) {
  const d = getLimaDateObj(nowMs);
  const pad = (n) => (n < 10 ? "0" : "") + n;
  return (
    getLimaDateYYYYMMDD(nowMs) +
    "T" +
    pad(d.getUTCHours()) +
    ":" +
    pad(d.getUTCMinutes()) +
    ":" +
    pad(d.getUTCSeconds()) +
    "-05:00"
  );
}

export function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...extraHeaders
    }
  });
}

export function verifyAdminRequest(request, env) {
  if (!env || !env.ADMIN_PIN) {
    return jsonResponse(
      { error: "Variable de entorno ADMIN_PIN no configurada en Cloudflare Pages." },
      500
    );
  }
  if (!env.CATALOGO_KV) {
    return jsonResponse(
      { error: "Namespace KV CATALOGO_KV no vinculado en Cloudflare Pages." },
      500
    );
  }
  const authHeader = request.headers.get("Authorization") || "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const pinRecibido = match ? match[1].trim() : "";

  if (!pinRecibido || pinRecibido !== String(env.ADMIN_PIN).trim()) {
    return jsonResponse({ error: "PIN de administrador incorrecto." }, 401);
  }
  return null;
}
