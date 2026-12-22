// Modo Crosswalk: un cruce peatonal en vista isométrica, al atardecer.
// Las multitudes esperan en las esquinas y cruzan cuando su semáforo se pone en verde;
// cada cierto tiempo hay "cruce en X" (todos a la vez, también en diagonal, como en Shibuya).
// El logo está pintado en el asfalto, hecho de franjas de cebra (como arte urbano anamórfico:
// estirado para que desde la cámara se lea derecho), y los proyectos son coches que circulan.
import * as THREE from 'three'
import { sinMovimiento } from '../estado'
import { sonidos } from '../sonido'
import { LETRAS_D, LETRAS_W, LETRAS_H } from '../letras'

type Opciones = {
  /** se llama cada cuadro con la posición en pantalla del coche de cada proyecto (y si se ve) */
  alMoverEdificios: (pos: { x: number; y: number; visible: boolean }[]) => void
  /** se tocó el coche de un proyecto */
  alTocarProyecto: (i: number) => void
}

/* ---------- Medidas del cruce (unidades del mundo; y hacia arriba) ---------- */
const CALLE = 7 // media anchura de cada calle
const PASO = 9.5 // centro de cada paso de cebra
const ACERA = 0.2 // altura de la banqueta
const LOTE = 12.5 // donde empiezan los edificios
const PARADA = PASO + 4.6 // el coche se detiene con la defensa antes del paso de cebra

/* ---------- Ciclo de semáforos ---------- */
// 'x' = se cruza la calle que corre a lo largo de x (se camina en z); 'z' = al revés; 'd' = en diagonal
type Cruce = 'x' | 'z' | 'd'
const FASES = [
  { dura: 13, coches: 'x', peatones: ['z'] as Cruce[] }, // pasan coches en x, se cruza la calle z
  { dura: 4, coches: '', peatones: [] as Cruce[] },
  { dura: 13, coches: 'z', peatones: ['x'] as Cruce[] },
  { dura: 4, coches: '', peatones: [] as Cruce[] },
  { dura: 18, coches: '', peatones: ['x', 'z', 'd'] as Cruce[] }, // todos a la vez
  { dura: 4, coches: '', peatones: [] as Cruce[] },
]
const CICLO = FASES.reduce((s, f) => s + f.dura, 0)

function faseEn(t: number) {
  let r = ((t % CICLO) + CICLO) % CICLO
  for (let i = 0; i < FASES.length; i++) {
    if (r < FASES[i].dura) return { i, f: FASES[i], resta: FASES[i].dura - r }
    r -= FASES[i].dura
  }
  return { i: 0, f: FASES[0], resta: FASES[0].dura }
}

/* ---------- Texturas dibujadas en canvas ---------- */
function ventanas(cols: number, pisos: number, encendidas: number, tono = '#ffd98a') {
  const c = document.createElement('canvas')
  c.width = cols * 16; c.height = pisos * 20
  const g = c.getContext('2d')!
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height)
  for (let p = 0; p < pisos; p++) {
    for (let k = 0; k < cols; k++) {
      if (Math.random() > encendidas) continue
      g.fillStyle = Math.random() < 0.2 ? '#bfe3ff' : tono
      g.globalAlpha = 0.55 + Math.random() * 0.45
      g.fillRect(k * 16 + 4, p * 20 + 5, 8, 10)
    }
  }
  g.globalAlpha = 1
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function letrero(texto: string, fondo: string, color: string, w = 512, h = 128, tam = 70) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const g = c.getContext('2d')!
  g.fillStyle = fondo; g.fillRect(0, 0, w, h)
  g.fillStyle = color
  g.font = `800 ${tam}px "M PLUS Rounded 1c", system-ui, sans-serif`
  g.textAlign = 'center'; g.textBaseline = 'middle'
  g.fillText(texto, w / 2, h / 2 + 4)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function cebra() {
  const c = document.createElement('canvas')
  c.width = 256; c.height = 64
  const g = c.getContext('2d')!
  g.clearRect(0, 0, 256, 64)
  g.fillStyle = 'rgba(240, 240, 235, 0.92)'
  for (let k = 0; k < 8; k++) g.fillRect(k * 32 + 6, 0, 20, 64)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/* ---------- Peatones ---------- */
type Peaton = {
  x: number; z: number; vx: number; vz: number
  ang: number; vel: number; fase: number
  esquina: [number, number] // (signo x, signo z)
  estado: 'ir' | 'esperar' | 'cruzar' | 'pasear'
  meta: [number, number]
  cruce: Cruce
  fin: [number, number]
  pausa: number
}

const ROPA = ['#2b2d42', '#3a506b', '#8d99ae', '#ef233c', '#f2e9e4', '#22223b', '#4a4e69', '#c9ada7', '#e9c46a', '#2a9d8f', '#264653', '#e76f51', '#111111', '#6d597a', '#b56576', '#355070']
const PIEL = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac', '#a0673e']

function azar(a: number, b: number) { return a + Math.random() * (b - a) }

/** Lugar de espera (y destino) de cada tipo de cruce desde una esquina.
 *  Cada quien va por su derecha, así las multitudes que se cruzan de frente no se atoran. */
function puntosCruce(e: [number, number], c: Cruce): { espera: [number, number]; fin: [number, number]; llega: [number, number] } {
  const [sx, sz] = e
  const der = azar(0.25, 1.8)
  if (c === 'x') return { // camina en z, de sz a -sz
    espera: [sx * PASO + sz * der, sz * (CALLE + azar(0.6, 2.6))],
    fin: [sx * PASO + sz * der, -sz * (CALLE + azar(0.8, 2.2))],
    llega: [sx, -sz],
  }
  if (c === 'z') return { // camina en x, de sx a -sx
    espera: [sx * (CALLE + azar(0.6, 2.6)), sz * PASO - sx * der],
    fin: [-sx * (CALLE + azar(0.8, 2.2)), sz * PASO - sx * der],
    llega: [-sx, sz],
  }
  const d = der * 0.8 // en diagonal: a la derecha de la dirección (-sx, -sz) es (sz, -sx)
  return {
    espera: [sx * (CALLE + azar(0.8, 2.2)) + sz * d, sz * (CALLE + azar(0.8, 2.2)) - sx * d],
    fin: [-sx * (CALLE + azar(0.8, 2)) + sz * d, -sz * (CALLE + azar(0.8, 2)) - sx * d],
    llega: [-sx, -sz],
  }
}

/** Un punto cualquiera de la banqueta de una esquina (forma de L junto a las calles) */
function puntoBanqueta(e: [number, number]): [number, number] {
  const [sx, sz] = e
  const largo = azar(CALLE + 0.6, 24), ancho = azar(CALLE + 0.6, LOTE - 0.6)
  return Math.random() < 0.5 ? [sx * largo, sz * ancho] : [sx * ancho, sz * largo]
}

export function iniciarCruce(canvas: HTMLCanvasElement, op: Opciones) {
  const quieto = sinMovimiento()
  const celular = innerWidth < 640
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false })
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, celular ? 1.5 : 1.75))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.outputColorSpace = THREE.SRGBColorSpace

  const escena = new THREE.Scene()
  const cielo = new THREE.Color('#2a2142')
  escena.background = cielo
  escena.fog = new THREE.Fog(cielo, 95, 170)

  // Cámara isométrica
  const camara = new THREE.OrthographicCamera(-1, 1, 1, -1, -200, 400)
  camara.position.set(60, 62, 60)
  camara.lookAt(0, 0, 0)

  // Luces de atardecer
  escena.add(new THREE.HemisphereLight('#8f8fd8', '#2a1c2c', 1.1))
  const sol = new THREE.DirectionalLight('#ffb27a', 2.2)
  sol.position.set(-40, 55, 25)
  sol.castShadow = true
  sol.shadow.mapSize.set(celular ? 1024 : 2048, celular ? 1024 : 2048)
  const sc = sol.shadow.camera as THREE.OrthographicCamera
  sc.left = -55; sc.right = 55; sc.top = 55; sc.bottom = -55; sc.near = 1; sc.far = 160
  sol.shadow.bias = -0.0006
  escena.add(sol)

  const fijos: THREE.Object3D[] = []
  const agregar = (o: THREE.Object3D, sombra = true) => {
    o.castShadow = sombra
    o.receiveShadow = true
    escena.add(o)
    fijos.push(o)
    return o
  }

  /* ---- Suelo, calles y banquetas ---- */
  const asfalto = new THREE.MeshStandardMaterial({ color: '#34333d', roughness: 0.95 })
  const suelo = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), asfalto)
  suelo.rotation.x = -Math.PI / 2
  agregar(suelo, false)

  const concreto = new THREE.MeshStandardMaterial({ color: '#8b8794', roughness: 0.9 })
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(120, ACERA, 120), concreto)
    b.position.set(sx * (CALLE + 60), ACERA / 2, sz * (CALLE + 60))
    agregar(b, false)
  }
  // líneas amarillas al centro de cada calle
  const pintura = new THREE.MeshBasicMaterial({ color: '#d9b44a' })
  for (const s of [-1, 1]) {
    for (const eje of ['x', 'z']) {
      const l = new THREE.Mesh(new THREE.PlaneGeometry(60, 0.25), pintura)
      l.rotation.x = -Math.PI / 2
      if (eje === 'x') l.position.set(s * (LOTE + 30 - 1), 0.02, 0)
      else { l.rotation.z = Math.PI / 2; l.position.set(0, 0.02, s * (LOTE + 30 - 1)) }
      agregar(l, false)
    }
  }
  // pasos de cebra: dos que cruzan la calle en x y dos la calle en z, más las diagonales
  const texCebra = cebra()
  const matCebra = new THREE.MeshBasicMaterial({ map: texCebra, transparent: true, depthWrite: false })
  for (const s of [-1, 1]) {
    const a = new THREE.Mesh(new THREE.PlaneGeometry(CALLE * 2, 4), matCebra)
    a.rotation.x = -Math.PI / 2; a.rotation.z = Math.PI / 2
    a.position.set(s * PASO, 0.03, 0)
    agregar(a, false)
    const b = new THREE.Mesh(new THREE.PlaneGeometry(CALLE * 2, 4), matCebra)
    b.rotation.x = -Math.PI / 2
    b.position.set(0, 0.03, s * PASO)
    agregar(b, false)
    // la diagonal que se ve horizontal en pantalla, partida en dos para dejarle lugar al logo
    const d = new THREE.Mesh(new THREE.PlaneGeometry(CALLE * 0.85, 3), matCebra)
    d.rotation.x = -Math.PI / 2; d.rotation.z = Math.PI / 4
    d.position.set(s * 6.6 * Math.SQRT1_2, 0.035, -s * 6.6 * Math.SQRT1_2)
    agregar(d, false)
  }

  /* ---- El logo pintado en el cruce, con franjas de cebra ---- */
  const canvasLogo = document.createElement('canvas')
  const ESC_LOGO = 3
  canvasLogo.width = LETRAS_W * ESC_LOGO; canvasLogo.height = LETRAS_H * ESC_LOGO
  {
    const g = canvasLogo.getContext('2d')!
    g.scale(ESC_LOGO, ESC_LOGO)
    const forma = new Path2D(LETRAS_D)
    g.save()
    g.clip(forma)
    g.fillStyle = 'rgba(240, 240, 235, 0.95)'
    // franjas de cebra dentro de las letras (con un poco de desgaste)
    for (let y = 0; y < LETRAS_H; y += 13) g.fillRect(0, y, LETRAS_W, 8)
    g.globalCompositeOperation = 'destination-out'
    for (let k = 0; k < 900; k++) {
      g.fillStyle = `rgba(0,0,0,${Math.random() * 0.5})`
      g.fillRect(Math.random() * LETRAS_W, Math.random() * LETRAS_H, Math.random() * 3, Math.random() * 2)
    }
    g.restore()
  }
  const texLogo = new THREE.CanvasTexture(canvasLogo)
  texLogo.colorSpace = THREE.SRGBColorSpace
  texLogo.anisotropy = 8
  const matLogo = new THREE.MeshStandardMaterial({
    map: texLogo, transparent: true, depthWrite: false, roughness: 0.6,
    emissive: '#ffffff', emissiveMap: texLogo, emissiveIntensity: 0.12,
    polygonOffset: true, polygonOffsetFactor: -2,
  })
  // a lo largo de la diagonal que se ve vertical; estirado para compensar lo inclinado de la vista
  const ANCHO_LOGO = 6.4
  const estiron = 1 / Math.sin(Math.atan2(62, Math.hypot(60, 60)))
  const pisoLogo = new THREE.Mesh(new THREE.PlaneGeometry(ANCHO_LOGO, ANCHO_LOGO * LETRAS_H / LETRAS_W * estiron), matLogo)
  pisoLogo.rotation.order = 'YXZ'
  pisoLogo.rotation.set(-Math.PI / 2, Math.PI / 4, 0)
  pisoLogo.position.set(0, 0.04, 0)
  pisoLogo.receiveShadow = true
  escena.add(pisoLogo)
  // luz que lo hace brillar al tocarlo
  const luzLogo = new THREE.PointLight('#c86bff', 0, 30, 1.4)
  luzLogo.position.set(0, 5, 0)
  escena.add(luzLogo)

  /* ---- Edificios ---- */
  const tocables: { malla: THREE.Object3D; proyecto?: number; anuncio?: boolean }[] = [{ malla: pisoLogo, anuncio: true }]
  function edificio(x: number, z: number, w: number, d: number, h: number, color: string, tono = '#ffd98a', luz = 0.55) {
    const pisos = Math.max(2, Math.round(h / 3))
    const cols = Math.max(3, Math.round(w / 2.2))
    const tex = ventanas(cols, pisos, luz, tono)
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.8, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 1 })
    const techo = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.7), roughness: 0.9 })
    const malla = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [m, m, techo, techo, m, m])
    malla.position.set(x, h / 2 + ACERA, z)
    agregar(malla)
    return malla
  }

  // Edificios de esquina (atrás y a los lados del cruce)
  edificio(-21, -21, 15, 15, 34, '#3b3550', '#ffcf8a', 0.5)
  edificio(-19.5, 19.5, 12, 12, 11, '#6b3a2e', '#ffc48a', 0.6)
  edificio(19.5, -19.5, 12, 12, 26, '#2c3150', '#ffd98a', 0.55)
  // una tiendita con toldo en la planta baja del edificio de la izquierda
  const planta = new THREE.Mesh(new THREE.BoxGeometry(12.2, 3.6, 12.2), new THREE.MeshStandardMaterial({ color: '#3b6e66', roughness: 0.7 }))
  planta.position.set(-19.5, ACERA + 1.8, 19.5)
  agregar(planta)
  const vitrina = new THREE.MeshStandardMaterial({ color: '#2a1a12', emissive: '#ffcf8e', emissiveIntensity: 0.8 })
  for (const [px, pz, ry] of [[-13.35, 19.5, Math.PI / 2], [-19.5, 13.35, 0]] as const) {
    const v = new THREE.Mesh(new THREE.PlaneGeometry(9, 2.2), vitrina)
    v.position.set(px, ACERA + 1.4, pz)
    v.rotation.y = ry
    agregar(v, false)
    const toldo = new THREE.Mesh(new THREE.BoxGeometry(ry ? 1.6 : 11, 0.25, ry ? 11 : 1.6), new THREE.MeshStandardMaterial({ color: '#e8dcc4' }))
    toldo.position.set(px + (ry ? 0.8 : 0), ACERA + 3.55, pz + (ry ? 0 : 0.8))
    toldo.rotation[ry ? 'z' : 'x'] = ry ? -0.25 : 0.25
    agregar(toldo)
  }

  // Frente (esquina +,+): una placita baja con árboles, para no tapar el cruce
  const pasto = new THREE.Mesh(new THREE.BoxGeometry(14, 0.5, 14), new THREE.MeshStandardMaterial({ color: '#3f5b3a', roughness: 1 }))
  pasto.position.set(21, ACERA + 0.25, 21)
  agregar(pasto)
  const hojas = new THREE.MeshStandardMaterial({ color: '#4f7a45', roughness: 0.9 })
  const tronco = new THREE.MeshStandardMaterial({ color: '#4a3326' })
  for (const [tx, tz] of [[17, 17], [24, 18], [18, 25], [25, 25], [21, 21.5]]) {
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 2.2), tronco)
    tr.position.set(tx, ACERA + 1.4, tz)
    agregar(tr)
    const co = new THREE.Mesh(new THREE.SphereGeometry(1.7, 10, 8), hojas)
    co.position.set(tx, ACERA + 3.4, tz)
    agregar(co)
  }
  // Más ciudad detrás, para llenar el fondo
  for (const [x, z, w, d, h, c] of [
    [-21, -42, 15, 12, 22, '#2e2a40'], [-42, -21, 12, 15, 18, '#332d45'], [-44, -44, 14, 14, 40, '#29253a'],
    [-42, 19.5, 12, 12, 15, '#3d3346'], [19.5, -42, 12, 12, 19, '#2c3150'], [-21, 42, 12, 12, 9, '#3f3644'], [42, -21, 12, 12, 12, '#30344c'],
  ] as const) edificio(x, z, w, d, h, c, '#ffd59a', 0.45)

  /* ---- Semáforos peatonales (uno en cada esquina, mirando a cada cruce) ---- */
  const rojo = new THREE.MeshStandardMaterial({ color: '#300', emissive: '#ff3a2a', emissiveIntensity: 2 })
  const verde = new THREE.MeshStandardMaterial({ color: '#030', emissive: '#3dff8a', emissiveIntensity: 2 })
  const apagado = new THREE.MeshStandardMaterial({ color: '#151515', roughness: 0.5 })
  const poste = new THREE.MeshStandardMaterial({ color: '#2b2b33', roughness: 0.5 })
  const senales: { cruce: Cruce; r: THREE.Mesh; v: THREE.Mesh }[] = []
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * (CALLE + 0.6), z = sz * (CALLE + 0.6)
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 4), poste)
    p.position.set(x, ACERA + 2, z)
    agregar(p)
    for (const cruce of ['x', 'z'] as Cruce[]) {
      const caja = new THREE.Group()
      const cuerpo = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.4, 0.5), poste)
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.05), apagado)
      const v = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.05), apagado)
      r.position.set(0, 0.33, 0.27); v.position.set(0, -0.33, 0.27)
      caja.add(cuerpo, r, v)
      caja.position.set(x, ACERA + 3.3, z)
      // mira hacia la esquina de enfrente de su cruce
      caja.rotation.y = cruce === 'x' ? (sz > 0 ? Math.PI : 0) : (sx > 0 ? -Math.PI / 2 : Math.PI / 2)
      escena.add(caja)
      senales.push({ cruce, r, v })
    }
  }

  /* ---- Peatones ---- */
  const N = quieto ? 90 : celular ? 90 : 170
  // torso, cabeza y dos piernas que se mueven al caminar
  const geoCuerpo = new THREE.CylinderGeometry(0.19, 0.27, 0.68, 7)
  geoCuerpo.translate(0, 0.84, 0)
  const geoPierna = new THREE.BoxGeometry(0.13, 0.52, 0.15)
  geoPierna.translate(0, -0.26, 0) // el pivote es la cadera
  const geoCabeza = new THREE.SphereGeometry(0.19, 8, 6)
  geoCabeza.translate(0, 1.27, 0)
  const cuerpos = new THREE.InstancedMesh(geoCuerpo, new THREE.MeshStandardMaterial({ roughness: 0.85 }), N)
  const cabezas = new THREE.InstancedMesh(geoCabeza, new THREE.MeshStandardMaterial({ roughness: 0.7 }), N)
  const piernasMat = new THREE.MeshStandardMaterial({ roughness: 0.9 })
  const piernaI = new THREE.InstancedMesh(geoPierna, piernasMat, N)
  const piernaD = new THREE.InstancedMesh(geoPierna, piernasMat, N)
  cuerpos.castShadow = cabezas.castShadow = piernaI.castShadow = piernaD.castShadow = true
  escena.add(cuerpos, cabezas, piernaI, piernaD)
  const PANTALON = ['#1f2233', '#2b2b2b', '#3b4a6b', '#4a3f35', '#222', '#5b5b66', '#2f3e46']
  const color = new THREE.Color()
  const gente: Peaton[] = []
  const esquinas: [number, number][] = [[-1, -1], [-1, 1], [1, -1], [1, 1]]
  for (let i = 0; i < N; i++) {
    const e = esquinas[i % 4]
    const [x, z] = puntoBanqueta(e)
    const p: Peaton = {
      x, z, vx: 0, vz: 0, ang: Math.random() * Math.PI * 2, vel: azar(1.25, 1.85), fase: Math.random() * 10,
      esquina: e, estado: 'pasear', meta: puntoBanqueta(e), cruce: 'x', fin: [0, 0], pausa: azar(0, 4),
    }
    gente.push(p)
    cuerpos.setColorAt(i, color.set(ROPA[Math.floor(Math.random() * ROPA.length)]))
    const pant = PANTALON[Math.floor(Math.random() * PANTALON.length)]
    piernaI.setColorAt(i, color.set(pant)); piernaD.setColorAt(i, color.set(pant))
    cabezas.setColorAt(i, color.set(Math.random() < 0.25 ? ROPA[Math.floor(Math.random() * 3)] : PIEL[Math.floor(Math.random() * PIEL.length)]))
  }

  function elegirCruce(p: Peaton) {
    const r = Math.random()
    p.cruce = r < 0.4 ? 'x' : r < 0.8 ? 'z' : 'd'
    const c = puntosCruce(p.esquina, p.cruce)
    p.meta = c.espera
    p.fin = c.fin
    p.estado = 'ir'
  }
  // con movimiento reducido: la gente ya está esperando en las esquinas
  gente.forEach(p => { if (quieto || Math.random() < 0.7) { elegirCruce(p); p.x = p.meta[0]; p.z = p.meta[1]; p.estado = 'esperar' } })

  /* ---- Coches ---- */
  // proyecto: el coche es Bajón del Barrio (0) o Key City (1); da la vuelta más corta para verse seguido
  type Coche = { eje: 'x' | 'z'; dir: 1 | -1; carril: number; pos: number; vel: number; proyecto?: number; largo: number }
  const coches: Coche[] = []
  const porCarril = celular ? 2 : 3
  for (const eje of ['x', 'z'] as const) for (const dir of [1, -1] as const) {
    // carril derecho según la dirección
    const carril = eje === 'x' ? dir * 3.2 : -dir * 3.2
    for (let k = 0; k < porCarril; k++) coches.push({ eje, dir, carril, pos: -60 + k * 26 + azar(0, 8), vel: 0, largo: 75 })
  }
  // los proyectos: el food truck de Bajón del Barrio y el coche de Key City
  coches[0].proyecto = 0; coches[0].pos = -22; coches[0].largo = 42
  const iKey = coches.findIndex(c => c.eje === 'z' && c.dir === -1)
  coches[iKey].proyecto = 1; coches[iKey].pos = -30; coches[iKey].largo = 42

  function grupoBajon() {
    const g = new THREE.Group()
    const rojo = new THREE.MeshStandardMaterial({ color: '#c8231b', roughness: 0.5 })
    const crema = new THREE.MeshStandardMaterial({ color: '#f4e4c1', roughness: 0.6 })
    const caja = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.3, 2.2), rojo)
    caja.position.set(-0.5, 1.75, 0)
    const cabina = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.6, 2.1), crema)
    cabina.position.set(2.3, 1.4, 0)
    const vidrio = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.7, 1.8), new THREE.MeshStandardMaterial({ color: '#1d2230', roughness: 0.2 }))
    vidrio.position.set(3.0, 1.75, 0)
    const franja = new THREE.Mesh(new THREE.BoxGeometry(4.25, 0.35, 2.25), crema)
    franja.position.set(-0.5, 1.0, 0)
    // ventanilla de servicio encendida y letrero en los costados
    const letreroMat = new THREE.MeshStandardMaterial({ color: '#000', emissive: '#ffffff', emissiveIntensity: 1, emissiveMap: letrero('BAJÓN DEL BARRIO', '#f4e4c1', '#c8231b', 1024, 170, 104) })
    for (const lado of [-1, 1]) {
      const t = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 0.6), letreroMat)
      t.position.set(-0.5, 2.55, lado * 1.115)
      t.rotation.y = lado > 0 ? 0 : Math.PI
      const v = new THREE.Mesh(new THREE.PlaneGeometry(2, 0.8), new THREE.MeshStandardMaterial({ color: '#2a1a12', emissive: '#ffb45e', emissiveIntensity: 0.9 }))
      v.position.set(-0.6, 1.7, lado * 1.112)
      v.rotation.y = lado > 0 ? 0 : Math.PI
      g.add(t, v)
    }
    // una hamburguesa gigante en el techo
    const pan = new THREE.MeshStandardMaterial({ color: '#d99a4e', roughness: 0.6 })
    const arriba = new THREE.Mesh(new THREE.SphereGeometry(0.85, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), pan)
    arriba.position.set(-0.5, 3.45, 0)
    const carne = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.25, 16), new THREE.MeshStandardMaterial({ color: '#4a2716' }))
    carne.position.set(-0.5, 3.33, 0)
    const queso = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 1.5), new THREE.MeshStandardMaterial({ color: '#f4c430' }))
    queso.position.set(-0.5, 3.47, 0); queso.rotation.y = 0.4
    const abajo = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.8, 0.3, 16), pan)
    abajo.position.set(-0.5, 3.07, 0)
    const ruedas = new THREE.MeshStandardMaterial({ color: '#111' })
    for (const [rx, rz] of [[1.8, 1], [1.8, -1], [-1.8, 1], [-1.8, -1]]) {
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 12), ruedas)
      r.rotation.x = Math.PI / 2; r.position.set(rx, 0.42, rz * 1.05)
      g.add(r)
    }
    g.add(caja, cabina, vidrio, franja, arriba, carne, queso, abajo)
    g.traverse(o => { o.castShadow = true })
    return g
  }
  function grupoKey() {
    const g = new THREE.Group()
    const azul = new THREE.MeshStandardMaterial({ color: '#232a4d', roughness: 0.35, metalness: 0.3 })
    const cuerpo = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.1, 2.1), azul)
    cuerpo.position.y = 0.8
    const cabina = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.85, 1.9), new THREE.MeshStandardMaterial({ color: '#141832', roughness: 0.2, metalness: 0.5 }))
    cabina.position.set(-0.2, 1.75, 0)
    // franja de cuadritos amarillos, como ventanas encendidas de la ciudad
    const franja = new THREE.Mesh(new THREE.BoxGeometry(4.45, 0.22, 2.15), new THREE.MeshStandardMaterial({ color: '#000', emissive: '#ffd23f', emissiveIntensity: 1.1 }))
    franja.position.y = 0.95
    // letrero de taxi en el techo: KEY CITY
    const tex = letrero('KEY CITY', '#151a35', '#ffd23f', 512, 128, 86)
    const cajaLetrero = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.55, 0.5), [
      new THREE.MeshStandardMaterial({ color: '#151a35' }), new THREE.MeshStandardMaterial({ color: '#151a35' }),
      new THREE.MeshStandardMaterial({ color: '#151a35' }), new THREE.MeshStandardMaterial({ color: '#151a35' }),
      new THREE.MeshStandardMaterial({ color: '#000', emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 1.3 }),
      new THREE.MeshStandardMaterial({ color: '#000', emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 1.3 }),
    ])
    cajaLetrero.position.set(-0.2, 2.45, 0)
    cajaLetrero.rotation.y = Math.PI / 2
    const ruedas = new THREE.MeshStandardMaterial({ color: '#111' })
    for (const [rx, rz] of [[1.4, 1], [1.4, -1], [-1.4, 1], [-1.4, -1]]) {
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.3, 12), ruedas)
      r.rotation.x = Math.PI / 2; r.position.set(rx, 0.38, rz * 1.0)
      g.add(r)
    }
    g.add(cuerpo, cabina, franja, cajaLetrero)
    g.traverse(o => { o.castShadow = true })
    return g
  }
  const cochesProyecto = [grupoBajon(), grupoKey()]
  cochesProyecto.forEach((g, i) => {
    escena.add(g)
    g.traverse(o => { if ((o as THREE.Mesh).isMesh) tocables.push({ malla: o, proyecto: i }) })
  })
  const geoCoche = new THREE.BoxGeometry(4.2, 1.1, 2)
  geoCoche.translate(0, 0.75, 0)
  const geoCabina = new THREE.BoxGeometry(2.2, 0.8, 1.8)
  geoCabina.translate(-0.2, 1.65, 0)
  const autos = new THREE.InstancedMesh(geoCoche, new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.3 }), coches.length)
  const cabinas = new THREE.InstancedMesh(geoCabina, new THREE.MeshStandardMaterial({ color: '#1d2230', roughness: 0.2, metalness: 0.5 }), coches.length)
  autos.castShadow = cabinas.castShadow = true
  escena.add(autos, cabinas)
  const COLORES_AUTO = ['#f2c230', '#e9e9e9', '#c0392b', '#1f1f24', '#2d6cdf', '#f2c230']
  coches.forEach((_, i) => autos.setColorAt(i, color.set(COLORES_AUTO[i % COLORES_AUTO.length])))

  /* ---- Tamaño y cámara ---- */
  function ajustar() {
    const w = innerWidth, h = innerHeight
    renderer.setSize(w, h, false)
    // que quepa el cruce con sus edificios de esquina (en celular vertical, más de cerca)
    let ancho: number, alto: number
    if (w < h) { ancho = 34; alto = ancho * h / w }
    else { alto = 40; ancho = Math.max(alto * w / h, 44); alto = ancho * h / w }
    const sube = w < h ? 1 : 0.5
    camara.left = -ancho / 2; camara.right = ancho / 2
    camara.top = alto / 2 + sube; camara.bottom = -alto / 2 + sube
    camara.updateProjectionMatrix()
  }
  ajustar()
  addEventListener('resize', ajustar)

  /* ---- Tocar edificios y el anuncio ---- */
  const rayo = new THREE.Raycaster()
  const puntero = new THREE.Vector2()
  let destello = 0
  function alTocar(e: PointerEvent) {
    const t = e.target as HTMLElement | null
    if (t?.closest?.('a, button, .leyenda, .selector-modo')) return
    puntero.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1)
    rayo.setFromCamera(puntero, camara)
    const hits = rayo.intersectObjects(tocables.map(t => t.malla), false)
    if (!hits.length) return
    const t2 = tocables.find(t => t.malla === hits[0].object)
    if (!t2) return
    if (t2.anuncio) { destello = 1; sonidos.zumbido() }
    else if (t2.proyecto !== undefined) op.alTocarProyecto(t2.proyecto)
  }
  addEventListener('click', alTocar)
  function alPasar(e: PointerEvent) {
    puntero.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1)
    rayo.setFromCamera(puntero, camara)
    const hits = rayo.intersectObjects(tocables.map(t => t.malla), false)
    document.documentElement.classList.toggle('cruce-mano', hits.length > 0)
  }
  addEventListener('pointermove', alPasar, { passive: true })

  /* ---- Cada cuadro ---- */
  const tmp = new THREE.Object3D()
  const mPierna = new THREE.Matrix4()
  const proy = new THREE.Vector3()
  let t0 = performance.now()
  let reloj = 8 // empieza a mitad de la primera fase
  let faseAntes = -1
  let pip = 0
  let raf = 0
  let vivo = true

  function actualizar(dt: number) {
    reloj += dt
    const { i: nf, f, resta } = faseEn(reloj)
    if (nf !== faseAntes) {
      faseAntes = nf
      if (f.peatones.length) sonidos.verde()
    }
    // pip-pip mientras hay verde para peatones
    if (f.peatones.length) {
      pip -= dt
      if (pip <= 0) { sonidos.pip(); pip = resta < 4 ? 0.18 : 0.42 }
    }
    // semáforos: verde, o rojo parpadeando en los últimos segundos
    for (const s of senales) {
      const ok = f.peatones.includes(s.cruce)
      const parpadea = ok && resta < 3 && Math.floor(reloj * 3) % 2 === 0
      s.v.material = ok && !parpadea ? verde : apagado
      s.r.material = ok ? apagado : rojo
    }

    // Peatones
    // solo empiezan a cruzar si les da tiempo de llegar antes de que se acabe el verde
    // y nadie arranca mientras quede dentro del cruce un coche que le estorbe (que termine de salir):
    // el cruce 'x' choca con los coches que van en x, el 'z' con los de z, y el diagonal con todos
    const dentro = { x: false, z: false }
    for (const c of coches) {
      const cx = c.eje === 'x' ? c.pos * c.dir : c.carril
      const cz = c.eje === 'x' ? c.carril : c.pos * c.dir
      if (Math.abs(cx) < PASO + 3 && Math.abs(cz) < PASO + 3) dentro[c.eje] = true
    }
    const estorba = (cr: Cruce) => cr === 'd' ? dentro.x || dentro.z : dentro[cr]
    const libre = (p: Peaton) => {
      if (!f.peatones.includes(p.cruce) || estorba(p.cruce)) return false
      const tarda = Math.hypot(p.fin[0] - p.x, p.fin[1] - p.z) / (p.vel * 1.2)
      return resta > tarda + 0.5
    }
    for (const p of gente) {
      let objetivo: [number, number] | null = null
      let prisa = 1
      if (p.estado === 'pasear') {
        if (p.pausa > 0) p.pausa -= dt
        else objetivo = p.meta
      } else if (p.estado === 'ir') {
        objetivo = p.meta
      } else if (p.estado === 'esperar') {
        if (libre(p)) { p.estado = 'cruzar'; p.pausa = azar(0, 0.6) }
      } else if (p.estado === 'cruzar') {
        if (p.pausa > 0) p.pausa -= dt
        else objetivo = p.fin
        prisa = f.peatones.includes(p.cruce) ? 1 : 1.5 // si se acaba el verde, se apuran
      }
      let ax = 0, az = 0
      if (objetivo) {
        const dx = objetivo[0] - p.x, dz = objetivo[1] - p.z
        const d = Math.hypot(dx, dz)
        // al cruzar, ya llegó en cuanto pisa la banqueta de enfrente (aunque haya gente esperando ahí)
        const [ex, ez] = p.esquina
        const pisaEnfrente = p.estado === 'cruzar' && (
          p.cruce === 'x' ? p.z * -ez > CALLE + 0.4 :
          p.cruce === 'z' ? p.x * -ex > CALLE + 0.4 :
          p.x * -ex > CALLE + 0.4 && p.z * -ez > CALLE + 0.4)
        if (d < 0.35 || pisaEnfrente) {
          // llegó
          if (p.estado === 'ir') { p.estado = 'esperar' }
          else if (p.estado === 'cruzar') {
            p.esquina = puntosCruce(p.esquina, p.cruce).llega
            if (Math.random() < 0.45) { p.estado = 'pasear'; p.meta = puntoBanqueta(p.esquina); p.pausa = azar(0.5, 4) }
            else elegirCruce(p)
          } else if (p.estado === 'pasear') {
            if (Math.random() < 0.5) { p.meta = puntoBanqueta(p.esquina); p.pausa = azar(1, 6) } else elegirCruce(p)
          }
        } else {
          const v = p.vel * prisa
          ax = (dx / d) * v; az = (dz / d) * v
        }
      }
      const k = 1 - Math.exp(-dt * 5)
      p.vx += (ax - p.vx) * k
      p.vz += (az - p.vz) * k
    }
    // no se atraviesan entre sí
    for (let a = 0; a < gente.length; a++) {
      const A = gente[a]
      for (let b = a + 1; b < gente.length; b++) {
        const B = gente[b]
        const dx = B.x - A.x, dz = B.z - A.z
        if (Math.abs(dx) > 0.8 || Math.abs(dz) > 0.8) continue
        const d = Math.hypot(dx, dz) || 0.01
        if (d < 0.8) {
          // entre gente que va para el mismo lado se empujan menos (caminan en bola)
          const mismo = A.vx * B.vx + A.vz * B.vz > 0.5 ? 0.5 : 1
          const s = (0.8 - d) / d * 0.5 * mismo
          A.x -= dx * s; A.z -= dz * s; B.x += dx * s; B.z += dz * s
        }
      }
    }
    for (const p of gente) {
      p.x += p.vx * dt; p.z += p.vz * dt
      // que no se metan a los edificios ni a la plaza
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        if (p.x * sx > LOTE - 0.4 && p.z * sz > LOTE - 0.4) {
          if (p.x * sx < p.z * sz) p.x = sx * (LOTE - 0.4); else p.z = sz * (LOTE - 0.4)
        }
      }
      // mientras esperan, se quedan fuera de la calle
      if (p.estado !== 'cruzar') {
        if (Math.abs(p.x) < CALLE + 0.3 && Math.abs(p.z) > CALLE + 0.3) p.x = Math.sign(p.x || p.esquina[0]) * (CALLE + 0.3)
        if (Math.abs(p.z) < CALLE + 0.3 && Math.abs(p.x) > CALLE + 0.3) p.z = Math.sign(p.z || p.esquina[1]) * (CALLE + 0.3)
      }
      const vel = Math.hypot(p.vx, p.vz)
      if (vel > 0.15) p.ang += Math.atan2(Math.sin(Math.atan2(p.vx, p.vz) - p.ang), Math.cos(Math.atan2(p.vx, p.vz) - p.ang)) * Math.min(1, dt * 8)
      p.fase += dt * vel * 5.5
    }

    // Coches
    for (const c of coches) {
      const verdeAuto = f.coches === c.eje && resta > 1.5
      // qué tan lejos está de la línea de alto (si todavía no la cruza)
      const antesDeAlto = -PARADA - c.pos * 1
      let meta = 11
      if (!verdeAuto && c.pos < -PARADA + 0.1 && c.pos > -PARADA - 25) meta = Math.max(0, Math.min(11, antesDeAlto * 1.2))
      // si hay alguien caminando enfrente (en su carril), frena y espera
      const cx = c.eje === 'x' ? c.pos * c.dir : c.carril
      const cz = c.eje === 'x' ? c.carril : c.pos * c.dir
      for (const p of gente) {
        const enCalle = Math.abs(p.x) < CALLE + 0.3 || Math.abs(p.z) < CALLE + 0.3
        if (!enCalle) continue
        const adelante = c.eje === 'x' ? (p.x - cx) * c.dir : (p.z - cz) * c.dir
        const lado = c.eje === 'x' ? Math.abs(p.z - cz) : Math.abs(p.x - cx)
        if (adelante > -1 && adelante < 9 && lado < 2.2) meta = Math.min(meta, Math.max(0, (adelante - 3.4) * 1.5))
      }
      // el de adelante en su carril
      for (const o of coches) {
        if (o === c || o.eje !== c.eje || o.dir !== c.dir) continue
        const gap = o.pos - c.pos
        if (gap > 0 && gap < 14) meta = Math.min(meta, Math.max(0, (gap - 6.5) * 1.4))
      }
      // acelera con calma y frena rápido
      c.vel += (meta - c.vel) * (1 - Math.exp(-dt * (meta < c.vel ? 7 : 2.2)))
      c.pos += c.vel * dt
      if (c.pos > c.largo) c.pos -= c.largo * 2
    }
  }

  function dibujarInstancias(t: number) {
    gente.forEach((p, i) => {
      const banqueta = Math.abs(p.x) > CALLE && Math.abs(p.z) > CALLE ? ACERA : Math.abs(p.x) > CALLE + 0.05 && Math.abs(p.z) < CALLE ? 0 : Math.abs(p.z) > CALLE + 0.05 && Math.abs(p.x) < CALLE ? 0 : 0
      const anda = Math.hypot(p.vx, p.vz) > 0.2 ? 1 : 0
      const sube = quieto ? 0 : Math.abs(Math.sin(p.fase)) * 0.09 * anda
      const meneo = quieto ? 0 : Math.sin(p.fase) * 0.08 * anda + (anda ? 0 : Math.sin(t * 0.8 + i) * 0.02)
      tmp.position.set(p.x, banqueta + sube, p.z)
      tmp.rotation.set(0, p.ang, meneo)
      tmp.scale.setScalar(0.92 + (i % 7) * 0.025)
      tmp.updateMatrix()
      cuerpos.setMatrixAt(i, tmp.matrix)
      cabezas.setMatrixAt(i, tmp.matrix)
      // piernas: cuelgan de la cadera y se balancean al caminar
      const paso = quieto ? 0 : Math.sin(p.fase) * 0.55 * anda
      for (const [malla, lado] of [[piernaI, -1], [piernaD, 1]] as const) {
        mPierna.makeRotationX(paso * lado)
        mPierna.setPosition(lado * 0.1, 0.52, 0)
        mPierna.premultiply(tmp.matrix)
        malla.setMatrixAt(i, mPierna)
      }
    })
    cuerpos.instanceMatrix.needsUpdate = cabezas.instanceMatrix.needsUpdate = true
    piernaI.instanceMatrix.needsUpdate = piernaD.instanceMatrix.needsUpdate = true
    coches.forEach((c, i) => {
      if (c.eje === 'x') { tmp.position.set(c.pos * c.dir, 0, c.carril); tmp.rotation.set(0, c.dir > 0 ? 0 : Math.PI, 0) }
      else { tmp.position.set(c.carril, 0, c.pos * c.dir); tmp.rotation.set(0, c.dir > 0 ? -Math.PI / 2 : Math.PI / 2, 0) }
      tmp.scale.setScalar(c.proyecto === undefined ? 1 : 0)
      tmp.updateMatrix()
      if (c.proyecto !== undefined) {
        const g = cochesProyecto[c.proyecto]
        g.position.copy(tmp.position)
        g.rotation.copy(tmp.rotation)
      }
      autos.setMatrixAt(i, tmp.matrix)
      cabinas.setMatrixAt(i, tmp.matrix)
    })
    autos.instanceMatrix.needsUpdate = cabinas.instanceMatrix.needsUpdate = true
  }

  function cuadro(ahora: number) {
    if (!vivo) return
    const dt = Math.min((ahora - t0) / 1000, 0.05)
    t0 = ahora
    if (!quieto) actualizar(dt)
    destello *= Math.exp(-dt * 2.5)
    matLogo.emissiveIntensity = 0.12 + destello * 2.4
    luzLogo.intensity = destello * 220
    dibujarInstancias(ahora / 1000)
    renderer.render(escena, camara)
    // dónde quedan en la pantalla los coches de los proyectos (para poner su ícono encima)
    op.alMoverEdificios(cochesProyecto.map((g, i) => {
      proy.set(g.position.x, i === 0 ? 4.6 : 3.2, g.position.z).project(camara)
      const x = (proy.x + 1) / 2 * innerWidth, y = (1 - proy.y) / 2 * innerHeight
      return { x, y, visible: x > -20 && x < innerWidth + 20 && y > 40 && y < innerHeight + 20 }
    }))
    if (!quieto) raf = requestAnimationFrame(cuadro)
  }
  // la letra del letrero puede tardar en cargar: se vuelve a pintar cuando esté
  document.fonts?.ready.then(() => { if (vivo) cuadro(performance.now()) })
  raf = requestAnimationFrame(cuadro)

  return function detener() {
    vivo = false
    cancelAnimationFrame(raf)
    removeEventListener('resize', ajustar)
    removeEventListener('click', alTocar)
    removeEventListener('pointermove', alPasar)
    document.documentElement.classList.remove('cruce-mano')
    renderer.dispose()
    escena.traverse(o => {
      const m = o as THREE.Mesh
      if (m.geometry) m.geometry.dispose()
    })
  }
}
