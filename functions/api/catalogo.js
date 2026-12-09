import { DEFAULT_DEMO_CATALOGO } from "./_default-demo.js";
import { getLimaTimeISO, jsonResponse } from "./_utils.js";

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const localId = (url.searchParams.get("local") || "demo").trim();
  const esFresh = url.searchParams.get("fresh") === "1";

  if (!/^[a-zA-Z0-9_-]{1,40}$/.test(localId)) {
    return jsonResponse({ error: "Identificador de local inválido." }, 400, {
      "Cache-Control": "no-store"
    });
  }

  let catalogo = null;
  let fuente = "kv";

  if (env && env.CATALOGO_KV) {
    try {
      const guardado = await env.CATALOGO_KV.get("local:" + localId, "json");
      if (guardado && typeof guardado === "object") {
        catalogo = guardado;
      }
    } catch (e) {
      // Si KV falla temporalmente, caer a fallback cuando sea demo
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

  const cacheHeader = esFresh
    ? "no-store"
    : "public, max-age=20, stale-while-revalidate=60";

  return jsonResponse(
    {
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
