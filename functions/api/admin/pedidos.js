import {
  getLimaDateYYYYMMDD,
  jsonResponse,
  sanitizeLocalId,
  verifyAdminRequest
} from "../_utils.js";

const ESTADOS_VALIDOS = ["pendiente", "confirmado", "anulado"];
const METODOS_VALIDOS = ["Yape", "Plin", "Efectivo", "Tarjeta", "Por confirmar"];
const MS_90_DIAS = 90 * 24 * 60 * 60 * 1000;

function esFechaValida(fecha) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(fecha || ""));
}

function parsearItemsJson(raw) {
  if (!raw || typeof raw !== "string") return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

function mapearFilaPedido(row) {
  return {
    id: row.id,
    local: row.local_id,
    fecha: row.fecha,
    hora: row.hora,
    mesa: row.mesa,
    detalle: row.detalle,
    items: parsearItemsJson(row.items_json),
    nota: row.nota || "",
    bonus: row.bonus || "",
    metodoPago: row.metodo_pago,
    total: Number(row.total),
    estado: row.estado,
    createdAt: row.created_at
  };
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const localId = sanitizeLocalId(url.searchParams.get("local"));

  const auth = await verifyAdminRequest(request, env, localId);
  if (!auth.ok) return auth.errorResponse;

  if (!env.PEDIDOS_DB) {
    return jsonResponse({ error: "Base de datos D1 PEDIDOS_DB no vinculada." }, 500);
  }

  const fecha = (url.searchParams.get("fecha") || getLimaDateYYYYMMDD()).trim();
  if (!esFechaValida(fecha)) {
    return jsonResponse({ error: "Formato de fecha inválido (use YYYY-MM-DD)." }, 400);
  }

  // Limpieza ligera de retención a 90 días (no interrumpe lectura si falla)
  try {
    const fechaLimite = getLimaDateYYYYMMDD(Date.now() - MS_90_DIAS);
    await env.PEDIDOS_DB.prepare(
      "DELETE FROM pedidos WHERE local_id = ? AND fecha < ?"
    )
      .bind(localId, fechaLimite)
      .run();
  } catch (e) {
    // Ignorar error de limpieza para priorizar lectura en caja
  }

  const res = await env.PEDIDOS_DB.prepare(
    `SELECT id, local_id, fecha, hora, mesa, detalle, nota, bonus, metodo_pago, total, estado, created_at, items_json
     FROM pedidos
     WHERE local_id = ? AND fecha = ?
     ORDER BY created_at DESC`
  )
    .bind(localId, fecha)
    .all();

  const pedidos = Array.isArray(res && res.results)
    ? res.results.map(mapearFilaPedido)
    : [];

  return jsonResponse({ ok: true, role: auth.role, localId, fecha, pedidos }, 200, {
    "Cache-Control": "no-store"
  });
}

export async function onRequestPatch(context) {
  const { request, env } = context;
  const url = new URL(request.url);

  let payload;
  try {
    payload = await request.json();
  } catch (e) {
    return jsonResponse({ error: "Cuerpo JSON inválido." }, 400);
  }

  const localId = sanitizeLocalId(url.searchParams.get("local") || (payload && payload.local));

  const auth = await verifyAdminRequest(request, env, localId);
  if (!auth.ok) return auth.errorResponse;

  if (!env.PEDIDOS_DB) {
    return jsonResponse({ error: "Base de datos D1 PEDIDOS_DB no vinculada." }, 500);
  }

  const fecha = String((payload && payload.fecha) || getLimaDateYYYYMMDD()).trim();
  const id = String((payload && payload.id) || "").trim();

  if (!esFechaValida(fecha)) {
    return jsonResponse({ error: "Formato de fecha inválido (use YYYY-MM-DD)." }, 400);
  }

  if (!id) {
    return jsonResponse({ error: "Falta el 'id' del pedido." }, 400);
  }

  const nuevoEstado = payload.estado !== undefined ? payload.estado : null;
  if (nuevoEstado !== null && !ESTADOS_VALIDOS.includes(nuevoEstado)) {
    return jsonResponse({ error: "Estado inválido. Use: pendiente, confirmado o anulado." }, 400);
  }

  const nuevoMetodo = payload.metodoPago !== undefined ? payload.metodoPago : null;
  if (nuevoMetodo !== null && !METODOS_VALIDOS.includes(nuevoMetodo)) {
    return jsonResponse({ error: "Método de pago inválido." }, 400);
  }

  const updateRes = await env.PEDIDOS_DB.prepare(
    `UPDATE pedidos
     SET estado = COALESCE(?, estado),
         metodo_pago = COALESCE(?, metodo_pago)
     WHERE id = ? AND local_id = ?`
  )
    .bind(nuevoEstado, nuevoMetodo, id, localId)
    .run();

  const cambios = (updateRes && updateRes.meta && updateRes.meta.changes) || 0;
  if (cambios === 0) {
    return jsonResponse({ error: "Pedido no encontrado para este local." }, 404);
  }

  const row = await env.PEDIDOS_DB.prepare(
    `SELECT id, local_id, fecha, hora, mesa, detalle, nota, bonus, metodo_pago, total, estado, created_at, items_json
     FROM pedidos
     WHERE id = ? AND local_id = ?`
  )
    .bind(id, localId)
    .first();

  return jsonResponse(
    { ok: true, localId, fecha: row ? row.fecha : fecha, pedido: row ? mapearFilaPedido(row) : null },
    200,
    { "Cache-Control": "no-store" }
  );
}
