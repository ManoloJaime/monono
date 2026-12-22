// @ts-nocheck
// Modo Noodle: sopa de letras de tomate que se revuelve con el puntero.
//
// Basado en "Good Soup" de Lucy Bichakhchyan (CodePen, licencia MIT):
// https://codepen.io/editor/lucybichakhchyan/pen/01a2776b-d7ff-7c93-86cd-59110cfb2375
// La sopa es una pequeña simulación de fluido; el puntero es la cuchara y empuja corrientes
// reales por la sopa, y la pasta viaja con ellas.
//
// Cambios para Monono:
//  · El tazón se centra en el logo y su tamaño sale de radioCuenco (los proyectos navegan dentro).
//  · Las letras no deletrean nada: el "mensaje" es el logo MONONO, un solo fideo continuo que
//    la corriente deforma y que luego vuelve a su forma.
//  · La cuchara solo se mueve con el visitante (no se revuelve sola).
//  · Escucha el puntero en toda la ventana, porque encima del lienzo están los botones del sitio.
import { FIDEOS, RADIO_FIDEO } from '../fideos'
import { LETRAS_H } from '../letras'

export function iniciarSopa(canvas, opciones) {
  const { centro, radioSopa, rectLogo, exponer } = opciones
  const ctx = canvas.getContext('2d')
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)')

  const TAU = Math.PI * 2
  const SPARE = 'ABCDEFGHIJKLMNOPRSTUVWXYZ'
  const PASTA_FONT = '700 100px "Fredoka", "Arial Rounded MT Bold", "Trebuchet MS", sans-serif'

  // The fluid is a square grid of cells, and only the cells inside the round bowl hold soup.
  const N = 80
  const CELLS = N * N
  const u = new Float32Array(CELLS)
  const v = new Float32Array(CELLS)
  const u0 = new Float32Array(CELLS)
  const v0 = new Float32Array(CELLS)
  const oil = new Float32Array(CELLS)
  const oil0 = new Float32Array(CELLS)
  const press = new Float32Array(CELLS)
  const spread = new Float32Array(CELLS)
  const wave = new Float32Array(CELLS)
  const waveV = new Float32Array(CELLS)
  const edge = new Float32Array(CELLS)

  // Each cell remembers where its soup came from, so the pulp moves and stretches with the current.
  // There are two memories. One starts again while the other is in view, and the pulp never smears.
  const PULP_LIFE = 1.3
  const pulp = [0, 1].map(function (n) {
    return { x: new Float32Array(CELLS), y: new Float32Array(CELLS), age: n * PULP_LIFE * 0.5 }
  })
  const spare = new Float32Array(CELLS)

  // The picture uses a mesh with three points for each cell, and smooth curves join the cells.
  const FINE = 3
  const M = N * FINE
  const PARTS = 7
  const coarse = new Float32Array(CELLS * PARTS)
  const rows = new Float32Array(N * M * PARTS)
  const mesh = new Float32Array(M * M * PARTS)
  const curve = []
  for (let n = 0; n < FINE; n++) {
    const at = (n + 0.5) / FINE - 0.5
    const t = at < 0 ? at + 1 : at
    curve.push({
      first: at < 0 ? -2 : -1,
      a: ((1 - t) * (1 - t) * (1 - t)) / 6,
      b: (3 * t * t * t - 6 * t * t + 4) / 6,
      c: (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6,
      d: (t * t * t) / 6,
    })
  }

  let w = 0
  let h = 0
  let cx = 0
  let cy = 0
  let bowlR = 0
  let soupR = 0
  let ratio = 1

  let flow = 0
  let pointer = null
  const spoon = { x: 0.36, y: -0.2, vx: 0, vy: 0 }

  const letters = []
  const drops = []
  const crumbs = []
  const steam = []
  const sprites = {}
  let steamSprite = null
  let steamDebt = 0
  let lastFrame = 0
  let clock = 0
  let running = false
  let vivo = true

  let glCanvas = null
  let gl = null
  let meshBuffer = null
  let pulpMix = null
  const setting = document.createElement('canvas')

  function rand(a, b) {
    return a + Math.random() * (b - a)
  }

  // This reads a grid value at any point of the bowl and blends the four nearest cells.
  function read(grid, x, y) {
    let gx = (x + 1) * 0.5 * N - 0.5
    let gy = (y + 1) * 0.5 * N - 0.5
    if (gx < 0) gx = 0
    if (gy < 0) gy = 0
    if (gx > N - 1.001) gx = N - 1.001
    if (gy > N - 1.001) gy = N - 1.001
    const i = gx | 0
    const j = gy | 0
    const fx = gx - i
    const fy = gy - j
    const k = i + j * N
    return (grid[k] * (1 - fx) + grid[k + 1] * fx) * (1 - fy) + (grid[k + N] * (1 - fx) + grid[k + N + 1] * fx) * fy
  }

  // The edge grid is 1 inside the soup, 0 outside it and between the two at the wall of the bowl.
  function buildBowlGrid() {
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const x = ((i + 0.5) / N) * 2 - 1
        const y = ((j + 0.5) / N) * 2 - 1
        const r = Math.hypot(x, y)
        edge[i + j * N] = r < 0.9 ? 1 : r > 1 ? 0 : (1 - r) / 0.1
      }
    }
    for (let n = 0; n < 70; n++) addOil(rand(-0.9, 0.9), rand(-0.9, 0.9), rand(0.08, 0.26), rand(0.15, 0.5))
  }

  function settlePulp(memory) {
    for (let k = 0; k < CELLS; k++) {
      memory.x[k] = (((k % N) + 0.5) / N) * 2 - 1
      memory.y[k] = ((Math.floor(k / N) + 0.5) / N) * 2 - 1
    }
  }

  function addOil(x, y, size, amount) {
    const reach = Math.ceil(size * N)
    const ci = Math.round((x + 1) * 0.5 * N - 0.5)
    const cj = Math.round((y + 1) * 0.5 * N - 0.5)
    for (let j = Math.max(1, cj - reach); j < Math.min(N - 1, cj + reach); j++) {
      for (let i = Math.max(1, ci - reach); i < Math.min(N - 1, ci + reach); i++) {
        const dx = ((i - ci) / N) * 2
        const dy = ((j - cj) / N) * 2
        const k = i + j * N
        oil[k] = Math.min(1, oil[k] + amount * Math.exp((-(dx * dx + dy * dy) / (size * size)) * 3))
      }
    }
  }

  // A push moves the soup near one point toward a given speed. The spoon and the heat both use it.
  function push(x, y, pushX, pushY, size, grip) {
    const reach = Math.ceil(size * N)
    const ci = Math.round((x + 1) * 0.5 * N - 0.5)
    const cj = Math.round((y + 1) * 0.5 * N - 0.5)
    for (let j = Math.max(1, cj - reach); j < Math.min(N - 1, cj + reach); j++) {
      for (let i = Math.max(1, ci - reach); i < Math.min(N - 1, ci + reach); i++) {
        const dx = ((i - ci) / N) * 2
        const dy = ((j - cj) / N) * 2
        const k = i + j * N
        const near = Math.min(1, grip * Math.exp((-(dx * dx + dy * dy) / (size * size)) * 2))
        u[k] += (pushX - u[k]) * near
        v[k] += (pushY - v[k]) * near
      }
    }
  }

  // The current carries a grid along itself, and that is how streaks and speed travel through the soup.
  function carry(to, from, dt) {
    const scale = dt * N * 0.5
    for (let j = 1; j < N - 1; j++) {
      for (let i = 1; i < N - 1; i++) {
        const k = i + j * N
        if (edge[k] === 0) {
          to[k] = from[k]
          continue
        }
        let gx = i - u0[k] * scale
        let gy = j - v0[k] * scale
        if (gx < 0.5) gx = 0.5
        if (gy < 0.5) gy = 0.5
        if (gx > N - 1.5) gx = N - 1.5
        if (gy > N - 1.5) gy = N - 1.5
        const a = gx | 0
        const b = gy | 0
        const fx = gx - a
        const fy = gy - b
        const m = a + b * N
        to[k] = (from[m] * (1 - fx) + from[m + 1] * fx) * (1 - fy) + (from[m + N] * (1 - fx) + from[m + N + 1] * fx) * fy
      }
    }
  }

  // Soup cannot be squeezed, so this step removes every place where the current piles up or thins out.
  function keepVolume() {
    for (let j = 1; j < N - 1; j++) {
      for (let i = 1; i < N - 1; i++) {
        const k = i + j * N
        spread[k] = -0.5 * (u[k + 1] - u[k - 1] + v[k + N] - v[k - N])
        press[k] = 0
      }
    }
    for (let round = 0; round < 18; round++) {
      for (let j = 1; j < N - 1; j++) {
        for (let i = 1; i < N - 1; i++) {
          const k = i + j * N
          press[k] = (spread[k] + press[k - 1] + press[k + 1] + press[k - N] + press[k + N]) * 0.25
        }
      }
    }
    for (let j = 1; j < N - 1; j++) {
      for (let i = 1; i < N - 1; i++) {
        const k = i + j * N
        u[k] -= 0.5 * (press[k + 1] - press[k - 1])
        v[k] -= 0.5 * (press[k + N] - press[k - N])
      }
    }
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const k = i + j * N
        const e = edge[k]
        if (e === 1) continue
        if (e === 0) {
          u[k] = 0
          v[k] = 0
          continue
        }
        const x = ((i + 0.5) / N) * 2 - 1
        const y = ((j + 0.5) / N) * 2 - 1
        const r = Math.hypot(x, y)
        const out = (u[k] * x + v[k] * y) / r
        if (out > 0) {
          u[k] -= (x / r) * out
          v[k] -= (y / r) * out
        }
        u[k] *= 0.6 + 0.4 * e
        v[k] *= 0.6 + 0.4 * e
      }
    }
  }

  function moveSoup(dt) {
    const spoonSpeed = Math.hypot(spoon.vx, spoon.vy)
    if (spoonSpeed > 0.02) push(spoon.x, spoon.y, spoon.vx, spoon.vy, 0.17, dt * 22)

    // Hot soup never lies fully still, so the heat gives it a weak push now and then.
    if (Math.random() < dt * 1.5) {
      const a = rand(0, TAU)
      const r = Math.sqrt(Math.random()) * 0.7
      const way = rand(0, TAU)
      push(Math.cos(a) * r, Math.sin(a) * r, Math.cos(way) * 0.1, Math.sin(way) * 0.1, 0.3, 0.3)
    }
    if (Math.random() < dt * 3) addOil(rand(-0.8, 0.8), rand(-0.8, 0.8), rand(0.05, 0.14), rand(0.15, 0.4))

    keepVolume()
    u0.set(u)
    v0.set(v)
    carry(u, u0, dt)
    carry(v, v0, dt)
    keepVolume()
    u0.set(u)
    v0.set(v)
    oil0.set(oil)
    carry(oil, oil0, dt)
    pulp.forEach(function (memory) {
      memory.age += dt
      if (memory.age > PULP_LIFE) {
        memory.age -= PULP_LIFE
        settlePulp(memory)
      }
      spare.set(memory.x)
      carry(memory.x, spare, dt)
      spare.set(memory.y)
      carry(memory.y, spare, dt)
    })

    // Thick soup loses its speed in a few seconds.
    const slow = Math.exp(-dt * 0.42)
    const thin = Math.exp(-dt * 0.07)
    let total = 0
    for (let k = 0; k < CELLS; k++) {
      u[k] *= slow
      v[k] *= slow
      oil[k] *= thin
      if ((k & 7) === 0) total += Math.abs(u[k]) + Math.abs(v[k])
    }
    flow = total / (CELLS / 8)

    // The spoon presses a dent into the surface, and the dent spreads as a slow, heavy ripple.
    if (spoonSpeed > 0.02) {
      const ci = Math.round((spoon.x + 1) * 0.5 * N - 0.5)
      const cj = Math.round((spoon.y + 1) * 0.5 * N - 0.5)
      for (let j = Math.max(1, cj - 6); j < Math.min(N - 1, cj + 6); j++) {
        for (let i = Math.max(1, ci - 6); i < Math.min(N - 1, ci + 6); i++) {
          const d = (i - ci) * (i - ci) + (j - cj) * (j - cj)
          waveV[i + j * N] -= Math.exp(-d / 9) * Math.min(spoonSpeed, 3) * dt * 15
        }
      }
    }
    const steps = Math.ceil(dt / 0.009)
    const part = dt / steps
    const pull = 900 * part
    const settle = Math.exp(-part * 2.6)
    for (let n = 0; n < steps; n++) {
      for (let j = 1; j < N - 1; j++) {
        for (let i = 1; i < N - 1; i++) {
          const k = i + j * N
          waveV[k] = (waveV[k] + (wave[k - 1] + wave[k + 1] + wave[k - N] + wave[k + N] - 4 * wave[k]) * pull) * settle
        }
      }
      for (let k = 0; k < CELLS; k++) wave[k] = (wave[k] + waveV[k] * part) * edge[k]
    }
  }

  function packField() {
    for (let j = 0; j < N; j++) {
      const up = j > 0 ? N : 0
      const down = j < N - 1 ? N : 0
      const y = ((j + 0.5) / N) * 2 - 1
      for (let i = 0; i < N; i++) {
        const k = i + j * N
        const m = k * PARTS
        const x = ((i + 0.5) / N) * 2 - 1
        coarse[m] = pulp[0].x[k] - x
        coarse[m + 1] = pulp[0].y[k] - y
        coarse[m + 2] = pulp[1].x[k] - x
        coarse[m + 3] = pulp[1].y[k] - y
        coarse[m + 4] = oil[k]
        coarse[m + 5] = (wave[i < N - 1 ? k + 1 : k] - wave[i > 0 ? k - 1 : k]) * 3.2
        coarse[m + 6] = (wave[k + down] - wave[k - up]) * 3.2
      }
    }
    smooth(coarse, rows, N, PARTS)
    smooth(rows, mesh, M, PARTS * M)
  }

  function smooth(from, to, lines, step) {
    const across = step === PARTS
    for (let line = 0; line < lines; line++) {
      const base = across ? line * N * PARTS : line * PARTS
      for (let i = 0; i < N; i++) {
        for (let n = 0; n < FINE; n++) {
          const c = curve[n]
          const one = i + c.first
          const p0 = base + Math.max(0, one) * step
          const p1 = base + Math.max(0, one + 1) * step
          const p2 = base + Math.min(N - 1, one + 2) * step
          const p3 = base + Math.min(N - 1, one + 3) * step
          const out = across ? (line * M + i * FINE + n) * PARTS : ((i * FINE + n) * M + line) * PARTS
          for (let q = 0; q < PARTS; q++) {
            to[out + q] = from[p0 + q] * c.a + from[p1 + q] * c.b + from[p2 + q] * c.c + from[p3 + q] * c.d
          }
        }
      }
    }
  }

  // A small shader paints the soup. Tomato soup is thick and opaque, so most of its look is fine pulp
  // and a matte surface, with a few small wet glints where the pulp breaks the light.
  function makeSoupPainter() {
    glCanvas = document.createElement('canvas')
    gl = glCanvas.getContext('webgl', { premultipliedAlpha: true, antialias: false })
    if (!gl) return

    const vertex = [
      'attribute vec2 spot;',
      'attribute vec4 slip;',
      'attribute vec3 top;',
      'varying vec2 p;',
      'varying vec4 from;',
      'varying vec3 f;',
      'void main() {',
      '  p = spot;',
      '  from = spot.xyxy + slip;',
      '  f = top;',
      '  gl_Position = vec4(spot.x, -spot.y, 0.0, 1.0);',
      '}',
    ].join('\n')
    const fragment = [
      '#extension GL_OES_standard_derivatives : enable',
      'precision highp float;',
      'varying vec2 p;',
      'varying vec4 from;',
      'varying vec3 f;',
      'uniform float blend;',
      'float hash(vec2 q) {',
      '  vec3 a = fract(vec3(q.xyx) * 0.1031);',
      '  a += dot(a, a.yzx + 33.33);',
      '  return fract((a.x + a.y) * a.z);',
      '}',
      'float noise(vec2 q) {',
      '  vec2 i = floor(q);',
      '  vec2 f = fract(q);',
      '  f = f * f * (3.0 - 2.0 * f);',
      '  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);',
      '}',
      'float fleck(vec2 q, float share) {',
      '  vec2 i = floor(q);',
      '  vec2 f = fract(q) - 0.5;',
      '  float there = step(1.0 - share, hash(i + 7.3));',
      '  vec2 off = vec2(hash(i + 1.7), hash(i + 4.1)) * 0.5 - 0.25;',
      '  float turn = hash(i + 9.2) * 6.28;',
      '  f = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * (f - off);',
      '  return there * (1.0 - smoothstep(0.1, 0.22, length(f * vec2(1.0, 1.9))));',
      '}',
      'float fine(vec2 q, float size, float pixel) {',
      '  return mix(noise(q * size), 0.5, smoothstep(0.25, 0.7, pixel * size));',
      '}',
      'float grain(vec2 q, float pixel) {',
      '  return fine(q, 19.0, pixel) * 0.4 + fine(q, 43.0, pixel) * 0.35 + fine(q, 88.0, pixel) * 0.25;',
      '}',
      'vec4 body(vec2 q, out float herb) {',
      '  vec2 across = dFdx(q);',
      '  vec2 along = dFdy(q);',
      '  float pixel = max(length(across), length(along));',
      '  float whole = smoothstep(0.1, 0.4, abs(across.x * along.y - across.y * along.x) / (pixel * pixel + 1e-9));',
      '  q += 11.0;',
      '  float cloud = noise(q * 3.1) * 0.6 + noise(q * 7.3) * 0.4;',
      '  float here = grain(q, pixel);',
      '  float near = grain(q - across * 1.1 + along * 1.3, pixel);',
      '  herb = fleck(q * 13.0 + 5.0, 0.05) * whole;',
      '  return vec4(cloud, here, fleck(q * 17.0, 0.2) * whole, here - near);',
      '}',
      'void main() {',
      '  float r = length(p);',
      '  float herbA;',
      '  float herbB;',
      '  vec4 b = mix(body(from.xy, herbA), body(from.zw, herbB), blend);',
      '  float herb = mix(herbA, herbB, blend);',
      '  vec2 tilt = clamp(f.yz, -1.0, 1.0);',
      '  vec3 deep = vec3(0.740, 0.215, 0.045);',
      '  vec3 broth = vec3(0.835, 0.345, 0.080);',
      '  vec3 cream = vec3(0.900, 0.490, 0.170);',
      '  float tone = b.x * 0.75 + clamp(f.x, 0.0, 1.0) * 0.45 + (b.y - 0.5) * 0.55;',
      '  vec3 col = mix(deep, broth, smoothstep(0.12, 0.55, tone));',
      '  col = mix(col, cream, smoothstep(0.5, 1.05, tone));',
      '  col = mix(col, vec3(0.64, 0.12, 0.04), b.z * 0.5);',
      '  col = mix(col, vec3(0.33, 0.34, 0.10), herb * 0.7);',
      '  vec2 bump = vec2(0.64, 0.77) * b.w * 1.0;',
      '  vec3 n = normalize(vec3(-tilt * 1.1 - bump, 1.0));',
      '  vec3 lamp = normalize(vec3(-0.45, -0.55, 0.9));',
      '  col *= 0.5 + 0.68 * dot(n, lamp);',
      '  vec3 middle = normalize(lamp + vec3(0.0, 0.0, 1.0));',
      '  float wet = pow(max(dot(n, middle), 0.0), 160.0) * smoothstep(0.5, 0.75, b.y);',
      '  col += vec3(1.0, 0.9, 0.78) * wet * 0.28;',
      '  col = mix(col, cream, smoothstep(0.93, 0.99, r + (b.y - 0.5) * 0.06) * 0.55);',
      '  gl_FragColor = vec4(col, 1.0);',
      '}',
    ].join('\n')
    gl.getExtension('OES_standard_derivatives')

    function build(kind, source) {
      const shader = gl.createShader(kind)
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      return shader
    }
    const program = gl.createProgram()
    gl.attachShader(program, build(gl.VERTEX_SHADER, vertex))
    gl.attachShader(program, build(gl.FRAGMENT_SHADER, fragment))
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl = null
      return
    }
    gl.useProgram(program)
    const spots = new Float32Array(M * M * 2)
    const faces = new Uint16Array((M - 1) * (M - 1) * 6)
    let next = 0
    for (let j = 0; j < M; j++) {
      for (let i = 0; i < M; i++) {
        const k = i + j * M
        spots[k * 2] = i === 0 ? -1 : i === M - 1 ? 1 : ((i + 0.5) / M) * 2 - 1
        spots[k * 2 + 1] = j === 0 ? -1 : j === M - 1 ? 1 : ((j + 0.5) / M) * 2 - 1
        if (i < M - 1 && j < M - 1) {
          faces.set([k, k + 1, k + M, k + 1, k + M + 1, k + M], next)
          next += 6
        }
      }
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, faces, gl.STATIC_DRAW)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, spots, gl.STATIC_DRAW)
    const spotAt = gl.getAttribLocation(program, 'spot')
    gl.enableVertexAttribArray(spotAt)
    gl.vertexAttribPointer(spotAt, 2, gl.FLOAT, false, 0, 0)
    meshBuffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, meshBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, mesh.byteLength, gl.DYNAMIC_DRAW)
    const slipAt = gl.getAttribLocation(program, 'slip')
    gl.enableVertexAttribArray(slipAt)
    gl.vertexAttribPointer(slipAt, 4, gl.FLOAT, false, PARTS * 4, 0)
    const topAt = gl.getAttribLocation(program, 'top')
    gl.enableVertexAttribArray(topAt)
    gl.vertexAttribPointer(topAt, 3, gl.FLOAT, false, PARTS * 4, 16)
    pulpMix = gl.getUniformLocation(program, 'blend')
  }

  function paintSoup() {
    if (!gl) return false
    packField()
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, mesh)
    gl.uniform1f(pulpMix, Math.abs((2 * pulp[0].age) / PULP_LIFE - 1))
    gl.drawElements(gl.TRIANGLES, (M - 1) * (M - 1) * 6, gl.UNSIGNED_SHORT, 0)
    return true
  }

  // Each pasta letter is drawn once on its own small canvas, and every frame reuses that drawing.
  function makeSprites() {
    const size = 320
    SPARE.split('').forEach(function (ch) {
      const c = document.createElement('canvas')
      c.width = size
      c.height = size
      const g = c.getContext('2d')
      g.font = PASTA_FONT.replace('100px', '200px')
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.lineJoin = 'round'
      const mid = size / 2
      g.shadowColor = 'rgba(92, 16, 0, 0.7)'
      g.shadowBlur = 7
      g.shadowOffsetX = 9
      g.shadowOffsetY = 12
      g.fillStyle = '#EFCB7E'
      g.fillText(ch, mid, mid + 12)
      g.shadowColor = 'transparent'
      g.strokeStyle = 'rgba(150, 52, 8, 0.85)'
      g.lineWidth = 7
      g.strokeText(ch, mid, mid + 12)
      g.fillStyle = '#FFFDF2'
      g.fillText(ch, mid - 3, mid + 9)
      const fill = g.createLinearGradient(0, 60, 0, 260)
      fill.addColorStop(0, '#FFF4D2')
      fill.addColorStop(1, '#F3D38D')
      g.fillStyle = fill
      g.fillText(ch, mid, mid + 12)
      sprites[ch] = c
    })

    steamSprite = document.createElement('canvas')
    steamSprite.width = 128
    steamSprite.height = 128
    const s = steamSprite.getContext('2d')
    const puff = s.createRadialGradient(64, 64, 0, 64, 64, 64)
    puff.addColorStop(0, 'rgba(255, 255, 255, 1)')
    puff.addColorStop(0.5, 'rgba(255, 255, 255, 0.35)')
    puff.addColorStop(1, 'rgba(255, 255, 255, 0)')
    s.fillStyle = puff
    s.fillRect(0, 0, 128, 128)
  }

  function spot(limit) {
    const a = rand(0, TAU)
    const r = Math.sqrt(Math.random()) * limit
    return { x: Math.cos(a) * r, y: Math.sin(a) * r }
  }

  /* ---------- El logo: un solo fideo continuo (Monono) ---------- */
  // Orden de los trazos para recorrer MONONO de un jalón: M, la primera O hasta su centro,
  // un puente recto hasta el centro de la O de en medio, la N, la pierna larga y la última O.
  const ORDEN = [[1, true], [0, false], [2, false], [5, false], [3, true], [4, false], [6, true], [7, false]]
  const camino = []
  ORDEN.forEach(function ([i, alReves]) {
    const l = alReves ? FIDEOS[i].slice().reverse() : FIDEOS[i]
    l.forEach(function (p) {
      const prev = camino[camino.length - 1]
      if (!prev || Math.hypot(prev[0] - p[0], prev[1] - p[1]) > 0.5) camino.push([p[0], p[1], i])
    })
  })
  // Puntos cada ~4 unidades del SVG a lo largo del camino (también rellena el puente)
  const fideo = []
  const PASO = 4
  for (let i = 0; i < camino.length - 1; i++) {
    const [x0, y0, t0] = camino[i]
    const [x1, y1, t1] = camino[i + 1]
    const puente = t0 === 2 && t1 === 5 // el tramo recto entre la O de arriba y la de en medio
    const tramos = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / PASO))
    for (let n = 0; n < tramos; n++) {
      const t = n / tramos
      fideo.push({ rx: x0 + (x1 - x0) * t, ry: y0 + (y1 - y0) * t, ox: 0, oy: 0, vx: 0, vy: 0, puente })
    }
  }
  const ultimo = camino[camino.length - 1]
  fideo.push({ rx: ultimo[0], ry: ultimo[1], ox: 0, oy: 0, vx: 0, vy: 0 })
  // Largo de cada tramo del fideo en reposo (unidades del SVG): no cambia nunca
  const largos = fideo.slice(0, -1).map(function (p, i) {
    return Math.hypot(fideo[i + 1].rx - p.rx, fideo[i + 1].ry - p.ry)
  })
  // El puente (de la O de arriba a la O de en medio) pasa por DEBAJO de las orillas de las O:
  // se dibuja primero y el resto del fideo encima.
  const p0 = fideo.findIndex(function (p) { return p.puente })
  let p1 = p0
  while (p1 + 1 < fideo.length && fideo[p1 + 1].puente) p1++
  p1 = Math.min(fideo.length - 1, p1 + 1)
  const capas = p0 < 0 ? [[[0, fideo.length - 1]]] : [[[p0 - 1, p1 + 1]], [[0, p0], [p1, fideo.length - 1]]]
  let logo = { x: 0, y: 0, k: 1 } // esquina del logo en px y escala (px por unidad del SVG)

  function medirLogo() {
    const r = rectLogo()
    if (r) logo = { x: r.left, y: r.top, k: r.height / LETRAS_H }
  }

  // La corriente empuja cada punto del fideo; un resorte lo regresa a su lugar y sus vecinos lo
  // mantienen de una pieza, así que se dobla como pasta y luego vuelve a dibujar MONONO.
  function moverFideo(dt) {
    const k = logo.k
    const limite = 140 * k // puede alejarse bastante de su lugar
    // mientras la sopa se mueve el resorte casi no jala; cuando se calma, regresa a MONONO
    const calma = Math.max(0, 1 - flow * 10)
    const resorte = 1.5 + 6 * calma * calma
    for (const p of fideo) {
      const x = (logo.x + (p.rx + p.ox / k) * k - cx) / soupR
      const y = (logo.y + (p.ry + p.oy / k) * k - cy) / soupR
      const fx = read(u, x, y) * soupR
      const fy = read(v, x, y) * soupR
      // la corriente lo arrastra con fuerza y el resorte que lo regresa es suave
      p.vx += ((fx - p.vx) * 3.4 - p.ox * resorte) * dt
      p.vy += ((fy - p.vy) * 3.4 - p.oy * resorte) * dt
      p.vx *= Math.exp(-dt * 0.9)
      p.vy *= Math.exp(-dt * 0.9)
      p.ox += p.vx * dt
      p.oy += p.vy * dt
      const lejos = Math.hypot(p.ox, p.oy)
      if (lejos > limite) {
        p.ox *= limite / lejos
        p.oy *= limite / lejos
      }
    }
    // El fideo no se estira: cada tramo conserva su largo (solo se dobla). Se corrigen las
    // distancias entre puntos vecinos varias veces, de ida y de vuelta.
    for (let vuelta = 0; vuelta < 8; vuelta++) {
      const ida = vuelta % 2 === 0
      for (let n = 0; n < fideo.length - 1; n++) {
        const i = ida ? n : fideo.length - 2 - n
        const a = fideo[i], b = fideo[i + 1]
        const ax = a.rx * k + a.ox, ay = a.ry * k + a.oy
        const bx = b.rx * k + b.ox, by = b.ry * k + b.oy
        const dx = bx - ax, dy = by - ay
        const d = Math.hypot(dx, dy) || 0.0001
        const corr = (d - largos[i] * k) / d * 0.5
        a.ox += dx * corr; a.oy += dy * corr
        b.ox -= dx * corr; b.oy -= dy * corr
      }
    }
  }

  function trazarFideo(tramos) {
    const k = logo.k
    ctx.beginPath()
    tramos.forEach(function ([a, b]) {
      for (let i = a; i <= b; i++) {
        const p = fideo[i]
        const x = logo.x + p.rx * k + p.ox
        const y = logo.y + p.ry * k + p.oy
        if (i === a) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
    })
  }

  function drawNoodle() {
    capas.forEach(dibujarCapa)
  }

  function dibujarCapa(tramos) {
    const k = logo.k
    const grueso = RADIO_FIDEO * 2 * k
    ctx.save()
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    // sombra en la sopa, lejos de la lámpara (arriba a la izquierda)
    trazarFideo(tramos)
    ctx.shadowColor = 'rgba(92, 16, 0, 0.6)'
    ctx.shadowBlur = grueso * 0.35
    ctx.shadowOffsetX = grueso * 0.35
    ctx.shadowOffsetY = grueso * 0.5
    ctx.strokeStyle = '#E9C177'
    ctx.lineWidth = grueso
    ctx.stroke()
    ctx.shadowColor = 'transparent'
    // la sopa sube un poco por la orilla de la pasta
    ctx.strokeStyle = 'rgba(150, 52, 8, 0.75)'
    ctx.lineWidth = grueso * 1.08
    ctx.stroke()
    ctx.strokeStyle = '#EFCB7E'
    ctx.lineWidth = grueso * 0.92
    ctx.stroke()
    // cuerpo y brillo de la pasta
    ctx.strokeStyle = '#F6DDA3'
    ctx.lineWidth = grueso * 0.62
    ctx.stroke()
    ctx.translate(-grueso * 0.12, -grueso * 0.14)
    trazarFideo(tramos)
    ctx.strokeStyle = 'rgba(255, 249, 228, 0.85)'
    ctx.lineWidth = grueso * 0.22
    ctx.stroke()
    ctx.restore()
  }

  // La sopa tiene letras sueltas, gotas de aceite y migajas de pasta.
  function fillBowl() {
    for (let i = 0; i < 30; i++) {
      const at = spot(0.84)
      letters.push({
        ch: SPARE[Math.floor(Math.random() * SPARE.length)],
        x: at.x,
        y: at.y,
        rot: rand(-Math.PI, Math.PI),
        fade: 1,
      })
    }
    for (let i = 0; i < 18; i++) {
      const at = spot(0.9)
      for (let n = 0; n < 9; n++) {
        const size = n === 0 ? rand(0.016, 0.034) : rand(0.004, 0.013)
        drops.push({ x: at.x + rand(-0.1, 0.1), y: at.y + rand(-0.1, 0.1), size: size })
      }
    }
    for (let i = 0; i < 34; i++) {
      const at = spot(0.93)
      crumbs.push({ x: at.x, y: at.y, rot: rand(0, TAU), size: rand(0.02, 0.045) })
    }
  }

  function resize() {
    ratio = Math.min(window.devicePixelRatio || 1, 2)
    w = window.innerWidth
    h = window.innerHeight
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(h * ratio)
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    const c = centro()
    cx = c.x
    cy = c.y
    soupR = radioSopa()
    bowlR = soupR / 0.8
    medirLogo()
    acomodarLetras()
    if (gl) {
      const side = Math.min(1100, Math.round(soupR * 2 * ratio))
      glCanvas.width = side
      glCanvas.height = side
      gl.viewport(0, 0, side, side)
    }
    // The cloth and the bowl never change, so they are drawn once and kept as one picture.
    drawTable()
    drawBowl()
    setting.width = canvas.width
    setting.height = canvas.height
    setting.getContext('2d').drawImage(canvas, 0, 0)
    if (!running) draw()
  }

  // The current carries one floating piece and keeps it inside the bowl.
  function drift(piece, dt, limit) {
    piece.x += read(u, piece.x, piece.y) * dt
    piece.y += read(v, piece.x, piece.y) * dt
    const r = Math.hypot(piece.x, piece.y)
    if (r > limit) {
      piece.x *= limit / r
      piece.y *= limit / r
    }
  }

  // A piece of pasta turns with the eddy under it.
  function eddy(x, y) {
    const d = 2 / N
    return (read(v, x + d, y) - read(v, x - d, y) - read(u, x, y + d) + read(u, x, y - d)) / (2 * d)
  }

  // Zona del logo, en unidades de la sopa (el radio de la sopa es 1)
  function zonaLogo() {
    return {
      zx: (logo.x + 141 * logo.k - cx) / soupR,
      zy: (logo.y + 206 * logo.k - cy) / soupR,
      zrx: (170 * logo.k) / soupR,
      zry: (230 * logo.k) / soupR,
    }
  }

  // Al empezar, las letras que cayeron sobre el logo se van a otro lugar de la sopa
  let acomodadas = false
  function acomodarLetras() {
    if (acomodadas || !logo.k) return
    acomodadas = true
    const { zx, zy, zrx, zry } = zonaLogo()
    letters.forEach(function (l) {
      for (let intento = 0; intento < 40; intento++) {
        const ex = (l.x - zx) / (zrx * 1.1)
        const ey = (l.y - zy) / (zry * 1.1)
        if (ex * ex + ey * ey > 1) break
        const at = spot(0.84)
        l.x = at.x
        l.y = at.y
      }
    })
  }

  function update(dt) {
    // La cuchara sigue al puntero mientras está dentro del tazón; si no, se queda quieta.
    let goalX = spoon.x
    let goalY = spoon.y
    const held = !!pointer
    if (pointer) {
      goalX = pointer.x
      goalY = pointer.y
    }
    const pull = Math.min(1, dt * (held ? 12 : 2.5))
    const stepX = (goalX - spoon.x) * pull
    const stepY = (goalY - spoon.y) * pull
    spoon.x += stepX
    spoon.y += stepY
    spoon.vx = Math.max(-5, Math.min(5, stepX / dt))
    spoon.vy = Math.max(-5, Math.min(5, stepY / dt))

    moveSoup(dt)
    medirLogo()
    moverFideo(dt)

    // Las letras sueltas se apartan un poco del logo, para que MONONO se lea.
    const { zx, zy, zrx, zry } = zonaLogo()
    letters.forEach(function (l) {
      drift(l, dt, 0.84)
      l.rot += eddy(l.x, l.y) * 0.5 * dt
      const ex = (l.x - zx) / zrx
      const ey = (l.y - zy) / zry
      const e2 = ex * ex + ey * ey
      if (e2 < 1) {
        const e = Math.sqrt(e2) || 0.01
        l.x += (ex / e) * (1 - e) * dt * 1.2
        l.y += (ey / e) * (1 - e) * dt * 1.2
      }
    })

    // Pasta letters nudge each other apart, so they do not pile up.
    for (let a = 0; a < letters.length; a++) {
      for (let b = a + 1; b < letters.length; b++) {
        const one = letters[a]
        const two = letters[b]
        const dx = two.x - one.x
        const dy = two.y - one.y
        const gap = Math.hypot(dx, dy) || 0.001
        if (gap < 0.17) {
          const shove = ((0.17 - gap) * Math.min(1, dt * 8)) / gap
          one.x -= dx * shove * 0.5
          one.y -= dy * shove * 0.5
          two.x += dx * shove * 0.5
          two.y += dy * shove * 0.5
        }
      }
    }

    drops.forEach(function (d) {
      drift(d, dt, 0.96)
    })
    crumbs.forEach(function (c) {
      drift(c, dt, 0.94)
      c.rot += eddy(c.x, c.y) * 0.5 * dt
    })

    // The steam is thicker while the soup moves.
    steamDebt += dt * (7 + Math.min(14, flow * 40))
    while (steamDebt > 1) {
      steamDebt -= 1
      addSteam()
    }
    for (let i = steam.length - 1; i >= 0; i--) {
      const s = steam[i]
      s.age += dt
      s.x += (s.vx + Math.sin(s.age * 1.3 + s.sway) * 0.04) * dt
      s.y += s.vy * dt
      if (s.age > s.life) steam.splice(i, 1)
    }
  }

  function addSteam() {
    const at = spot(0.7)
    steam.push({
      x: at.x,
      y: at.y,
      vx: rand(-0.03, 0.05),
      vy: rand(-0.3, -0.14),
      age: 0,
      life: rand(3.2, 5.2),
      size: rand(0.3, 0.55),
      sway: rand(0, TAU),
    })
  }

  // The table wears a classic red and white checked cloth, made from two sets of red stripes.
  function drawTable() {
    const far = Math.max(w, h) * 1.5
    const stripe = Math.round(Math.max(26, Math.min(w, h) * 0.075))
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(-0.1)
    ctx.fillStyle = '#FBF8F2'
    ctx.fillRect(-far, -far, far * 2, far * 2)
    ctx.fillStyle = 'rgba(200, 30, 40, 0.52)'
    const first = -Math.ceil(far / (stripe * 2)) * stripe * 2
    for (let at = first; at < far; at += stripe * 2) {
      ctx.fillRect(at, -far, stripe, far * 2)
      ctx.fillRect(-far, at, far * 2, stripe)
    }
    ctx.restore()
    const light = ctx.createRadialGradient(cx, cy, bowlR * 0.8, cx, cy, Math.max(w, h) * 0.8)
    light.addColorStop(0, 'rgba(19, 17, 20, 0)')
    light.addColorStop(1, 'rgba(19, 17, 20, 0.34)')
    ctx.fillStyle = light
    ctx.fillRect(0, 0, w, h)
  }

  // The lamp is at the top left. From above, a deep bowl shows a thin lip and a steep inner wall.
  function drawBowl() {
    const lip = bowlR * 0.93

    ctx.save()
    ctx.shadowColor = 'rgba(40, 8, 12, 0.5)'
    ctx.shadowBlur = bowlR * 0.24
    ctx.shadowOffsetX = bowlR * 0.09
    ctx.shadowOffsetY = bowlR * 0.13
    ctx.fillStyle = '#F6F6F4'
    ctx.beginPath()
    ctx.arc(cx, cy, bowlR, 0, TAU)
    ctx.fill()
    ctx.shadowColor = 'rgba(40, 8, 12, 0.45)'
    ctx.shadowBlur = bowlR * 0.04
    ctx.shadowOffsetX = bowlR * 0.015
    ctx.shadowOffsetY = bowlR * 0.02
    ctx.fill()
    ctx.restore()

    const lipLight = ctx.createLinearGradient(cx - bowlR * 0.7, cy - bowlR * 0.7, cx + bowlR * 0.7, cy + bowlR * 0.7)
    lipLight.addColorStop(0, '#FFFFFF')
    lipLight.addColorStop(0.55, '#F1F0F2')
    lipLight.addColorStop(1, '#CFCDD4')
    ctx.fillStyle = lipLight
    ctx.beginPath()
    ctx.arc(cx, cy, bowlR, 0, TAU)
    ctx.fill()

    const wallLight = ctx.createLinearGradient(cx - lip * 0.7, cy - lip * 0.7, cx + lip * 0.7, cy + lip * 0.7)
    wallLight.addColorStop(0, '#A9A6B2')
    wallLight.addColorStop(0.5, '#DEDCE2')
    wallLight.addColorStop(1, '#FFFFFF')
    ctx.fillStyle = wallLight
    ctx.beginPath()
    ctx.arc(cx, cy, lip, 0, TAU)
    ctx.fill()
    const depth = ctx.createRadialGradient(cx, cy, soupR, cx, cy, lip)
    depth.addColorStop(0, 'rgba(60, 30, 40, 0.34)')
    depth.addColorStop(0.6, 'rgba(60, 30, 40, 0.1)')
    depth.addColorStop(1, 'rgba(60, 30, 40, 0)')
    ctx.fillStyle = depth
    ctx.beginPath()
    ctx.arc(cx, cy, lip, 0, TAU)
    ctx.fill()
    ctx.strokeStyle = 'rgba(60, 30, 40, 0.16)'
    ctx.lineWidth = Math.max(1, bowlR * 0.006)
    ctx.beginPath()
    ctx.arc(cx, cy, lip, 0, TAU)
    ctx.stroke()

    ctx.strokeStyle = 'rgba(232, 96, 28, 0.35)'
    ctx.lineWidth = soupR * 0.035
    ctx.beginPath()
    ctx.arc(cx, cy, soupR * 1.012, 0, TAU)
    ctx.stroke()
  }

  function drawWallShadow() {
    const shiftX = soupR * 0.13
    const shiftY = soupR * 0.16
    const shade = ctx.createRadialGradient(cx + shiftX, cy + shiftY, soupR * 0.8, cx + shiftX, cy + shiftY, soupR * 1.2)
    shade.addColorStop(0, 'rgba(70, 10, 0, 0)')
    shade.addColorStop(1, 'rgba(70, 14, 0, 0.5)')
    ctx.fillStyle = shade
    ctx.fillRect(cx - soupR, cy - soupR, soupR * 2, soupR * 2)
  }

  function drawSoup() {
    ctx.save()
    ctx.beginPath()
    ctx.arc(cx, cy, soupR, 0, TAU)
    ctx.clip()

    if (paintSoup()) {
      ctx.drawImage(glCanvas, cx - soupR, cy - soupR, soupR * 2, soupR * 2)
    } else {
      const broth = ctx.createRadialGradient(cx - soupR * 0.15, cy - soupR * 0.2, soupR * 0.1, cx, cy, soupR)
      broth.addColorStop(0, '#E2682A')
      broth.addColorStop(0.6, '#D9501A')
      broth.addColorStop(1, '#C23C12')
      ctx.fillStyle = broth
      ctx.fillRect(cx - soupR, cy - soupR, soupR * 2, soupR * 2)
    }

    drops.forEach(function (d) {
      const x = cx + d.x * soupR
      const y = cy + d.y * soupR
      const size = d.size * soupR
      ctx.beginPath()
      ctx.arc(x, y, size, 0, TAU)
      ctx.fillStyle = 'rgba(206, 58, 4, 0.5)'
      ctx.fill()
      ctx.lineWidth = Math.max(0.6, size * 0.14)
      ctx.strokeStyle = 'rgba(140, 34, 4, 0.55)'
      ctx.stroke()
      if (size > 3) {
        ctx.beginPath()
        ctx.arc(x, y, size * 0.8, 0.2, 1.5)
        ctx.strokeStyle = 'rgba(255, 196, 110, 0.6)'
        ctx.stroke()
      }
    })

    ctx.lineCap = 'round'
    ctx.strokeStyle = 'rgba(250, 226, 170, 0.6)'
    crumbs.forEach(function (c) {
      const x = cx + c.x * soupR
      const y = cy + c.y * soupR
      const len = c.size * soupR
      ctx.lineWidth = len * 0.45
      ctx.beginPath()
      ctx.moveTo(x - Math.cos(c.rot) * len * 0.5, y - Math.sin(c.rot) * len * 0.5)
      ctx.lineTo(x + Math.cos(c.rot) * len * 0.5, y + Math.sin(c.rot) * len * 0.5)
      ctx.stroke()
    })

    letters.forEach(drawLetter)
    drawNoodle()

    drawWallShadow()
    ctx.restore()
  }

  function drawLetter(l) {
    const px = 0.17 * soupR * 1.6
    ctx.save()
    ctx.translate(cx + l.x * soupR, cy + l.y * soupR)
    ctx.rotate(l.rot)
    ctx.globalAlpha = l.fade * 0.92
    ctx.drawImage(sprites[l.ch], -px / 2, -px / 2, px, px)
    ctx.restore()
  }

  function drawSteam() {
    ctx.save()
    steam.forEach(function (s) {
      const t = s.age / s.life
      const size = (s.size + t * 0.5) * bowlR
      ctx.globalAlpha = Math.sin(Math.PI * t) * 0.12
      ctx.drawImage(steamSprite, cx + s.x * bowlR - size / 2, cy + s.y * bowlR - size / 2, size, size)
    })
    ctx.restore()
  }

  function draw() {
    if (!steamSprite) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.drawImage(setting, 0, 0)
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    drawSoup()
    drawSteam()
  }

  function frame(now) {
    if (!running || !vivo) return
    const dt = Math.max(0.004, Math.min(0.033, (now - lastFrame) / 1000 || 0.016))
    lastFrame = now
    clock = now / 1000
    // si el logo se movió (cambio de tamaño, barra del navegador), se rehace todo
    const c = centro()
    if (Math.abs(c.x - cx) > 0.5 || Math.abs(c.y - cy) > 0.5 || Math.abs(radioSopa() - soupR) > 0.5) resize()
    update(dt)
    draw()
    requestAnimationFrame(frame)
  }

  // Con movimiento reducido la sopa queda quieta, con el aceite en vetas y algo de vapor.
  function stillLife() {
    running = false
    spoon.vx = 0
    spoon.vy = 0
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const x = ((i + 0.5) / N) * 2 - 1
        const y = ((j + 0.5) / N) * 2 - 1
        const turn = 2.6 - 2 * Math.hypot(x, y)
        u[i + j * N] = -y * turn * edge[i + j * N]
        v[i + j * N] = x * turn * edge[i + j * N]
      }
    }
    for (let n = 0; n < 80; n++) moveSoup(0.016)
    u.fill(0)
    v.fill(0)
    wave.fill(0)
    waveV.fill(0)
    steam.length = 0
    for (let i = 0; i < 12; i++) {
      addSteam()
      const s = steam[steam.length - 1]
      s.age = s.life * rand(0.3, 0.7)
      s.y -= rand(0, 0.5)
    }
    draw()
  }

  function start() {
    if (calm.matches) {
      stillLife()
      return
    }
    if (running) return
    running = true
    lastFrame = performance.now()
    requestAnimationFrame(frame)
  }

  // La cuchara sigue al puntero dentro del tazón; con el mouse no hace falta presionar.
  function alMover(e) {
    if (calm.matches) return
    const x = (e.clientX - cx) / soupR
    const y = (e.clientY - cy) / soupR
    const dist = Math.hypot(x, y)
    if (dist > bowlR / soupR) {
      pointer = null
      return
    }
    const reach = Math.min(dist, 0.88) / (dist || 1)
    pointer = { x: x * reach, y: y * reach }
  }
  function letGo() {
    pointer = null
  }
  function alSoltar(e) {
    if (e.pointerType !== 'mouse') letGo()
  }
  window.addEventListener('pointermove', alMover, { passive: true })
  window.addEventListener('pointerdown', alMover, { passive: true })
  document.documentElement.addEventListener('pointerleave', letGo)
  window.addEventListener('pointercancel', letGo)
  window.addEventListener('pointerup', alSoltar)
  window.addEventListener('resize', resize)
  calm.addEventListener('change', start)

  // Para que otras cosas (los proyectos) floten en el mismo caldo
  if (exponer) {
    exponer({
      vel: function (x, y) {
        const sx = (x - cx) / soupR, sy = (y - cy) / soupR
        return [read(u, sx, sy) * soupR, read(v, sx, sy) * soupR]
      },
      giro: function (x, y) {
        return eddy((x - cx) / soupR, (y - cy) / soupR)
      },
      get cx() { return cx },
      get cy() { return cy },
      get radio() { return soupR },
      get flujo() { return flow },
      get desvio() {
        let m = 0
        for (const p of fideo) m = Math.max(m, Math.hypot(p.ox, p.oy))
        return m
      },
    })
  }

  buildBowlGrid()
  pulp.forEach(settlePulp)
  makeSoupPainter()
  fillBowl()
  resize()
  const fontReady = document.fonts && document.fonts.load ? document.fonts.load(PASTA_FONT, 'ABCMNO') : Promise.resolve()
  const giveUp = new Promise(function (done) {
    setTimeout(done, 1500)
  })
  Promise.race([fontReady, giveUp])
    .catch(function () {})
    .then(function () {
      if (!vivo) return
      makeSprites()
      start()
    })

  return function detener() {
    vivo = false
    running = false
    window.removeEventListener('pointermove', alMover)
    window.removeEventListener('pointerdown', alMover)
    document.documentElement.removeEventListener('pointerleave', letGo)
    window.removeEventListener('pointercancel', letGo)
    window.removeEventListener('pointerup', alSoltar)
    window.removeEventListener('resize', resize)
    calm.removeEventListener('change', start)
    const perder = gl && gl.getExtension('WEBGL_lose_context')
    if (perder) perder.loseContext()
  }
}
