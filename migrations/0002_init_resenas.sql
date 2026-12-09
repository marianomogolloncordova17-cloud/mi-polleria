CREATE TABLE IF NOT EXISTS resenas (
  id TEXT PRIMARY KEY,
  local_id TEXT NOT NULL,
  autor TEXT NOT NULL,
  estrellas INTEGER NOT NULL CHECK (estrellas BETWEEN 1 AND 5),
  comentario TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_resenas_local_created ON resenas (local_id, created_at DESC);
