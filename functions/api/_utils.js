function getLimaDateObj(nowMs = Date.now()) {
  return new Date(nowMs - 5 * 60 * 60 * 1000);
}

export function sanitizeLocalId(raw) {
  const limpio = String(raw || "").trim().toLowerCase();
  if (/^[a-z0-9-]{2,32}$/.test(limpio)) {
    return limpio;
  }
  return "demo";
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

export function getLimaTimeISOWithMs(nowMs = Date.now()) {
  const d = getLimaDateObj(nowMs);
  const pad = (n) => (n < 10 ? "0" : "") + n;
  const pad3 = (n) => String(n).padStart(3, "0");
  return (
    getLimaDateYYYYMMDD(nowMs) +
    "T" +
    pad(d.getUTCHours()) +
    ":" +
    pad(d.getUTCMinutes()) +
    ":" +
    pad(d.getUTCSeconds()) +
    "." +
    pad3(d.getUTCMilliseconds()) +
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

export async function verifyAdminRequest(request, env, localId = "demo") {
  if (!env || !env.ADMIN_PIN) {
    return {
      ok: false,
      errorResponse: jsonResponse(
        { error: "Variable de entorno ADMIN_PIN no configurada en Cloudflare Pages." },
        500
      )
    };
  }
  if (!env.CATALOGO_KV) {
    return {
      ok: false,
      errorResponse: jsonResponse(
        { error: "Namespace KV CATALOGO_KV no vinculado en Cloudflare Pages." },
        500
      )
    };
  }

  const authHeader = request.headers.get("Authorization") || "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const pinRecibido = match ? match[1].trim() : "";

  if (!pinRecibido) {
    return {
      ok: false,
      errorResponse: jsonResponse({ error: "PIN de administrador requerido." }, 401)
    };
  }

  if (pinRecibido === String(env.ADMIN_PIN).trim()) {
    return { ok: true, role: "superadmin" };
  }

  const localSanitizado = sanitizeLocalId(localId);
  try {
    const cfg = await env.CATALOGO_KV.get(`saas_config:${localSanitizado}`, "json");
    if (
      cfg &&
      typeof cfg.pin === "string" &&
      cfg.pin.trim() !== "" &&
      pinRecibido === cfg.pin.trim()
    ) {
      return { ok: true, role: "owner" };
    }
  } catch (e) {
    // Ignorar fallo de lectura de config y denegar acceso
  }

  return {
    ok: false,
    errorResponse: jsonResponse({ error: "PIN de administrador incorrecto." }, 401)
  };
}
