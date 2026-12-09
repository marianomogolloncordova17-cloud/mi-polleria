import {
  getLimaDateYYYYMMDD,
  getLimaTimeHHMM,
  getLimaTimeISO,
  jsonResponse,
  sanitizeLocalId
} from "./_utils.js";

const METODOS_VALIDOS = ["Yape", "Plin", "Efectivo", "Tarjeta", "Por confirmar"];

function normalizarMetodoPago(valor) {
  const txt = String(valor || "").trim().toLowerCase();
  if (txt === "yape") return "Yape";
  if (txt === "plin") return "Plin";
  if (txt === "efectivo") return "Efectivo";
  if (txt === "tarjeta") return "Tarjeta";
  return "Por confirmar";
}

function generarIdCorto() {
  const t = Date.now().toString(36).slice(-4);
  const r = Math.random().toString(36).slice(2, 6);
  return (t + r).toUpperCase();
}

export async function onRequestPost(context) {
  const { request, env } = context;

  if (!env || !env.PEDIDOS_DB) {
    return jsonResponse(
      { error: "Base de datos D1 PEDIDOS_DB no vinculada." },
      500
    );
  }

  let payload;
  try {
    payload = await request.json();
  } catch (e) {
    return jsonResponse({ error: "JSON inválido." }, 400);
  }

  if (!payload || typeof payload !== "object") {
    return jsonResponse({ error: "Datos del pedido inválidos." }, 400);
  }

  const url = new URL(request.url);
  const localId = sanitizeLocalId(payload.local || url.searchParams.get("local"));

  const total = Number(payload.total);
  if (!Number.isFinite(total) || total <= 0) {
    return jsonResponse({ error: "Total inválido." }, 400);
  }

  let detalle = "";
  if (Array.isArray(payload.items) && payload.items.length > 0) {
    detalle = payload.items
      .map((it) => {
        const cant = Number(it.cantidad) || 1;
        const nombre = String(it.nombre || "").trim();
        const ops = it.opcionesLabel ? ` (${String(it.opcionesLabel).trim()})` : "";
        const sub = Number(it.subtotal);
        const subTxt = Number.isFinite(sub) ? ` — S/ ${sub.toFixed(2)}` : "";
        return `${cant}x ${nombre}${ops}${subTxt}`;
      })
      .join(" | ");
  } else if (typeof payload.detalle === "string") {
    detalle = payload.detalle.trim();
  }

  if (!detalle) {
    return jsonResponse({ error: "El pedido no contiene productos." }, 400);
  }

  const rawMesa = payload.mesa;
  const mesa = typeof rawMesa === "number"
    ? `MESA ${rawMesa}`
    : String(rawMesa || "Sin especificar").trim().slice(0, 32);

  const metodoNorm = normalizarMetodoPago(payload.metodoPago);
  const metodoPago = METODOS_VALIDOS.includes(metodoNorm) ? metodoNorm : "Por confirmar";
  const nota = typeof payload.nota === "string" ? payload.nota.trim().slice(0, 120) : "";
  const bonus = typeof payload.bonus === "string" ? payload.bonus.trim().slice(0, 160) : "";

  const nowMs = Date.now();
  const fecha = getLimaDateYYYYMMDD(nowMs);
  const hora = getLimaTimeHHMM(nowMs);
  const createdAt = getLimaTimeISO(nowMs);
  const totalRedondeado = Number(total.toFixed(2));
  const id = generarIdCorto();

  await env.PEDIDOS_DB.prepare(
    `INSERT INTO pedidos (
      id, local_id, fecha, hora, mesa, detalle, nota, bonus, metodo_pago, total, estado, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pendiente', ?)`
  )
    .bind(
      id,
      localId,
      fecha,
      hora,
      mesa,
      detalle,
      nota,
      bonus,
      metodoPago,
      totalRedondeado,
      createdAt
    )
    .run();

  const pedido = {
    id,
    local: localId,
    hora,
    mesa,
    detalle,
    nota,
    bonus,
    metodoPago,
    total: totalRedondeado,
    estado: "pendiente"
  };

  return jsonResponse({ ok: true, local: localId, fecha, pedido }, 201, {
    "Cache-Control": "no-store"
  });
}
