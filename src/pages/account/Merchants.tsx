// Comercios: los negocios de la red con programas abiertos, para unirse (/unete/<negocio>).
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AccountTitle, BusinessThumb, LoadError } from '../../components/AccountShell'
import { useApi } from '../../lib/useApi'
import type { CardView, NetworkBusiness } from '../../lib/types'

/** Sin tildes ni mayúsculas, para buscar «cafe» y encontrar «Café». */
const plain = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

export default function Merchants() {
  const { data: businesses, error, reload } = useApi<NetworkBusiness[]>('/public/businesses')
  const { data: cards } = useApi<CardView[]>('/wallet')
  const [query, setQuery] = useState('')
  const mine = new Set(cards?.map((c) => c.business.slug))
  const q = plain(query.trim())
  const shown = businesses?.filter((b) => !q || plain([b.name, b.category, b.city].filter(Boolean).join(' ')).includes(q))

  return (
    <div className="stack">
      <AccountTitle title="Comercios">Los comercios de la red. Únete a su programa y suma en cada compra.</AccountTitle>
      {businesses && businesses.length > 6 && (
        <label className="field">
          <span className="sr-only">Buscar comercio</span>
          <input className="input" type="search" placeholder="Buscar por nombre, giro o ciudad" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      )}
      <section className="panel" aria-label="Comercios de la red">
        {error && !businesses && <LoadError message={error} onRetry={() => void reload()} />}
        {!businesses && !error && <p className="muted" style={{ margin: 0 }}>Cargando comercios…</p>}
        {businesses?.length === 0 && <p className="muted" style={{ margin: 0 }}>Todavía no hay comercios en la red.</p>}
        {businesses && businesses.length > 0 && shown?.length === 0 && <p className="muted" style={{ margin: 0 }}>Ningún comercio coincide con «{query.trim()}».</p>}
        {shown && shown.length > 0 && (
          <ul className="list">
            {shown.map((b) => (
              <li key={b.slug}>
                <Link className="list-item acct-row" to={`/unete/${b.slug}`}>
                  <BusinessThumb name={b.name} logoUrl={b.logo_url} />
                  <span className="acct-row-text">
                    <strong>{b.name}</strong>
                    <span className="small muted meta">
                      {b.category && <span>{b.category}</span>}
                      {b.city && <span>{b.city}</span>}
                      {mine.has(b.slug) && <span className="acct-mine">Ya eres cliente</span>}
                    </span>
                  </span>
                  {!mine.has(b.slug) && <span className="small acct-join">Unirme</span>}
                  <span aria-hidden="true">›</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
