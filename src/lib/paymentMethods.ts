// Los métodos de pago guardados de la app del cliente de ClinPays (en este teléfono). Solo la marca, los últimos 4 dígitos,
// el nombre y, en el modo de prueba, qué hace esa tarjeta de prueba (aprobar, pedir el código del banco). Nunca el número
// completo ni el CVV: en la versión real, aquí iría el token que devuelve la pasarela de ClinPays.
import type { CardBrand } from '../components/CardCheckout'

export interface PaymentMethod {
  id: string
  brand: CardBrand
  last4: string
  name: string
  /** En el modo de prueba: si al pagar pide la verificación del banco. */
  verify: boolean
  isDefault: boolean
}

const KEY = 'metodos-pago'
/** La tarjeta que guardaba el checkout anterior (una sola). */
const OLD_KEY = 'tarjeta-guardada'

const BRANDS = ['visa', 'mastercard', 'amex']

function valid(m: unknown): m is PaymentMethod {
  const x = m as PaymentMethod
  return Boolean(x) && typeof x.id === 'string' && BRANDS.includes(x.brand) && /^\d{4}$/.test(x.last4) && typeof x.name === 'string'
}

export function readMethods(): PaymentMethod[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (Array.isArray(list)) return list.filter(valid).map((m) => ({ ...m, verify: Boolean(m.verify), isDefault: Boolean(m.isDefault) }))
    // La del checkout anterior pasa a ser la predeterminada.
    const old = JSON.parse(localStorage.getItem(OLD_KEY) ?? 'null')
    if (old && BRANDS.includes(old.brand) && /^\d{4}$/.test(old.last4)) {
      return [{ id: 'm1', brand: old.brand, last4: old.last4, name: String(old.name ?? ''), verify: false, isDefault: true }]
    }
  } catch {
    // Sin almacenamiento: no hay tarjetas guardadas.
  }
  return []
}

export function writeMethods(list: PaymentMethod[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list))
    localStorage.removeItem(OLD_KEY)
  } catch {
    // Sin almacenamiento: no se recuerda, no pasa nada.
  }
}

/** Agrega la tarjeta (si ya estaba, la reemplaza) y la deja predeterminada si se pidió o si es la primera. */
export function addMethod(card: Omit<PaymentMethod, 'id' | 'isDefault'>, makeDefault: boolean): PaymentMethod {
  const list = readMethods().filter((m) => !(m.brand === card.brand && m.last4 === card.last4))
  const isDefault = makeDefault || !list.some((m) => m.isDefault)
  const method: PaymentMethod = { ...card, id: `m${Date.now().toString(36)}`, isDefault }
  writeMethods([...(isDefault ? list.map((m) => ({ ...m, isDefault: false })) : list), method])
  return method
}

export function removeMethod(id: string) {
  const list = readMethods().filter((m) => m.id !== id)
  if (list.length > 0 && !list.some((m) => m.isDefault)) list[0].isDefault = true
  writeMethods(list)
  return list
}
