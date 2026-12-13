# Turbo-Cash en TestFlight y la App Store

La app de iPhone de Turbo-Cash (target y esquema `TurboCash` de `ios/SulaRewards.xcodeproj`, ver `ios/README.md`) se
firma y se sube desde GitHub Actions con el workflow **iOS TestFlight** (`.github/workflows/ios-testflight.yml`). No hace
falta una Mac.

- Bundle ID: `com.pensolabs.turbocash` · Team ID: `3BZ685RYJ3` · firma automática
- Nombre en el iPhone: **Turbo-Cash** · iOS 18 o más nuevo · solo iPhone, vertical · categoría Finanzas
- Privacidad: **https://turbocash.pensolabs.com/privacidad.html** · Ayuda: **https://turbocash.pensolabs.com/soporte.html**
  (las páginas están en `brands/turbocash/public/` y se publican con la web de la marca)

## 1. Una sola vez: la llave de App Store Connect

1. En [App Store Connect](https://appstoreconnect.apple.com) → **Usuarios y acceso** → **Integraciones** → **App Store
   Connect API** → **Claves del equipo** → **+**. Nombre: `GitHub Actions`; acceso: **Administrador** (la firma automática
   necesita crear certificados y perfiles).
2. Descarga el archivo `AuthKey_XXXXXXXXXX.p8` (solo se puede descargar una vez) y anota el **ID de la clave** y el
   **ID del emisor** (*Issuer ID*, arriba de la lista).
3. En GitHub: **Settings → Secrets and variables → Actions → New repository secret**:
   - `ASC_KEY_ID`: el ID de la clave.
   - `ASC_ISSUER_ID`: el ID del emisor.
   - `ASC_KEY_P8`: el contenido completo del `.p8`, desde `-----BEGIN PRIVATE KEY-----` hasta `-----END PRIVATE KEY-----`.

La misma llave sirve para subir Sula Rewards (el workflow tiene las dos apps).

## 2. Una sola vez: la app en App Store Connect

1. En [developer.apple.com](https://developer.apple.com/account/resources/identifiers/list) → **Identifiers** → **+** →
   **App IDs** → **App**. Descripción: `Turbo-Cash`; Bundle ID explícito: `com.pensolabs.turbocash`. Sin capacidades extra.
2. En App Store Connect → **Apps** → **+** → **Nueva app**: plataforma iOS, nombre **Turbo-Cash** (si está ocupado:
   **Turbo-Cash: billetera**), idioma Español (México), Bundle ID `com.pensolabs.turbocash`, SKU `turbocash`, acceso
   completo.

## 3. Cada versión: subirla

**Actions → iOS TestFlight → Run workflow**, con la app **TurboCash**. O desde la terminal:

```bash
gh api repos/crisio/sula-rewards/actions/workflows/ios-testflight.yml/dispatches -f ref=main -f inputs[app]=TurboCash
```

El workflow arma la versión de Release, la firma y la sube. El número de build sube solo en cada corrida (el número de la
corrida); la versión visible es `MARKETING_VERSION` del target (hoy 1.0). Sin los secretos del paso 1, solo comprueba que
la versión de Release se arma y avisa que faltan.

Apple tarda de 10 a 30 minutos en procesarla. Luego aparece en App Store Connect → Turbo-Cash → **TestFlight**. La
pregunta del cifrado ya va contestada en la app (`ITSAppUsesNonExemptEncryption = NO`).

## 4. Probarla en tu iPhone

1. En **TestFlight** → **Pruebas internas** → **+**, crea el grupo `Equipo` y agrégate (y a quien tenga acceso a App
   Store Connect). Las pruebas internas no pasan revisión de Apple.
2. Instala **TestFlight** de la App Store en tu iPhone, abre la invitación que llega a tu correo y toca **Instalar**.
3. Para gente fuera del equipo: **Pruebas externas** → nuevo grupo → agrega el build y correos (o un enlace público). La
   primera vez Apple revisa el build (por lo general en un día); usa las notas de la sección 6.

Qué probar: entrar a la demo y con tu correo, recargar con la tarjeta de ejemplo 4242, escanear una tarjeta con la
cámara, enviar saldo a otro celular, el QR para pagar, el modo noche y **Borrar mi cuenta** con una cuenta de prueba.

## 5. Ficha en App Store Connect

| Campo | Texto |
|---|---|
| Nombre (30) | **Turbo-Cash** |
| Subtítulo (30) | **La billetera de Marcas Astrales** |
| Categoría | **Finanzas** (secundaria: **Compras**) |
| Precio | Gratis |
| Palabras clave (100) | `billetera,recargar,saldo,pagar,qr,puntos,lempiras,honduras,comercios,premios,tarjeta,cashback` |
| URL de soporte | https://turbocash.pensolabs.com/soporte.html |
| URL de marketing | https://turbocash.pensolabs.com/ |
| Política de privacidad | https://turbocash.pensolabs.com/privacidad.html |
| Copyright | 2026 Cristopher Pineda |
| Clasificación por edad | 4+, todo «Ninguno» o «No» |

**Texto promocional (170):**

> Recarga con tu tarjeta, paga con tu QR en los comercios de Marcas Astrales y junta puntos en cada compra.

**Descripción:**

> Turbo-Cash es la billetera de los comercios de Marcas Astrales en Honduras: recargas con tu tarjeta, pagas con tu saldo y
> juntas puntos.
>
> • Recarga de L 200 a L 2,000 con tu tarjeta de crédito o débito. Escanéala con la cámara o escríbela.
> • Paga en caja mostrando tu QR: el pago pasa de tu billetera a la del comercio al instante.
> • Envía saldo a otro celular.
> • Junta puntos en cada recarga y sube de nivel: Bronce, Plata y Oro.
> • Tus tarjetas de sellos y puntos de los comercios, con sus premios.
> • Promociones de los comercios de la red.
> • Tu estado de cuenta con cada movimiento.
>
> SEGURA
> El número completo de tu tarjeta y su código de seguridad nunca salen de tu teléfono, y la tarjeta no se guarda. Pagos
> procesados por ClinPays.
>
> Entra con un código a tu correo, o conoce la app con la demo sin registrarte. Puedes borrar tu cuenta desde la app.

No nombres Google ni Android en la ficha ni en la app (regla 2.3.10).

## 6. Revisión de Apple (pruebas externas y App Store)

En **Información para la revisión de la app**: no hace falta cuenta (la demo entra sin registrarse); desmarca *Sign-in
required* y pon estas notas (en inglés):

> Turbo-Cash is the wallet of the Marcas Astrales merchant network in Honduras. Tap "Entrar a la demo" to sign in as a demo
> customer (Andrea Paz) with balance and points; no registration is needed.
>
> Top-ups ("Recargar"): enter an amount (200 to 2,000 lempiras) and add a card. In this version card top-ups run in test mode
> and no card is charged: tap "Tarjetas de ejemplo" to fill in a sample card. The full card number and security code never
> leave the device; only the card brand and its last 4 digits are sent to our server. The balance is spent at physical
> merchants of the network (real-world goods and services), so no in-app purchase applies.
>
> The camera is only used, if the user taps "Escanear tarjeta", to read the card number on the device; no photo is taken or
> uploaded. The account can be deleted in Menu (top-left) → "Borrar mi cuenta".

Si más adelante las recargas cobran de verdad con ClinPays, cambia el segundo párrafo y revisa la sección 7.

## 7. Etiquetas de privacidad (App Privacy)

Sin *tracking*, publicidad, analítica ni SDKs de terceros. Todo es **App Functionality** y **vinculado a la identidad**:

| Tipo de dato (Apple) | Qué es en Turbo-Cash |
|---|---|
| Contact Info → Email Address | el correo con el que entra |
| Contact Info → Name | su nombre de perfil |
| Contact Info → Phone Number | su celular (+504), y el de la persona a quien le envía saldo |
| Financial Info → Payment Info | la marca y los últimos 4 dígitos de la tarjeta de cada recarga |
| Purchases → Purchase History | recargas, pagos en comercios y envíos de saldo |
| Identifiers → User ID | el id de la cuenta |

*Data Used to Track You:* ninguno. Lo que lee la cámara no sale del teléfono, así que no se declara.

## 8. Capturas

App Store Connect pide capturas de **iPhone de 6.9"** (1320 × 2868). El workflow **iOS capturas**
(`.github/workflows/ios-capturas.yml`) saca las pantallas principales en el simulador (inicio, cuenta, recargar, agregar
tarjeta, comercios, premios y el modo noche); para la ficha, cambia el simulador por un iPhone 17 Pro Max y súbelas desde
el artefacto `capturas-turbo-cash` de la corrida.
