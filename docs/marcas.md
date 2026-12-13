# Marcas: el mismo código con otro nombre, logo y colores

Sula Rewards puede salir con la marca de un cliente (white label). Cada marca tiene su web, su API con su propia base de
datos y su app de Android; el código es el mismo. Hoy hay tres:

| Marca | Web | API | Android |
|---|---|---|---|
| **Sula Rewards** (`sula`) | https://crisio.github.io/sula-rewards/ (GitHub Pages) | `sula-rewards-api` · base `sula-rewards` | `com.cristopherpineda.sularewards` |
| **ClinPays Rewards** (`clinpays`, demo) | https://clinpays-rewards.pensolabs.com | `clinpays-rewards-api` · base `clinpays-rewards` | `com.pensolabs.clinpaysrewards` |
| **Turbo-Cash** (`turbocash`, demo para un cliente de ClinPays) | https://turbocash.pensolabs.com | `turbocash-rewards-api` · base `turbocash-rewards` | (sin app todavía) |

API de ClinPays Rewards: https://clinpays-rewards-api.cristopheropineda.workers.dev

## Dónde vive cada marca

- `brands/<id>/brand.json`: nombre, logo (`mark` = los cuatro puntos de Sula; `image` = `logo.svg`), si es demo, los
  textos de la página de inicio, los metadatos del HTML y `deploy` (cómo se publica). Opcionales: `logoText` (el
  texto junto al logo; «Rewards» si falta) y `operator` (quien procesa los pagos, si la app es de un cliente: hoy la
  marca `turbocash` es la demo de Turbo-Cash con pagos de ClinPays; su logo va en `operator.svg`).
- `brands/<id>/logo.svg` (logo completo), `mark.svg` (símbolo y favicon) y `theme.css` (colores: reemplaza las variables
  de `src/styles.css`; `--brand`/`--brand-ink` pintan el botón principal). Cada color va en día y en noche: el bloque
  de noche usa `:root:not([data-theme='light'])` y `:root[data-theme='dark']` (la persona elige Auto, Día o Noche).
- `brands/<id>/art/<nombre>.webp` (opcional): dibujos de la marca (`wallet`, `card`, `bank`, `user`, `phone`, `lock`,
  `network`, `docs`, `store`, `hq`, `transfer`; ver `ArtName` en `src/brand.ts`). Si están, la app del cliente los usa
  en el saldo, en los accesos de inicio y en las pantallas vacías, y la página de inicio los pone en sus pasos (`icon` en
  `landing.steps` y `landing.industries`). Turbo-Cash trae los íconos 3D de la presentación de Marcas Astrales. La
  letra de la app del cliente sale de `--rx-font` en `theme.css` (Poppins si falta).
- `brands/<id>/icons/`: los íconos de la app instalable (PWA): `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`
  (con margen, para Android) y `apple-touch-icon.png` (180). El manifest lo arma `vite.config.ts` con el nombre y los
  colores de la marca; el service worker es `public/sw.js`.
- `api/wrangler.jsonc` → `env.<id>`: el Worker de la API, sus vars (`APP_NAME`, `APP_URL`, `ALLOWED_ORIGINS`,
  `EMAIL_FROM`, `DEMO_SEED`…) y su base D1. Las vars no se heredan: van completas.
- `android/app/build.gradle.kts` → `productFlavors`: paquete, nombre, API y web de la marca;
  `android/app/src/<id>/res/` con su nombre, colores, ícono y `drawable/brand_mark.xml`.

La web elige la marca al compilar con `VITE_BRAND` (alias `@brand` en `vite.config.ts`, módulo `src/brand.ts`). Sin
`VITE_BRAND` sale Sula Rewards.

## Probar una marca en local

```bash
VITE_BRAND=clinpays VITE_BASE=/ VITE_API_URL=http://localhost:8787 npm run dev
```

```bash
cd api && npx wrangler dev --env clinpays
```

## Publicar

Al empujar a `main`, `.github/workflows/deploy-brands.yml` publica cada marca que tenga `deploy` en su `brand.json`:

1. La API: `wrangler deploy --env <deploy.apiEnv>` con sus migraciones. La primera vez Cloudflare crea la base D1.
   `AUTH_SECRET` de la marca se deriva del secreto `AUTH_SECRET` (no hace falta otro).
2. La web: `node scripts/deploy-brand.mjs <id> --domain` la compila y la publica como Worker con archivos estáticos
   (`deploy.webWorker`) en su dominio (`deploy.webDomain`). Si el dominio no se puede conectar (la zona no está en esta
   cuenta de Cloudflare o el token no tiene permiso), queda en `https://<webWorker>.cristopheropineda.workers.dev` y el
   job avisa.

A mano: **Actions → Deploy marcas (Cloudflare) → Run workflow** (con el campo «brand» vacío publica todas), o:

```bash
gh api repos/crisio/sula-rewards/actions/workflows/deploy-brands.yml/dispatches -f ref=main -f inputs[brand]=clinpays
```

Las demos llevan `X-Robots-Tag: noindex` (no salen en buscadores) y la etiqueta «Demo» en la página de inicio.

La app de Android de cada marca sale en cada corrida de **Actions → Android** (artefacto `sula-rewards-android-N`,
archivo `app-clinpays-debug.apk`): se instala directo en el teléfono para la demo.

## Agregar una marca nueva

1. Copia `brands/clinpays/` a `brands/<id>/` y cambia `brand.json` (nombre, textos, `demo`, `deploy` con un
   `webWorker`, `webDomain` y `apiUrl` = `https://<id>-rewards-api.cristopheropineda.workers.dev`), el logo y `theme.css`.
2. En `api/wrangler.jsonc`, copia `env.clinpays` como `env.<id>` con su `name` (`<id>-rewards-api`), sus vars
   (`APP_URL` y `ALLOWED_ORIGINS` con el dominio de la web) y su `database_name`.
3. En Android, copia el sabor `clinpays` en `productFlavors` y la carpeta `android/app/src/clinpays/` (el ícono y
   `brand_mark.xml` se arman del logo; ver el historial de git de `brands/clinpays` para el script).
4. Revisa: `npx tsc`, `node scripts/deploy-brand.mjs <id> --build` y `cd api && npm test`.
5. Empuja a `main`. El dominio de la web tiene que estar en la cuenta de Cloudflare (como `pensolabs.com`).

## Demo con datos

Con `DEMO_SEED = "true"` en las vars de la marca, el panel (web y Android) de una cuenta sin negocios ofrece **Cargar
comercios de ejemplo** (`POST /demo/seed`, `api/src/demo.ts`): Café La Ceiba (sellos), Restaurante El Fogón (puntos y
gift card) y Farmacia La Esperanza (cashback), con clientes, historial de las últimas semanas, promociones y una tarjeta
del propio usuario. Todo es ficticio; se borra borrando los negocios o la cuenta. En Sula Rewards esa ruta no existe.

## Guía y recorrido guiado

- **`/guia`** (`src/pages/Guide.tsx`): cómo se usa, paso a paso, para el comercio, el cliente y (en las demos) el
  operador. Los ejemplos son los componentes reales (tarjeta, QR, ruleta). Con la demo abierta, cada paso tiene
  «Pruébalo en la demo». Se llega desde «Cómo se usa» en el inicio.
- **Recorrido guiado** (`src/components/Tour.tsx`, solo con `DEMO_OPEN`): un panel abajo («Paso 1 de 11») que lleva por
  el back office, el panel, el diseño de la tarjeta, la ruleta, el cartel, la página para unirse, la tarjeta del
  cliente y la caja, y marca lo que hay que ver. Se empieza en el inicio, en entrar, en la guía o en la franja de la demo.
  Cada paso marca un elemento con `data-tour="…"`: si cambias esa pantalla, deja el atributo.

## Billetera del cliente

Con `WALLET_ENABLED = "true"` en las vars de la API de la marca y `"wallet": true` en su `brand.json` (Sula Rewards y
ClinPays), el cliente tiene una cuenta en `/cuenta` (la web instalable como app) y en las apps (**Mi saldo**):

- **Saldo en lempiras**, **puntos** (1 por cada L 10 recargados o pagados) y **niveles** (Bronce, Plata 2,000, Oro 6,000,
  Platino 15,000), **estado de cuenta** (lempiras y puntos), **premios** (la ruleta y las rifas de sus tarjetas) y los
  **comercios** de la red.
- **Mi QR**: un código que cambia cada 30 segundos. En caja (Escanear tarjeta, en la web y en las apps) se **cobra con
  su saldo** y, en el mismo paso, se le suma el sello o los puntos del programa del comercio (si no tiene tarjeta ahí, se
  le crea), o se le **recarga saldo en efectivo** (de L 10 a L 5,000 por vez).
- Cada marca decide con sus vars de la API:

  | Var | Sula Rewards | ClinPays |
  |---|---|---|
  | `WALLET_SCOPE` | `negocio`: el saldo es de cada negocio y solo se usa donde se cargó | (sin ella) `red`: un saldo para toda la red |
  | `WALLET_DEMO_TOPUP` | (sin ella) solo se recarga en caja, en efectivo | `true`: también la recarga de prueba (L 200 a L 2,000, sin datos de tarjeta) |
  | Transferir por celular | No (el saldo es de cada negocio) | Sí |

  La recarga de prueba nunca va donde el dinero es real. La recarga en línea de ClinPays se conecta después a su pasarela.
- Al entrar con correo, una cuenta sin negocios va a `/cuenta` con `"walletHome": true` (ClinPays); en Sula Rewards solo si
  ya tiene tarjetas (si no, es un comercio nuevo y va al panel).
- API: `api/src/billetera.ts` (`/me/wallet…` y `/businesses/:id/wallet/lookup|charge|topup`), migraciones
  `0008_billetera.sql` y `0009_saldo_por_negocio.sql`. Web: `src/pages/account/`, `src/components/AccountShell.tsx` y
  `WalletCharge.tsx`. Apps: la pantalla Mi saldo y la caja de billetera en el escáner (Android en `ui/`, iPhone en
  `Features/`).
- Demo (ClinPays): «App del cliente» entra como Andrea Paz (`POST /demo/customer-session`); para transferir está Luis
  Mejía (9999-0001). «Reiniciar datos» regresa las dos cuentas a como empiezan.

## Claude: asistente en la app y MCP

- **Asistente** (`api/src/assistant.ts`): el dueño o el cliente le pregunta en la app (web: **Panel → Claude →
  Pregúntale al asistente**; Android: el botón ✦ en Mi negocio y **Perfil → Asistente**). Claude contesta con las
  herramientas de `api/src/tools.ts`, que llaman a las mismas rutas de la API con los permisos de la persona: solo lee
  sus datos y, si la persona lo confirma, publica promociones. No suma sellos ni cobra. Usa `claude-opus-5-5` con
  esfuerzo bajo (respuestas rápidas) y respaldo automático si el modelo declina.
  Se activa con el secreto de GitHub **`ANTHROPIC_API_KEY`** (una llave de https://console.anthropic.com): los
  workflows de despliegue la pasan a la API de Sula y a la de cada marca. Sin la llave, el asistente no aparece.
- **MCP** (`api/src/mcp.ts`): en **Panel → Claude → Generar mi enlace para Claude** cada dueño obtiene una URL secreta
  (`https://<api>/mcp/<llave>`). En claude.ai: **Configuración → Conectores → Agregar conector personalizado** y pegar
  la URL; en Claude Code: `claude mcp add --transport http clinpays-rewards <URL>`. Son las mismas herramientas del
  asistente. Generar otra URL o **Desconectar** invalida la anterior. No necesita `ANTHROPIC_API_KEY` (el modelo lo
  pone Claude).
