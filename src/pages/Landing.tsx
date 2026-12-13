import { Link } from 'react-router-dom'
import { BRAND, BRAND_ART } from '../brand'
import { useAuth } from '../auth'
import AppStoreBadge from '../components/AppStoreBadge'
import { DemoAccess } from '../components/DemoAccess'
import { isConfigured } from '../lib/api'
import Logo from '../components/Logo'
import WalletCard from '../components/WalletCard'
import { cardDesign } from '../lib/cardDesign'
import { AppleIcon, GoogleWalletIcon, TypeIcon } from '../components/Icons'
import { savedCards } from '../lib/myCards'
import { DEFAULT_COLOR } from '../lib/format'
import type { ProgramType } from '../lib/types'

// Textos de la página de cada marca (brands/<id>/brand.json).
const L = BRAND.landing

const TYPES: { type: ProgramType; title: string; text: string; example: string }[] = [
  { type: 'sellos', title: 'Sellos', text: 'La clásica tarjetita de cartón, pero en el teléfono. Cada visita es un sello.', example: '8 cafés = 1 gratis' },
  { type: 'puntos', title: 'Puntos', text: 'Por cada L 100 de compra suman puntos que cambian por premios.', example: '10 puntos por cada L 100' },
  { type: 'cashback', title: 'Cashback', text: 'Un porcentaje de cada compra regresa como saldo para la próxima visita.', example: '5 % de vuelta en lempiras' },
  { type: 'giftcard', title: 'Gift cards', text: 'Tarjetas de regalo con saldo, para vender en caja y cobrar con el QR.', example: 'L 500 para regalar' },
]

// Capturas de la app de iOS (public/app), las mismas de la App Store.
const SHOTS = [
  { file: '01-tarjetas.jpg', alt: 'Mis tarjetas: las tarjetas de lealtad de cada negocio' },
  { file: '02-tarjeta.jpg', alt: 'Una tarjeta con su QR para caja y el botón para agregarla al Wallet' },
  { file: '03-explorar.jpg', alt: 'Explorar: promociones y negocios de San Pedro Sula' },
  { file: '06-caja-tarjeta.jpg', alt: 'La caja del negocio: 7 de 8 sellos y el botón +1 sello' },
]

export default function Landing() {
  const { user } = useAuth()
  const mine = savedCards()
  return (
    <>
      <header className="page topbar">
        <Logo />
        <span className="row" style={{ gap: 8 }}>
          <Link className="btn btn-ghost hide-small" to="/guia">
            Cómo se usa
          </Link>
          <Link className="btn btn-primary" to={user ? '/panel' : '/entrar'}>
            {user ? 'Mi panel' : 'Entrar'}
          </Link>
        </span>
      </header>

      <main className="page">
        <section className="hero">
          <div className="stack" style={{ gap: 24 }}>
            {BRAND.demo && <span className="chip chip-light" style={{ justifySelf: 'start' }}>Demo</span>}
            <h1>
              {L.heroBefore}
              <em>{L.heroEm}</em>
              {L.heroAfter}
            </h1>
            <p>{L.lead}</p>
            {/* En la demo, el enlace va junto a los accesos de la demo */}
            {!(BRAND.demo && isConfigured) && (
              <Link className="guide-link" to="/guia">
                Cómo se usa, paso a paso ›
              </Link>
            )}
            {BRAND.demo && isConfigured && (
              <div className="panel">
                <DemoAccess />
              </div>
            )}
            <div className="chips" aria-label="Funciona con">
              <span className="chip chip-dark">
                <AppleIcon /> Apple Wallet
              </span>
              <span className="chip chip-light">
                <GoogleWalletIcon /> Google Wallet
              </span>
              <span className="chip chip-sellos">Sellos</span>
              <span className="chip chip-puntos">Puntos</span>
              <span className="chip chip-cashback">Cashback</span>
              <span className="chip chip-giftcard">Gift cards</span>
            </div>
            <div className="row">
              <Link className="btn btn-primary btn-big" to={user ? '/panel' : '/entrar'}>
                {L.cta}
              </Link>
              {BRAND.appStore && <AppStoreBadge />}
            </div>
          </div>

          <div className="phone" aria-label="Ejemplo de tarjetas en el Wallet de un teléfono">
            <div className="phone-screen">
              <div className="phone-status">
                <span>9:41</span>
                <span>●●● ▮</span>
              </div>
              <div className="phone-title">Wallet</div>
              <div className="wallet-stack">
                {L.demoCards.map((card) => (
                  <WalletCard
                    key={card.businessName}
                    type={card.type}
                    businessName={card.businessName}
                    headline={{ label: card.label, value: card.value }}
                    color={card.color ?? DEFAULT_COLOR[card.type]}
                    compact
                  />
                ))}
                <WalletCard
                  type="sellos"
                  color={L.frontCard.color ?? DEFAULT_COLOR.sellos}
                  businessName={L.frontCard.businessName}
                  headline={{ label: 'Sellos', value: '7/8' }}
                  stamps={7}
                  stampsGoal={8}
                  customerName={L.frontCard.customerName}
                  reward={L.frontCard.reward}
                  design={cardDesign({ color: L.frontCard.color ?? DEFAULT_COLOR.sellos, ...L.frontCard.design })}
                />
              </div>
            </div>
          </div>
        </section>

        {mine.length > 0 && (
          <section className="panel stack" style={{ marginBottom: 24 }}>
            <h2>Tus tarjetas</h2>
            <ul className="list">
              {mine.map((card) => (
                <li key={card.id}>
                  <Link className="list-item" to={`/tarjeta/${card.id}`}>
                    <span className="row">
                      <span className="dot" style={{ background: card.color }} />
                      <strong>{card.business}</strong>
                    </span>
                    <span aria-hidden="true">›</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="section">
          <h2>Así funciona</h2>
          <div className="steps">
            {L.steps.map((step) => (
              <div key={step.title} className="panel">
                {step.icon && BRAND_ART[step.icon] && <img className="landing-art" src={BRAND_ART[step.icon]} alt="" />}
                <h3>{step.title}</h3>
                <p className="muted">{step.text}</p>
              </div>
            ))}
          </div>
        </section>

        {L.industries.length > 0 && (
          <section className="section">
            <h2>{L.industriesTitle ?? 'Una solución para cada industria'}</h2>
            <div className="types">
              {L.industries.map((item) => (
                <div key={item.name} className="panel stack" style={{ gap: 8 }}>
                  {item.icon && BRAND_ART[item.icon] && <img className="landing-art" src={BRAND_ART[item.icon]} alt="" />}
                  <strong>{item.name}</strong>
                  <p className="muted" style={{ margin: 0 }}>
                    {item.text}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {BRAND.appStore && (
        <section className="section">
          <div className="row spread app-head">
            <div className="stack" style={{ gap: 8 }}>
              <h2>La app para iPhone</h2>
              <p className="muted" style={{ margin: 0 }}>
                Tus clientes ven todas sus tarjetas y las promociones de Explorar. Tu negocio suma sellos y puntos con la cámara.
              </p>
            </div>
            <AppStoreBadge />
          </div>
          <div className="app-shots">
            {SHOTS.map((s) => (
              <img key={s.file} src={`${import.meta.env.BASE_URL}app/${s.file}`} alt={s.alt} width={460} height={1000} loading="lazy" />
            ))}
          </div>
        </section>
        )}

        <section className="section">
          <h2>Cuatro formas de premiar</h2>
          <div className="types">
            {TYPES.map((t) => (
              <div key={t.type} className="panel stack" style={{ gap: 8 }}>
                <span className={`chip chip-${t.type}`} style={{ justifySelf: 'start' }}>
                  <TypeIcon type={t.type} /> {t.title}
                </span>
                <p style={{ margin: 0 }}>{t.text}</p>
                <span className="small muted">{t.example}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="section">
          <div className="panel stack">
            <h2>{L.localTitle}</h2>
            <p className="muted" style={{ margin: 0 }}>
              {L.localText}
            </p>
          </div>
        </section>
      </main>

      <footer className="page footer row spread">
        <span>
          © {new Date().getFullYear()} {L.footer}
        </span>
        <span>{L.footerNote}</span>
      </footer>
    </>
  )
}
