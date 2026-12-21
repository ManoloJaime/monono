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

export default function RainyDos({ ranura, aliento }: {
  ranura: React.RefObject<HTMLButtonElement | null>
  /** Cambia cada vez que se le echa aliento al logo */
  aliento: number
}) {
  const lienzo = useRef<HTMLCanvasElement>(null)
  const ventana = useRef<HTMLDivElement>(null)
  const [error, setError] = useState(false)
  const mascara = useMemo(mascaraLogo, [])

  // Arranca la librería (se descarga solo al entrar a este modo)
  useEffect(() => {
    const c = lienzo.current
    if (!c) return
    let fx: RaindropFXTipo | null = null
    let vivo = true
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
        backgroundBlurSteps: 3,
        mist: true,
        mistColor: [0.42, 0.45, 0.5, 0.55],
        mistTime: 12,
        mistBlurStep: 4,
        dropletsPerSeconds: celular ? 300 : 600,
        spawnLimit: celular ? 600 : 1500,
        spawnInterval: sinMovimiento() ? [5, 5] : [0.08, 0.16],
      } as ConstructorParameters<typeof RaindropFX>[0])
      fx = nuevo
      await nuevo.start()
    }).catch(() => setError(true))
    addEventListener('resize', ajustar)
    return () => {
      vivo = false
      removeEventListener('resize', ajustar)
      fx?.stop()
    }
  }, [])

  // La ventana con el logo sigue al hueco del logo
  useEffect(() => {
    let raf = 0
    const cuadro = () => {
      const r = ranura.current?.getBoundingClientRect()
      const v = ventana.current
      if (r && v) {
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
    <div className="rainy-dos" aria-hidden="true">
      <canvas ref={lienzo} className="rainy-dos-lienzo" />
      {error && <div className="rainy-dos-respaldo" />}
      <div ref={ventana} className="rainy-dos-ventana"
        style={{ maskImage: `url(${mascara})`, WebkitMaskImage: `url(${mascara})` }} />
    </div>
  )
}
