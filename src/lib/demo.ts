import type { User } from './types'

/** La cuenta compartida de la demo abierta (DEMO_OPEN en la API de la marca). */
export const DEMO_EMAIL = 'demo@demo.invalid'

export const isDemoUser = (user: User | null) => user?.email.toLowerCase() === DEMO_EMAIL

/** La cuenta de prueba del cliente (Andrea Paz, `POST /demo/customer-session`): solo usa la app del cliente. */
export const DEMO_CUSTOMER_EMAIL = 'cliente@demo.invalid'

export const isDemoCustomer = (user: User | null) => user?.email.toLowerCase() === DEMO_CUSTOMER_EMAIL
