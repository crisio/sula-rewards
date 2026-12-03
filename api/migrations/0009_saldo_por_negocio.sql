-- El saldo de cada cliente en cada negocio (WALLET_SCOPE = "negocio"): lo que pagó en efectivo en la caja de ese negocio
-- y solo se usa ahí. Los puntos y el nivel siguen en wallets (son de toda la red). Solo agrega: lo anterior sigue igual.
CREATE TABLE wallet_balances (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  business_id TEXT NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,
  balance_cents INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, business_id)
);
CREATE INDEX wallet_balances_business ON wallet_balances (business_id);
