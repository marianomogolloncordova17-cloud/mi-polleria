import { getLimaDateYYYYMMDD, jsonResponse, verifyAdminRequest } from "../_utils.js";

const TTL_90_DIAS = 7776000;
const ESTADOS_VALIDOS = ["pendiente", "confirmado", "anulado"];
const METODOS_VALIDOS = ["Yape", "Plin", "Efectivo", "Tarjeta", "Por confirmar"];

function esFechaValida(fecha) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(fecha || ""));
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const authError = verifyAdminRequest(request, env);
  if (authError) return authError;

  const url = new URL(request.url);
  const fecha = (url.searchParams.get("fecha") || getLimaDateYYYYMMDD()).trim();

  if (!esFechaValida(fecha)) {
    return jsonResponse({ error: "Formato de fecha inválido (use YYYY-MM-DD)." }, 400);
  }

  const guardados = await env.CATALOGO_KV.get(`pedidos:${fecha}`, "json");
  const pedidos = Array.isArray(guardados) ? guardados : [];

  return jsonResponse({ fecha, pedidos }, 200, {
    "Cache-Control": "no-store"
  });
}

export async function onRequestPatch(context) {
  const { request, env } = context;
  const authError = verifyAdminRequest(request, env);
  if (authError) return authError;

  let payload;
  try {
    payload = await request.json();
  } catch (e) {
    return jsonResponse({ error: "Cuerpo JSON inválido." }, 400);
  }

  const fecha = String((payload && payload.fecha) || getLimaDateYYYYMMDD()).trim();
  const id = String((payload && payload.id) || "").trim();

  if (!esFechaValida(fecha)) {
    return jsonResponse({ error: "Formato de fecha inválido (use YYYY-MM-DD)." }, 400);
  }

  if (!id) {
    return jsonResponse({ error: "Falta el 'id' del pedido." }, 400);
  }

  if (payload.estado !== undefined && !ESTADOS_VALIDOS.includes(payload.estado)) {
    return jsonResponse({ error: "Estado inválido. Use: pendiente, confirmado o anulado." }, 400);
  }

  if (payload.metodoPago !== undefined && !METODOS_VALIDOS.includes(payload.metodoPago)) {
    return jsonResponse({ error: "Método de pago inválido." }, 400);
  }

  const kvKey = `pedidos:${fecha}`;
  const guardados = await env.CATALOGO_KV.get(kvKey, "json");
  const pedidos = Array.isArray(guardados) ? guardados : [];

  const indice = pedidos.findIndex((p) => p && p.id === id);
  if (indice === -1) {
    return jsonResponse({ error: "Pedido no encontrado para esa fecha." }, 404);
  }

  if (payload.estado !== undefined) {
    pedidos[indice].estado = payload.estado;
  }
  if (payload.metodoPago !== undefined) {
    pedidos[indice].metodoPago = payload.metodoPago;
  }

  await env.CATALOGO_KV.put(kvKey, JSON.stringify(pedidos), {
    expirationTtl: TTL_90_DIAS
  });

  return jsonResponse({ ok: true, fecha, pedido: pedidos[indice] }, 200, {
    "Cache-Control": "no-store"
  });
}
