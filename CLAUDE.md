# Sula Rewards: guía para agentes

Tarjetas de lealtad (sellos, puntos, cashback y gift cards) para comercios de Honduras. Un solo repo con la web, la
API, las apps y las marcas de clientes (white label, ver `docs/marcas.md`). Quien lo mantiene escribe en español.

## Mapa

| Carpeta | Qué es | Cómo se revisa |
|---|---|---|
| `src/`, `index.html`, `public/` | Web (React + Vite): inicio, panel del comercio, `/unete`, `/tarjeta`, asistente | `npm ci && npx tsc && npx vite build` |
| `api/` | API (Cloudflare Worker con Hono + D1). Migraciones en `api/migrations/` | `cd api && npm ci && npm run typecheck && npm test` |
| `brands/<id>/` | Marcas: nombre, logo, colores, textos y cómo se publican | `node scripts/deploy-brand.mjs <id> --build` |
| `android/` | App Android (Kotlin + Compose), un sabor por marca | Solo en CI (aquí no hay SDK de Android) |
| `ios/` | App de iPhone (SwiftUI) | Solo en CI (`macos`) |
| `docs/` | Publicar en App Store y Google Play, Wallet, login, marcas | |

## Reglas del proyecto

- Todo lo que ve la gente, en español de Honduras (tú). Los comentarios del código también van en español.
- El dinero se guarda en centavos de lempira (`*_cents`) y se muestra como `L 1,234.50`. Celulares de Honduras: `+504` y
  8 dígitos que empiezan con 2, 3, 7, 8 o 9. Las fechas, en hora de Honduras (`America/Tegucigalpa`).
- No uses la marca «SUMA». En la app de iPhone no se nombra a Google ni a Android (regla 2.3.10 de Apple).
- Una migración nueva de D1 va en `api/migrations/000N_<nombre>.sql` y solo agrega (las viejas no se cambian).
- Cada cambio de la API lleva su prueba en `api/test/`. Las llamadas a Anthropic se prueban con `fetch` simulado
  (ver `api/test/claude.test.ts`); nunca con una llave real.
- Los secretos solo van en GitHub (Settings → Secrets and variables → Actions), nunca en el repo ni en `wrangler.jsonc`.

## Publicar

Empujar a `main` publica solo, según lo que cambió:

| Workflow | Publica |
|---|---|
| `deploy.yml` | La web de Sula Rewards en GitHub Pages |
| `deploy-api.yml` | La API de Sula Rewards (`sula-rewards-api`) y sus migraciones |
| `deploy-brands.yml` | La API y la web de cada marca con `deploy` en su `brand.json` (hoy ClinPays Rewards) |
| `android.yml` | Pruebas, lint, APK de cada marca y AAB de Sula Rewards (artefactos) |
| `ios.yml` | Compila las apps de iPhone (Sula Rewards y Turbo-Cash) |
| `ios-testflight.yml` | A mano: firma y sube una app de iPhone a TestFlight (`docs/turbocash-app-store.md`) |

Para lanzar uno a mano: `gh api repos/crisio/sula-rewards/actions/workflows/<archivo>/dispatches -f ref=main`
(en `deploy-brands.yml` se puede agregar `-f inputs[brand]=<id>`). Revisa el resultado con
`gh api repos/crisio/sula-rewards/actions/runs?branch=main` y no des un cambio por terminado sin ver su CI en verde.

Secretos que usan: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `AUTH_SECRET`, `RESEND_API_KEY`,
`APPLE_PASS_CERT`/`APPLE_PASS_KEY`/`APPLE_WWDR_CERT`, `REVIEW_EMAIL`/`REVIEW_CODE`, `APPLE_SIGNIN_KEY`,
`ANTHROPIC_API_KEY` (asistente de Claude), `APNS_KEY`/`APNS_KEY_ID` (avisos de Apple Wallet, opcional: ver
`docs/wallet.md`) y, para firmar Android, `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`,
`ANDROID_KEY_ALIAS` y `ANDROID_KEY_PASSWORD` y, para subir a TestFlight, `ASC_KEY_ID`, `ASC_ISSUER_ID` y `ASC_KEY_P8`. La variable `VITE_API_URL` es la API de Sula Rewards.

## Estilo de la web

El panel sigue las reglas de Hallmark (github.com/Nutlope/hallmark) para pantallas de trabajo: colores y fuente solo por
tokens (`:root` de `src/styles.css` y `brands/<id>/theme.css`, en día y en noche), una familia (IBM Plex Sans),
superficies planas con línea fina, controles de 40 px, filas en lugar de tarjetas dentro de tarjetas, etiquetas en
minúscula sin espaciado, nada de datos unidos con «·», cifras tabulares, un solo botón lleno por pantalla y el color
de la marca solo para la acción principal, lo elegido y el estado.

## Diseño de la tarjeta

Cada programa tiene su diseño (color del texto, íconos de los sellos y del premio, fondo, texto junto al logo y cómo se
le dice al cliente) y cada negocio puede subir un logo horizontal. Todo sale de `api/src/cardDesign.ts`: lo usan el pase
de Apple Wallet y la tira de Google Wallet (`api/src/images.ts`, `api/src/apple.ts`), la web (`src/lib/cardDesign.ts`,
`src/components/WalletCard.tsx`) y Android (`ui/StampIcons.kt` se genera de ahí; `ui/WalletCard.kt` dibuja igual). Un
ícono nuevo va en `STAMP_ICONS` y se regenera `StampIcons.kt`.

## Claude dentro del producto

- `api/src/tools.ts`: las herramientas sobre los datos de una persona (las mismas rutas de la API, con sus permisos).
- `api/src/assistant.ts`: el asistente de la app (`POST /assistant`), con el tool runner del SDK de Anthropic.
- `api/src/mcp.ts`: el MCP (`POST /mcp/<llave>`), para conectar el programa a Claude como conector.

Una herramienta nueva va en `TOOLS` de `tools.ts` y queda en los dos. Si cambia datos, márcala con `writes: true` y
pide confirmación en su descripción.
