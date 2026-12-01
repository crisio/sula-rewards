import { Link, useSearchParams } from 'react-router-dom'
import PanelBar from '../components/PanelBar'
import { BarList, ChartCard, ColumnChart, DataTable, Delta, Kpi, PeriodPicker, TrendChart } from '../components/Charts'
import { useBusinesses } from '../lib/business'
import { compactLempiras, formatDay, lempiras, num, percent, TYPE_LABEL, WEEKDAY_LONG, WEEKDAY_SHORT } from '../lib/format'
import { useApi } from '../lib/useApi'
import type { Dashboard as DashboardData } from '../lib/types'

const PERIODS = [7, 30, 90]

/** Visitas, ventas y clientes del negocio en 7, 30 o 90 días, contra el periodo anterior. */
export default function Dashboard() {
  const { businesses, current, choose, error: bizError } = useBusinesses()
  const [params, setParams] = useSearchParams()
  const days = PERIODS.includes(Number(params.get('dias'))) ? Number(params.get('dias')) : 30
  const { data, error, loading, reload } = useApi<DashboardData>(current ? `/businesses/${current.id}/dashboard?days=${days}` : null)
  const period = `los ${days} días anteriores`

  return (
    <main className="page">
      <PanelBar back="/panel" title="Panel" />
      <div className="stack">
        <div className="row spread" style={{ alignItems: 'flex-end' }}>
          <div style={{ minWidth: 0 }}>
            <h1 style={{ fontSize: 28 }}>Tablero</h1>
            {businesses && businesses.length > 1 && current ? (
              <select className="input" style={{ marginTop: 6, maxWidth: 320 }} aria-label="Negocio" value={current.id} onChange={(e) => choose(e.target.value)}>
                {businesses.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            ) : (
              current && <p className="muted" style={{ margin: 0 }}>{current.name}</p>
            )}
          </div>
          <div className="stack" style={{ gap: 4, justifyItems: 'start' }}>
            <PeriodPicker value={days} onChange={(d) => setParams({ dias: String(d) }, { replace: true })} />
            {data && <span className="small muted">Desde el {formatDay(data.since)} · cambio contra {period}</span>}
          </div>
        </div>

        {bizError && <p className="notice notice-error">{bizError}</p>}
        {businesses && !current && (
          <div className="panel stack">
            <p style={{ margin: 0 }}>Primero crea tu negocio y tu primer programa.</p>
            <Link className="btn btn-primary" to="/panel">
              Ir al panel
            </Link>
          </div>
        )}
        {error && (
          <div className="notice notice-error row spread">
            <span>{error}</span>
            <button className="btn btn-ghost" onClick={() => void reload()}>
              Reintentar
            </button>
          </div>
        )}
        {!data && !error && current && <p className="muted">Cargando tus números…</p>}

        {data && (
          <div className="stack" style={{ opacity: loading ? 0.55 : 1, transition: 'opacity 0.2s ease' }} aria-busy={loading}>
            {data.kpis.customers === 0 && (
              <p className="notice">
                Todavía no tienes clientes. Cuando se unan y les sumes sellos o compras, aquí verás sus visitas y tus ventas.
              </p>
            )}
            <Kpis data={data} period={period} />
            <div className="dash-grid">
              <ChartCard
                title="Visitas por día"
                subtitle="Sellos y compras registrados en caja"
                table={{ columns: ['Día', 'Visitas', 'Clientes nuevos'], rows: data.daily.map((d) => [formatDay(d.day), num(d.visits), num(d.new_customers)]) }}
              >
                <TrendChart name="Visitas por día" points={data.daily.map((d) => ({ label: formatDay(d.day), value: d.visits }))} format={num} />
              </ChartCard>
              <ChartCard
                title="Ventas por día"
                subtitle="Compras registradas con puntos, cashback o gift card"
                table={{ columns: ['Día', 'Ventas'], rows: data.daily.map((d) => [formatDay(d.day), lempiras(d.purchases_cents)]) }}
              >
                {data.kpis.purchases_cents === 0 ? (
                  <p className="muted small" style={{ margin: 0 }}>
                    Sin ventas registradas en este periodo. Los programas de sellos no registran montos.
                  </p>
                ) : (
                  <TrendChart name="Ventas por día" points={data.daily.map((d) => ({ label: formatDay(d.day), value: d.purchases_cents }))} format={lempiras} tick={compactLempiras} />
                )}
              </ChartCard>
              <ChartCard
                title="Visitas por día de la semana"
                subtitle="Para saber qué días reforzar"
                table={{ columns: ['Día', 'Visitas'], rows: data.weekday.map((w) => [WEEKDAY_LONG[w.weekday], num(w.visits)]) }}
              >
                <ColumnChart name="Visitas por día de la semana" items={data.weekday.map((w) => ({ label: WEEKDAY_SHORT[w.weekday], long: WEEKDAY_LONG[w.weekday], value: w.visits }))} format={num} />
              </ChartCard>
              <ChartCard
                title="Por programa"
                subtitle="Visitas en el periodo"
                table={{
                  columns: ['Programa', 'Clientes', 'Visitas', 'Ventas'],
                  rows: data.by_program.map((p) => [p.name, num(p.customers), num(p.visits), lempiras(p.purchases_cents)]),
                }}
              >
                <BarList
                  empty="Todavía no tienes programas."
                  format={num}
                  items={[...data.by_program]
                    .sort((a, b) => b.visits - a.visits)
                    .map((p) => ({
                      key: p.id,
                      label: p.name,
                      dot: p.color,
                      value: p.visits,
                      detail: `${TYPE_LABEL[p.type]} · ${num(p.customers)} ${p.customers === 1 ? 'cliente' : 'clientes'}${p.purchases_cents ? ` · ${lempiras(p.purchases_cents)}` : ''}`,
                    }))}
                />
              </ChartCard>
            </div>
            <section className="panel stack">
              <div>
                <h2>Mejores clientes</h2>
                <p className="muted small" style={{ margin: 0 }}>
                  Los que más te visitaron en {days === 7 ? 'la semana' : `los últimos ${days} días`}.
                </p>
              </div>
              {data.top_customers.length === 0 ? (
                <p className="muted" style={{ margin: 0 }}>
                  Sin visitas en este periodo.
                </p>
              ) : (
                <DataTable
                  columns={['Cliente', 'Visitas', 'Compras']}
                  rows={data.top_customers.map((c) => [
                    // La primera celda lleva el enlace a su tarjeta y el programa debajo.
                    <span key={c.card_id}>
                      <Link to={`/panel/tarjetas/${c.card_id}`}>{c.name}</Link>
                      <span className="small muted" style={{ display: 'block' }}>
                        {c.program}
                      </span>
                    </span>,
                    num(c.visits),
                    c.purchases_cents ? lempiras(c.purchases_cents) : '—',
                  ])}
                />
              )}
            </section>
          </div>
        )}
      </div>
    </main>
  )
}

function Kpis({ data, period }: { data: DashboardData; period: string }) {
  const k = data.kpis
  const p = data.previous
  const d = (cur: number, prev: number, extra: Partial<Parameters<typeof Delta>[0]> = {}) => <Delta current={cur} previous={prev} period={period} {...extra} />
  return (
    <section className="kpis" aria-label="Indicadores" data-tour="tablero">
      <Kpi label="Visitas" value={num(k.visits)} delta={d(k.visits, p.visits)} />
      <Kpi label="Ventas" value={lempiras(k.purchases_cents)} delta={d(k.purchases_cents, p.purchases_cents)} />
      <Kpi label="Ticket promedio" value={lempiras(k.avg_ticket_cents)} delta={d(k.avg_ticket_cents, p.avg_ticket_cents)} />
      <Kpi label="Clientes" value={num(k.customers)} delta={d(k.customers, p.customers)} />
      <Kpi label="Clientes nuevos" value={num(k.new_customers)} delta={d(k.new_customers, p.new_customers)} />
      <Kpi label="Clientes activos" value={num(k.active_customers)} delta={d(k.active_customers, p.active_customers)} />
      <Kpi label="Regresan (2+ visitas)" value={percent(k.repeat_rate)} delta={d(k.repeat_rate, p.repeat_rate, { kind: 'rate' })} />
      <Kpi label="Premios canjeados" value={num(k.rewards_redeemed)} delta={d(k.rewards_redeemed, p.rewards_redeemed)} />
      <Kpi label="Saldo en tarjetas" value={lempiras(k.balance_cents)} delta={d(k.balance_cents, p.balance_cents, { good: null })} />
    </section>
  )
}
