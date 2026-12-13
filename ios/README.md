# Sula Rewards para iOS

App nativa en SwiftUI para **clientes y negocios**. El cliente tiene sus tarjetas de todos los negocios (con el QR para caja y
«Agregar a Apple Wallet») y Explorar con promociones; el negocio tiene la caja en **Mi negocio**. Usa la misma API que la web
(`https://sula-rewards-api.cristopheropineda.workers.dev`). Se entra con Apple, con Google o con código por correo
([docs/login.md](../docs/login.md)).

- Nombre en la App Store: **Sula Rewards** · en el iPhone: **Sula Rewards**
- Bundle ID: `com.cristopherpineda.sularewards` · Team ID `3BZ685RYJ3` · iOS 18 o más nuevo · solo iPhone, vertical
- Capacidad: Sign in with Apple (`SulaRewards.entitlements`) · modo claro y oscuro, con los colores de la web

## Abrir y correr

1. Abre `ios/SulaRewards.xcodeproj` en Xcode 26 o más nuevo.
2. En **Signing & Capabilities** el equipo ya es `3BZ685RYJ3` con firma automática. Sin cuenta funciona en el simulador.
3. Elige un simulador o tu iPhone y dale ▶︎. El escáner solo funciona en un iPhone de verdad; en el simulador se escribe el código.

Los archivos nuevos que pongas dentro de `ios/SulaRewards/` entran solos al proyecto (carpetas sincronizadas).

### Probar con la API local

```bash
cd api && npm run dev
```

```bash
xcrun simctl spawn booted defaults write com.cristopherpineda.sularewards SULA_API_URL http://localhost:8787
```

Solo funciona en compilaciones Debug. Los códigos para entrar se imprimen en la terminal de la API (`EMAIL_MODE=log`); con
`REVIEW_EMAIL`/`REVIEW_CODE` en `api/.dev.vars` puedes entrar con un código fijo. El teclado del simulador a veces cambia la «@»:
`defaults write … SULA_DEBUG_EMAIL revision@sula.test` precarga el correo.
Para volver a producción: `xcrun simctl spawn booted defaults delete com.cristopherpineda.sularewards SULA_API_URL`.

## Qué tiene

| Pestaña / pantalla | Archivo |
|---|---|
| Entrar con Apple, con Google o con código | `Features/Login/LoginView.swift` · `Core/Auth.swift` |
| **Tarjetas**: las del cliente, agregar por QR o código | `Features/Wallet/WalletView.swift` (`WalletView`, `AddCardView`) |
| Una tarjeta: QR para caja, historial, «Agregar a Apple Wallet» | `Features/Wallet/WalletView.swift` (`CustomerCardView`) |
| **Explorar**: promociones y negocios; reportar u ocultar | `Features/Explore/ExploreView.swift` |
| Un negocio: sus promociones y «Unirme» a sus programas | `Features/Explore/ExploreView.swift` (`BusinessPublicView`) |
| **Mi negocio**: registrar el negocio o la caja | `Features/Business/BusinessExtras.swift` · `Features/Home/HomeView.swift` |
| Escáner de QR (VisionKit) | `Features/Scanner/ScannerView.swift` |
| Programas, clientes y gift cards | `Features/Programs/` |
| Tarjeta en caja: acciones según el tipo, historial, WhatsApp | `Features/Card/StaffCardView.swift` |
| Logo y promociones del negocio | `Features/Business/BusinessExtras.swift` |
| **Perfil**: tus datos, tu negocio, ocultos, salir y borrar la cuenta | `Features/Profile/ProfileView.swift` |

`Core/` tiene la API (`API.swift`, token Bearer y errores del servidor en español), la sesión (token en el llavero), las
tarjetas del cliente (`WalletStore.swift`), los negocios (`BusinessStore.swift`), los modelos, los formatos de Honduras
(`Format.swift`) y el código de la tarjeta (`CardCode.swift`: el QR trae el id de 12 caracteres, un enlace con
`/tarjeta/<id>` o el del cartel `/unete/<negocio>`). `Design/` tiene los colores, los botones, el logo del negocio y la
tarjeta como se ve en el Wallet.

## CI

`.github/workflows/ios.yml` compila la app para el simulador, sin firmar, en cada cambio dentro de `ios/`.

## Publicar

Lo que pide Apple (cuenta de revisión, etiquetas de privacidad, notas para el revisor, capturas y los pasos en Xcode) está en
[`docs/app-store.md`](../docs/app-store.md). En Xcode: **Product → Archive → Distribute App → App Store Connect**.

## Turbo-Cash (segunda app)

El mismo proyecto tiene la app de **Turbo-Cash** (la billetera de Marcas Astrales, con pagos procesados por ClinPays):
target y esquema `TurboCash`, bundle ID `com.pensolabs.turbocash`, nombre en el iPhone **Turbo-Cash**. Es la app del
cliente de la web de la marca `turbocash` (`src/components/RewardsApp.tsx`) hecha en SwiftUI:

| Pantalla | Archivo |
|---|---|
| Entrar: la demo sin registrarse o con código por correo; «Cómo funciona» | `TurboCash/Features/TurboLoginView.swift` |
| Pestañas, barra de abajo con el QR al centro, menú y avisos | `TurboCash/App/TurboTabs.swift` |
| Inicio: saldo, accesos con los íconos 3D, promociones y tarjetas | `TurboCash/Features/TurboHomeView.swift` |
| Cuenta: nivel, lempiras, puntos y estado de cuenta | `TurboCash/Features/TurboCuentaView.swift` |
| Recargar con tarjeta (modo de prueba de ClinPays) y el recibo | `TurboCash/Features/TurboRecargarView.swift` |
| Agregar tarjeta y escanearla con la cámara (VisionKit, no sale del iPhone) | `TurboCash/Features/TurboAgregarTarjetaView.swift` · `TurboCardScanner.swift` |
| Enviar saldo, Comercios y Premios | `TurboCash/Features/TurboTransferView.swift` · `TurboComerciosView.swift` |

- Usa el código común de `SulaRewards/` (API, sesión, Mi QR, estado de cuenta, tarjetas) menos `App/SulaRewardsApp.swift`
  y su `Assets.xcassets`. La marca se elige con `TURBOCASH` (`SWIFT_ACTIVE_COMPILATION_CONDITIONS`): cambia la API
  (`turbocash-rewards-api`), la web (`turbocash.pensolabs.com`) y los colores (`Core/Config.swift`, `Design/Theme.swift`).
- `TurboCash/Assets.xcassets`: el ícono (el escudo), los íconos 3D de la presentación (`Art*`), el escudo y el logo de
  ClinPays.
- Es nativa de iOS: la letra del sistema con sus tamaños (crece con el tamaño de letra de Ajustes), los fondos y colores
  del sistema en día y en noche, títulos grandes, la barra de pestañas de iOS (con «Pagar» al centro, que abre el QR),
  listas y formularios nativos y la acción principal fija abajo. La marca pone el naranja, el azul del escudo y los
  íconos 3D.
- Las tarjetas que agrega el cliente solo viven en la memoria de la app (marca, últimos 4 dígitos y nombre); a la API
  llegan la marca y los últimos 4 dígitos.
- Se sube a TestFlight desde GitHub Actions (workflow **iOS TestFlight**): pasos, ficha y etiquetas de privacidad en
  `docs/turbocash-app-store.md`.
