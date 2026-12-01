-- Diseño de la tarjeta de cada programa (api/src/design.ts): cada comercio la personaliza como quiera.
ALTER TABLE programs ADD COLUMN text_color TEXT;   -- #rrggbb del texto; NULL = automático (oscuro en fondos claros)
ALTER TABLE programs ADD COLUMN stamp_icon TEXT;   -- ícono de cada sello (helado, cafe, pizza…); NULL = palomita
ALTER TABLE programs ADD COLUMN reward_icon TEXT;  -- ícono del premio, en el último sello; NULL = regalo
ALTER TABLE programs ADD COLUMN pattern TEXT;      -- fondo: circulos, puntos o rayas; NULL = liso
ALTER TABLE programs ADD COLUMN logo_text TEXT;    -- texto junto al logo en el Wallet («CLUB»); NULL = el nombre del negocio
ALTER TABLE programs ADD COLUMN member_label TEXT; -- cómo se le dice al cliente («Miembro»); NULL = Cliente

-- El logo horizontal del negocio (como «ITALO»): va en el Wallet en vez del logo cuadrado. Transparente, el original
-- (hasta 960 de ancho) y las versiones del pase (caben en 160×50 puntos a 1x, 2x y 3x).
CREATE TABLE business_wordmarks (
  business_id TEXT PRIMARY KEY REFERENCES businesses (id) ON DELETE CASCADE,
  original BLOB NOT NULL,
  pass_1x BLOB NOT NULL,
  pass_2x BLOB NOT NULL,
  pass_3x BLOB NOT NULL
);
ALTER TABLE businesses ADD COLUMN wordmark_version INTEGER;
