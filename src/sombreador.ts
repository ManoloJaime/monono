// Pasada final con dos fondos, según el modo:
//  · Etéreo: cielo crepuscular con bruma, halo detrás del logo y motas de luz.
//  · Noodle: un plato de sopa visto desde arriba, con caldo, gotas de aceite, cebollín,
//    ondas alrededor de los proyectos que navegan y vapor.
//  · Neón: pared de ladrillo mojada de noche, lluvia, gotas en el vidrio y el resplandor
//    rosa del letrero.
//  · Rainy: ventana empañada; el logo está dibujado con el dedo sobre el vaho y por ahí
//    se ve la ciudad nítida. El visitante también puede dibujar.
// Encima se mezcla la escena 3D (el logo). Coordenadas en px CSS, origen arriba a la izquierda.

export const MAX_BARCOS = 4
export const MAX_GOTEO = 12

export const vertice = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`

export const fragmento = /* glsl */ `
precision highp float;
uniform sampler2D uEscena;
uniform vec2 uVista;     // ventana en px CSS
uniform float uTiempo;
uniform vec2 uCentro;    // centro del logo en px CSS
uniform float uHalo;     // radio del halo (etéreo)
uniform float uCuenco;   // radio del plato (noodle)
uniform vec4 uPesos;     // cuánto se ve cada modo: etéreo, noodle, neón, rainy (suman 1)
uniform sampler2D uDedos;  // el logo dibujado con el dedo: rojo = trazo, verde/rojo = orden en que se traza
uniform float uTrazado;    // hasta qué parte del logo está trazado (0 a 1)
uniform vec4 uAliento;     // aliento: x, y, radio (px CSS) y fuerza (0 a 1)
uniform sampler2D uFoto;   // la calle detrás de la ventana
uniform float uFotoAspecto;
uniform sampler2D uGotas;  // gotas pegadas al vidrio
uniform vec4 uGoteo[${MAX_GOTEO}]; // gotas que escurren: x, y, cuándo empezó (s), largo (px)
uniform int uNGoteo;
uniform float uAhora;      // segundos
uniform float uGrosor;     // grosor del trazo del logo en px CSS
uniform vec3 uOrbes[${MAX_BARCOS}]; // círculos limpios detrás de los proyectos: x, y, radio
uniform int uNOrbes;
uniform vec4 uDedosRect;   // dónde va ese dibujo: x, y, ancho, alto en px CSS
uniform sampler2D uTrazo;  // lo que el visitante limpia: hora del trazo (rojo y verde) y si hay trazo (azul)
uniform float uReloj;      // reloj actual en 1/16 de segundo, de 0 a 65535
uniform float uDuracionVaho; // segundos que tarda un trazo en empañarse de nuevo
uniform vec2 uBarcos[${MAX_BARCOS}];
uniform int uNBarcos;
varying vec2 vUv;

const float PI = 3.14159265;
const vec3 NOCHE   = vec3(0.110, 0.039, 0.133);
const vec3 CIRUELA = vec3(0.243, 0.071, 0.263);
const vec3 MORADO  = vec3(0.467, 0.149, 0.435);
const vec3 LILA    = vec3(0.835, 0.690, 0.890);
const vec3 PERLA   = vec3(0.980, 0.945, 1.000);

float azar(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float ruido(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(azar(i), azar(i + vec2(1, 0)), u.x), mix(azar(i + vec2(0, 1)), azar(i + vec2(1, 1)), u.x), u.y);
}
float bruma(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * ruido(p); p *= 2.03; a *= 0.5; }
  return v;
}
mat2 girar(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

/* ================= Etéreo ================= */
vec3 cielo(vec2 p) {
  float m = min(uVista.x, uVista.y);
  float t = uTiempo;
  vec3 c = mix(NOCHE, CIRUELA, smoothstep(0.0, 1.0, p.y / uVista.y));
  vec2 q = p / m * 1.6;
  float b = bruma(q + vec2(t * 0.025, -t * 0.015));
  float b2 = bruma(q * 0.6 - vec2(t * 0.012, t * 0.02) + 7.0);
  c = mix(c, MORADO, smoothstep(0.35, 0.85, b) * 0.55);
  c = mix(c, LILA, smoothstep(0.55, 0.95, b2) * 0.22);
  float d = length(p - uCentro) / uHalo;
  float respira = 0.9 + 0.1 * sin(t * 0.6);
  c += LILA * exp(-d * d * 1.4) * 0.55 * respira;
  c += PERLA * exp(-d * d * 6.0) * 0.18 * respira;
  return c;
}

float motas(vec2 p) {
  float m = min(uVista.x, uVista.y);
  float acc = 0.0;
  for (int capa = 0; capa < 3; capa++) {
    float fc = float(capa);
    float celda = m * (0.11 + 0.05 * fc);
    vec2 q = p + vec2(sin(uTiempo * 0.1 + fc) * 20.0, uTiempo * (10.0 + 6.0 * fc));
    vec2 id = floor(q / celda);
    vec2 f = fract(q / celda) - 0.5;
    float h = azar(id + fc * 13.0);
    if (h > 0.55) continue;
    vec2 o = vec2(azar(id + 3.1), azar(id + 5.7)) - 0.5;
    float r = (0.018 + 0.03 * azar(id + 9.2)) * (1.0 + fc * 0.4);
    float brillo = 0.5 + 0.5 * sin(uTiempo * (0.8 + h * 2.0) + h * 40.0);
    acc += smoothstep(r, 0.0, length(f - o * 0.6)) * (0.25 + 0.75 * brillo) * (0.55 - fc * 0.12);
  }
  return acc;
}

vec3 etereo(vec2 p) {
  return cielo(p) + PERLA * motas(p) * 0.7;
}

/* ================= Noodle ================= */
const vec3 MESA      = vec3(0.150, 0.055, 0.125);
const vec3 CERAMICA  = vec3(0.965, 0.935, 0.905);
const vec3 CALDO     = vec3(0.900, 0.580, 0.230);
const vec3 CALDO_OSC = vec3(0.560, 0.270, 0.080);
const vec3 ACEITE    = vec3(1.000, 0.820, 0.420);
const vec3 CEBOLLIN  = vec3(0.470, 0.720, 0.250);

// Ondas que salen de cada proyecto y del logo
float ondas(vec2 p) {
  float t = uTiempo;
  float w = 0.0;
  for (int i = 0; i < ${MAX_BARCOS}; i++) {
    if (i >= uNBarcos) break;
    float d = length(p - uBarcos[i]);
    w += sin(d * 0.11 - t * 2.6 + float(i)) * exp(-d * 0.012) * smoothstep(28.0, 60.0, d);
  }
  float dl = length(p - uCentro);
  w += 0.6 * sin(dl * 0.07 - t * 1.6) * exp(-dl * 0.006) * smoothstep(uCuenco * 0.2, uCuenco * 0.35, dl);
  return w;
}

vec3 caldo(vec2 p, float d) {
  float R = uCuenco;
  float t = uTiempo;
  float w = ondas(p);
  // remolino lento: el caldo gira más cerca del centro
  vec2 q = girar(t * 0.05 * (1.15 - d / R)) * (p - uCentro);
  q += w * 2.5;
  vec3 c = mix(CALDO, CALDO_OSC, smoothstep(R * 0.25, R * 0.98, d));
  c *= 0.9 + 0.2 * bruma(q * 0.012 + 3.0);
  // gotas de aceite (anillos dorados) y cebollín
  for (int capa = 0; capa < 2; capa++) {
    float fc = float(capa);
    float celda = R * (0.11 + 0.06 * fc);
    vec2 g = q / celda + fc * 7.3;
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5;
    float h = azar(id + fc * 3.1);
    vec2 o = (vec2(azar(id + 1.7), azar(id + 4.2)) - 0.5) * 0.5;
    float r = (0.12 + 0.22 * azar(id + 8.8)) * (1.0 - fc * 0.3);
    float dd = length(f - o);
    if (h < (fc < 0.5 ? 0.16 : 0.1)) {
      float dentro = smoothstep(r, r - 0.04, dd);
      float borde = smoothstep(0.05, 0.0, abs(dd - r + 0.02));
      c = mix(c, mix(c, ACEITE, 0.25), dentro);
      c += ACEITE * borde * 0.22;
    } else if (h > 0.96 && fc < 0.5) {
      float anillo = smoothstep(0.045, 0.0, abs(dd - 0.17));
      float centro = smoothstep(0.13, 0.08, dd);
      c = mix(c, CEBOLLIN * 0.75, centro * 0.6);
      c = mix(c, CEBOLLIN, anillo);
    }
  }
  // ondas: luz y sombra en la superficie
  c *= 1.0 + w * 0.09;
  // reflejo de la lámpara
  vec2 lr = (p - (uCentro + vec2(-0.38, -0.42) * R)) / (R * vec2(0.34, 0.2));
  c += vec3(1.0, 0.95, 0.85) * exp(-dot(lr, lr) * 2.0) * (0.22 + 0.06 * w);
  // sombra del borde del plato sobre el caldo
  c *= mix(1.0, 0.55, smoothstep(R * 0.8, R * 0.97, d) * (0.5 + 0.5 * dot(normalize(p - uCentro), vec2(-0.6, -0.8))));
  return c;
}

vec3 sopa(vec2 p) {
  float R = uCuenco;
  float d = length(p - uCentro);
  vec2 n = (p - uCentro) / max(d, 1.0);
  vec2 luz = normalize(vec2(-0.6, -0.8));

  // mesa de madera ciruela
  float veta = bruma(vec2(p.x * 0.003, p.y * 0.05)) * 0.6 + bruma(vec2(p.x * 0.01, p.y * 0.12)) * 0.4;
  vec3 c = MESA * (0.8 + 0.45 * veta);
  // sombra del plato sobre la mesa
  float ds = length(p - uCentro - vec2(R * 0.05, R * 0.08));
  c *= 1.0 - 0.55 * smoothstep(R * 1.35, R * 1.05, ds);

  float borde = R * 1.12;
  if (d < borde) {
    // borde de cerámica: un toro visto desde arriba
    float t = clamp((d - R) / (borde - R), 0.0, 1.0);
    float alto = sin(t * PI);
    float pend = cos(t * PI); // + hacia adentro, - hacia afuera
    vec3 cer = CERAMICA * (0.82 + 0.18 * alto) + vec3(0.12) * pend * dot(n, luz);
    // franja morada con puntos, como un tazón de ramen
    float franja = smoothstep(0.52, 0.56, t) * smoothstep(0.86, 0.82, t);
    float ang = atan(n.y, n.x);
    float punto = smoothstep(0.32, 0.22, length(vec2(fract(ang / (2.0 * PI) * 40.0) - 0.5, (t - 0.69) / 0.09)));
    cer = mix(cer, MORADO * (0.85 + 0.25 * alto), franja);
    cer = mix(cer, LILA, punto * franja);
    // brillo del esmalte
    cer += vec3(1.0) * pow(max(dot(n, luz) * alto, 0.0), 6.0) * 0.5;
    c = mix(cer, c, smoothstep(borde - 1.5, borde + 0.5, d));
  }
  if (d < R) {
    // pared interior y caldo
    vec3 pared = CERAMICA * (0.7 + 0.25 * smoothstep(R * 0.93, R, d)) * (0.85 + 0.15 * dot(-n, luz));
    vec3 cal = caldo(p, d);
    c = mix(cal, pared, smoothstep(R * 0.955, R * 0.975, d));
  }
  // vapor que sube
  float m = min(uVista.x, uVista.y);
  vec2 vq = p / m;
  float vapor = bruma(vec2(vq.x * 2.2 + sin(vq.y * 3.0 + uTiempo * 0.3) * 0.25, vq.y * 1.4 + uTiempo * 0.18));
  float zona = smoothstep(R * 1.4, R * 0.2, length((p - uCentro) * vec2(1.0, 0.7)));
  c += vec3(1.0, 0.97, 0.95) * smoothstep(0.52, 0.85, vapor) * 0.22 * zona;
  return c;
}

/* ================= Neón ================= */
const vec3 NEON     = vec3(1.000, 0.250, 0.800);
const vec3 LADRILLO = vec3(0.105, 0.120, 0.165);

vec3 pared(vec2 p) {
  float t = uTiempo;
  // ladrillos
  vec2 tam = vec2(70.0, 28.0);
  vec2 q = p / tam;
  q.x += mod(floor(q.y), 2.0) * 0.5;
  vec2 id = floor(q);
  vec2 f = fract(q);
  float junta = smoothstep(0.0, 0.06, f.x) * smoothstep(1.0, 0.94, f.x) * smoothstep(0.0, 0.12, f.y) * smoothstep(1.0, 0.88, f.y);
  vec3 c = LADRILLO * (0.75 + 0.5 * azar(id)) * (0.85 + 0.3 * ruido(p * 0.08));
  c = mix(LADRILLO * 0.45, c, junta);
  // mojado: franjas verticales que brillan
  float moja = bruma(vec2(p.x * 0.02, p.y * 0.004 - t * 0.05));
  float brilloMojado = smoothstep(0.55, 0.8, moja);
  // luz rosa del letrero y luz fría de una lámpara arriba a la derecha
  float d = length((p - uCentro) / vec2(uHalo * 1.25, uHalo * 1.05));
  vec3 luz = NEON * exp(-d * d * 1.3) * 0.75;
  vec2 lp = (p - vec2(uVista.x * 0.92, -40.0)) / (uVista.y * 0.75);
  luz += vec3(0.35, 0.55, 0.85) * exp(-dot(lp, lp) * 2.5) * 0.45;
  c += luz * (0.35 + 0.65 * junta) * (1.0 + brilloMojado * 1.4);
  // niebla fría hacia abajo
  c = mix(c, vec3(0.06, 0.09, 0.14), smoothstep(0.4, 1.0, p.y / uVista.y) * 0.5);
  return c;
}

// Lluvia: rayas finas e inclinadas en tres capas
float lluvia(vec2 p) {
  float acc = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    vec2 q = p;
    q.x += q.y * 0.18;
    float ancho = 9.0 + fi * 7.0;
    float largo = 60.0 + fi * 50.0;
    float vel = 900.0 + fi * 500.0;
    vec2 id = vec2(floor(q.x / ancho), 0.0);
    float h = azar(id + fi * 17.0);
    float y = q.y + uTiempo * vel * (0.8 + 0.4 * h) + h * 1000.0;
    float tramo = fract(y / (largo * 6.0));
    float raya = smoothstep(0.16, 0.0, tramo) * smoothstep(0.0, 0.01, tramo);
    float x = abs(fract(q.x / ancho) - 0.5 - (h - 0.5) * 0.6) * ancho;
    acc += raya * smoothstep(0.9, 0.0, x) * (0.18 + fi * 0.08) * step(0.35, h);
  }
  return acc;
}

// Gotas en el vidrio: devuelven cuánto desviar la vista y un brillo
vec3 gotas(vec2 p) {
  vec2 desvio = vec2(0.0);
  float brillo = 0.0;
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float celda = 90.0 + fi * 60.0;
    vec2 q = p / celda + fi * 3.7;
    vec2 id = floor(q);
    float h = azar(id + 7.0 * fi);
    if (h > 0.32) continue;
    // la gota resbala despacio
    float baja = fract(uTiempo * (0.03 + 0.05 * azar(id + 2.0)) + h);
    vec2 c = vec2(0.3 + 0.4 * azar(id + 5.0), mix(0.15, 0.85, smoothstep(0.0, 1.0, baja)));
    vec2 f = fract(q) - c;
    f.y *= 1.0 + 0.6 * step(0.0, f.y);
    float r = 0.07 + 0.09 * azar(id + 9.0);
    float d = length(f);
    float dentro = smoothstep(r, r * 0.8, d);
    desvio += -f * celda * 1.6 * dentro;
    brillo += smoothstep(r * 0.5, 0.0, length(f + vec2(r * 0.35, r * 0.4))) * dentro * 0.6;
    brillo += smoothstep(0.012, 0.0, abs(d - r * 0.9)) * 0.12;
  }
  return vec3(desvio, brillo);
}

vec3 neon(vec2 p, out vec2 desvio) {
  vec3 g = gotas(p);
  desvio = g.xy;
  vec3 c = pared(p + g.xy);
  c += vec3(0.75, 0.85, 1.0) * lluvia(p);
  c += vec3(0.9, 0.95, 1.0) * g.z;
  return c;
}

// Resplandor del neón: suma de la escena alrededor de cada punto
vec3 resplandor(vec2 uv) {
  // la escena tiene mipmaps: leerla con sesgo da versiones cada vez más borrosas
  vec3 acc = vec3(0.0);
  vec4 e;
  e = texture2D(uEscena, uv, 1.5); acc += max(e.rgb - 0.10 * e.a, 0.0) * 0.5;
  e = texture2D(uEscena, uv, 3.0); acc += max(e.rgb - 0.08 * e.a, 0.0) * 0.9;
  e = texture2D(uEscena, uv, 4.5); acc += max(e.rgb - 0.06 * e.a, 0.0) * 1.3;
  e = texture2D(uEscena, uv, 6.0); acc += max(e.rgb - 0.05 * e.a, 0.0) * 0.7;
  return acc * 1.0;
}

/* ================= Rainy: ventana empañada con el logo dibujado con el dedo ================= */
const vec3 VAHO = vec3(0.640, 0.680, 0.730);

// La foto de la calle cubre toda la ventana (como background-size: cover)
vec2 uvFoto(vec2 p) {
  vec2 uv = p / uVista;
  float aspVista = uVista.x / uVista.y;
  if (aspVista > uFotoAspecto) uv.y = 0.5 + (uv.y - 0.5) * uFotoAspecto / aspVista;
  else uv.x = 0.5 + (uv.x - 0.5) * aspVista / uFotoAspecto;
  return vec2(uv.x, 1.0 - uv.y);
}

// Gotas grandes que resbalan solas por el vidrio, como en Rainy Mood.
// x, y: desvío de la vista dentro de la gota; z: cuánto limpian el vaho; w: brillo
vec4 resbalan(vec2 p) {
  float t = uTiempo;
  vec2 desvio = vec2(0.0);
  float limpio = 0.0, brillo = 0.0;
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float ancho = 90.0 + fi * 80.0;
    float col = floor(p.x / ancho + fi * 0.37);
    float h = azar(vec2(col, fi * 7.0));
    if (h > 0.34) continue;
    float x0 = (col + 0.25 + 0.5 * azar(vec2(col, 3.0 + fi))) * ancho - fi * 0.37 * ancho;
    float r = 5.0 + 6.0 * azar(vec2(col, 5.0 + fi));
    float vel = 18.0 + 45.0 * azar(vec2(col, 8.0 + fi));
    // baja a tirones: se detiene y luego corre
    float avance = t * vel + 25.0 * sin(t * (0.8 + h) + h * 20.0);
    float periodo = uVista.y + 400.0;
    float y0 = mod(avance + h * periodo, periodo) - 200.0;
    vec2 f = vec2(p.x - x0 - sin(p.y * 0.03 + col) * 3.0, p.y - y0);
    vec2 fg = f / vec2(r, r * 1.25);
    float d = length(fg);
    float dentro = smoothstep(1.0, 0.75, d);
    desvio += -f * 1.4 * dentro;
    limpio = max(limpio, dentro);
    brillo += smoothstep(0.45, 0.0, length(fg + vec2(0.3, 0.35))) * dentro * 0.6;
    brillo += smoothstep(0.08, 0.0, abs(d - 0.9)) * 0.12;
    // el camino que deja arriba, que se vuelve a empañar
    float camino = smoothstep(r * 0.4, r * 0.15, abs(f.x)) * step(f.y, 0.0) * smoothstep(-420.0, -40.0, f.y);
    limpio = max(limpio, camino * 0.5);
  }
  return vec4(desvio, limpio, brillo);
}

// Cuánto se ha limpiado el vaho en este punto
float limpiado(vec2 p) {
  float m = 0.0;

  // el logo escrito con el dedo: se dibuja hasta donde vaya uTrazado
  vec2 uvL = (p - uDedosRect.xy) / uDedosRect.zw;
  if (uvL.x > 0.0 && uvL.x < 1.0 && uvL.y > 0.0 && uvL.y < 1.0) {
    vec4 d = texture2D(uDedos, vec2(uvL.x, 1.0 - uvL.y));
    float orden = d.g / max(d.r, 0.01);
    m = d.r * (1.0 - smoothstep(uTrazado - 0.004, uTrazado + 0.004, orden));
  }

  // los trazos del visitante: su edad decide cuánto vaho ha vuelto
  vec4 tr = texture2D(uTrazo, vec2(p.x / uVista.x, 1.0 - p.y / uVista.y));
  if (tr.b > 0.5) {
    float cuando = floor(tr.r * 255.0 + 0.5) * 256.0 + floor(tr.g * 255.0 + 0.5);
    float edad = mod(uReloj - cuando + 65536.0, 65536.0) / 16.0;
    float manchas = ruido(p * 0.013) * 0.65 + ruido(p * 0.05) * 0.35;
    float vuelve = smoothstep(0.0, 1.0, (edad / uDuracionVaho - 0.3) / 0.7 * 1.2 + (manchas - 0.5) * 0.7);
    m = max(m, 1.0 - vuelve);
  }

  // gotas que escurren desde los trazos
  for (int i = 0; i < ${MAX_GOTEO}; i++) {
    if (i >= uNGoteo) break;
    vec4 g = uGoteo[i];
    float dur = g.w / 38.0;
    float s = clamp((uAhora - g.z) / dur, 0.0, 1.0);
    s = s + 0.05 * sin(s * 22.0) * (1.0 - s); // a tirones
    float cabeza = g.y + g.w * s;
    float dy = p.y - g.y;
    if (dy < -6.0 || p.y > cabeza + 8.0) continue;
    float x = g.x + sin(p.y * 0.05 + g.z) * 2.0;
    float ancho = uGrosor * 0.32 * (1.0 - 0.4 * clamp(dy / g.w, 0.0, 1.0));
    // la edad de este tramo: cuándo pasó la gota por aquí
    float paso = g.z + dur * clamp(dy / g.w, 0.0, 1.0);
    float frescura = 1.0 - smoothstep(uDuracionVaho * 0.3, uDuracionVaho, uAhora - paso);
    float rastro = smoothstep(ancho, ancho * 0.4, abs(p.x - x)) * frescura;
    float gota = smoothstep(ancho * 1.9, ancho * 1.2, length(vec2(p.x - x, (p.y - cabeza) * 0.85)));
    m = max(m, max(rastro, gota * frescura));
  }

  // un círculo limpio detrás de cada proyecto
  for (int i = 0; i < ${MAX_BARCOS}; i++) {
    if (i >= uNOrbes) break;
    float d = length(p - uOrbes[i].xy);
    m = max(m, smoothstep(uOrbes[i].z, uOrbes[i].z * 0.75, d));
  }

  // borde irregular, como de dedo sobre vidrio
  m += (ruido(p * 0.2) - 0.5) * 0.2;
  return smoothstep(0.3, 0.7, m);
}

vec3 rainy(vec2 p, out vec2 desvio) {
  vec4 rs = resbalan(p);
  float l = max(limpiado(p), rs.z);

  // el aliento: una nube blanca que crece desde donde tocaste
  float dA = length(p - uAliento.xy);
  float aliento = smoothstep(uAliento.z, uAliento.z * 0.45, dA + (ruido(p * 0.02) - 0.5) * uAliento.z * 0.5) * uAliento.w;
  l *= 1.0 - aliento;

  // detrás del vidrio: la calle; con vaho se ve borrosa, limpia se ve nítida
  vec2 agua = (vec2(ruido(p * 0.04), ruido(p * 0.04 + 9.0)) - 0.5) * 6.0;
  vec3 nitida = texture2D(uFoto, uvFoto(p + agua + rs.xy)).rgb * (1.0 + rs.z * 0.15);
  vec3 borrosa = (texture2D(uFoto, uvFoto(p + vec2( 7.0,  5.0)), 3.8).rgb
               + texture2D(uFoto, uvFoto(p + vec2(-7.0, -5.0)), 3.8).rgb
               + texture2D(uFoto, uvFoto(p + vec2(-5.0,  7.0)), 3.8).rgb
               + texture2D(uFoto, uvFoto(p + vec2( 5.0, -7.0)), 3.8).rgb) * 0.25;
  vec3 empanado = mix(borrosa * 1.08, VAHO * (0.55 + 0.2 * ruido(p * 0.003)), 0.42);
  vec3 c = mix(empanado, nitida, l);
  c += vec3(0.9, 0.95, 1.0) * smoothstep(0.15, 0.45, l) * smoothstep(0.8, 0.45, l) * 0.08;
  c += vec3(0.95) * rs.w;

  // gotas pegadas al vidrio (la textura de gotas): dentro se ve la calle más nítida y desviada
  vec2 uvG = p / 620.0;
  vec4 gt = texture2D(uGotas, uvG);
  if (gt.a > 0.02) {
    float aR = texture2D(uGotas, uvG + vec2(2.0 / 1024.0, 0.0)).a;
    float aU = texture2D(uGotas, uvG + vec2(0.0, 2.0 / 1024.0)).a;
    vec2 n = vec2(aR - gt.a, aU - gt.a);
    vec3 dentro = texture2D(uFoto, uvFoto(p - n * 160.0), 1.5).rgb;
    dentro = mix(dentro, gt.rgb, 0.35);           // los bordes oscuros y brillos de la gota
    c = mix(c, dentro, gt.a * mix(0.55, 0.85, l));
  }

  // el vaho del aliento, más blanco
  c = mix(c, VAHO * 1.12, aliento * 0.8);
  desvio = vec2(0.0);
  return c;
}

void main() {
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uVista;
  vec3 c = vec3(0.0);
  vec2 desvio = vec2(0.0);
  if (uPesos.x > 0.001) c += etereo(p) * uPesos.x;
  if (uPesos.y > 0.001) c += sopa(p) * uPesos.y;
  if (uPesos.z > 0.001) { vec2 d; c += neon(p, d) * uPesos.z; desvio += d * uPesos.z; }
  if (uPesos.w > 0.001) { vec2 d; c += rainy(p, d) * uPesos.w; }

  // sombra del logo sobre el caldo (solo en noodle): la escena desplazada hacia abajo a la derecha
  if (uPesos.y > 0.001) {
    float sombra = 0.0;
    vec2 off = vec2(-9.0, 15.0) / uVista;
    vec2 px = 1.0 / uVista;
    sombra += texture2D(uEscena, vUv + off).a;
    sombra += texture2D(uEscena, vUv + off + vec2( 4.0,  0.0) * px).a;
    sombra += texture2D(uEscena, vUv + off + vec2(-4.0,  0.0) * px).a;
    sombra += texture2D(uEscena, vUv + off + vec2( 0.0,  4.0) * px).a;
    sombra += texture2D(uEscena, vUv + off + vec2( 0.0, -4.0) * px).a;
    sombra /= 5.0;
    c *= 1.0 - sombra * 0.45 * uPesos.y;
  }

  // en neón, las gotas del vidrio también desvían el letrero
  vec2 uvE = vUv + vec2(desvio.x, -desvio.y) / uVista;
  vec4 e = texture2D(uEscena, uvE);
  vec3 esc = e.a > 0.001 ? pow(max(e.rgb / e.a, 0.0), vec3(1.0 / 2.2)) : vec3(0.0);
  c = mix(c, esc, e.a);
  if (uPesos.z > 0.001) c += pow(resplandor(uvE), vec3(1.0 / 2.2)) * 1.4 * uPesos.z;

  vec2 v = vUv - 0.5;
  c *= 1.0 - dot(v, v) * 0.55;
  gl_FragColor = vec4(c, 1.0);
}
`
