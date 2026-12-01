// Gráficas en SVG hecho a mano (sin librerías): tendencia diaria, columnas, barras por categoría e indicadores.
// Una sola serie por gráfica con el color de la marca (--viz); el texto siempre en los colores de texto.
// Cada gráfica trae su tabla (botón «Ver tabla») y la misma información al pasar el dedo, el mouse o el teclado.
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'

/** Ancho disponible del contenedor (para dibujar en píxeles reales y que el texto no se encoja en el teléfono). */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(320)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    setWidth(el.clientWidth || 320)
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(200, Math.floor(entry.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, width] as const
}

/** Escala «bonita» del eje: 0 y 2 a 4 marcas redondas que cubren el máximo. */
function niceTicks(max: number) {
  if (max <= 0) return [0, 1]
  const raw = max / 3
  const pow = 10 ** Math.floor(Math.log10(raw))
  // Paso de al menos 1: no hay medias visitas.
  const step = Math.max(1, [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? raw)
  const ticks = [0]
  while (ticks[ticks.length - 1] < max) ticks.push(+(ticks[ticks.length - 1] + step).toFixed(6))
  return ticks
}

export interface TableSpec {
  columns: string[]
  /** Celdas: texto o un enlace (la primera columna es el nombre de la fila). */
  rows: ReactNode[][]
}

/** Tarjeta de una gráfica: título, subtítulo, botón para ver la tabla y la gráfica (o su tabla). */
export function ChartCard({ title, subtitle, table, children, busy }: { title: string; subtitle?: string; table?: TableSpec; children: ReactNode; busy?: boolean }) {
  const [showTable, setShowTable] = useState(false)
  return (
    <figure className="panel viz-card" style={{ opacity: busy ? 0.55 : 1 }}>
      <div className="viz-head">
        <figcaption>
          <h3>{title}</h3>
          {subtitle && <span className="small muted">{subtitle}</span>}
        </figcaption>
        {table && (
          <button type="button" className="link-btn small" aria-pressed={showTable} onClick={() => setShowTable(!showTable)}>
            {showTable ? 'Ver gráfica' : 'Ver tabla'}
          </button>
        )}
      </div>
      {showTable && table ? <DataTable {...table} scroll /> : children}
    </figure>
  )
}

export function DataTable({ columns, rows, scroll }: TableSpec & { scroll?: boolean }) {
  return (
    <div className={scroll ? 'viz-table-wrap viz-table-scroll' : 'viz-table-wrap'}>
      <table className="viz-table">
        <thead>
          <tr>
            {columns.map((c, i) => (
              <th key={c} scope="col" className={i > 0 ? 'num' : undefined}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => (
            <tr key={r}>
              {row.map((cell, i) =>
                i === 0 ? (
                  <th key={i} scope="row">
                    {cell}
                  </th>
                ) : (
                  <td key={i} className="num">
                    {cell}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export interface Point {
  /** Texto del eje y del cuadrito («3 nov»). */
  label: string
  value: number
}

const PLOT_H = 150
const PAD_TOP = 22
const AXIS_H = 26

/**
 * Tendencia de una serie por día: línea de 2 px con un velo del 10 %. Una línea vertical sigue al dedo o al mouse y
 * el cuadrito dice el valor; con el teclado, las flechas recorren los días. Se marca solo el punto más alto.
 */
export function TrendChart({ points, format, tick, name }: { points: Point[]; format: (n: number) => string; tick?: (n: number) => string; name: string }) {
  const [wrap, width] = useWidth<HTMLDivElement>()
  const [active, setActive] = useState<number | null>(null)
  const n = points.length
  const max = Math.max(0, ...points.map((p) => p.value))
  const ticks = niceTicks(max)
  const top = ticks[ticks.length - 1]
  const tickText = tick ?? format
  const padLeft = Math.max(...ticks.map((t) => tickText(t).length)) * 7 + 10
  const padRight = 14
  const w = Math.max(40, width - padLeft - padRight)
  const x = (i: number) => padLeft + (n <= 1 ? w / 2 : (i * w) / (n - 1))
  const y = (v: number) => PAD_TOP + PLOT_H - (top ? (v / top) * PLOT_H : 0)
  const height = PAD_TOP + PLOT_H + AXIS_H

  if (n === 0) return <p className="muted small">Sin datos en este periodo.</p>

  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')
  const area = `${line} L${x(n - 1).toFixed(1)},${y(0)} L${x(0).toFixed(1)},${y(0)} Z`
  // Etiquetas del eje X: las que quepan (una cada ~64 px), siempre la primera y la última.
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(w / 64))))
  const xTicks = points.map((_, i) => i).filter((i) => i % every === 0 && x(n - 1) - x(i) >= 64)
  if (n > 1) xTicks.push(n - 1)
  const peak = max > 0 ? points.findIndex((p) => p.value === max) : -1

  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - box.left
    setActive(Math.min(n - 1, Math.max(0, Math.round(((px - padLeft) / w) * (n - 1)))))
  }
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, Home: -n, End: n }[e.key]
    if (step === undefined) {
      if (e.key === 'Escape') setActive(null)
      return
    }
    e.preventDefault()
    setActive((a) => Math.min(n - 1, Math.max(0, (a ?? n - 1) + step)))
  }

  const total = points.reduce((s, p) => s + p.value, 0)
  const summary = `${name}: ${n} días, del ${points[0].label} al ${points[n - 1].label}. Máximo ${format(max)}${peak >= 0 ? ` el ${points[peak].label}` : ''}. Total ${format(total)}. Usa las flechas para recorrer los días.`
  const tipLeft = active === null ? 0 : Math.min(Math.max(x(active), 70), width - 70)

  return (
    <div ref={wrap} className="viz-plot">
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={summary}
        tabIndex={0}
        onPointerMove={pick}
        onPointerDown={pick}
        onPointerLeave={() => setActive(null)}
        onFocus={() => setActive((a) => a ?? n - 1)}
        onBlur={() => setActive(null)}
        onKeyDown={onKey}
        style={{ touchAction: 'pan-y' }}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padLeft} x2={padLeft + w} y1={y(t)} y2={y(t)} className={t === 0 ? 'viz-base' : 'viz-grid'} />
            <text x={padLeft - 8} y={y(t)} dy="0.32em" textAnchor="end" className="viz-tick">
              {tickText(t)}
            </text>
          </g>
        ))}
        {xTicks.map((i) => (
          <text key={i} x={x(i)} y={PAD_TOP + PLOT_H + 18} textAnchor={i === 0 && n > 1 ? 'start' : i === n - 1 && n > 1 ? 'end' : 'middle'} className="viz-tick">
            {points[i].label}
          </text>
        ))}
        <path d={area} className="viz-area" />
        <path d={line} className="viz-line" />
        {peak >= 0 && active === null && (
          <g>
            <circle cx={x(peak)} cy={y(max)} r={4} className="viz-dot" />
            <text x={Math.min(Math.max(x(peak), padLeft + 24), padLeft + w - 24)} y={y(max) - 10} textAnchor="middle" className="viz-label">
              {format(max)}
            </text>
          </g>
        )}
        {active !== null && (
          <g>
            <line x1={x(active)} x2={x(active)} y1={PAD_TOP - 6} y2={PAD_TOP + PLOT_H} className="viz-cross" />
            <circle cx={x(active)} cy={y(points[active].value)} r={4.5} className="viz-dot" />
          </g>
        )}
      </svg>
      {active !== null && (
        <div className="viz-tip" style={{ left: tipLeft, top: 0 }} aria-hidden="true">
          <strong>{format(points[active].value)}</strong>
          <span>{points[active].label}</span>
        </div>
      )}
      <p className="sr-only" aria-live="polite">
        {active !== null ? `${points[active].label}: ${format(points[active].value)}` : ''}
      </p>
    </div>
  )
}

/** Columnas de una serie (por ejemplo, visitas por día de la semana): el valor va sobre cada columna. */
export function ColumnChart({ items, format, name }: { items: { label: string; long: string; value: number }[]; format: (n: number) => string; name: string }) {
  const [wrap, width] = useWidth<HTMLDivElement>()
  const [active, setActive] = useState<number | null>(null)
  const n = items.length
  const max = Math.max(0, ...items.map((i) => i.value))
  const plot = 120
  const top = 22
  const height = top + plot + AXIS_H
  const band = width / Math.max(1, n)
  const barW = Math.min(24, band * 0.6)
  const y = (v: number) => top + plot - (max ? (v / max) * plot : 0)

  return (
    <div ref={wrap} className="viz-plot">
      <svg width={width} height={height} role="group" aria-label={name}>
        <line x1={0} x2={width} y1={top + plot} y2={top + plot} className="viz-base" />
        {items.map((item, i) => {
          const cx = band * i + band / 2
          const x0 = cx - barW / 2
          const x1 = cx + barW / 2
          const yTop = y(item.value)
          const h = top + plot - yTop
          const r = Math.min(4, h, barW / 2)
          const d = h > 0 ? `M${x0},${top + plot} L${x0},${yTop + r} Q${x0},${yTop} ${x0 + r},${yTop} L${x1 - r},${yTop} Q${x1},${yTop} ${x1},${yTop + r} L${x1},${top + plot} Z` : ''
          return (
            <g
              key={item.label}
              tabIndex={0}
              role="img"
              aria-label={`${item.long}: ${format(item.value)}`}
              onPointerEnter={() => setActive(i)}
              onPointerLeave={() => setActive(null)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              className="viz-col"
              data-active={active === i || undefined}
            >
              {/* Zona para el dedo más grande que la columna */}
              <rect x={band * i} y={top - 18} width={band} height={plot + 18} fill="transparent" />
              {d && <path d={d} className="viz-bar" />}
              <text x={cx} y={yTop - 6} textAnchor="middle" className="viz-label">
                {format(item.value)}
              </text>
              <text x={cx} y={top + plot + 18} textAnchor="middle" className="viz-tick">
                {item.label}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

export interface BarItem {
  key: string
  label: string
  value: number
  /** Punto de color de la entidad (el color del programa), junto al nombre. */
  dot?: string
  /** Texto chico debajo del nombre («12 clientes · L 3,200.00»). */
  detail?: string
}

/** Barras horizontales ordenadas (una sola tinta): nombre y valor arriba, la barra debajo. Se lee bien a 360 px. */
export function BarList({ items, format, empty = 'Sin datos en este periodo.' }: { items: BarItem[]; format: (n: number) => string; empty?: string }) {
  if (items.length === 0) return <p className="muted small" style={{ margin: 0 }}>{empty}</p>
  const max = Math.max(1, ...items.map((i) => i.value))
  return (
    <ul className="bar-list">
      {items.map((item) => (
        <li key={item.key}>
          <div className="bar-list-head">
            <span className="bar-list-name">
              {item.dot && <span className="dot" style={{ background: item.dot }} aria-hidden="true" />}
              <span>
                {item.label}
                {item.detail && <span className="small muted bar-list-detail">{item.detail}</span>}
              </span>
            </span>
            <strong className="bar-list-value">{format(item.value)}</strong>
          </div>
          <span className="bar-list-track" aria-hidden="true">
            <span className="bar-list-bar" style={{ width: `${(item.value / max) * 100}%` }} />
          </span>
        </li>
      ))}
    </ul>
  )
}

export type DeltaKind = 'count' | 'rate'

/** ▲/▼ con texto: «▲ sube 12 %», «▼ baja 3 pts», «= sin cambio». `good` = si subir es bueno (null = neutro). */
export function Delta({ current, previous, kind = 'count', good = true, period }: { current: number; previous: number; kind?: DeltaKind; good?: boolean | null; period: string }) {
  let text: string
  let dir = 0
  if (kind === 'rate') {
    const pts = Math.round((current - previous) * 100)
    dir = Math.sign(pts)
    text = pts === 0 ? '= sin cambio' : `${pts > 0 ? '▲ sube' : '▼ baja'} ${Math.abs(pts)} ${Math.abs(pts) === 1 ? 'pt' : 'pts'}`
  } else if (previous === 0) {
    dir = Math.sign(current)
    text = current === 0 ? '= sin cambio' : '▲ antes no había'
  } else {
    const pct = Math.round(((current - previous) / previous) * 100)
    dir = Math.sign(pct)
    text = pct === 0 ? '= sin cambio' : `${pct > 0 ? '▲ sube' : '▼ baja'} ${Math.abs(pct).toLocaleString('en-US')} %`
  }
  const tone = dir === 0 || good === null ? 'flat' : (dir > 0) === good ? 'good' : 'bad'
  return (
    <span className={`kpi-delta kpi-${tone}`} title={`Contra ${period}`}>
      {text}
      <span className="sr-only"> contra {period}</span>
    </span>
  )
}

/** Indicador: nombre, cifra y su cambio contra el periodo anterior. */
export function Kpi({ label, value, delta }: { label: string; value: string; delta?: ReactNode }) {
  return (
    <div className="kpi">
      <span className="kpi-label">{label}</span>
      {/* Las cifras largas (L 205,291.50) se achican para caber sin partirse */}
      <b className={value.length > 9 ? 'kpi-value kpi-value-long' : 'kpi-value'}>{value}</b>
      {delta}
    </div>
  )
}

/** Selector de periodo (7, 30 o 90 días): va arriba de todo lo que filtra. */
export function PeriodPicker({ value, onChange, options = [7, 30, 90] }: { value: number; onChange: (days: number) => void; options?: number[] }) {
  return (
    <div className="seg" role="group" aria-label="Periodo">
      {options.map((d) => (
        <button key={d} type="button" aria-pressed={value === d} onClick={() => onChange(d)}>
          {d} días
        </button>
      ))}
    </div>
  )
}
