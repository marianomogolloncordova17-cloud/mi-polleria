CREATE TABLE IF NOT EXISTS pedidos (
  id TEXT PRIMARY KEY,
  local_id TEXT NOT NULL,
  fecha TEXT NOT NULL,
  hora TEXT NOT NULL,
  mesa TEXT NOT NULL,
  detalle TEXT NOT NULL,
  nota TEXT DEFAULT '',
  bonus TEXT DEFAULT '',
  metodo_pago TEXT NOT NULL,
  total REAL NOT NULL,
  estado TEXT NOT NULL DEFAULT 'pendiente',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pedidos_local_fecha ON pedidos (local_id, fecha);
