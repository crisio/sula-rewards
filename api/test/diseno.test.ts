import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { exportDer, rsaKeys, selfSigned, toPem } from './certs'
import { autoTextColor, cardDesign, DARK_TEXT, LIGHT_TEXT, STAMP_ICONS } from '../src/cardDesign'
import { cardStrip, encodeRGBA } from '../src/images'
import { decodePng } from '../src/logo'
import { act, call, newCard, setupProgram } from './helpers'

// El diseño de la tarjeta por comercio (como la de ITALO Club): colores, íconos de los sellos, fondo, textos y logo
// horizontal, en la API, el pase de Apple Wallet y la tira de Google Wallet.

const SELLOS = { type: 'sellos', name: 'Club', stamps_goal: 5, reward: 'Un helado' }

async function appleVars() {
  const keys = await rsaKeys()
  return {
    APPLE_PASS_TYPE_ID: 'pass.hn.sularewards.test',
    APPLE_TEAM_ID: 'ABCDE12345',
    APPLE_PASS_CERT: await selfSigned('Pass Type ID: pass.hn.sularewards.test', keys),
    APPLE_PASS_KEY: toPem('PRIVATE KEY', await exportDer('pkcs8', keys.privateKey)),
    APPLE_WWDR_CERT: await selfSigned('WWDR de prueba', await rsaKeys()),
  }
}

async function pkpass(cardId: string) {
  const res = await call(`/public/cards/${cardId}/apple`, { env: await appleVars() })
  expect(res.status).toBe(200)
  const files = unzipSync(new Uint8Array(await res.res.arrayBuffer()))
  return { files, pass: JSON.parse(strFromU8(files['pass.json'])) }
}

const size = (png: Uint8Array) => {
  const view = new DataView(png.buffer, png.byteOffset)
  return [view.getUint32(16), view.getUint32(20)]
}

/** Un PNG transparente de w×h con un rectángulo de color en medio (como un logo con margen). */
function logoPng(w: number, h: number, box: [number, number, number, number]) {
  const px = new Uint8Array(w * h * 4)
  for (let y = box[1]; y < box[3]; y++) for (let x = box[0]; x < box[2]; x++) px.set([20, 40, 30, 255], (y * w + x) * 4)
  return encodeRGBA(w, h, px)
}

describe('diseño de la tarjeta', () => {
  it('el texto se elige solo: oscuro en fondos claros y blanco en los oscuros', () => {
    expect(autoTextColor('#cfe8c8')).toBe(DARK_TEXT) // el verde claro de ITALO
    expect(autoTextColor('#4f3fe0')).toBe(LIGHT_TEXT)
    expect(cardDesign({ color: '#cfe8c8' })).toEqual({
      textColor: DARK_TEXT,
      stampIcon: 'check',
      rewardIcon: 'regalo',
      pattern: 'liso',
      logoText: null,
      memberLabel: 'Cliente',
    })
  })

  it('el comercio cambia el diseño y la tarjeta pública lo trae', async () => {
    const { token, program, business } = await setupProgram('diseno@sps.hn', SELLOS)
    const cardId = await newCard(token, program.id)

    const patch = await call(`/programs/${program.id}`, {
      method: 'PATCH',
      token,
      json: { color: '#CFE8C8', stamp_icon: 'helado', reward_icon: 'regalo', pattern: 'circulos', logo_text: 'CLUB', member_label: 'Miembro' },
    })
    expect(patch.status).toBe(200)
    expect(patch.data).toMatchObject({ color: '#cfe8c8', stamp_icon: 'helado', pattern: 'circulos', logo_text: 'CLUB', member_label: 'Miembro' })

    const card = await call(`/public/cards/${cardId}`)
    expect(card.data.program.design).toEqual({
      textColor: DARK_TEXT,
      stampIcon: 'helado',
      rewardIcon: 'regalo',
      pattern: 'circulos',
      logoText: 'CLUB',
      memberLabel: 'Miembro',
    })
    expect(card.data.business.wordmark_url).toBeNull()

    // La página para unirse también lo trae (para mostrar la tarjeta como queda)
    const join = await call(`/public/b/${business.slug}`)
    expect(join.data.programs[0].design.stampIcon).toBe('helado')

    // «liso» o vacío regresan al valor por defecto; el texto junto al logo puede quedar en blanco a propósito
    const back = await call(`/programs/${program.id}`, { method: 'PATCH', token, json: { pattern: 'liso', stamp_icon: '', logo_text: ' ' } })
    expect(back.data).toMatchObject({ pattern: null, stamp_icon: null, logo_text: '' })
    // Lo que no se manda no cambia
    expect(back.data).toMatchObject({ member_label: 'Miembro', reward_icon: 'regalo' })
  })

  it('valida el diseño', async () => {
    const { token, program } = await setupProgram('diseno-malo@sps.hn', SELLOS)
    const bad = async (json: Record<string, unknown>) => (await call(`/programs/${program.id}`, { method: 'PATCH', token, json })).status
    expect(await bad({ stamp_icon: 'unicornio' })).toBe(400)
    expect(await bad({ pattern: 'cuadros' })).toBe(400)
    expect(await bad({ text_color: 'negro' })).toBe(400)
    expect(await bad({ logo_text: 'Un texto demasiado largo para el pase' })).toBe(400)
  })

  it('se puede elegir al crear el programa', async () => {
    const { program } = await setupProgram('diseno-nuevo@sps.hn', { ...SELLOS, stamp_icon: 'cafe', text_color: '#ffffff' })
    expect(program).toMatchObject({ stamp_icon: 'cafe', text_color: '#ffffff', pattern: null })
  })

  it('el pase de Apple Wallet sale como el de ITALO Club', async () => {
    const { token, program } = await setupProgram('italo@sps.hn', SELLOS)
    await call(`/programs/${program.id}`, {
      method: 'PATCH',
      token,
      json: { color: '#cfe8c8', stamp_icon: 'helado', pattern: 'circulos', logo_text: 'CLUB', member_label: 'Miembro' },
    })
    const cardId = await newCard(token, program.id, { customer_name: 'Julio Martínez' })
    await act(token, cardId, { action: 'sello' })

    const { files, pass } = await pkpass(cardId)
    expect(pass).toMatchObject({
      logoText: 'CLUB',
      backgroundColor: 'rgb(207, 232, 200)',
      foregroundColor: 'rgb(29, 27, 38)',
      storeCard: {
        headerFields: [{ label: 'SELLOS', value: '1 de 5' }],
        secondaryFields: [
          { label: 'MIEMBRO', value: 'Julio' },
          { label: 'PARA TU PREMIO', value: 'Faltan 4' },
        ],
      },
    })
    expect(size(files['strip@2x.png'])).toEqual([750, 288])

    // Con el premio ganado lo dice
    await act(token, cardId, { action: 'sello', count: 4 })
    expect((await pkpass(cardId)).pass.storeCard.secondaryFields[1].value).toBe('¡Ya lo ganaste!')
  })

  it('los programas sin sellos llevan tira solo si tienen fondo', async () => {
    const { token, program } = await setupProgram('puntos-diseno@sps.hn', { type: 'puntos', name: 'Puntos', points_per_100: 10, reward_points: 100, reward: 'Postre' })
    const cardId = await newCard(token, program.id)
    let { files, pass } = await pkpass(cardId)
    expect(files['strip.png']).toBeUndefined()
    expect(pass.storeCard.secondaryFields[1]).toMatchObject({ label: 'PARA TU PREMIO', value: 'Faltan 100 puntos' })
    expect((await call(`/public/cards/${cardId}/strip.png`)).status).toBe(404)

    await call(`/programs/${program.id}`, { method: 'PATCH', token, json: { pattern: 'rayas' } })
    ;({ files } = await pkpass(cardId))
    expect(size(files['strip@3x.png'])).toEqual([1125, 432])
    expect((await call(`/public/cards/${cardId}/strip.png`)).status).toBe(200)
  })

  it('el logo horizontal se recorta, va arriba en el pase y quita el nombre', async () => {
    const { token, program, business } = await setupProgram('wordmark@sps.hn', SELLOS)
    const cardId = await newCard(token, program.id)

    // Un logo cuadrado no sirve aquí
    expect((await call(`/businesses/${business.id}/wordmark`, { method: 'PUT', token, body: logoPng(200, 200, [0, 0, 200, 200]) })).status).toBe(400)

    const put = await call(`/businesses/${business.id}/wordmark`, { method: 'PUT', token, body: logoPng(1000, 400, [100, 100, 900, 300]) })
    expect(put.status).toBe(200)
    expect(put.data.wordmark_url).toMatch(new RegExp(`/public/wordmarks/${business.id}\\.png\\?v=\\d+$`))

    // El original se guarda sin el margen transparente
    const original = await call(new URL(put.data.wordmark_url).pathname)
    expect(original.res.headers.get('Content-Type')).toBe('image/png')
    const png = decodePng(new Uint8Array(await original.res.arrayBuffer()))
    expect([png.width, png.height]).toEqual([800, 200])

    // En el pase: cabe en 160×50 puntos y, sin texto elegido, no repite el nombre
    const { files, pass } = await pkpass(cardId)
    expect(size(files['logo.png'])).toEqual([160, 40])
    expect(size(files['logo@3x.png'])).toEqual([480, 120])
    expect(pass.logoText).toBeUndefined()
    expect((await call(`/public/cards/${cardId}`)).data.business.wordmark_url).toBe(put.data.wordmark_url)

    expect((await call(`/businesses/${business.id}/wordmark`, { method: 'DELETE', token })).data.wordmark_url).toBeNull()
    expect((await pkpass(cardId)).pass.logoText).toBe(business.name)
  })

  it('sin espacio reservado (Google Wallet) los sellos quedan centrados con margen', () => {
    const png = cardStrip({
      background: '#f48020',
      text: DARK_TEXT,
      goal: 8,
      stamps: 6,
      rewardReady: false,
      stampPaths: STAMP_ICONS.cafe.paths,
      rewardPaths: STAMP_ICONS.regalo.paths,
      iconKey: 'cafe:regalo',
      pattern: 'liso',
      scale: 1,
      heightPt: 123,
      reservePt: 0,
    })
    const { rgba, width, height } = decodePng(png)
    const column = (x: number) => Array.from({ length: height }, (_, y) => rgba[(y * width + x) * 4])
    for (const x of [0, 6, 12, width - 13, width - 7, width - 1]) expect(new Set(column(x))).toEqual(new Set([0xf4]))
  })

  it('la tira del pase pone los sellos a todo lo ancho, grandes y con margen, y pinta los llenos', () => {
    const png = cardStrip({
      background: '#cfe8c8',
      text: DARK_TEXT,
      goal: 8,
      stamps: 2,
      rewardReady: false,
      stampPaths: STAMP_ICONS.helado.paths,
      rewardPaths: STAMP_ICONS.regalo.paths,
      iconKey: 'helado:regalo',
      pattern: 'liso',
      scale: 1,
      heightPt: 144,
      reservePt: 0,
    })
    expect(size(png)).toEqual([375, 144])
    const { rgba, width, height } = decodePng(png)
    const at = (x: number, y: number) => [...rgba.subarray((y * width + x) * 4, (y * width + x) * 4 + 3)]
    // Margen a los dos lados
    for (let y = 0; y < height; y += 4) for (const x of [0, 8, width - 9, width - 1]) expect(at(x, y)).toEqual([207, 232, 200])
    // 8 sellos en dos filas de 4: círculos de 54 puntos (en una fila serían de 36)
    const row = Math.round(height / 2 - 4 - 27) // centro de la primera fila
    let run = 0
    let longest = 0
    for (let x = 0; x < width; x++) {
      run = at(x, row).join() === '207,232,200' ? 0 : run + 1
      longest = Math.max(longest, run)
    }
    expect(longest).toBeGreaterThanOrEqual(50)
    // Los dos primeros, llenos (del color del texto)
    let dark = 0
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (at(x, y)[0] < 60) dark++
    expect(dark).toBeGreaterThan(2 * 1500)
  })
})
