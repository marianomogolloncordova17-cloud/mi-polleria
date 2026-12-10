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

function sanitizarItems(rawItems) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return [];
  }
  return rawItems
    .slice(0, 50)
    .map((it) => {
      if (!it || typeof it !== "object") return null;
      const nombre = String(it.nombre || "").trim().slice(0, 80);
      if (!nombre) return null;
      const cantRaw = Number(it.cantidad);
      const cantidad = Number.isFinite(cantRaw) && cantRaw > 0 ? Math.floor(cantRaw) : 1;
      const puRaw = Number(it.precioUnitario);
      const subRaw = Number(it.subtotal);
      let precioUnitario = Number.isFinite(puRaw) && puRaw >= 0 ? Number(puRaw.toFixed(2)) : 0;
      let subtotal = Number.isFinite(subRaw) && subRaw >= 0
        ? Number(subRaw.toFixed(2))
        : Number((precioUnitario * cantidad).toFixed(2));
      if (precioUnitario === 0 && subtotal > 0) {
        precioUnitario = Number((subtotal / cantidad).toFixed(2));
      }
      const eqRaw = Number(it.equivalentePollo);
      const equivalentePollo = Number.isFinite(eqRaw) && eqRaw >= 0 ? Number(eqRaw.toFixed(4)) : 0;
      return {
        id: String(it.id || "").trim().slice(0, 40),
        nombre,
        cantidad,
        precioUnitario,
        subtotal,
        variante: String(it.variante || it.opcionesLabel || "").trim().slice(0, 80),
        extra: String(it.extra || "").trim().slice(0, 80),
        categoria: String(it.categoria || "").trim().slice(0, 50),
        equivalentePollo
      };
    })
    .filter(Boolean);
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

  const itemsSanitizados = sanitizarItems(payload.items);
  const itemsJson = JSON.stringify(itemsSanitizados);

  let detalle = "";
  if (typeof payload.detalle === "string" && payload.detalle.trim() !== "") {
    detalle = payload.detalle.trim().slice(0, 600);
  } else if (itemsSanitizados.length > 0) {
    detalle = itemsSanitizados
      .map((it) => {
        const opsPartes = [it.variante, it.extra].filter(Boolean);
        const ops = opsPartes.length ? ` (${opsPartes.join(", ")})` : "";
        return `${it.cantidad}x ${it.nombre}${ops} — S/ ${it.subtotal.toFixed(2)}`;
      })
      .join(" | ");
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
      id, local_id, fecha, hora, mesa, detalle, nota, bonus, metodo_pago, total, estado, created_at, items_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pendiente', ?, ?)`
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
      createdAt,
      itemsJson
    )
    .run();

  const pedido = {
    id,
    local: localId,
    hora,
    mesa,
    detalle,
    items: itemsSanitizados,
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
