import { autoTextColor, DARK_TEXT, LIGHT_TEXT, PATTERNS, STAMP_ICONS, svgPath, type DesignColumns } from '../lib/cardDesign'
import type { ProgramType } from '../lib/types'

/** Lo que el comercio elige para su tarjeta (lo mismo que guarda la API; null = por defecto). */
export type DesignDraft = Required<DesignColumns> & { color: string }

export const SWATCHES = ['#4f3fe0', '#f2820f', '#16a34a', '#2e2b38', '#d92d6b', '#0e7490', '#b45309', '#7c3aed', '#cfe8c8', '#ffe3a3', '#f8d7e3', '#dbe4ff']

/** El diseño de un programa como borrador para el editor. */
export const draftOf = (p: { color: string } & DesignColumns): DesignDraft => ({
  color: p.color,
  text_color: p.text_color ?? null,
  stamp_icon: p.stamp_icon ?? null,
  reward_icon: p.reward_icon ?? null,
  pattern: p.pattern ?? null,
  logo_text: p.logo_text ?? null,
  member_label: p.member_label ?? null,
})

function IconGrid({ value, fallback, onChange, label }: { value: string | null; fallback: string; onChange: (id: string) => void; label: string }) {
  const current = value ?? fallback
  return (
    <div className="icon-grid" role="radiogroup" aria-label={label}>
      {Object.entries(STAMP_ICONS).map(([id, icon]) => (
        <button key={id} type="button" role="radio" aria-checked={current === id} aria-label={icon.label} title={icon.label} className="icon-choice" onClick={() => onChange(id)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {icon.paths.map((path, i) => (
              <path key={i} d={svgPath(path)} />
            ))}
          </svg>
        </button>
      ))}
    </div>
  )
}

/** El editor del diseño de la tarjeta: color, texto, íconos de los sellos, fondo y textos. */
export default function CardDesigner({ type, value, onChange }: { type: ProgramType; value: DesignDraft; onChange: (next: DesignDraft) => void }) {
  const set = (patch: Partial<DesignDraft>) => onChange({ ...value, ...patch })
  const auto = autoTextColor(value.color)
  const textMode = value.text_color === null ? 'auto' : value.text_color === DARK_TEXT ? 'oscuro' : value.text_color === LIGHT_TEXT ? 'claro' : 'otro'
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="field">
        <span>Color de la tarjeta</span>
        <div className="swatches">
          {SWATCHES.map((s) => (
            <button key={s} type="button" className="swatch" style={{ background: s }} aria-label={`Color ${s}`} aria-pressed={value.color === s} onClick={() => set({ color: s })} />
          ))}
          <label className="swatch swatch-custom" title="Otro color" aria-pressed={!SWATCHES.includes(value.color)}>
            <input type="color" aria-label="Otro color" value={value.color} onChange={(e) => set({ color: e.target.value.toLowerCase() })} />
          </label>
        </div>
      </div>

      <div className="field">
        <span>Color del texto</span>
        <div className="segmented">
          {[
            ['auto', `Automático (${auto === DARK_TEXT ? 'oscuro' : 'blanco'})`, null],
            ['oscuro', 'Oscuro', DARK_TEXT],
            ['claro', 'Blanco', LIGHT_TEXT],
          ].map(([mode, label, color]) => (
            <button key={mode} type="button" aria-pressed={textMode === mode} onClick={() => set({ text_color: color })}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {type === 'sellos' && (
        <>
          <div className="field">
            <span>Ícono de los sellos</span>
            <IconGrid label="Ícono de los sellos" value={value.stamp_icon} fallback="check" onChange={(id) => set({ stamp_icon: id })} />
          </div>
          <div className="field">
            <span>Ícono del premio (el último sello)</span>
            <IconGrid label="Ícono del premio" value={value.reward_icon} fallback="regalo" onChange={(id) => set({ reward_icon: id })} />
          </div>
        </>
      )}

      <div className="field">
        <span>Fondo</span>
        <div className="segmented">
          {Object.entries(PATTERNS).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={(value.pattern ?? 'liso') === id} onClick={() => set({ pattern: id === 'liso' ? null : id })}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <label className="field">
        <span>Texto junto al logo</span>
        <input
          className="input"
          maxLength={20}
          value={value.logo_text ?? ''}
          placeholder="El nombre de tu negocio"
          onChange={(e) => set({ logo_text: e.target.value === '' ? null : e.target.value })}
        />
        <span className="small muted">Como el «CLUB» junto al logo. Vacío: el nombre del negocio (o nada si subiste tu logo horizontal).</span>
      </label>

      <label className="field">
        <span>¿Cómo le dices a tu cliente?</span>
        <input
          className="input"
          maxLength={16}
          value={value.member_label ?? ''}
          placeholder="Cliente"
          onChange={(e) => set({ member_label: e.target.value === '' ? null : e.target.value })}
        />
        <span className="small muted">Miembro, Socio, VIP… Va arriba de su nombre en la tarjeta.</span>
      </label>
    </div>
  )
}
