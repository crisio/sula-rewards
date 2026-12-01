import type { User } from './types'

/** La cuenta compartida de la demo abierta (DEMO_OPEN en la API de la marca). */
export const DEMO_EMAIL = 'demo@demo.invalid'

export const isDemoUser = (user: User | null) => user?.email.toLowerCase() === DEMO_EMAIL
