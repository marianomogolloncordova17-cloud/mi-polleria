import { DEFAULT_DEMO_CATALOGO } from "../_default-demo.js";
import { getLimaTimeISO, jsonResponse, sanitizeLocalId, verifyAdminRequest } from "../_utils.js";

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const localId = sanitizeLocalId(url.searchParams.get("local"));

  const auth = await verifyAdminRequest(request, env, localId);
  if (!auth.ok) return auth.errorResponse;

  let catalogo = await env.CATALOGO_KV.get(`catalogo:${localId}`, "json");
  if (!catalogo && localId === "demo") {
    catalogo = (await env.CATALOGO_KV.get("local:demo", "json")) || DEFAULT_DEMO_CATALOGO;
  }

  if (!catalogo) {
    return jsonResponse({ error: "Local no encontrado en KV." }, 404, {
      "Cache-Control": "no-store"
    });
  }

  const saasConfig = await env.CATALOGO_KV.get(`saas_config:${localId}`, "json");
  const configPublica = saasConfig
    ? {
        local: saasConfig.local,
        nombre: saasConfig.nombre,
        activo: saasConfig.activo !== false,
        colorPrimario: saasConfig.colorPrimario || "#C8102E",
        logo: saasConfig.logo || ""
      }
    : null;

  return jsonResponse(
    {
      ok: true,
      role: auth.role,
      localId,
      catalogo,
      saasConfig: configPublica
    },
    200,
    { "Cache-Control": "no-store" }
  );
}

export async function onRequestPut(context) {
  const { request, env } = context;
  const url = new URL(request.url);

  let payload;
  try {
    payload = await request.json();
  } catch (e) {
    return jsonResponse({ error: "Cuerpo JSON inválido." }, 400);
  }

  const localId = sanitizeLocalId(
    url.searchParams.get("local") || (payload && (payload.localId || payload.local || payload.id))
  );

  const auth = await verifyAdminRequest(request, env, localId);
  if (!auth.ok) return auth.errorResponse;

  const catalogo = (payload && payload.catalogo) ? payload.catalogo : payload;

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

  catalogo.id = localId;

  await env.CATALOGO_KV.put(`catalogo:${localId}`, JSON.stringify(catalogo));

  return jsonResponse({
    ok: true,
    role: auth.role,
    localId,
    updatedAt: getLimaTimeISO()
  });
}
