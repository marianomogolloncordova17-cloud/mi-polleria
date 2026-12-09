import { getLimaTimeISOWithMs, jsonResponse } from "./_utils.js";

async function sha256Hex16(texto) {
  const bytes = new TextEncoder().encode(texto);
  const hashBuffer = await crypto.subtle.digest("SHA-256", bytes);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 16);
}

function sanitizarTexto(raw) {
  return String(raw || "")
    .replace(/<[^>]*>/g, "")
    .replace(/[<>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

async function validarLocalActivo(rawLocal, env) {
  let localId = "demo";
  if (rawLocal !== null && rawLocal !== undefined && String(rawLocal).trim() !== "") {
    const norm = String(rawLocal).trim().toLowerCase();
    if (!/^[a-z0-9-]{2,32}$/.test(norm)) {
      return {
        errorResponse: jsonResponse(
          { ok: false, error: "Identificador de local inválido." },
          400,
          { "Cache-Control": "no-store" }
        )
      };
    }
    localId = norm;
  }

  if (env && env.CATALOGO_KV) {
    const saasCfg = await env.CATALOGO_KV.get(`saas_config:${localId}`, "json");
    if (saasCfg && saasCfg.activo === false) {
      return {
        errorResponse: jsonResponse(
          { ok: false, error: "Este restaurante está temporalmente pausado." },
          403,
          { "Cache-Control": "no-store" }
        )
      };
    }
    if (localId !== "demo" && !saasCfg) {
      const catExiste = await env.CATALOGO_KV.get(`catalogo:${localId}`, "json");
      if (!catExiste) {
        return {
          errorResponse: jsonResponse(
            { ok: false, error: "Restaurante no encontrado." },
            404,
            { "Cache-Control": "no-store" }
          )
        };
      }
    }
  }

  return { localId };
}

export async function onRequestGet(context) {
  const { request, env } = context;

  if (!env || !env.PEDIDOS_DB) {
    return jsonResponse({ ok: false, error: "Base de datos D1 PEDIDOS_DB no vinculada." }, 500);
  }

  const url = new URL(request.url);
  const check = await validarLocalActivo(url.searchParams.get("local"), env);
  if (check.errorResponse) return check.errorResponse;
  const localId = check.localId;

  const res = await env.PEDIDOS_DB.prepare(
    `SELECT id, autor, estrellas, comentario, created_at
     FROM resenas
     WHERE local_id = ?
     ORDER BY created_at DESC
     LIMIT 30`
  )
    .bind(localId)
    .all();

  const resenas = Array.isArray(res && res.results) ? res.results : [];
  const total = resenas.length;
  const suma = resenas.reduce((acc, r) => acc + (Number(r.estrellas) || 0), 0);
  const promedio = total > 0 ? Number((suma / total).toFixed(1)) : 0;

  const esFresh = url.searchParams.get("fresh") === "1";

  return jsonResponse(
    {
      ok: true,
      local: localId,
      promedio,
      total,
      resenas
    },
    200,
    {
      "Cache-Control": esFresh ? "no-store" : "public, max-age=15, stale-while-revalidate=30"
    }
  );
}

export async function onRequestPost(context) {
  const { request, env } = context;

  if (!env || !env.PEDIDOS_DB) {
    return jsonResponse({ ok: false, error: "Base de datos D1 PEDIDOS_DB no vinculada." }, 500);
  }

  let payload;
  try {
    payload = await request.json();
  } catch (e) {
    return jsonResponse({ ok: false, error: "JSON inválido." }, 400);
  }

  if (!payload || typeof payload !== "object") {
    return jsonResponse({ ok: false, error: "Datos de reseña inválidos." }, 400);
  }

  // Trampa Honeypot anti-bots
  const hp1 = typeof payload.website === "string" ? payload.website.trim() : "";
  const hp2 = typeof payload.hp_field === "string" ? payload.hp_field.trim() : "";
  if (hp1 !== "" || hp2 !== "") {
    return jsonResponse({ ok: false, error: "Solicitud rechazada." }, 400, {
      "Cache-Control": "no-store"
    });
  }

  const url = new URL(request.url);
  const rawLocal = payload.local !== undefined ? payload.local : url.searchParams.get("local");
  const check = await validarLocalActivo(rawLocal, env);
  if (check.errorResponse) return check.errorResponse;
  const localId = check.localId;

  const estrellas = Number(payload.estrellas);
  if (!Number.isInteger(estrellas) || estrellas < 1 || estrellas > 5) {
    return jsonResponse(
      { ok: false, error: "Selecciona una calificación entre 1 y 5 estrellas." },
      400,
      { "Cache-Control": "no-store" }
    );
  }

  const autorLimpio = sanitizarTexto(payload.autor).slice(0, 40);
  const autor = autorLimpio || "Cliente verificado";

  const comentario = sanitizarTexto(payload.comentario);
  if (comentario.length < 5 || comentario.length > 180) {
    return jsonResponse(
      { ok: false, error: "Tu comentario debe tener entre 5 y 180 caracteres." },
      400,
      { "Cache-Control": "no-store" }
    );
  }

  // Anti-spam multicapa en servidor
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const ua = request.headers.get("User-Agent") || "ua";
  const ipHash = await sha256Hex16(`${ip}:${localId}`);
  const fingerprint = await sha256Hex16(`${ipHash}:${ua}`);

  const nowMs = Date.now();
  const hace10Min = getLimaTimeISOWithMs(nowMs - 10 * 60 * 1000);
  const hace1Hora = getLimaTimeISOWithMs(nowMs - 60 * 60 * 1000);
  const hace24Horas = getLimaTimeISOWithMs(nowMs - 24 * 60 * 60 * 1000);

  const rFp = await env.PEDIDOS_DB.prepare(
    "SELECT COUNT(*) AS cnt FROM resenas WHERE local_id = ? AND fingerprint = ? AND created_at >= ?"
  )
    .bind(localId, fingerprint, hace10Min)
    .first();
  if (rFp && Number(rFp.cnt) > 0) {
    return jsonResponse(
      { ok: false, error: "Ya enviaste una opinión hace poco. ¡Gracias por compartir!" },
      429,
      { "Cache-Control": "no-store" }
    );
  }

  const rIp = await env.PEDIDOS_DB.prepare(
    "SELECT COUNT(*) AS cnt FROM resenas WHERE local_id = ? AND ip_hash = ? AND created_at >= ?"
  )
    .bind(localId, ipHash, hace1Hora)
    .first();
  if (rIp && Number(rIp.cnt) >= 5) {
    return jsonResponse(
      { ok: false, error: "Se alcanzó el límite temporal de reseñas desde esta red. Intenta más tarde." },
      429,
      { "Cache-Control": "no-store" }
    );
  }

  const rDup = await env.PEDIDOS_DB.prepare(
    "SELECT COUNT(*) AS cnt FROM resenas WHERE local_id = ? AND LOWER(comentario) = LOWER(?) AND created_at >= ?"
  )
    .bind(localId, comentario, hace24Horas)
    .first();
  if (rDup && Number(rDup.cnt) > 0) {
    return jsonResponse(
      { ok: false, error: "Este comentario ya fue registrado recientemente." },
      429,
      { "Cache-Control": "no-store" }
    );
  }

  const id = crypto.randomUUID();
  const createdAt = getLimaTimeISOWithMs(nowMs);

  await env.PEDIDOS_DB.prepare(
    `INSERT INTO resenas (id, local_id, autor, estrellas, comentario, fingerprint, ip_hash, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(id, localId, autor, estrellas, comentario, fingerprint, ipHash, createdAt)
    .run();

  // Poda automática de ventana deslizante (máximo 30 reseñas por local)
  await env.PEDIDOS_DB.prepare(
    `DELETE FROM resenas
     WHERE local_id = ?
       AND id NOT IN (
         SELECT id FROM resenas WHERE local_id = ? ORDER BY created_at DESC LIMIT 30
       )`
  )
    .bind(localId, localId)
    .run();

  const stats = await env.PEDIDOS_DB.prepare(
    "SELECT COUNT(*) AS total, AVG(estrellas) AS promedio FROM resenas WHERE local_id = ?"
  )
    .bind(localId)
    .first();

  const total = stats ? Number(stats.total) || 0 : 1;
  const promedio = stats && stats.promedio ? Number(Number(stats.promedio).toFixed(1)) : estrellas;

  return jsonResponse(
    {
      ok: true,
      resena: { id, autor, estrellas, comentario, created_at: createdAt },
      promedio,
      total
    },
    201,
    { "Cache-Control": "no-store" }
  );
}
