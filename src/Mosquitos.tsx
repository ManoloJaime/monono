// Modo Neón: mosquitos que vuelan alrededor del letrero, atraídos por la luz.
// Vuelo nervioso (cambian de rumbo a cada rato), a veces se lanzan contra el letrero y rebotan,
// y se iluminan de rosa cuando pasan cerca de los tubos.
import { useEffect, useRef } from 'react'
import { estado, sinMovimiento } from './estado'

type Mosquito = {
  x: number; y: number; vx: number; vy: number
  rumbo: number; giro: number
  tam: number; fase: number
  embiste: number // > 0 mientras va directo contra el letrero
}

export default function Mosquitos({ ranura }: { ranura: React.RefObject<HTMLButtonElement | null> }) {
  const lienzo = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const c = lienzo.current
    if (!c || sinMovimiento()) return
    const g = c.getContext('2d')!
    let dpr = 1
    const ajustar = () => {
      dpr = Math.min(devicePixelRatio || 1, 2)
      c.width = Math.round(innerWidth * dpr); c.height = Math.round(innerHeight * dpr)
    }
    ajustar()
    addEventListener('resize', ajustar)

    const letrero = () => {
      const r = ranura.current?.getBoundingClientRect()
      if (!r) return { x: innerWidth / 2, y: innerHeight / 2, w: 200, h: 300 }
      // la placa es un poco más grande que el logo
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width * 1.35, h: r.height * 1.2 }
    }
    const L0 = letrero()
    const n = innerWidth < 640 ? 8 : 13
    const bichos: Mosquito[] = Array.from({ length: n }, () => {
      const a = Math.random() * Math.PI * 2
      const d = 0.7 + Math.random() * 0.6
      return {
        x: L0.x + Math.cos(a) * L0.w * d, y: L0.y + Math.sin(a) * L0.h * d * 0.8,
        vx: 0, vy: 0, rumbo: Math.random() * Math.PI * 2, giro: 0,
        tam: 2.6 + Math.random() * 1.8, fase: Math.random() * 100, embiste: 0,
      }
    })

    let raf = 0, antes = performance.now()
    const cuadro = (ahora: number) => {
      raf = requestAnimationFrame(cuadro)
      const dt = Math.min((ahora - antes) / 1000, 0.05)
      antes = ahora
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.clearRect(0, 0, innerWidth, innerHeight)
      if (estado.modo !== 'neon') return
      const L = letrero()
      const luz = estado.encendido // con el letrero apagado se dispersan un poco
      for (const b of bichos) {
        // vuelo nervioso: el rumbo cambia a tirones
        b.giro += (Math.random() - 0.5) * 40 * dt
        b.giro *= Math.exp(-dt * 3)
        b.rumbo += b.giro * dt
        const vel = b.embiste > 0 ? 260 : 120 + 60 * Math.sin(ahora * 0.003 + b.fase)
        let ax = Math.cos(b.rumbo) * vel, ay = Math.sin(b.rumbo) * vel
        // la luz los atrae: un resorte hacia una órbita alrededor del letrero
        const dx = b.x - L.x, dy = b.y - L.y
        const ex = dx / (L.w * 0.75), ey = dy / (L.h * 0.7)
        const e = Math.hypot(ex, ey) || 0.01
        const meta = 0.95 + 0.25 * Math.sin(b.fase + ahora * 0.0004)
        const jalon = (e - meta) * (80 + 220 * luz)
        ax -= (ex / e) * jalon * 3
        ay -= (ey / e) * jalon * 3
        // de vez en cuando se lanzan contra el letrero
        if (b.embiste <= 0 && luz > 0.6 && Math.random() < dt * 0.12) b.embiste = 0.6
        if (b.embiste > 0) {
          b.embiste -= dt
          ax += -dx * 6; ay += -dy * 6
          // chocan con la placa y rebotan
          if (Math.abs(dx) < L.w / 2 && Math.abs(dy) < L.h / 2) {
            b.embiste = 0
            b.vx = (dx / (Math.abs(dx) + 1)) * 220 + (Math.random() - 0.5) * 120
            b.vy = (dy / (Math.abs(dy) + 1)) * 160 - 60
            b.rumbo = Math.atan2(b.vy, b.vx)
          }
        }
        // inercia de bicho chico: sigue rápido a lo que quiere hacer
        const k = 1 - Math.exp(-dt * 4)
        b.vx += (ax - b.vx) * k
        b.vy += (ay - b.vy) * k
        b.x += b.vx * dt
        b.y += b.vy * dt
        // que no se escapen de la pantalla
        if (b.x < 10 || b.x > innerWidth - 10) { b.vx *= -1; b.x = Math.max(10, Math.min(innerWidth - 10, b.x)) }
        if (b.y < 10 || b.y > innerHeight - 10) { b.vy *= -1; b.y = Math.max(10, Math.min(innerHeight - 10, b.y)) }

        // Dibujo: cuerpo oscuro, alas que vibran y luz rosa del letrero cuando está cerca
        const cerca = Math.max(0, 1 - Math.hypot(dx / L.w, dy / L.h)) * luz
        const ang = Math.atan2(b.vy, b.vx)
        g.save()
        g.translate(b.x, b.y)
        g.rotate(ang)
        const aleteo = 0.45 + 0.4 * Math.abs(Math.sin(ahora * 0.09 + b.fase * 7))
        g.fillStyle = `rgba(${Math.round(200 + 55 * cerca)}, ${Math.round(200 + 20 * cerca)}, 255, ${(0.12 + 0.18 * cerca) * aleteo})`
        g.beginPath()
        g.ellipse(-b.tam * 0.2, -b.tam * 1.1, b.tam * 1.3, b.tam * 0.55, -0.5, 0, Math.PI * 2)
        g.ellipse(-b.tam * 0.2, b.tam * 1.1, b.tam * 1.3, b.tam * 0.55, 0.5, 0, Math.PI * 2)
        g.fill()
        g.fillStyle = `rgb(${Math.round(25 + 140 * cerca)}, ${Math.round(18 + 40 * cerca)}, ${Math.round(28 + 110 * cerca)})`
        g.beginPath()
        g.ellipse(0, 0, b.tam * 1.4, b.tam * 0.45, 0, 0, Math.PI * 2)
        g.fill()
        // patitas largas, como de zancudo
        g.strokeStyle = g.fillStyle
        g.lineWidth = 0.8
        g.beginPath()
        for (const s of [-1, 1]) {
          g.moveTo(0, 0); g.lineTo(-b.tam * 1.6, s * b.tam * 1.7)
          g.moveTo(b.tam * 0.4, 0); g.lineTo(b.tam * 1.2, s * b.tam * 1.9)
        }
        g.stroke()
        g.restore()
        // un puntito de brillo cuando la luz del letrero le pega
        if (cerca > 0.35) {
          g.fillStyle = `rgba(255, 170, 240, ${(cerca - 0.35) * 0.9})`
          g.beginPath(); g.arc(b.x, b.y, b.tam * 0.9, 0, Math.PI * 2); g.fill()
        }
      }
    }
    raf = requestAnimationFrame(cuadro)
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', ajustar) }
  }, [ranura])

  return <canvas ref={lienzo} className="mosquitos" aria-hidden="true" />
}
