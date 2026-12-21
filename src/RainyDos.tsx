// Modo "Rainy 2": la lluvia la hace la librería raindrop-fx (MIT, de SardineFish), que simula
// y dibuja las gotas por su cuenta en su propio canvas WebGL2, con vaho que vuelve.
// Las gotas de lluvia están por fuera del vidrio. Por dentro hay vaho: el logo y lo que dibuja
// el visitante están limpiados en ese vaho con el dedo, y de ahí escurren gotitas.
import { useEffect, useMemo, useRef, useState } from 'react'
import type RaindropFXTipo from 'raindrop-fx'
import { dibujoLogo, MARGEN, GROSOR_LOGO, PUNTOS_LOGO } from './vaho'
import { LETRAS_W, LETRAS_H } from './letras'
import { sinMovimiento } from './estado'

const FOTO = '/img/lluvia-ciudad.webp'

/** El logo limpiado en el vaho: blanco donde pasó el dedo, transparente en lo demás */
function mascaraLogo() {
  const fuente = dibujoLogo()
  const c = document.createElement('canvas')
  c.width = fuente.width; c.height = fuente.height
  const g = c.getContext('2d')!
  const datos = fuente.getContext('2d')!.getImageData(0, 0, c.width, c.height)
  const d = datos.data
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i] // el rojo dice dónde hay trazo
    d[i] = 255; d[i + 1] = 255; d[i + 2] = 255; d[i + 3] = a
  }
  g.putImageData(datos, 0, 0)
  // un poco de suavizado en la orilla, como de dedo
  const s = document.createElement('canvas')
  s.width = c.width; s.height = c.height
  const gs = s.getContext('2d')!
  if ('filter' in gs) gs.filter = 'blur(2px)'
  gs.drawImage(c, 0, 0)
  return s
}

export default function RainyDos({ ranura, aliento, activo, alDibujar }: {
  ranura: React.RefObject<HTMLButtonElement | null>
  /** Cambia cada vez que se le echa aliento al logo */
  aliento: number
  /** Si el modo está a la vista. Al salir no se desmonta: solo se pausa y se esconde,
   *  porque raindrop-fx guarda recursos de WebGL de forma global y una segunda
   *  instancia se dibuja rota (medio lienzo blanco, medio negro). */
  activo: boolean
  /** Se llama la primera vez que el visitante dibuja (para esconder la pista) */
  alDibujar?: () => void
}) {
  const lienzo = useRef<HTMLCanvasElement>(null)
  const [error, setError] = useState(false)
  const logoMascara = useMemo(mascaraLogo, [])
  const activoRef = useRef(activo)
  activoRef.current = activo
  const vaho = useRef<HTMLCanvasElement>(null)
  const alDibujarRef = useRef(alDibujar)
  alDibujarRef.current = alDibujar

  // Arranca la librería (se descarga solo al entrar a este modo)
  useEffect(() => {
    const c = lienzo.current
    if (!c) return
    let fx: RaindropFXTipo | null = null
    let vivo = true
    let bucle = 0
    const escala = () => Math.min(devicePixelRatio || 1, 1.5)
    const ajustar = () => {
      const w = Math.round(innerWidth * escala()), h = Math.round(innerHeight * escala())
      c.width = w; c.height = h
      fx?.resize(w, h)
    }
    ajustar()
    import('raindrop-fx').then(async ({ default: RaindropFX }) => {
      if (!vivo) return
      const celular = Math.min(innerWidth, innerHeight) < 640
      const nuevo = new RaindropFX({
        canvas: c,
        background: FOTO,
        // Como rainymood: dentro de cada gota la calle se ve nítida
        // (poco desenfoque) y detrás el fondo va muy borroso.
        backgroundBlurSteps: 1,
        mist: true,
        mistColor: [0, 0, 0, 0],
        mistTime: 1,
        mistBlurStep: 2,
        dropletsPerSeconds: celular ? 140 : 240,
        dropletSize: [10, 26],
        spawnSize: celular ? [40, 80] : [50, 110],
        spawnLimit: celular ? 450 : 900,
        spawnInterval: sinMovimiento() ? [5, 5] : [0.04, 0.1],
        slipRate: 0,
        xShifting: [0, 0.03],
        evaporate: 3,
        trailDropSize: [0.25, 0.45],
        trailDistance: [18, 32],
        raindropShadowOffset: 0.6,
        raindropDiffuseLight: [0.12, 0.12, 0.12],
        raindropSpecularLight: [0.6, 0.6, 0.6],
        raindropSpecularShininess: 128,
      } as ConstructorParameters<typeof RaindropFX>[0])
      fx = nuevo
      // La librería avanza 0.03 s por cuadro sin importar los Hz de la
      // pantalla: a 120 Hz la lluvia iba 4 veces más rápido y saturaba el
      // vidrio. Llevamos nuestro propio reloj con el tiempo real.
      type Textura = unknown
      const interno = nuevo as unknown as {
        renderer: {
          loadAssets(): Promise<void>
          drawBackground(): void
          blurryBackground: Textura
          mistBackground: Textura
          options: { mist: boolean }
        }
        update(t: { dt: number; total: number }): void
      }
      // El fondo se pinta con la versión más borrosa y sin la capa de vaho
      // (que era la que dejaba surcos oscuros); las gotas siguen
      // refractando la versión casi nítida.
      const r = interno.renderer
      const pintarFondo = r.drawBackground.bind(r)
      r.drawBackground = () => {
        const nitida = r.blurryBackground
        r.blurryBackground = r.mistBackground
        r.options.mist = false
        pintarFondo()
        r.options.mist = true
        r.blurryBackground = nitida
      }
      await interno.renderer.loadAssets()
      if (!vivo) return
      let antes = performance.now()
      const paso = (ahora: number) => {
        if (!vivo) return
        const dt = Math.min((ahora - antes) / 1000, 0.05)
        antes = ahora
        if (dt > 0 && activoRef.current) interno.update({ dt, total: ahora / 1000 })
        bucle = requestAnimationFrame(paso)
      }
      bucle = requestAnimationFrame(paso)
    }).catch(() => setError(true))
    addEventListener('resize', ajustar)
    return () => {
      vivo = false
      removeEventListener('resize', ajustar)
      cancelAnimationFrame(bucle)
      fx?.stop()
    }
  }, [])

  // Vaho por dentro del vidrio: las gotas de la lluvia están afuera; el logo y lo que dibuja
  // el visitante se limpian en el vaho de adentro, y de ahí escurren gotitas de vez en cuando.
  const alientoT0 = useRef(-1e9)
  useEffect(() => { if (aliento) alientoT0.current = performance.now() }, [aliento])

  useEffect(() => {
    if (!activo) return
    const vista = vaho.current
    if (!vista) return
    const gv = vista.getContext('2d')!
    const ESC = 0.5 // lo limpiado va a media resolución: orilla suave, como de dedo
    const limpio = document.createElement('canvas') // trazos y caminos de gotitas (se empañan)
    const gl2 = limpio.getContext('2d')!
    const niebla = document.createElement('canvas') // cómo se ve el vaho: la calle lechosa
    const gn = niebla.getContext('2d')!
    const logo = logoMascara
    const huecos = document.createElement('canvas') // todo lo limpiado de este cuadro
    const gh = huecos.getContext('2d')!
    const nitida = document.createElement('canvas') // la calle sin desenfoque, a la medida
    const gni = nitida.getContext('2d')!
    const calle = document.createElement('canvas') // la calle recortada con lo limpiado
    const gc2 = calle.getContext('2d')!
    const foto = new Image()
    foto.src = FOTO

    // desenfoque barato para navegadores sin ctx.filter: achicar y volver a agrandar
    const pintarChico = () => {
      const chico = document.createElement('canvas')
      chico.width = Math.max(8, Math.round(innerWidth / 5)); chico.height = Math.max(8, Math.round(innerHeight / 5))
      const gc = chico.getContext('2d')!
      const sc = Math.max(chico.width / foto.naturalWidth, chico.height / foto.naturalHeight)
      gc.drawImage(foto, (chico.width - foto.naturalWidth * sc) / 2, (chico.height - foto.naturalHeight * sc) / 2, foto.naturalWidth * sc, foto.naturalHeight * sc)
      gn.imageSmoothingEnabled = true; gn.imageSmoothingQuality = 'high'
      gn.drawImage(chico, 0, 0, niebla.width, niebla.height)
    }
    const pintarNiebla = () => {
      niebla.width = innerWidth; niebla.height = innerHeight
      huecos.width = calle.width = innerWidth; huecos.height = calle.height = innerHeight
      if (!foto.naturalWidth) return
      nitida.width = innerWidth; nitida.height = innerHeight
      const sn = Math.max(nitida.width / foto.naturalWidth, nitida.height / foto.naturalHeight)
      gni.drawImage(foto, (nitida.width - foto.naturalWidth * sn) / 2, (nitida.height - foto.naturalHeight * sn) / 2, foto.naturalWidth * sn, foto.naturalHeight * sn)
      const sf = Math.max(niebla.width / foto.naturalWidth, niebla.height / foto.naturalHeight)
      if ('filter' in gn) {
        // desenfoque de verdad donde el navegador lo permite
        gn.filter = 'blur(7px)'
        const m = 60 // sin orillas oscuras por el desenfoque
        gn.drawImage(foto, (niebla.width - foto.naturalWidth * sf) / 2 - m, (niebla.height - foto.naturalHeight * sf) / 2 - m, foto.naturalWidth * sf + m * 2, foto.naturalHeight * sf + m * 2)
        gn.filter = 'none'
      } else pintarChico()
      gn.fillStyle = 'rgba(196, 206, 218, 0.24)'
      gn.fillRect(0, 0, niebla.width, niebla.height)
      // manchas: el vaho no es parejo
      for (let i = 0; i < 9; i++) {
        const x = Math.random() * niebla.width, y = Math.random() * niebla.height
        const r = (0.25 + Math.random() * 0.45) * Math.max(niebla.width, niebla.height)
        const g = gn.createRadialGradient(x, y, 0, x, y, r)
        const a = (Math.random() * 0.1).toFixed(3)
        g.addColorStop(0, `rgba(225, 232, 240, ${a})`); g.addColorStop(1, 'rgba(225, 232, 240, 0)')
        gn.fillStyle = g; gn.fillRect(0, 0, niebla.width, niebla.height)
      }
    }
    foto.onload = pintarNiebla
    const ajustar = () => {
      vista.width = innerWidth; vista.height = innerHeight
      const viejo = document.createElement('canvas')
      viejo.width = limpio.width; viejo.height = limpio.height
      if (viejo.width) viejo.getContext('2d')!.drawImage(limpio, 0, 0)
      limpio.width = Math.ceil(innerWidth * ESC); limpio.height = Math.ceil(innerHeight * ESC)
      if (viejo.width) gl2.drawImage(viejo, 0, 0, limpio.width, limpio.height)
      pintarNiebla()
    }
    ajustar()

    const grosor = () => {
      const r = ranura.current?.getBoundingClientRect()
      return r ? GROSOR_LOGO * r.height / LETRAS_H : 14
    }
    let ultimoTrazo = -1e9
    const linea = (x0: number, y0: number, x1: number, y1: number, ancho: number) => {
      gl2.globalCompositeOperation = 'source-over'
      gl2.strokeStyle = '#fff'; gl2.lineCap = 'round'; gl2.lineJoin = 'round'
      gl2.lineWidth = ancho * ESC
      gl2.beginPath(); gl2.moveTo(x0 * ESC, y0 * ESC); gl2.lineTo(x1 * ESC, y1 * ESC); gl2.stroke()
    }

    // Puntos de donde pueden escurrir gotitas: los trazos recientes del visitante
    const puntos: { x: number; y: number; t: number }[] = []
    type Gotita = { x: number; y: number; ancho: number; vel: number; resta: number; quieta: number; fin: number; muere: number }
    const gotitas: Gotita[] = []
    let siguienteGotita = performance.now() + 1500
    const soltarGotita = (x: number, y: number, ancho: number) => {
      gotitas.push({ x, y, ancho, vel: 0, resta: 30 + Math.random() * 170, quieta: 0, fin: 0, muere: 0 })
    }

    let antes: { x: number; y: number } | null = null
    const bajar = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null
      if (t?.closest?.('.orbe, button, a, .leyenda, .boton-bloom')) return
      antes = { x: e.clientX, y: e.clientY }
      linea(e.clientX, e.clientY, e.clientX + 0.1, e.clientY, grosor())
      ultimoTrazo = performance.now()
      alDibujarRef.current?.()
    }
    const mover = (e: PointerEvent) => {
      if (!antes) return
      const g = grosor()
      const pts = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [e]
      for (const q of pts.length ? pts : [e]) {
        linea(antes.x, antes.y, q.clientX, q.clientY, g)
        antes = { x: q.clientX, y: q.clientY }
        const ult = puntos[puntos.length - 1]
        if (!ult || Math.hypot(ult.x - q.clientX, ult.y - q.clientY) > 16) {
          puntos.push({ x: q.clientX, y: q.clientY, t: performance.now() })
          if (puntos.length > 200) puntos.shift()
        }
      }
      ultimoTrazo = performance.now()
    }
    const subir = () => { antes = null }
    addEventListener('pointerdown', bajar)
    addEventListener('pointermove', mover, { passive: true })
    addEventListener('pointerup', subir)
    addEventListener('pointercancel', subir)
    addEventListener('resize', ajustar)

    const quieto = sinMovimiento()
    let raf = 0, antesCuadro = performance.now(), ultimoVaho = performance.now()
    let alientoVisto = alientoT0.current, borrado = true
    const cuadro = (ahora: number) => {
      raf = requestAnimationFrame(cuadro)
      const dt = Math.min((ahora - antesCuadro) / 1000, 0.05)
      antesCuadro = ahora
      const r = ranura.current?.getBoundingClientRect()
      const k = r ? r.height / LETRAS_H : 1
      const g = grosor()

      // El vaho vuelve sobre lo limpiado: aguanta unos segundos y luego se cierra poco a poco
      if (ahora - ultimoVaho > 250) {
        ultimoVaho = ahora
        gl2.globalCompositeOperation = 'destination-out'
        gl2.fillStyle = ahora - ultimoTrazo > 3000 ? 'rgba(0,0,0,0.05)' : 'rgba(0,0,0,0.012)'
        gl2.fillRect(0, 0, limpio.width, limpio.height)
        if (ahora - ultimoTrazo > 30000 && !gotitas.length) gl2.clearRect(0, 0, limpio.width, limpio.height)
        while (puntos.length && ahora - puntos[0].t > 12000) puntos.shift()
      }

      // Aliento sobre el logo: se empaña y luego se vuelve a escribir de arriba abajo
      const ta = (ahora - alientoT0.current) / 1000
      // ...y con el mismo aliento se empañan también todos los trazos y sus gotitas
      if (ta >= 0 && ta < 0.4) {
        gl2.globalCompositeOperation = 'destination-out'
        gl2.fillStyle = 'rgba(0,0,0,0.3)'
        gl2.fillRect(0, 0, limpio.width, limpio.height)
      } else if (ta >= 0.4 && !borrado) {
        borrado = true
        gl2.clearRect(0, 0, limpio.width, limpio.height)
        gotitas.length = 0
        puntos.length = 0
      }
      if (ta < 0) borrado = false
      if (alientoT0.current !== alientoVisto) { alientoVisto = alientoT0.current; borrado = false }
      let logoAlfa = 1, logoHasta = 1
      if (ta >= 0 && ta < 4) {
        if (ta < 1.3) logoAlfa = Math.max(0, 1 - ta / 0.35)
        else { logoHasta = Math.min(1, (ta - 1.3) / 2.6); logoAlfa = 0.5 + 0.5 * logoHasta }
      }

      // Gotitas que escurren desde el logo o desde los trazos
      if (!quieto && ahora > siguienteGotita && gotitas.length < 6) {
        siguienteGotita = ahora + 900 + Math.random() * 2600
        const recientes = puntos.filter(p => ahora - p.t < 9000)
        if (recientes.length && Math.random() < 0.6) {
          const p = recientes[Math.floor(Math.random() * recientes.length)]
          soltarGotita(p.x, p.y + g * 0.3, g * (0.4 + Math.random() * 0.2))
        } else if (r && logoAlfa > 0.9 && logoHasta >= 1) {
          const p = PUNTOS_LOGO[Math.floor(Math.random() * PUNTOS_LOGO.length)]
          soltarGotita(r.left + p[0] * k, r.top + p[1] * k + g * 0.3, g * (0.4 + Math.random() * 0.2))
        }
      }
      for (const d of gotitas) {
        if (d.resta > 0) {
          // avanza a tirones: se detiene, junta agua y vuelve a correr
          if (d.quieta > 0) d.quieta -= dt
          else {
            d.vel = Math.min(d.vel + 220 * dt, 70 + d.ancho * 3)
            if (Math.random() < dt * 1.2) { d.quieta = 0.2 + Math.random() * 0.9; d.vel = 0 }
          }
          const paso = d.vel * dt
          const x1 = d.x + (Math.random() - 0.5) * 0.6
          linea(d.x, d.y, x1, d.y + paso, d.ancho * 0.7)
          d.x = x1; d.y += paso; d.resta -= paso
          if (d.resta <= 0) d.fin = ahora
        } else if (ahora - d.fin > 9000) d.muere = 1
      }
      for (let i = gotitas.length - 1; i >= 0; i--) if (gotitas[i].muere) gotitas.splice(i, 1)

      // Lo limpiado: los trazos, las gotitas y el logo, en un solo lienzo
      gh.globalCompositeOperation = 'source-over'
      gh.globalAlpha = 1
      gh.clearRect(0, 0, huecos.width, huecos.height)
      gh.drawImage(limpio, 0, 0, huecos.width, huecos.height)
      if (r && logoAlfa > 0) {
        const x = r.left - MARGEN.lado * k, y = r.top - MARGEN.arriba * k
        const w = (LETRAS_W + MARGEN.lado * 2) * k, h = (LETRAS_H + MARGEN.arriba + MARGEN.abajo) * k
        gh.save()
        gh.beginPath(); gh.rect(x, y, w, h * logoHasta); gh.clip()
        gh.globalAlpha = logoAlfa
        gh.drawImage(logo, x, y, w, h)
        gh.restore()
      }
      // Pintar: el vaho completo, se le quita lo limpiado...
      gv.globalCompositeOperation = 'source-over'
      gv.clearRect(0, 0, vista.width, vista.height)
      gv.globalAlpha = 0.55 // el vaho deja ver apenas las gotas de afuera
      gv.drawImage(niebla, 0, 0, vista.width, vista.height)
      gv.globalAlpha = 1
      gv.globalCompositeOperation = 'destination-out'
      gv.drawImage(huecos, 0, 0)
      // ...y por lo limpiado se ve la calle nítida (las gotas de afuera se siguen notando un poco)
      if (nitida.width) {
        gc2.globalCompositeOperation = 'source-over'
        gc2.clearRect(0, 0, calle.width, calle.height)
        gc2.drawImage(nitida, 0, 0)
        gc2.globalCompositeOperation = 'destination-in'
        gc2.drawImage(huecos, 0, 0)
        gv.globalCompositeOperation = 'source-over'
        gv.globalAlpha = 0.78
        gv.drawImage(calle, 0, 0)
        gv.globalAlpha = 1
      }
      // la gotita misma: una perla de agua al frente de cada camino
      gv.globalCompositeOperation = 'source-over'
      gv.globalAlpha = 1
      for (const d of gotitas) {
        const vida = d.resta > 0 ? 1 : Math.max(0, 1 - (ahora - d.fin) / 9000)
        if (vida <= 0) continue
        const rr = d.ancho * 0.5
        const gr = gv.createRadialGradient(d.x - rr * 0.3, d.y - rr * 0.35, rr * 0.1, d.x, d.y, rr)
        gr.addColorStop(0, `rgba(255,255,255,${0.55 * vida})`)
        gr.addColorStop(0.5, `rgba(200,212,226,${0.18 * vida})`)
        gr.addColorStop(1, `rgba(20,26,34,${0.35 * vida})`)
        gv.fillStyle = gr
        gv.beginPath(); gv.ellipse(d.x, d.y, rr, rr * 1.15, 0, 0, Math.PI * 2); gv.fill()
      }
    }
    raf = requestAnimationFrame(cuadro)
    return () => {
      cancelAnimationFrame(raf)
      removeEventListener('pointerdown', bajar)
      removeEventListener('pointermove', mover)
      removeEventListener('pointerup', subir)
      removeEventListener('pointercancel', subir)
      removeEventListener('resize', ajustar)
    }
  }, [activo, ranura, logoMascara])

  return (
    <div className="rainy-dos" aria-hidden="true" style={activo ? undefined : { display: 'none' }}>
      <canvas ref={lienzo} className="rainy-dos-lienzo" />
      {error && <div className="rainy-dos-respaldo" />}
      <canvas ref={vaho} className="rainy-dos-vaho" />
    </div>
  )
}
