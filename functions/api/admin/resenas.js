import { jsonResponse, sanitizeLocalId, verifyAdminRequest } from "../_utils.js";

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const localId = sanitizeLocalId(url.searchParams.get("local"));

  const auth = await verifyAdminRequest(request, env, localId);
  if (!auth.ok) return auth.errorResponse;

  if (!env.PEDIDOS_DB) {
    return jsonResponse({ ok: false, error: "Base de datos D1 PEDIDOS_DB no vinculada." }, 500);
  }

  const res = await env.PEDIDOS_DB.prepare(
    `SELECT id, autor, estrellas, comentario, created_at
     FROM resenas
     WHERE local_id = ?
     ORDER BY created_at DESC
     LIMIT 30`
  )
    .bind(localId)
    .all();

  const resenas = Array.isArray(res && res.results) ? res.results : [];
  const total = resenas.length;
  const suma = resenas.reduce((acc, r) => acc + (Number(r.estrellas) || 0), 0);
  const promedio = total > 0 ? Number((suma / total).toFixed(1)) : 0;

  return jsonResponse(
    { ok: true, role: auth.role, localId, promedio, total, resenas },
    200,
    { "Cache-Control": "no-store" }
  );
}

export async function onRequestDelete(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const localId = sanitizeLocalId(url.searchParams.get("local"));

  const auth = await verifyAdminRequest(request, env, localId);
  if (!auth.ok) return auth.errorResponse;

  if (!env.PEDIDOS_DB) {
    return jsonResponse({ ok: false, error: "Base de datos D1 PEDIDOS_DB no vinculada." }, 500);
  }

  let id = (url.searchParams.get("id") || "").trim();
  if (!id) {
    try {
      const body = await request.json();
      if (body && typeof body.id === "string") id = body.id.trim();
    } catch (e) {
      // Sin cuerpo JSON
    }
  }

  if (!id) {
    return jsonResponse({ ok: false, error: "Falta el 'id' de la reseña a eliminar." }, 400);
  }

  const delRes = await env.PEDIDOS_DB.prepare(
    "DELETE FROM resenas WHERE id = ? AND local_id = ?"
  )
    .bind(id, localId)
    .run();

  const cambios = (delRes && delRes.meta && delRes.meta.changes) || 0;
  if (cambios === 0) {
    return jsonResponse({ ok: false, error: "Reseña no encontrada para este local." }, 404);
  }

  return jsonResponse({ ok: true, localId, deletedId: id }, 200, {
    "Cache-Control": "no-store"
  });
}
