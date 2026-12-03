// Premios: la ruleta y las rifas de las tarjetas del cliente (los mismos juegos públicos que ve en /tarjeta/:id).
import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import { AccountTitle, LoadError } from '../../components/AccountShell'
import PlayGames from '../../components/PlayGames'
import { useApi } from '../../lib/useApi'
import type { CardView } from '../../lib/types'

function CardGames({ card, onLoad }: { card: CardView; onLoad: (id: string, shown: boolean) => void }) {
  const report = useCallback((shown: boolean) => onLoad(card.id, shown), [card.id, onLoad])
  return <PlayGames cardId={card.id} title={card.business.name} onLoad={report} />
}

export default function Prizes() {
  const { data: cards, error, reload } = useApi<CardView[]>('/wallet')
  // Qué tarjetas ya cargaron sus juegos y si muestran algo.
  const [loaded, setLoaded] = useState<Record<string, boolean>>({})
  const onLoad = useCallback((id: string, shown: boolean) => setLoaded((prev) => (prev[id] === shown ? prev : { ...prev, [id]: shown })), [])
  // Las gift cards no tienen juegos.
  const withGames = cards?.filter((c) => c.program.type !== 'giftcard') ?? []
  const pending = withGames.some((c) => !(c.id in loaded))
  const anyShown = withGames.some((c) => loaded[c.id])

  return (
    <div className="stack">
      <AccountTitle title="Premios">La ruleta y las rifas de los comercios donde tienes tarjeta.</AccountTitle>
      {error && !cards && <LoadError message={error} onRetry={() => void reload()} />}
      {!cards && !error && <p className="muted">Cargando tus premios…</p>}
      {cards && withGames.length === 0 && (
        <div className="panel">
          <p className="muted" style={{ margin: 0 }}>
            Cuando tengas tarjetas, aquí salen sus juegos. <Link to="/cuenta/comercios">Busca un comercio</Link> para empezar.
          </p>
        </div>
      )}
      {withGames.map((card) => (
        <CardGames key={card.id} card={card} onLoad={onLoad} />
      ))}
      {cards && withGames.length > 0 && pending && !anyShown && <p className="muted">Cargando tus premios…</p>}
      {cards && withGames.length > 0 && !pending && !anyShown && (
        <div className="panel">
          <p className="muted" style={{ margin: 0 }}>
            Tus comercios todavía no tienen ruleta ni rifas. Cuando abran una, aquí la ves.
          </p>
        </div>
      )}
    </div>
  )
}
