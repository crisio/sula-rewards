import { PATTERNS, STAMP_ICONS } from './cardDesign'
import { fail } from './errors'
import { text } from './rules'

// Lo que manda el panel para el diseño de la tarjeta (ver src/cardDesign.ts). Cada campo es opcional; "" o null lo
// regresa a su valor por defecto.

export const DESIGN_COLUMNS = ['text_color', 'stamp_icon', 'reward_icon', 'pattern', 'logo_text', 'member_label'] as const
export type DesignFields = Record<(typeof DESIGN_COLUMNS)[number], string | null>

const empty = (value: unknown) => value === null || value === ''

/** Valida solo los campos que vienen; regresa los que hay que guardar. */
export function parseDesign(body: Record<string, unknown>): Partial<DesignFields> {
  const out: Partial<DesignFields> = {}
  if (body.text_color !== undefined) {
    if (empty(body.text_color)) out.text_color = null
    else if (typeof body.text_color !== 'string' || !/^#[0-9a-f]{6}$/i.test(body.text_color)) fail(400, 'El color del texto debe ser como #1d1b26')
    else out.text_color = body.text_color.toLowerCase()
  }
  for (const key of ['stamp_icon', 'reward_icon'] as const) {
    if (body[key] === undefined) continue
    if (empty(body[key])) out[key] = null
    else if (typeof body[key] !== 'string' || !STAMP_ICONS[body[key] as string]) fail(400, 'Ese ícono no existe')
    else out[key] = body[key] as string
  }
  if (body.pattern !== undefined) {
    if (empty(body.pattern) || body.pattern === 'liso') out.pattern = null
    else if (typeof body.pattern !== 'string' || !PATTERNS[body.pattern]) fail(400, 'Ese fondo no existe')
    else out.pattern = body.pattern
  }
  // El texto junto al logo puede quedar vacío a propósito (cuando el logo ya dice el nombre): " " lo deja en blanco.
  if (body.logo_text !== undefined) {
    if (body.logo_text === null) out.logo_text = null
    else if (typeof body.logo_text !== 'string') fail(400, 'El texto junto al logo no es válido')
    else out.logo_text = body.logo_text.trim() === '' ? '' : text(body.logo_text, 'el texto junto al logo', { max: 20 })
  }
  if (body.member_label !== undefined) out.member_label = empty(body.member_label) ? null : text(body.member_label, 'cómo le dices al cliente', { max: 16 })
  return out
}
