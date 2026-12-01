// /guia: cómo se usa, paso a paso, para el comercio, para su cliente y (en las marcas con red) para el operador.
// Los ejemplos son los mismos componentes de la app, así se ven igual que lo real. Con la demo abierta, cada paso
// tiene «Pruébalo» y arriba está el recorrido guiado.
import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth'
import { BRAND, OPERATOR } from '../brand'
import Logo from '../components/Logo'
import Qr from '../components/Qr'
import { TourButton } from '../components/Tour'
import WalletCard from '../components/WalletCard'
import { Wheel } from '../components/Wheel'
import { api, isConfigured } from '../lib/api'
import { cardDesign } from '../lib/cardDesign'
import { isDemoUser } from '../lib/demo'
import { appUrl } from '../lib/format'
import { useApi } from '../lib/useApi'
import type { DemoInfo, User } from '../lib/types'

const SAMPLE_COLOR = '#f48020'
const SAMPLE_DESIGN = cardDesign({ color: SAMPLE_COLOR, stamp_icon: 'cafe', pattern: 'circulos', member_label: 'Miembro' })

const WHEEL = [
  { label: 'Café gratis', color: '#f48020' },
  { label: '10 % menos', color: '#0177ba' },
  { label: 'Otra vez', color: '#9ca3af' },
  { label: 'Postre', color: '#16a34a' },
  { label: '2×1', color: '#7c3aed' },
  { label: 'Otra vez', color: '#6b7280' },
]

/** Entra a la demo (si hace falta) y abre esa pantalla. */
function useTry(info: DemoInfo | null) {
  const { user, signIn } = useAuth()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  return {
    busy,
    async go(to: string | ((info: DemoInfo) => string), needsSession: boolean) {
      setBusy(true)
      try {
        const data = info ?? (await api<DemoInfo>('/demo/info'))
        if (needsSession && !isDemoUser(user)) {
          const res = await api<{ token: string; user: User }>('/demo/session', { method: 'POST' })
          signIn(res.token, res.user)
        }
        navigate(typeof to === 'string' ? to : to(data))
      } catch {
        setBusy(false)
      }
    },
  }
}

interface StepProps {
  n: number
  title: string
  children: ReactNode
  /** El ejemplo de cómo se ve (a la derecha en pantalla grande). */
  example?: ReactNode
  /** «Pruébalo»: la pantalla de la demo y si pide entrar a la cuenta de la demo. */
  tryIt?: { to: string | ((info: DemoInfo) => string); session: boolean; label?: string }
}

function Steps({ steps, demo, info }: { steps: StepProps[]; demo: boolean; info: DemoInfo | null }) {
  const tryIt = useTry(info)
  return (
    <ol className="guide-steps">
      {steps.map((s) => (
        <li key={s.n} className="guide-step">
          <span className="guide-num" aria-hidden="true">
            {s.n}
          </span>
          <div className="guide-body">
            <div className="stack" style={{ gap: 8 }}>
              <h3>{s.title}</h3>
              <div className="guide-text">{s.children}</div>
              {demo && s.tryIt && (
                <button type="button" className="link-btn guide-try" disabled={tryIt.busy} onClick={() => tryIt.go(s.tryIt!.to, s.tryIt!.session)}>
                  {s.tryIt.label ?? 'Pruébalo en la demo'} ›
                </button>
              )}
            </div>
            {s.example && <div className="guide-example">{s.example}</div>}
          </div>
        </li>
      ))}
    </ol>
  )
}

export default function Guide() {
  const { data: info, status } = useApi<DemoInfo>(isConfigured && BRAND.demo ? '/demo/info' : null)
  const demo = Boolean(BRAND.demo && isConfigured && status !== 404)
  const operator = Boolean(BRAND.demo)

  const business: StepProps[] = [
    {
      n: 1,
      title: 'Entra con tu correo',
      children: <p>Escribe tu correo y te llega un código de 6 dígitos. No hay contraseñas que recordar.</p>,
      tryIt: { to: '/panel', session: true, label: 'Ver el panel de la demo' },
    },
    {
      n: 2,
      title: 'Registra tu negocio',
      children: <p>Pon el nombre, el giro y sube tu logo. Puedes manejar hasta 5 negocios con la misma cuenta.</p>,
    },
    {
      n: 3,
      title: 'Crea tu programa',
      children: (
        <ul>
          <li><b>Sellos:</b> un sello por visita y el premio al completar la tarjeta.</li>
          <li><b>Puntos:</b> puntos por cada L 100 de compra.</li>
          <li><b>Cashback:</b> un porcentaje de cada compra regresa como saldo.</li>
          <li><b>Gift card:</b> saldo de regalo que se cobra en caja.</li>
        </ul>
      ),
      tryIt: { to: '/panel/programas/nuevo', session: true },
    },
    {
      n: 4,
      title: 'Diseña tu tarjeta',
      children: (
        <p>
          Elige el color, los íconos de los sellos y del premio, el fondo y cómo le dices a tu cliente («Miembro», «Socio»). Puedes
          subir tu logo horizontal. La vista previa cambia al momento y los cambios llegan a las tarjetas que ya existen.
        </p>
      ),
      example: (
        <WalletCard
          type="sellos"
          color={SAMPLE_COLOR}
          businessName="Café La Ceiba"
          headline={{ label: 'SELLOS', value: '3/8' }}
          stamps={3}
          stampsGoal={8}
          customerName="Andrea Paz"
          reward="Café gratis"
          design={SAMPLE_DESIGN}
        />
      ),
      tryIt: { to: '/panel', session: true, label: 'Abre un programa en la demo' },
    },
    {
      n: 5,
      title: 'Imprime el cartel con tu QR',
      children: <p>En el panel, toca «Imprimir cartel» y ponlo en el mostrador. Tus clientes lo escanean con la cámara para unirse.</p>,
      example: (
        <div className="guide-qr">
          <Qr value={appUrl(`unete/${info?.join_slug ?? 'tu-negocio'}`)} alt="QR de ejemplo para unirse al programa" />
          <span className="small muted">Escanea para unirte</span>
        </div>
      ),
    },
    {
      n: 6,
      title: 'En caja, escanea y suma',
      children: (
        <p>
          Con el teléfono de la caja toca «Escanear» y apunta al QR de la tarjeta del cliente. Dale «+1 sello» o escribe el monto de
          la compra para los puntos o el cashback. Su tarjeta se actualiza sola.
        </p>
      ),
      tryIt: { to: (d) => `/panel/tarjetas/${d.card_id}`, session: true, label: 'Ver una tarjeta como la ve la caja' },
    },
    {
      n: 7,
      title: 'Crea una ruleta o una rifa',
      children: (
        <p>
          Cada visita le da al cliente una vuelta de ruleta o un boleto de rifa. Tú eliges los premios y qué tan seguido sale cada uno.
          El premio le llega como cupón y lo canjeas en caja; la rifa la sorteas desde el panel.
        </p>
      ),
      example: (
        <div className="guide-wheel">
          <Wheel slices={WHEEL} label="Ruleta de ejemplo con premios como café gratis, 10 % menos y postre" />
        </div>
      ),
      tryIt: { to: '/panel', session: true, label: 'Ver los juegos en la demo' },
    },
    {
      n: 8,
      title: 'Mira tu tablero y publica promociones',
      children: (
        <p>
          El tablero te dice cuántas visitas y ventas tuviste, tu ticket promedio y cuántos clientes regresan. Las promociones que
          publicas les llegan a tus clientes en la app.
        </p>
      ),
      tryIt: { to: '/panel/tablero', session: true },
    },
  ]

  const customer: StepProps[] = [
    {
      n: 1,
      title: 'Escanea el QR del mostrador',
      children: <p>Con la cámara del teléfono. Se abre la página del negocio con su programa.</p>,
      tryIt: { to: (d) => `/unete/${d.join_slug}`, session: false, label: 'Abrir la página para unirse' },
    },
    {
      n: 2,
      title: 'Pon tu nombre y tu celular',
      children: <p>Tu celular de Honduras (+504). No descargas nada ni creas contraseñas.</p>,
    },
    {
      n: 3,
      title: 'Guarda tu tarjeta en el Wallet',
      children: <p>Con un toque queda en el Wallet de tu teléfono, junto a tus otras tarjetas. También te llega el enlace por si la quieres abrir en el navegador.</p>,
      example: (
        <WalletCard
          type="sellos"
          color={SAMPLE_COLOR}
          businessName="Café La Ceiba"
          headline={{ label: 'SELLOS', value: '6/8' }}
          stamps={6}
          stampsGoal={8}
          customerName="Andrea Paz"
          reward="Café gratis"
          design={SAMPLE_DESIGN}
        />
      ),
      tryIt: { to: (d) => `/tarjeta/${d.card_id}`, session: false, label: 'Ver la tarjeta de ejemplo' },
    },
    {
      n: 4,
      title: 'Muestra tu QR en caja',
      children: <p>Te suman el sello, los puntos o el cashback y tu tarjeta se actualiza sola. Cuando completas, te avisa que ya ganaste tu premio.</p>,
    },
    {
      n: 5,
      title: 'Gira la ruleta y canjea',
      children: <p>Cada visita te da una vuelta. Si ganas, te sale un cupón: muéstralo en caja para canjearlo.</p>,
      tryIt: { to: (d) => `/tarjeta/${d.card_id}`, session: false, label: 'Girar la ruleta de ejemplo' },
    },
    {
      n: 6,
      title: 'La app (opcional)',
      children: <p>Con la app ves todas tus tarjetas juntas, te unes a otros negocios y descubres promociones en «Explorar».</p>,
    },
  ]

  const network: StepProps[] = [
    {
      n: 1,
      title: `El back office de ${OPERATOR}`,
      children: (
        <p>
          Toda la red en una pantalla: comercios activos y nuevos, clientes, visitas, ventas, premios y saldo en tarjetas, por día y por
          industria. Cada comercio tiene su detalle.
        </p>
      ),
      tryIt: { to: '/bo', session: true, label: 'Ver el back office de la demo' },
    },
  ]

  return (
    <>
      <header className="page topbar">
        <Logo />
        <Link className="btn btn-ghost" to="/">
          Inicio
        </Link>
      </header>
      <main className="page guide">
        <div className="stack" style={{ gap: 12 }}>
          <h1>Cómo se usa {BRAND.name}</h1>
          <p className="lead muted">Paso a paso, para el comercio y para sus clientes.</p>
        </div>

        {demo && (
          <div className="panel guide-tour">
            <div className="stack" style={{ gap: 6 }}>
              <h2>Recorrido guiado</h2>
              <p className="muted" style={{ margin: 0 }}>
                Te llevamos por las pantallas reales de la demo{operator ? `: el back office de ${OPERATOR}, ` : ': '}el panel del
                comercio y la tarjeta del cliente. Toma unos 2 minutos.
              </p>
            </div>
            <TourButton label="Empezar el recorrido" />
          </div>
        )}

        <nav className="guide-nav" aria-label="Secciones de la guía">
          <a href="#comercio">Para el comercio</a>
          <a href="#cliente">Para el cliente</a>
          {operator && <a href="#red">Para {OPERATOR}</a>}
        </nav>

        <section id="comercio" className="stack guide-section">
          <h2>Para el comercio</h2>
          <Steps steps={business} demo={demo} info={info ?? null} />
        </section>

        <section id="cliente" className="stack guide-section">
          <h2>Para el cliente</h2>
          <Steps steps={customer} demo={demo} info={info ?? null} />
        </section>

        {operator && (
          <section id="red" className="stack guide-section">
            <h2>Para {OPERATOR}</h2>
            <Steps steps={network} demo={demo} info={info ?? null} />
          </section>
        )}

        <div className="panel stack center" style={{ gap: 12 }}>
          <h2>¿Listo para empezar?</h2>
          <Link className="btn btn-primary" to="/entrar" style={{ justifySelf: 'center' }}>
            Crear mi programa
          </Link>
        </div>
      </main>
    </>
  )
}
