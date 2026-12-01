// Back office del operador de la red (ClinPays): todos los comercios, sus clientes y sus ventas.
// Solo para los correos de ADMIN_EMAILS en la API (y la cuenta de la demo abierta); los demás reciben 403.
import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth'
import { BRAND, BRAND_LOGO, OPERATOR } from '../brand'
import { BarList, ChartCard, DataTable, Delta, Kpi, PeriodPicker, TrendChart } from '../components/Charts'
import { TypeIcon } from '../components/Icons'
import { BrandMark } from '../components/Logo'
import { compactLempiras, formatDateTime, formatDay, lempiras, num, timeAgo, TYPE_LABEL } from '../lib/format'
import { useApi } from '../lib/useApi'
import type { AdminBusinessDetail, AdminBusinessRow, AdminOverview, MovementKind } from '../lib/types'

const PERIODS = [7, 30, 90]

/** Barra propia del back office: logo de la marca, «Back office», el panel del comercio y salir. */
function BoBar() {
  const { signOut } = useAuth()
  return (
    <header className="stack no-print" style={{ gap: 4, padding: '16px 0 8px' }}>
      <div className="row spread">
        <Link to="/bo" className="logo bo-logo" aria-label={`${OPERATOR} · Back office, inicio`}>
          {BRAND.logo === 'image' ? (
            <img src={BRAND_LOGO} alt="" />
          ) : (
            <>
              <BrandMark size={32} />
              {OPERATOR}
            </>
          )}
          <span className="bo-sep">· Back office</span>
        </Link>
        <nav className="bo-nav" aria-label="Back office">
          <Link className="btn btn-ghost" to="/panel">
            Panel del comercio
          </Link>
          <button className="btn btn-ghost" onClick={() => void signOut()}>
            Salir
          </button>
        </nav>
      </div>
      <nav className="seg" aria-label="Secciones" style={{ justifySelf: 'start', marginTop: 8 }}>
        <NavLink to="/bo" end>
          Resumen
        </NavLink>
        <NavLink to="/bo/comercios">Comercios</NavLink>
      </nav>
    </header>
  )
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <main className="page">
      <BoBar />
      <div className="stack" style={{ marginTop: 8 }}>
        {children}
      </div>
    </main>
  )
}

/** Error de carga: 403 = esta cuenta no es operadora de la red. */
function LoadError({ status, error, retry }: { status: number | null; error: string; retry: () => void }) {
  if (status === 403) {
    return (
      <div className="panel stack">
        <h2>No tienes acceso al back office</h2>
        <p className="muted" style={{ margin: 0 }}>
          Es solo para el equipo de {OPERATOR}. Si tienes un negocio, entra a tu panel.
        </p>
        <Link className="btn btn-primary" to="/panel" style={{ justifySelf: 'start' }}>
          Ir al panel del comercio
        </Link>
      </div>
    )
  }
  return (
    <div className="notice notice-error row spread">
      <span>{error}</span>
      <button className="btn btn-ghost" onClick={retry}>
        Reintentar
      </button>
    </div>
  )
}

const TYPE_COLOR = { sellos: 'var(--sellos)', puntos: 'var(--puntos)', cashback: 'var(--cashback)', giftcard: 'var(--giftcard)' } as const

/** /bo: indicadores de toda la red, tendencias por día y los mejores comercios. */
export default function BackOffice() {
  const [params, setParams] = useSearchParams()
  const days = PERIODS.includes(Number(params.get('dias'))) ? Number(params.get('dias')) : 30
  const { data, error, status, loading, reload } = useApi<AdminOverview>(`/admin/overview?days=${days}`)
  const period = `los ${days} días anteriores`

  if (status === 403 && error) {
    return (
      <Shell>
        <LoadError status={status} error={error} retry={reload} />
      </Shell>
    )
  }

  return (
    <Shell>
      <div className="row spread" style={{ alignItems: 'flex-end' }}>
        <div>
          <h1 style={{ fontSize: 28 }}>La red de {OPERATOR}</h1>
          <p className="muted" style={{ margin: 0 }}>
            Comercios con programa de recompensas, sus clientes y sus ventas.
          </p>
        </div>
        <div className="stack" style={{ gap: 4, justifyItems: 'start' }}>
          <PeriodPicker value={days} onChange={(d) => setParams({ dias: String(d) }, { replace: true })} />
          <span className="small muted">Cambio contra {period}</span>
        </div>
      </div>
      {error && <LoadError status={status} error={error} retry={reload} />}
      {!data && !error && <p className="muted">Cargando la red…</p>}
      {data && (
        <div className="stack" style={{ opacity: loading ? 0.55 : 1, transition: 'opacity 0.2s ease' }} aria-busy={loading}>
          <section className="kpis" aria-label="Indicadores de la red" data-tour="bo-kpis">
            {(
              [
                ['Comercios', 'businesses', num],
                ['Comercios activos', 'active_businesses', num],
                ['Comercios nuevos', 'new_businesses', num],
                ['Clientes', 'customers', num],
                ['Clientes nuevos', 'new_customers', num],
                ['Visitas', 'visits', num],
                ['Ventas', 'purchases_cents', lempiras],
                ['Premios canjeados', 'rewards_redeemed', num],
                ['Promociones activas', 'promotions_active', num],
                ['Saldo en tarjetas', 'balance_cents', lempiras],
              ] as const
            ).map(([label, key, fmt]) => (
              <Kpi
                key={key}
                label={label}
                value={fmt(data.kpis[key])}
                delta={<Delta current={data.kpis[key]} previous={data.previous[key]} period={period} good={key === 'balance_cents' ? null : true} />}
              />
            ))}
          </section>

          <div className="dash-grid">
            <ChartCard
              title="Visitas por día"
              subtitle="Sellos y compras en todos los comercios"
              table={{ columns: ['Día', 'Visitas', 'Clientes nuevos'], rows: data.daily.map((d) => [formatDay(d.day), num(d.visits), num(d.new_customers)]) }}
            >
              <TrendChart name="Visitas por día" points={data.daily.map((d) => ({ label: formatDay(d.day), value: d.visits }))} format={num} />
            </ChartCard>
            <ChartCard title="Ventas por día" subtitle="Compras registradas en la red" table={{ columns: ['Día', 'Ventas'], rows: data.daily.map((d) => [formatDay(d.day), lempiras(d.purchases_cents)]) }}>
              <TrendChart name="Ventas por día" points={data.daily.map((d) => ({ label: formatDay(d.day), value: d.purchases_cents }))} format={lempiras} tick={compactLempiras} />
            </ChartCard>
            <ChartCard
              title="Comercios activos por día"
              subtitle="Con al menos una visita ese día"
              table={{ columns: ['Día', 'Comercios activos'], rows: data.daily.map((d) => [formatDay(d.day), num(d.active_businesses)]) }}
            >
              <TrendChart name="Comercios activos por día" points={data.daily.map((d) => ({ label: formatDay(d.day), value: d.active_businesses }))} format={num} />
            </ChartCard>
            <ChartCard
              title="Por industria"
              subtitle="Visitas en el periodo"
              table={{
                columns: ['Industria', 'Comercios', 'Clientes', 'Visitas', 'Ventas'],
                rows: data.by_category.map((c) => [c.category ?? 'Sin giro', num(c.businesses), num(c.customers), num(c.visits), lempiras(c.purchases_cents)]),
              }}
            >
              <BarList
                format={num}
                items={[...data.by_category]
                  .sort((a, b) => b.visits - a.visits)
                  .map((c) => ({
                    key: c.category ?? '—',
                    label: c.category ?? 'Sin giro',
                    value: c.visits,
                    detail: `${num(c.businesses)} ${c.businesses === 1 ? 'comercio' : 'comercios'} · ${num(c.customers)} clientes · ${lempiras(c.purchases_cents)}`,
                  }))}
              />
            </ChartCard>
            <ChartCard
              title="Por ciudad"
              subtitle="Clientes con tarjeta"
              table={{ columns: ['Ciudad', 'Comercios', 'Clientes'], rows: data.by_city.map((c) => [c.city ?? 'Sin ciudad', num(c.businesses), num(c.customers)]) }}
            >
              <BarList
                format={num}
                items={[...data.by_city]
                  .sort((a, b) => b.customers - a.customers)
                  .map((c) => ({
                    key: c.city ?? '—',
                    label: c.city ?? 'Sin ciudad',
                    value: c.customers,
                    detail: `${num(c.businesses)} ${c.businesses === 1 ? 'comercio' : 'comercios'}`,
                  }))}
              />
            </ChartCard>
            <ChartCard
              title="Por tipo de programa"
              subtitle="Clientes con tarjeta"
              table={{
                columns: ['Tipo', 'Programas', 'Clientes', 'Visitas'],
                rows: data.by_program_type.map((t) => [TYPE_LABEL[t.type], num(t.programs), num(t.customers), num(t.visits)]),
              }}
            >
              <BarList
                format={num}
                items={[...data.by_program_type]
                  .sort((a, b) => b.customers - a.customers)
                  .map((t) => ({
                    key: t.type,
                    label: TYPE_LABEL[t.type],
                    dot: TYPE_COLOR[t.type],
                    value: t.customers,
                    detail: `${num(t.programs)} ${t.programs === 1 ? 'programa' : 'programas'} · ${num(t.visits)} visitas`,
                  }))}
              />
            </ChartCard>
          </div>

          <section className="panel stack">
            <div className="row spread">
              <h2>Mejores comercios</h2>
              <Link className="btn btn-ghost" to="/bo/comercios">
                Ver todos
              </Link>
            </div>
            {data.top_businesses.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>
                Todavía no hay comercios con actividad.
              </p>
            ) : (
              <DataTable
                columns={['Comercio', 'Clientes', 'Visitas', 'Ventas']}
                rows={data.top_businesses.map((b) => [
                  <span key={b.id}>
                    <Link to={`/bo/comercios/${b.id}`}>{b.name}</Link>
                    <span className="small muted" style={{ display: 'block' }}>
                      {[b.category, b.city].filter(Boolean).join(' · ')} · {timeAgo(b.last_activity)}
                    </span>
                  </span>,
                  num(b.customers),
                  num(b.visits),
                  lempiras(b.purchases_cents),
                ])}
              />
            )}
          </section>
        </div>
      )}
    </Shell>
  )
}

const SORTS = [
  ['visits', 'Más visitas'],
  ['customers', 'Más clientes'],
  ['purchases', 'Más ventas'],
  ['recent', 'Más recientes'],
] as const

/** /bo/comercios: todos los comercios de la red, con búsqueda y orden. */
export function BoBusinesses() {
  const [params, setParams] = useSearchParams()
  const sort = SORTS.some(([k]) => k === params.get('orden')) ? params.get('orden')! : 'visits'
  const [q, setQ] = useState('')
  const [query, setQuery] = useState('')
  // Busca 300 ms después de la última tecla.
  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 300)
    return () => clearTimeout(t)
  }, [q])

  const { data, error, status, loading, reload } = useApi<AdminBusinessRow[]>(`/admin/businesses?q=${encodeURIComponent(query)}&sort=${sort}`)

  return (
    <Shell>
      <h1 style={{ fontSize: 28 }}>Comercios</h1>
      <div className="row">
        <input className="input" style={{ flex: '1 1 220px' }} type="search" aria-label="Buscar comercio" placeholder="Buscar por nombre, giro, ciudad o correo" value={q} onChange={(e) => setQ(e.target.value)} />
        <select
          className="input"
          style={{ flex: '0 1 200px' }}
          aria-label="Ordenar"
          value={sort}
          onChange={(e) => setParams({ orden: e.target.value }, { replace: true })}
        >
          {SORTS.map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {error && <LoadError status={status} error={error} retry={reload} />}
      {!data && !error && <p className="muted">Cargando comercios…</p>}
      {data && (
        <div className="stack" style={{ gap: 8, opacity: loading ? 0.55 : 1 }} aria-busy={loading}>
          <p className="small muted" style={{ margin: 0 }}>
            {data.length === 0 ? (query ? `Ningún comercio coincide con «${query}».` : 'Todavía no hay comercios.') : `${num(data.length)} ${data.length === 1 ? 'comercio' : 'comercios'} · visitas y ventas de los últimos 30 días`}
          </p>
          <ul className="list">
            {data.map((b) => (
              <li key={b.id}>
                <Link className="list-item" to={`/bo/comercios/${b.id}`} style={{ alignItems: 'flex-start' }}>
                  <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                    <strong>{b.name}</strong>
                    <span className="small muted" style={{ display: 'block' }}>
                      {[b.category, b.city].filter(Boolean).join(' · ')} · {b.owner_email}
                    </span>
                    <span className="small" style={{ display: 'block' }}>
                      {num(b.customers)} clientes · {num(b.visits)} visitas · {lempiras(b.purchases_cents)} · {num(b.programs)} {b.programs === 1 ? 'programa' : 'programas'}
                    </span>
                  </span>
                  <span className="small muted" style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                    {timeAgo(b.last_activity)}
                    <span aria-hidden="true" style={{ display: 'block', fontSize: 18 }}>
                      ›
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Shell>
  )
}

function describe(m: AdminBusinessDetail['movements'][number]) {
  const labels: Record<MovementKind, string> = {
    alta: 'Se unió',
    sello: `+${m.stamps} ${m.stamps === 1 ? 'sello' : 'sellos'}`,
    compra: `Compra de ${lempiras(m.purchase_cents ?? 0)}${m.points ? ` · +${num(m.points)} puntos` : m.cents ? ` · +${lempiras(m.cents)}` : ''}`,
    canje: 'Canjeó premio',
    uso: `Usó ${lempiras(Math.abs(m.cents))}`,
    recarga: `Recarga de ${lempiras(m.cents)}`,
  }
  return labels[m.kind] ?? m.kind
}

/** /bo/comercios/:id: un comercio con sus programas, promociones, últimos movimientos y su tendencia. */
export function BoBusiness() {
  const { id } = useParams()
  const { data, error, status, reload } = useApi<AdminBusinessDetail>(`/admin/businesses/${encodeURIComponent(id ?? '')}`)

  return (
    <Shell>
      <Link to="/bo/comercios" className="small" style={{ fontWeight: 600 }}>
        ‹ Comercios
      </Link>
      {error && <LoadError status={status} error={error} retry={reload} />}
      {!data && !error && <p className="muted">Cargando el comercio…</p>}
      {data && <BusinessDetail data={data} />}
    </Shell>
  )
}

function BusinessDetail({ data }: { data: AdminBusinessDetail }) {
  const b = data.business
  const visits = data.daily.reduce((s, d) => s + d.visits, 0)
  const sales = data.daily.reduce((s, d) => s + d.purchases_cents, 0)
  return (
    <>
      <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
        {b.logo_url ? (
          <img className="biz-logo" src={b.logo_url} alt="" />
        ) : (
          <span className="biz-logo biz-logo-empty" aria-hidden="true">
            {b.name.trim().charAt(0).toUpperCase()}
          </span>
        )}
        <div style={{ minWidth: 0 }}>
          <h1 style={{ fontSize: 28, overflowWrap: 'anywhere' }}>{b.name}</h1>
          <p className="muted" style={{ margin: 0, overflowWrap: 'anywhere' }}>
            {[b.category, b.city].filter(Boolean).join(' · ')}
            <br />
            {b.owner_email} · desde el {formatDay(b.created_at.slice(0, 10))}
          </p>
          <a className="small" href={`${import.meta.env.BASE_URL}unete/${b.slug}`} target="_blank" rel="noreferrer" style={{ fontWeight: 600 }}>
            Ver su página para unirse ›
          </a>
        </div>
      </div>

      <section className="kpis" aria-label="Últimos 30 días">
        <Kpi label="Visitas (30 días)" value={num(visits)} />
        <Kpi label="Ventas (30 días)" value={lempiras(sales)} />
        <Kpi label="Clientes" value={num(data.programs.reduce((s, p) => s + p.customers, 0))} />
        <Kpi label="Programas" value={num(data.programs.length)} />
      </section>

      <div className="dash-grid">
        <ChartCard title="Visitas por día" subtitle="Últimos 30 días" table={{ columns: ['Día', 'Visitas'], rows: data.daily.map((d) => [formatDay(d.day), num(d.visits)]) }}>
          <TrendChart name="Visitas por día" points={data.daily.map((d) => ({ label: formatDay(d.day), value: d.visits }))} format={num} />
        </ChartCard>
        <ChartCard title="Ventas por día" subtitle="Últimos 30 días" table={{ columns: ['Día', 'Ventas'], rows: data.daily.map((d) => [formatDay(d.day), lempiras(d.purchases_cents)]) }}>
          {sales === 0 ? (
            <p className="muted small" style={{ margin: 0 }}>
              Sin ventas registradas. Los programas de sellos no registran montos.
            </p>
          ) : (
            <TrendChart name="Ventas por día" points={data.daily.map((d) => ({ label: formatDay(d.day), value: d.purchases_cents }))} format={lempiras} tick={compactLempiras} />
          )}
        </ChartCard>
      </div>

      <div className="grid-2">
        <section className="panel stack">
          <h2>Programas</h2>
          {data.programs.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              Sin programas.
            </p>
          ) : (
            <ul className="list">
              {data.programs.map((p) => (
                <li key={p.id} className="list-item" style={{ justifyContent: 'flex-start' }}>
                  <span className="wcard-icon" style={{ background: p.color, color: '#fff' }}>
                    <TypeIcon type={p.type} />
                  </span>
                  <span style={{ minWidth: 0 }}>
                    <strong>
                      {p.name} {!p.active && <span className="badge badge-off">Pausado</span>}
                    </strong>
                    <span className="small muted">
                      {TYPE_LABEL[p.type]} · {num(p.customers)} clientes · {num(p.visits)} visitas{p.purchases_cents ? ` · ${lempiras(p.purchases_cents)}` : ''}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="panel stack">
          <h2>Promociones</h2>
          {data.promotions.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              Sin promociones.
            </p>
          ) : (
            <ul className="list">
              {data.promotions.map((p) => (
                <li key={p.id} className="list-item" style={{ display: 'block' }}>
                  <strong>
                    {p.title} {!p.active && <span className="badge badge-off">Pausada</span>}
                  </strong>
                  {p.body && <span className="small">{p.body}</span>}
                  <span className="small muted" style={{ display: 'block' }}>
                    {p.ends_on ? `Hasta el ${formatDay(p.ends_on)}` : 'Sin fecha'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="panel stack">
        <h2>Últimos movimientos</h2>
        {data.movements.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            Sin movimientos.
          </p>
        ) : (
          <ul className="list">
            {data.movements.map((m) => (
              <li key={m.id} className="list-item" style={{ alignItems: 'flex-start' }}>
                <span style={{ minWidth: 0 }}>
                  <strong>{m.customer_name}</strong>
                  <span className="small">
                    {describe(m)} · <span className="muted">{m.program}</span>
                  </span>
                </span>
                <span className="small muted" style={{ whiteSpace: 'nowrap' }}>
                  {formatDateTime(m.created_at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}
