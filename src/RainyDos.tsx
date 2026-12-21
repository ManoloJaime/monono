// Modo "Rainy 2": la lluvia la hace la librería raindrop-fx (MIT, de SardineFish), que simula
// y dibuja las gotas por su cuenta en su propio canvas WebGL2, con vaho que vuelve.
// Encima, el logo escrito con el dedo: una "ventana" con la misma foto, nítida, recortada con
// la forma de los trazos del logo.
import { useEffect, useMemo, useRef, useState } from 'react'
import type RaindropFXTipo from 'raindrop-fx'
import { dibujoLogo, MARGEN, GROSOR_LOGO } from './vaho'
import { LETRAS_W, LETRAS_H } from './letras'
import { sinMovimiento } from './estado'

const FOTO = '/img/lluvia-ciudad.webp'

/** La máscara del logo: blanco y transparente, para usar con mask-image */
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
  return s.toDataURL()
}

type Gota = { pos: { x: number; y: number }; size: { x: number }; destroied: boolean }

/** Distancia de un punto a un segmento */
function distSegmento(px: number, py: number, x0: number, y0: number, x1: number, y1: number) {
  const dx = x1 - x0, dy = y1 - y0
  const l2 = dx * dx + dy * dy
  const t = l2 ? Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / l2)) : 0
  return Math.hypot(px - (x0 + dx * t), py - (y0 + dy * t))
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
  const ventana = useRef<HTMLDivElement>(null)
  const [error, setError] = useState(false)
  const mascara = useMemo(mascaraLogo, [])
  const activoRef = useRef(activo)
  activoRef.current = activo
  const trazos = useRef<HTMLCanvasElement>(null)
  /** Las gotas grandes de la simulación, para que el dedo se las lleve */
  const gotas = useRef<Gota[] | null>(null)
  const escalaLib = useRef(1)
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
      escalaLib.current = escala()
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
        mistBlurStep: 5,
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
      gotas.current = (nuevo as unknown as { simulator: { raindrops: Gota[] } }).simulator.raindrops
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

  // Dibujar con el dedo: limpia el vidrio (se ve la calle nítida) y se lleva las gotas.
  // Lo limpio vuelve a empañarse poco a poco.
  useEffect(() => {
    if (!activo) return
    const vista = trazos.current
    if (!vista) return
    const ESC = 0.5 // la máscara va a media resolución: el borde queda suave, como de dedo
    const mascara = document.createElement('canvas')
    const gm = mascara.getContext('2d')!
    const gv = vista.getContext('2d')!
    const foto = new Image()
    foto.src = FOTO
    const ajustar = () => {
      vista.width = innerWidth; vista.height = innerHeight
      const viejo = document.createElement('canvas')
      viejo.width = mascara.width; viejo.height = mascara.height
      if (viejo.width) viejo.getContext('2d')!.drawImage(mascara, 0, 0)
      mascara.width = Math.ceil(innerWidth * ESC); mascara.height = Math.ceil(innerHeight * ESC)
      if (viejo.width) gm.drawImage(viejo, 0, 0, mascara.width, mascara.height)
    }
    ajustar()
    let ultimoTrazo = -1e9
    let limpia = true
    let antes: { x: number; y: number } | null = null
    const grosor = () => {
      const r = ranura.current?.getBoundingClientRect()
      return r ? GROSOR_LOGO * r.height / LETRAS_H : 14
    }
    const linea = (x0: number, y0: number, x1: number, y1: number) => {
      const g = grosor()
      gm.globalCompositeOperation = 'source-over'
      gm.strokeStyle = '#fff'; gm.lineCap = 'round'; gm.lineJoin = 'round'
      gm.lineWidth = g * ESC
      gm.beginPath(); gm.moveTo(x0 * ESC, y0 * ESC); gm.lineTo(x1 * ESC, y1 * ESC); gm.stroke()
      ultimoTrazo = performance.now(); limpia = false
      // las gotas que toca el dedo desaparecen (la librería tiene el eje y hacia arriba)
      const lista = gotas.current
      if (lista) {
        const k = escalaLib.current, H = innerHeight
        const ax = x0 * k, ay = (H - y0) * k, bx = x1 * k, by = (H - y1) * k
        for (const d of lista) {
          if (!d.destroied && distSegmento(d.pos.x, d.pos.y, ax, ay, bx, by) < (g / 2) * k + d.size.x * 0.25) d.destroied = true
        }
      }
    }
    const bajar = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null
      if (t?.closest?.('.orbe, button, a, .leyenda, .boton-bloom')) return
      antes = { x: e.clientX, y: e.clientY }
      linea(e.clientX, e.clientY, e.clientX + 0.1, e.clientY)
      alDibujarRef.current?.()
    }
    const mover = (e: PointerEvent) => {
      if (!antes) return
      const pts = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [e]
      for (const q of pts.length ? pts : [e]) {
        linea(antes.x, antes.y, q.clientX, q.clientY)
        antes = { x: q.clientX, y: q.clientY }
      }
    }
    const subir = () => { antes = null }
    addEventListener('pointerdown', bajar)
    addEventListener('pointermove', mover, { passive: true })
    addEventListener('pointerup', subir)
    addEventListener('pointercancel', subir)
    addEventListener('resize', ajustar)

    // Cada cuadro: la foto nítida recortada con la máscara; la máscara se va empañando
    let raf = 0, ultimoVaho = performance.now()
    const cuadro = (ahora: number) => {
      raf = requestAnimationFrame(cuadro)
      if (limpia) return
      // vuelve el vaho: primero aguanta unos segundos, luego se desvanece
      if (ahora - ultimoVaho > 250) {
        ultimoVaho = ahora
        if (ahora - ultimoTrazo > 3000) {
          gm.globalCompositeOperation = 'destination-out'
          gm.fillStyle = 'rgba(0,0,0,0.045)'
          gm.fillRect(0, 0, mascara.width, mascara.height)
        }
        if (ahora - ultimoTrazo > 28000) { gm.clearRect(0, 0, mascara.width, mascara.height); limpia = true }
      }
      gv.globalCompositeOperation = 'source-over'
      gv.clearRect(0, 0, vista.width, vista.height)
      if (limpia || !foto.complete || !foto.naturalWidth) return
      // la foto como "cover", igual que el fondo
      const s = Math.max(vista.width / foto.naturalWidth, vista.height / foto.naturalHeight)
      const w = foto.naturalWidth * s, h = foto.naturalHeight * s
      gv.drawImage(foto, (vista.width - w) / 2, (vista.height - h) / 2, w, h)
      gv.globalCompositeOperation = 'destination-in'
      gv.drawImage(mascara, 0, 0, vista.width, vista.height)
    }
    raf = requestAnimationFrame(cuadro)
    return () => {
      cancelAnimationFrame(raf)
      removeEventListener('pointerdown', bajar)
      removeEventListener('pointermove', mover)
      removeEventListener('pointerup', subir)
      removeEventListener('pointercancel', subir)
      removeEventListener('resize', ajustar)
      gv.clearRect(0, 0, vista.width, vista.height)
    }
  }, [activo, ranura])

  // La ventana con el logo sigue al hueco del logo
  useEffect(() => {
    let raf = 0
    const cuadro = () => {
      const r = ranura.current?.getBoundingClientRect()
      const v = ventana.current
      if (r && v && activoRef.current) {
        const k = r.height / LETRAS_H
        v.style.maskPosition = `${r.left - MARGEN.lado * k}px ${r.top - MARGEN.arriba * k}px`
        v.style.maskSize = `${(LETRAS_W + MARGEN.lado * 2) * k}px ${(LETRAS_H + MARGEN.arriba + MARGEN.abajo) * k}px`
        v.style.webkitMaskPosition = v.style.maskPosition
        v.style.webkitMaskSize = v.style.maskSize
      }
      raf = requestAnimationFrame(cuadro)
    }
    raf = requestAnimationFrame(cuadro)
    return () => cancelAnimationFrame(raf)
  }, [ranura])

  // Aliento: el logo se empaña y luego reaparece
  useEffect(() => {
    if (!aliento || !ventana.current) return
    const v = ventana.current
    v.classList.remove('reaparece')
    v.classList.add('empanada')
    const t = setTimeout(() => { v.classList.remove('empanada'); v.classList.add('reaparece') }, 1300)
    return () => clearTimeout(t)
  }, [aliento])

  return (
    <div className="rainy-dos" aria-hidden="true" style={activo ? undefined : { display: 'none' }}>
      <canvas ref={lienzo} className="rainy-dos-lienzo" />
      <canvas ref={trazos} className="rainy-dos-trazos" />
      {error && <div className="rainy-dos-respaldo" />}
      <div ref={ventana} className="rainy-dos-ventana"
        style={{ maskImage: `url(${mascara})`, WebkitMaskImage: `url(${mascara})` }} />
    </div>
  )
}
