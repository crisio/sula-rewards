// Las tarjetas que agrega el cliente en la demo de ClinPays: solo en la memoria de esta pantalla abierta (al recargar
// la página o cerrar la app se olvidan) y solo la marca, los últimos 4 dígitos y el nombre. Nunca el número completo ni
// el CVV, y nada se guarda en el teléfono ni en el servidor. En la versión real, aquí iría el token de la pasarela.
import type { CardBrand } from '../components/CardCheckout'

export interface PaymentMethod {
  id: string
  brand: CardBrand
  last4: string
  name: string
  /** Si al pagar pide la verificación del banco (en la demo, nunca). */
  verify: boolean
  isDefault: boolean
}

let methods: PaymentMethod[] = []

// Lo que guardaban versiones anteriores de la demo en el teléfono se borra.
try {
  localStorage.removeItem('metodos-pago')
  localStorage.removeItem('tarjeta-guardada')
} catch {
  // Sin almacenamiento: no hay nada que borrar.
}

export function readMethods(): PaymentMethod[] {
  return methods.map((m) => ({ ...m }))
}

/** Agrega la tarjeta (si ya estaba, la reemplaza) y la deja predeterminada si se pidió o si es la primera. */
export function addMethod(card: Omit<PaymentMethod, 'id' | 'isDefault'>, makeDefault: boolean): PaymentMethod {
  const list = methods.filter((m) => !(m.brand === card.brand && m.last4 === card.last4))
  const isDefault = makeDefault || !list.some((m) => m.isDefault)
  const method: PaymentMethod = { ...card, id: `m${Date.now().toString(36)}`, isDefault }
  methods = [...(isDefault ? list.map((m) => ({ ...m, isDefault: false })) : list), method]
  return method
}

export function removeMethod(id: string) {
  methods = methods.filter((m) => m.id !== id)
  if (methods.length > 0 && !methods.some((m) => m.isDefault)) methods[0].isDefault = true
  return readMethods()
}
