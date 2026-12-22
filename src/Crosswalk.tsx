// Modo Crosswalk: la escena del cruce peatonal (ver cruce/escena.ts) en su propio lienzo.
import { useEffect, useRef } from 'react'
import { estado } from './estado'
import { iniciarCruce } from './cruce/escena'

export default function Crosswalk({ alTocarProyecto }: { alTocarProyecto: (i: number) => void }) {
  const lienzo = useRef<HTMLCanvasElement>(null)
  const tocar = useRef(alTocarProyecto)
  tocar.current = alTocarProyecto
  useEffect(() => {
    const c = lienzo.current
    if (!c) return
    const detener = iniciarCruce(c, {
      alMoverEdificios: pos => { estado.edificios = pos },
      alTocarProyecto: i => tocar.current(i),
    })
    return () => { estado.edificios = null; detener() }
  }, [])
  return <canvas ref={lienzo} className="cruce" aria-hidden="true" />
}
