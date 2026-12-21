// Modo "Rainy 2": la lluvia la hace la librería raindrop-fx (MIT, de SardineFish), que simula
// y dibuja las gotas por su cuenta en su propio canvas WebGL2, con vaho que vuelve.
// Encima, el logo escrito con el dedo: una "ventana" con la misma foto, nítida, recortada con
// la forma de los trazos del logo.
import { useEffect, useMemo, useRef, useState } from 'react'
import type RaindropFXTipo from 'raindrop-fx'
import { dibujoLogo, MARGEN } from './vaho'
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

export default function RainyDos({ ranura, aliento, activo }: {
  ranura: React.RefObject<HTMLButtonElement | null>
  /** Cambia cada vez que se le echa aliento al logo */
  aliento: number
  /** Si el modo está a la vista. Al salir no se desmonta: solo se pausa y se esconde,
   *  porque raindrop-fx guarda recursos de WebGL de forma global y una segunda
   *  instancia se dibuja rota (medio lienzo blanco, medio negro). */
  activo: boolean
}) {
  const lienzo = useRef<HTMLCanvasElement>(null)
  const ventana = useRef<HTMLDivElement>(null)
  const [error, setError] = useState(false)
  const mascara = useMemo(mascaraLogo, [])
  const activoRef = useRef(activo)
  activoRef.current = activo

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
      {error && <div className="rainy-dos-respaldo" />}
      <div ref={ventana} className="rainy-dos-ventana"
        style={{ maskImage: `url(${mascara})`, WebkitMaskImage: `url(${mascara})` }} />
    </div>
  )
}
