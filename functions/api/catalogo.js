import { DEFAULT_DEMO_CATALOGO } from "./_default-demo.js";
import { getLimaTimeISO, jsonResponse, sanitizeLocalId } from "./_utils.js";

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const localId = sanitizeLocalId(url.searchParams.get("local"));
  const esFresh = url.searchParams.get("fresh") === "1";

  let saasConfig = null;
  let catalogo = null;
  let fuente = "kv";

  if (env && env.CATALOGO_KV) {
    try {
      saasConfig = await env.CATALOGO_KV.get(`saas_config:${localId}`, "json");
    } catch (e) {
      saasConfig = null;
    }

    if (saasConfig && saasConfig.activo === false) {
      return jsonResponse(
        {
          activo: false,
          local: localId,
          nombre: saasConfig.nombre || localId,
          mensaje: "Esta carta digital está temporalmente pausada."
        },
        200,
        { "Cache-Control": "no-store" }
      );
    }

    try {
      catalogo = await env.CATALOGO_KV.get(`catalogo:${localId}`, "json");
      if (!catalogo && localId === "demo") {
        // Compatibilidad con clave previa local:demo
        catalogo = await env.CATALOGO_KV.get("local:demo", "json");
      }
    } catch (e) {
      catalogo = null;
    }
  }

  if (!catalogo) {
    if (localId === "demo") {
      catalogo = DEFAULT_DEMO_CATALOGO;
      fuente = "default";
    } else {
      return jsonResponse({ error: "Local no encontrado en KV." }, 404, {
        "Cache-Control": "no-store"
      });
    }
  }

  const colorPrimario =
    (saasConfig && saasConfig.colorPrimario) ||
    (catalogo.colores && catalogo.colores.primario) ||
    "#C8102E";
  const logo =
    (saasConfig && saasConfig.logo) ||
    catalogo.logoUrl ||
    "";

  const cacheHeader = esFresh
    ? "no-store"
    : "public, max-age=20, stale-while-revalidate=60";

  return jsonResponse(
    {
      activo: true,
      local: localId,
      colorPrimario,
      logo,
      serverTimeISO: getLimaTimeISO(),
      fuente,
      catalogo
    },
    200,
    {
      "Cache-Control": cacheHeader
    }
  );
}
