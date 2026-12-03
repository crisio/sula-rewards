-- Billetera ClinPays (src/billetera.ts): saldo en lempiras que el cliente recarga, puntos que suben de nivel y su
-- estado de cuenta. Solo con WALLET_ENABLED = "true". Solo agrega tablas: lo anterior sigue igual.

CREATE TABLE wallets (
  user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  balance_cents INTEGER NOT NULL DEFAULT 0,
  points INTEGER NOT NULL DEFAULT 0,          -- disponibles
  lifetime_points INTEGER NOT NULL DEFAULT 0, -- los ganados en total: deciden el nivel
  created_at TEXT NOT NULL
);

-- Cada recarga, pago en caja y transferencia.
CREATE TABLE wallet_movements (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind TEXT NOT NULL,          -- recarga | pago | envio | recibido
  cents INTEGER NOT NULL DEFAULT 0,   -- con signo: + entra, - sale
  points INTEGER NOT NULL DEFAULT 0,  -- con signo
  business_id TEXT REFERENCES businesses (id) ON DELETE SET NULL,
  counterpart TEXT,            -- nombre de quien envió/recibió (transferencias)
  note TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX wallet_movements_user ON wallet_movements (user_id, created_at DESC);
