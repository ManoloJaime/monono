// Modo Noodle: letras de pasta flotando en la sopa de tomate. Giran despacio con el caldo
// y el visitante las revuelve con el dedo o el mouse. Le hacen espacio al logo, que es el
// "mensaje" escrito en la sopa.
import { useEffect, useRef } from 'react'
import { estado, radioCuenco, sinMovimiento } from './estado'

const ABC = 'AAABCDEEEFGHIIJKLMNNOOOOPQRSSTUUVWXYZ'

type Letra = {
  x: number; y: number // relativo al centro del tazón, en px
  vx: number; vy: number // empujón (al revolver), aparte de la corriente
  r0: number // distancia al centro a la que tiende a volver (para que no se amontonen en la orilla)
  ang: number; giro: number
  ch: string; tam: number; fase: number
}

export default function SopaLetras({ ranura }: { ranura: React.RefObject<HTMLButtonElement | null> }) {
  const lienzo = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const c = lienzo.current
    if (!c) return
    const g = c.getContext('2d')!
    const quieto = sinMovimiento()
    let dpr = 1, R = 300, cx = 0, cy = 0
    let letras: Letra[] = []
    let remolino = 0.12 // rad/s del caldo; revolver lo acelera y luego se calma

    const zonaLogo = () => {
      const r = ranura.current?.getBoundingClientRect()
      if (!r) return null
      // elipse alrededor del logo, relativa al centro del tazón
      return { x: r.left + r.width / 2 - cx, y: r.top + r.height / 2 - cy, rx: r.width * 0.72, ry: r.height * 0.6 }
    }
    const fueraDelLogo = (x: number, y: number) => {
      const z = zonaLogo()
      if (!z) return true
      const dx = (x - z.x) / z.rx, dy = (y - z.y) / z.ry
      return dx * dx + dy * dy > 1
    }

    const ajustar = () => {
      dpr = Math.min(devicePixelRatio || 1, 2)
      c.width = Math.round(innerWidth * dpr); c.height = Math.round(innerHeight * dpr)
      R = radioCuenco(innerWidth, innerHeight)
      const r = ranura.current?.getBoundingClientRect()
      cx = r ? r.left + r.width / 2 : innerWidth / 2
      cy = r ? r.top + r.height / 2 : innerHeight / 2
      const n = Math.round(Math.min(60, Math.max(30, R * 0.17)))
      const tam = Math.max(13, R * 0.072)
      // se reparten en el caldo, sin caer sobre el logo
      letras = []
      let intentos = 0
      while (letras.length < n && intentos++ < 4000) {
        const a = Math.random() * Math.PI * 2
        const rr = Math.sqrt(Math.random()) * R * 0.86
        const x = Math.cos(a) * rr, y = Math.sin(a) * rr
        if (!fueraDelLogo(x, y)) continue
        if (letras.some(l => Math.hypot(l.x - x, l.y - y) < tam * 1.1)) continue
        letras.push({
          x, y, vx: 0, vy: 0, r0: rr,
          ang: Math.random() * Math.PI * 2, giro: (Math.random() - 0.5) * 0.3,
          ch: ABC[Math.floor(Math.random() * ABC.length)],
          tam: tam * (0.85 + Math.random() * 0.3), fase: Math.random() * 10,
        })
      }
    }
    ajustar()
    addEventListener('resize', ajustar)

    // Revolver: el puntero empuja las letras cercanas y hace girar todo el caldo
    let antes: { x: number; y: number; t: number } | null = null
    const mover = (e: PointerEvent) => {
      const ahora = performance.now()
      const x = e.clientX - cx, y = e.clientY - cy
      if (antes && Math.hypot(x, y) < R) {
        const dt = Math.max((ahora - antes.t) / 1000, 1 / 120)
        const vx = (x - antes.x) / dt, vy = (y - antes.y) / dt
        const alcance = R * 0.3
        for (const l of letras) {
          const d = Math.hypot(l.x - x, l.y - y)
          if (d < alcance) {
            const f = (1 - d / alcance) ** 2 * 0.5
            l.vx += vx * f; l.vy += vy * f
            l.giro += (Math.random() - 0.5) * f * 4
          }
        }
        // componente que da vueltas alrededor del centro (producto cruz)
        const r2 = Math.max(x * x + y * y, (R * 0.2) ** 2)
        remolino += ((x * vy - y * vx) / r2) * 0.012
        remolino = Math.max(-2.2, Math.min(2.2, remolino))
      }
      antes = { x, y, t: ahora }
    }
    const salir = () => { antes = null }
    addEventListener('pointermove', mover, { passive: true })
    addEventListener('pointerleave', salir)
    addEventListener('pointerup', salir)

    let raf = 0, tAntes = performance.now()
    const cuadro = (ahora: number) => {
      raf = requestAnimationFrame(cuadro)
      const dt = Math.min((ahora - tAntes) / 1000, 0.05)
      tAntes = ahora
      if (estado.modo !== 'noodle') return
      // el tazón sigue al logo (por si cambia el tamaño de la ventana o el diseño)
      const r = ranura.current?.getBoundingClientRect()
      if (r) { cx = r.left + r.width / 2; cy = r.top + r.height / 2 }

      if (!quieto) {
        // el caldo se calma poco a poco hasta su giro lento de siempre
        remolino += (0.12 * Math.sign(remolino || 1) - remolino) * (1 - Math.exp(-dt * 0.35))
        const z = zonaLogo()
        for (const l of letras) {
          // corriente: giran alrededor del centro (rotación exacta, sin que se vayan abriendo)
          const d = Math.hypot(l.x, l.y) || 1
          const w = remolino * (1.2 - 0.5 * d / R)
          const ca = Math.cos(w * dt), sa = Math.sin(w * dt)
          const rx = l.x * ca - l.y * sa, ry = l.x * sa + l.y * ca
          l.x = rx; l.y = ry
          // los empujones se calman; un poco de vaivén para que no se vea mecánico
          const fr = Math.exp(-dt * 1.4)
          l.vx *= fr; l.vy *= fr
          l.vx += Math.sin(ahora * 0.0007 + l.fase) * 6 * dt
          l.vy += Math.cos(ahora * 0.0009 + l.fase * 1.3) * 6 * dt
          l.x += l.vx * dt; l.y += l.vy * dt
          // cada letra vuelve poco a poco a su distancia del centro
          const d2 = Math.hypot(l.x, l.y) || 1
          const k = 1 - Math.exp(-dt * 0.5)
          const nuevaD = d2 + (l.r0 - d2) * k
          l.x *= nuevaD / d2; l.y *= nuevaD / d2
          l.r0 += (d2 - l.r0) * (1 - Math.exp(-dt * 0.04))
          // giran con el caldo y con su propio giro, que se va calmando
          l.ang += (w * 0.6 + l.giro) * dt
          l.giro *= Math.exp(-dt * 0.8)
          // el borde del tazón
          const dd = Math.hypot(l.x, l.y), lim = R * 0.9 - l.tam * 0.4
          if (dd > lim) {
            const nx = l.x / dd, ny = l.y / dd
            l.x = nx * lim; l.y = ny * lim
            const vn = l.vx * nx + l.vy * ny
            if (vn > 0) { l.vx -= vn * nx * 1.4; l.vy -= vn * ny * 1.4 }
            l.r0 = Math.min(l.r0, lim * 0.95)
          }
          // el logo las aparta con suavidad
          if (z) {
            const ex = (l.x - z.x) / z.rx, ey = (l.y - z.y) / z.ry
            const e2 = ex * ex + ey * ey
            if (e2 < 1) {
              const e = Math.sqrt(e2) || 0.01
              const empuje = (1 - e) * 260 * dt
              l.vx += (ex / e) * empuje * (z.rx / z.ry > 1 ? 1 : 0.8)
              l.vy += (ey / e) * empuje
            }
          }
        }
        // no se enciman: se separan un poco
        for (let vuelta = 0; vuelta < 2; vuelta++) for (let i = 0; i < letras.length; i++) {
          const a = letras[i]
          for (let j = i + 1; j < letras.length; j++) {
            const b = letras[j]
            const dx = b.x - a.x, dy = b.y - a.y
            const min = (a.tam + b.tam) * 0.58
            const d2 = dx * dx + dy * dy
            if (d2 < min * min && d2 > 0.01) {
              const d = Math.sqrt(d2), s = (min - d) / d * 0.35
              a.x -= dx * s; a.y -= dy * s; b.x += dx * s; b.y += dy * s
            }
          }
        }
      }

      // Pintar
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.clearRect(0, 0, innerWidth, innerHeight)
      g.textAlign = 'center'; g.textBaseline = 'middle'
      for (const l of letras) {
        const flota = quieto ? 0 : Math.sin(ahora * 0.0016 + l.fase) * 0.04
        g.save()
        g.translate(cx + l.x, cy + l.y)
        g.rotate(l.ang)
        g.scale(1 + flota, 1 + flota)
        g.font = `800 ${l.tam}px "M PLUS Rounded 1c", system-ui, sans-serif`
        // sombra en el caldo
        g.fillStyle = 'rgba(90, 20, 5, 0.35)'
        g.fillText(l.ch, 1.5, 2.5)
        // pasta: cuerpo, orilla más tostada y un brillo arriba
        g.lineJoin = 'round'
        g.lineWidth = Math.max(1.5, l.tam * 0.12)
        g.strokeStyle = '#c98f45'
        g.strokeText(l.ch, 0, 0)
        const gr = g.createLinearGradient(0, -l.tam * 0.5, 0, l.tam * 0.5)
        gr.addColorStop(0, '#fff1cc'); gr.addColorStop(0.55, '#f3d79c'); gr.addColorStop(1, '#dcb06a')
        g.fillStyle = gr
        g.fillText(l.ch, 0, 0)
        g.restore()
      }
    }
    raf = requestAnimationFrame(cuadro)
    return () => {
      cancelAnimationFrame(raf)
      removeEventListener('resize', ajustar)
      removeEventListener('pointermove', mover)
      removeEventListener('pointerleave', salir)
      removeEventListener('pointerup', salir)
    }
  }, [ranura])

  return <canvas ref={lienzo} className="sopa-letras" aria-hidden="true" />
}
