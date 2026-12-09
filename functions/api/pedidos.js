import {
  getLimaDateYYYYMMDD,
  getLimaTimeHHMM,
  getLimaTimeISOWithMs,
  jsonResponse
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
  return crypto.randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase();
}

export async function onRequestPost(context) {
  const { request, env } = context;

  if (!env || !env.PEDIDOS_DB) {
    return jsonResponse(
      { ok: false, error: "Base de datos D1 PEDIDOS_DB no vinculada." },
      500
    );
  }

  let payload;
  try {
    payload = await request.json();
  } catch (e) {
    return jsonResponse({ ok: false, error: "JSON inválido." }, 400);
  }

  if (!payload || typeof payload !== "object") {
    return jsonResponse({ ok: false, error: "Datos del pedido inválidos." }, 400);
  }

  const url = new URL(request.url);
  const rawLocal = payload.local !== undefined ? payload.local : url.searchParams.get("local");
  let localId = "demo";
  if (rawLocal !== null && rawLocal !== undefined && String(rawLocal).trim() !== "") {
    const norm = String(rawLocal).trim().toLowerCase();
    if (!/^[a-z0-9-]{2,32}$/.test(norm)) {
      return jsonResponse(
        { ok: false, error: "Identificador de local inválido." },
        400,
        { "Cache-Control": "no-store" }
      );
    }
    localId = norm;
  }

  // Validar existencia y estado activo del restaurante en CATALOGO_KV
  if (env.CATALOGO_KV) {
    const saasCfg = await env.CATALOGO_KV.get(`saas_config:${localId}`, "json");
    if (saasCfg && saasCfg.activo === false) {
      return jsonResponse(
        { ok: false, error: "Este restaurante está temporalmente pausado." },
        403,
        { "Cache-Control": "no-store" }
      );
    }
    if (localId !== "demo" && !saasCfg) {
      const catExiste = await env.CATALOGO_KV.get(`catalogo:${localId}`, "json");
      if (!catExiste) {
        return jsonResponse(
          { ok: false, error: "Restaurante no encontrado." },
          404,
          { "Cache-Control": "no-store" }
        );
      }
    }
  }

  const total = Number(payload.total);
  if (!Number.isFinite(total) || total <= 0) {
    return jsonResponse({ ok: false, error: "Total inválido." }, 400);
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
    return jsonResponse({ ok: false, error: "El pedido no contiene productos." }, 400);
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
  const createdAt = getLimaTimeISOWithMs(nowMs);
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
    estado: "pendiente",
    createdAt
  };

  return jsonResponse({ ok: true, local: localId, fecha, pedido }, 201, {
    "Cache-Control": "no-store"
  });
}
