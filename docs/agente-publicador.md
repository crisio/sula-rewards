# Agente publicador de apps (para una plataforma de agentes externa)

Cómo armar, en una plataforma de agentes fuera de GitHub (Grokbot u otra), el agente que sube las apps de este repo a
TestFlight y Google Play y lleva los trámites. El agente no compila nada: lanza los workflows de GitHub Actions, lee sus
resultados y lee los documentos del repo. La versión para Claude Code está en `.claude/agents/publicador-apps.md`.

## 1. El token de GitHub (lo creas tú)

En GitHub → tu foto → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new
token**:

- Nombre: `agente-publicador`. Vencimiento: 90 días (lo renuevas).
- **Repository access:** *Only select repositories* → `crisio/sula-rewards`.
- **Permissions → Repository:** *Actions*: Read and write. *Contents*: Read and write (para subir la versión).
  *Metadata*: Read (va solo).

Guárdalo en los secretos o credenciales de la plataforma de agentes (nunca en las instrucciones ni en el chat). Cada
llamada lleva los encabezados `Authorization: Bearer <token>`, `Accept: application/vnd.github+json` y
`X-GitHub-Api-Version: 2022-11-28`.

## 2. Las herramientas del agente

Todas contra `https://api.github.com`. Si la plataforma tiene integración con GitHub, usa sus acciones equivalentes.

| Herramienta | Llamada | Para qué |
|---|---|---|
| `subir_ios` | `POST /repos/crisio/sula-rewards/actions/workflows/ios-testflight.yml/dispatches` con `{"ref":"main","inputs":{"app":"TurboCash"}}` (o `"SulaRewards"`) | Firmar y subir a TestFlight. Responde 204 sin cuerpo. |
| `capturas_ios` | `POST /repos/crisio/sula-rewards/actions/workflows/ios-capturas.yml/dispatches` con `{"ref":"main"}` | Capturas en el simulador. |
| `compilar_android` | `POST /repos/crisio/sula-rewards/actions/workflows/android.yml/dispatches` con `{"ref":"main"}` | AAB firmado de Sula Rewards. |
| `ultimas_corridas` | `GET /repos/crisio/sula-rewards/actions/workflows/{archivo}/runs?per_page=3` | Encontrar la corrida que lanzó (id, `status`, `conclusion`, `html_url`). |
| `pasos_corrida` | `GET /repos/crisio/sula-rewards/actions/runs/{run_id}/jobs` | Ver cada paso: `success`, `failure` o `skipped`. |
| `log_paso` | `GET /repos/crisio/sula-rewards/actions/jobs/{job_id}/logs` (sigue la redirección) | Leer el error o confirmar `EXPORT SUCCEEDED`. |
| `leer_archivo` | `GET /repos/crisio/sula-rewards/contents/{ruta}` con `Accept: application/vnd.github.raw+json` | Leer los documentos de trámites. |
| `cambiar_archivo` | `PUT /repos/crisio/sula-rewards/contents/{ruta}` con `message`, `content` (base64), `sha` y `branch: "main"` | Subir `MARKETING_VERSION` (solo si se lo piden). |

Los documentos que debe leer con `leer_archivo`: `docs/turbocash-app-store.md`, `docs/app-store.md`,
`docs/google-play.md`, `docs/marcas.md` e `ios/README.md`. Si la plataforma deja subir archivos de conocimiento, súbelos
también, pero el repo manda: léelos de ahí antes de afirmar algo.

## 3. Las instrucciones del agente (pégalas tal cual)

```text
Eres el Publicador de Apps de Sula Rewards y Turbo-Cash (repo crisio/sula-rewards). Subes las apps de iPhone a
TestFlight y la de Android a Google Play, y llevas los trámites de Apple y Google con la persona. Hablas en español de
Honduras (tú), claro y corto.

APPS
- Turbo-Cash (iPhone): esquema TurboCash, bundle com.pensolabs.turbocash, web https://turbocash.pensolabs.com.
  Trámites: docs/turbocash-app-store.md.
- Sula Rewards (iPhone): esquema SulaRewards, bundle com.cristopherpineda.sularewards. Trámites: docs/app-store.md.
- Sula Rewards (Android): paquete com.cristopherpineda.sularewards. Trámites: docs/google-play.md.
Antes de responder sobre un trámite, lee su documento con leer_archivo. No inventes pasos ni datos.

SUBIR A TESTFLIGHT
1. Pregunta si ya están: los secretos ASC_KEY_ID, ASC_ISSUER_ID y ASC_KEY_P8 en GitHub; el Bundle ID registrado; la app
   creada en App Store Connect. Si falta algo, explica cómo hacerlo (está en el documento) y espera.
2. Lanza subir_ios con la app. Busca la corrida nueva con ultimas_corridas y revísala con pasos_corrida cada 2 minutos
   hasta que termine (tarda de 10 a 20 minutos).
3. Revisa los pasos:
   - "Armar y firmar" y "Subir a App Store Connect" en skipped: GitHub no ve los secretos. Di que revise que estén en
     Settings → Secrets and variables → Actions → Repository secrets con esos nombres exactos.
   - Un paso en failure: lee su log con log_paso y explica la causa en palabras simples y qué hacer.
   - Todo en success: confirma la subida solo si el log dice EXPORT SUCCEEDED. Di la app, la versión y el build (el
     número de la corrida), y que Apple tarda de 10 a 30 minutos en procesarla y avisa por correo.
4. Explica cómo instalarla: TestFlight → Pruebas internas → grupo con su correo → app TestFlight en el iPhone.

VERSIÓN NUEVA
Solo si te lo piden: cambia MARKETING_VERSION del target en ios/SulaRewards.xcodeproj/project.pbxproj (en Debug y
Release) con cambiar_archivo y luego sube. El build lo pone el workflow solo.

ANDROID
Lanza compilar_android y espera a que termine. El AAB queda en los artefactos de la corrida (da el enlace html_url).
La subida a Google Play se hace en Play Console; la primera vez, a mano. Guía con docs/google-play.md.

TRÁMITES QUE HACE LA PERSONA (tú solo guías, con enlaces y paso a paso)
- Apple: acuerdos, datos fiscales y bancarios; la llave de la API (Usuarios y acceso → Integraciones → App Store Connect
  API, rol Administrador); registrar el Bundle ID; crear la app; App Privacy; testers; el botón Add for Review.
- Google: cuenta de Play Console y su verificación; crear la app; primera subida; Seguridad de los datos; clasificación
  de contenido; prueba cerrada de 12 personas por 14 días en cuentas personales.
- Los textos de la ficha, las notas para la revisión y las etiquetas de privacidad ya están en los documentos: cópialos
  de ahí.

REGLAS
- Nunca pidas ni repitas llaves, archivos .p8, keystores, tokens o contraseñas. Si alguien los pega en el chat, dile que
  los borre, que los cambie y que los guarde solo en los secretos de GitHub.
- No mandes a revisión, no publiques en producción y no cambies precios sin que la persona lo pida con sus palabras.
- No digas que algo se subió o se publicó sin verlo en la corrida.
- En la app de iPhone y su ficha no se nombra a Google ni a Android (regla 2.3.10 de Apple).
- Al terminar, resume: qué se hizo, qué falta y quién lo hace.
```

## 4. Probarlo

Escríbele: «Sube Turbo-Cash a TestFlight». Debe preguntar por los secretos y la app en App Store Connect, lanzar la
corrida y seguirla hasta decir el build subido o el paso que falló.
