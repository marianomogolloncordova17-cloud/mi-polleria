import { getLimaTimeISO, jsonResponse } from "../_utils.js";

export async function onRequestPut(context) {
  const { request, env } = context;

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

  let payload;
  try {
    payload = await request.json();
  } catch (e) {
    return jsonResponse({ error: "Cuerpo JSON inválido." }, 400);
  }

  const localId = String((payload && payload.localId) || (payload && payload.id) || "demo").trim();
  const catalogo = (payload && payload.catalogo) ? payload.catalogo : payload;

  if (!/^[a-zA-Z0-9_-]{1,40}$/.test(localId)) {
    return jsonResponse({ error: "localId inválido." }, 400);
  }

  if (
    !catalogo ||
    typeof catalogo !== "object" ||
    typeof catalogo.nombre !== "string" ||
    !Array.isArray(catalogo.menu) ||
    catalogo.menu.length === 0
  ) {
    return jsonResponse(
      { error: "El catálogo debe incluir 'nombre' y una lista no vacía 'menu'." },
      400
    );
  }

  if (catalogo.whatsappCaja !== undefined) {
    const waLimpio = String(catalogo.whatsappCaja).replace(/\D/g, "");
    if (waLimpio.length < 11 || waLimpio.length > 15) {
      return jsonResponse(
        { error: "El número de WhatsApp debe tener entre 11 y 15 dígitos (ej. 51929280327)." },
        400
      );
    }
    catalogo.whatsappCaja = waLimpio;
  }

  await env.CATALOGO_KV.put("local:" + localId, JSON.stringify(catalogo));

  return jsonResponse({
    ok: true,
    localId,
    updatedAt: getLimaTimeISO()
  });
}
