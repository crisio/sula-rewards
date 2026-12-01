-- Llave del MCP de cada persona (src/mcp.ts): la URL que se pega en Claude como conector. Se guarda solo el hash;
-- una persona tiene a lo más una llave activa (crear otra reemplaza la anterior).
CREATE TABLE mcp_keys (
  key_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_used_at TEXT
);
