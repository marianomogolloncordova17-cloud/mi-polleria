import { DEFAULT_DEMO_CATALOGO } from "../_default-demo.js";
import { getLimaTimeISO, jsonResponse, sanitizeLocalId, verifyAdminRequest } from "../_utils.js";

function crearPlantillaBase(localId, nombre, whatsappCaja, colorPrimario) {
  const clon = JSON.parse(JSON.stringify(DEFAULT_DEMO_CATALOGO));
  clon.id = localId;
  clon.nombre = nombre;
  clon.logoUrl = "";
  clon.whatsappCaja = whatsappCaja;
  clon.whatsappCocina = "";
  clon.colores = {
    primario: colorPrimario || "#e63946",
    fondo: "#FFF8F0",
    texto: "#222222"
  };
  clon.marketing = {
    kicker: "Carta digital · Pide desde tu mesa",
    eslogan: `El auténtico sabor de *${nombre}*`,
    subeslogan: "Arma tu pedido abajo y envíalo por WhatsApp. Tu pedido estará listo en minutos.",
    chips: ["🔥 Recién preparado", "⚡ Pedido rápido"],
    promoDia: {
      activa: false,
      diasActivos: [4, 5, 6, 0],
      titulo: "Promo del Día",
      detalle: "1/8 Pollo + Vaso de Chicha",
      precio: 12,
      precioAntes: 14,
      itemId: "promo-relampago",
      horaFin: 23
    },
    recompensa: {
      meta: 45,
      premio: "Bebida helada de cortesía"
    },
    pagos: ["YAPE", "PLIN", "EFECTIVO"]
  };
  return clon;
}

async function exigirSuperAdmin(request, env) {
  const auth = await verifyAdminRequest(request, env, "demo");
  if (!auth.ok) return { errorResponse: auth.errorResponse };
  if (auth.role !== "superadmin") {
    return {
      errorResponse: jsonResponse(
        { error: "Acceso exclusivo para Super-Admin." },
        403
      )
    };
  }
  return { ok: true };
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const guard = await exigirSuperAdmin(request, env);
  if (guard.errorResponse) return guard.errorResponse;

  const indiceRaw = await env.CATALOGO_KV.get("saas:locales", "json");
  const slugs = Array.isArray(indiceRaw) && indiceRaw.length > 0 ? indiceRaw : ["demo"];
  if (!slugs.includes("demo")) slugs.unshift("demo");

  const locales = [];
  for (const slug of slugs) {
    const cfg = await env.CATALOGO_KV.get(`saas_config:${slug}`, "json");
    if (cfg) {
      locales.push({
        local: cfg.local || slug,
        nombre: cfg.nombre || slug,
        activo: cfg.activo !== false,
        colorPrimario: cfg.colorPrimario || "#C8102E",
        logo: cfg.logo || "",
        hasPin: Boolean(cfg.pin && String(cfg.pin).trim() !== ""),
        createdAt: cfg.createdAt || null
      });
    } else if (slug === "demo") {
      locales.push({
        local: "demo",
        nombre: DEFAULT_DEMO_CATALOGO.nombre,
        activo: true,
        colorPrimario: DEFAULT_DEMO_CATALOGO.colores.primario,
        logo: DEFAULT_DEMO_CATALOGO.logoUrl,
        hasPin: false,
        createdAt: null
      });
    }
  }

  return jsonResponse({ ok: true, locales }, 200, {
    "Cache-Control": "no-store"
  });
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const guard = await exigirSuperAdmin(request, env);
  if (guard.errorResponse) return guard.errorResponse;

  let payload;
  try {
    payload = await request.json();
  } catch (e) {
    return jsonResponse({ error: "Cuerpo JSON inválido." }, 400);
  }

  const rawSlug = String((payload && payload.local) || "").trim().toLowerCase();
  if (!/^[a-z0-9-]{2,32}$/.test(rawSlug)) {
    return jsonResponse(
      { error: "El slug 'local' debe tener 2–32 caracteres (minúsculas, números o guiones)." },
      400
    );
  }

  const localId = sanitizeLocalId(rawSlug);
  const nombre = String((payload && payload.nombre) || "").trim();
  if (!nombre) {
    return jsonResponse({ error: "Falta el nombre del restaurante." }, 400);
  }

  const waLimpio = String((payload && payload.whatsappCaja) || "").replace(/\D/g, "");
  if (waLimpio.length < 11 || waLimpio.length > 15) {
    return jsonResponse(
      { error: "El WhatsApp debe tener entre 11 y 15 dígitos (ej. 51929280327)." },
      400
    );
  }

  const pin = String((payload && payload.pin) || "").trim();
  const colorPrimario = String((payload && payload.colorPrimario) || "#e63946").trim();
  const logo = String((payload && payload.logo) || "").trim();

  const existente = await env.CATALOGO_KV.get(`saas_config:${localId}`, "json");
  if (existente) {
    return jsonResponse({ error: `El local '${localId}' ya existe.` }, 409);
  }

  const config = {
    local: localId,
    nombre,
    activo: true,
    pin,
    colorPrimario,
    logo,
    createdAt: getLimaTimeISO()
  };

  const catalogo = crearPlantillaBase(localId, nombre, waLimpio, colorPrimario);

  const indiceRaw = await env.CATALOGO_KV.get("saas:locales", "json");
  const slugs = Array.isArray(indiceRaw) && indiceRaw.length > 0 ? indiceRaw : ["demo"];
  if (!slugs.includes(localId)) slugs.push(localId);

  await Promise.all([
    env.CATALOGO_KV.put(`saas_config:${localId}`, JSON.stringify(config)),
    env.CATALOGO_KV.put(`catalogo:${localId}`, JSON.stringify(catalogo)),
    env.CATALOGO_KV.put("saas:locales", JSON.stringify(slugs))
  ]);

  return jsonResponse(
    {
      ok: true,
      config: {
        local: config.local,
        nombre: config.nombre,
        activo: config.activo,
        colorPrimario: config.colorPrimario,
        logo: config.logo,
        hasPin: Boolean(config.pin),
        createdAt: config.createdAt
      }
    },
    201,
    { "Cache-Control": "no-store" }
  );
}

export async function onRequestPatch(context) {
  const { request, env } = context;
  const guard = await exigirSuperAdmin(request, env);
  if (guard.errorResponse) return guard.errorResponse;

  let payload;
  try {
    payload = await request.json();
  } catch (e) {
    return jsonResponse({ error: "Cuerpo JSON inválido." }, 400);
  }

  const localId = sanitizeLocalId(payload && payload.local);
  let cfg = await env.CATALOGO_KV.get(`saas_config:${localId}`, "json");

  if (!cfg) {
    if (localId === "demo") {
      cfg = {
        local: "demo",
        nombre: DEFAULT_DEMO_CATALOGO.nombre,
        activo: true,
        pin: "",
        colorPrimario: DEFAULT_DEMO_CATALOGO.colores.primario,
        logo: DEFAULT_DEMO_CATALOGO.logoUrl,
        createdAt: getLimaTimeISO()
      };
    } else {
      return jsonResponse({ error: "Local no encontrado." }, 404);
    }
  }

  if (typeof payload.activo === "boolean") cfg.activo = payload.activo;
  if (typeof payload.pin === "string") cfg.pin = payload.pin.trim();
  if (typeof payload.nombre === "string" && payload.nombre.trim()) cfg.nombre = payload.nombre.trim();
  if (typeof payload.colorPrimario === "string" && payload.colorPrimario.trim()) {
    cfg.colorPrimario = payload.colorPrimario.trim();
  }
  if (typeof payload.logo === "string") cfg.logo = payload.logo.trim();

  await env.CATALOGO_KV.put(`saas_config:${localId}`, JSON.stringify(cfg));

  // Asegurar que el local esté en saas:locales
  const indiceRaw = await env.CATALOGO_KV.get("saas:locales", "json");
  const slugs = Array.isArray(indiceRaw) && indiceRaw.length > 0 ? indiceRaw : ["demo"];
  if (!slugs.includes(localId)) {
    slugs.push(localId);
    await env.CATALOGO_KV.put("saas:locales", JSON.stringify(slugs));
  }

  return jsonResponse(
    {
      ok: true,
      config: {
        local: cfg.local,
        nombre: cfg.nombre,
        activo: cfg.activo !== false,
        colorPrimario: cfg.colorPrimario,
        logo: cfg.logo,
        hasPin: Boolean(cfg.pin),
        createdAt: cfg.createdAt
      }
    },
    200,
    { "Cache-Control": "no-store" }
  );
}
