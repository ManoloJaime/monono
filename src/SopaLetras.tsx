// Modo Noodle: la sopa de letras (ver sopa/buenaSopa.ts). Se dibuja en su propio lienzo,
// centrada en el logo, y el logo MONONO es un fideo dentro de la sopa.
import { useEffect, useRef } from 'react'
import { estado, radioCuenco } from './estado'
import { iniciarSopa } from './sopa/buenaSopa'

export default function SopaLetras({ ranura }: { ranura: React.RefObject<HTMLButtonElement | null> }) {
  const lienzo = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = lienzo.current
    if (!c) return
    const rect = () => ranura.current?.getBoundingClientRect() ?? null
    const detener = iniciarSopa(c, {
      centro: () => {
        const r = rect()
        return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: innerWidth / 2, y: innerHeight / 2 }
      },
      radioSopa: () => radioCuenco(innerWidth, innerHeight) * 0.95,
      rectLogo: rect,
      exponer: (api: typeof estado.sopa) => { estado.sopa = api },
    })
    return () => { estado.sopa = null; detener() }
  }, [ranura])
  return <canvas ref={lienzo} className="sopa-letras" aria-hidden="true" />
}
