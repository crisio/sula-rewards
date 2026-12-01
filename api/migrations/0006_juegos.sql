-- Juegos de un negocio (src/games.ts): ruleta y rifa. Cada visita a una tarjeta (sello o compra) desde que se creó el
-- juego da 1 vuelta de ruleta o 1 boleto de rifa. Solo agrega tablas: lo anterior sigue igual.

CREATE TABLE games (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('ruleta', 'rifa')),
  name TEXT NOT NULL,
  prize TEXT,                       -- rifa: el premio («Canasta navideña»)
  draw_on TEXT,                     -- rifa: fecha del sorteo, AAAA-MM-DD (hora de Honduras)
  active INTEGER NOT NULL DEFAULT 1,
  winner_card_id TEXT REFERENCES cards (id) ON DELETE SET NULL,
  drawn_at TEXT,                    -- rifa: cuándo se sorteó (NULL = todavía no)
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX games_business_idx ON games (business_id);

-- Los premios de una ruleta, en el orden en que salen en la rueda. El peso decide qué tan seguido sale cada uno.
CREATE TABLE game_prizes (
  id TEXT PRIMARY KEY,
  game_id TEXT NOT NULL REFERENCES games (id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  weight INTEGER NOT NULL,
  color TEXT NOT NULL,              -- #rrggbb, el gajo de la rueda
  losing INTEGER NOT NULL DEFAULT 0, -- 1 = «Sigue intentando» (no da cupón)
  position INTEGER NOT NULL
);
CREATE INDEX game_prizes_game_idx ON game_prizes (game_id, position);

-- Cada vuelta de ruleta. Si ganó, lleva un cupón de 6 caracteres que se canjea en caja (redeemed_at).
CREATE TABLE game_plays (
  id TEXT PRIMARY KEY,
  game_id TEXT NOT NULL REFERENCES games (id) ON DELETE CASCADE,
  card_id TEXT NOT NULL REFERENCES cards (id) ON DELETE CASCADE,
  prize_id TEXT REFERENCES game_prizes (id) ON DELETE SET NULL,
  label TEXT NOT NULL,              -- copia del premio, por si luego lo cambian o lo borran
  code TEXT,                        -- cupón para caja; NULL si perdió
  redeemed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX game_plays_card_idx ON game_plays (card_id, game_id);
CREATE INDEX game_plays_game_idx ON game_plays (game_id);
