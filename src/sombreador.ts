// Pasada final con dos fondos, según el modo:
//  · Etéreo: cielo crepuscular con bruma, halo detrás del logo y motas de luz.
//  · Noodle: un plato de sopa visto desde arriba, con caldo, gotas de aceite, cebollín,
//    ondas alrededor de los proyectos que navegan y vapor.
//  · Neón: el letrero y la calle vistos a través de una ventana empañada y llena de gotas,
//    todo fuera de foco salvo lo que se ve dentro de cada gota.
// Encima se mezcla la escena 3D (el logo). Coordenadas en px CSS, origen arriba a la izquierda.

export const MAX_BARCOS = 4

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
uniform vec3 uPesos;     // cuánto se ve cada modo: etéreo, noodle, neón (suman 1)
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

/* ================= Neón: el letrero visto a través de una ventana mojada ================= */
const vec3 NEON     = vec3(1.000, 0.250, 0.800);
const vec3 LADRILLO = vec3(0.105, 0.120, 0.165);
const vec3 NIEBLA   = vec3(0.420, 0.460, 0.540);

// Luces de la calle fuera de foco: discos suaves de colores
vec3 bokeh(vec2 p) {
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float celda = 170.0 + fi * 120.0;
    vec2 q = p / celda + fi * 5.3 + vec2(uTiempo * 0.004, 0.0);
    vec2 id = floor(q);
    float h = azar(id + 11.0 * fi);
    if (h > 0.5) continue;
    vec2 f = fract(q) - 0.5 - (vec2(azar(id + 1.3), azar(id + 2.9)) - 0.5) * 0.5;
    float r = 0.16 + 0.18 * azar(id + 4.4);
    float d = length(f);
    float disco = smoothstep(r, r * 0.82, d) * (0.75 + 0.25 * smoothstep(r * 0.5, r * 0.95, d));
    vec3 col = h < 0.18 ? vec3(1.0, 0.62, 0.30) : h < 0.34 ? vec3(0.40, 0.80, 1.0) : vec3(0.95, 0.40, 0.85);
    acc += col * disco * (0.10 + 0.10 * azar(id + 6.1));
  }
  return acc;
}

// Luz del letrero y de una lámpara fría sobre la pared
vec3 luces(vec2 p) {
  float d = length((p - uCentro) / vec2(uHalo * 1.3, uHalo * 1.1));
  vec3 l = NEON * exp(-d * d * 1.2) * 0.8;
  vec2 lp = (p - vec2(uVista.x * 0.92, -40.0)) / (uVista.y * 0.75);
  l += vec3(0.35, 0.55, 0.85) * exp(-dot(lp, lp) * 2.5) * 0.45;
  return l;
}

// Pared fuera de foco: solo luz y color
vec3 paredBorrosa(vec2 p) {
  vec3 c = LADRILLO * (0.8 + 0.25 * bruma(p * 0.003 + 2.0));
  c += luces(p) * 0.55;
  c += bokeh(p);
  return mix(c, vec3(0.06, 0.08, 0.12), smoothstep(0.45, 1.0, p.y / uVista.y) * 0.45);
}

// Pared nítida: la que se ve dentro de las gotas
vec3 paredNitida(vec2 p) {
  vec2 tam = vec2(70.0, 28.0);
  vec2 q = p / tam;
  q.x += mod(floor(q.y), 2.0) * 0.5;
  vec2 id = floor(q);
  vec2 f = fract(q);
  float junta = smoothstep(0.0, 0.06, f.x) * smoothstep(1.0, 0.94, f.x) * smoothstep(0.0, 0.12, f.y) * smoothstep(1.0, 0.88, f.y);
  vec3 c = LADRILLO * (0.75 + 0.5 * azar(id)) * (0.85 + 0.3 * ruido(p * 0.08));
  c = mix(LADRILLO * 0.45, c, junta);
  c += luces(p) * (0.35 + 0.65 * junta);
  c += bokeh(p) * 0.6;
  return mix(c, vec3(0.06, 0.08, 0.12), smoothstep(0.45, 1.0, p.y / uVista.y) * 0.45);
}

// Gotas en el vidrio.
// x, y: cuánto se desvía la vista dentro de la gota; z: cuánto se limpia el vidrio; w: brillo
vec4 vidrioMojado(vec2 p) {
  float t = uTiempo;
  vec2 desvio = vec2(0.0);
  float limpio = 0.0;
  float brillo = 0.0;

  // gotitas quietas, muchas y pequeñas
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float celda = 16.0 + fi * 16.0;
    vec2 q = p / celda + fi * 9.1;
    vec2 id = floor(q);
    float h = azar(id + fi * 3.3);
    if (h > 0.32 - fi * 0.1) continue;
    vec2 f = fract(q) - 0.5 - (vec2(azar(id + 1.1), azar(id + 2.2)) - 0.5) * 0.6;
    float r = 0.06 + 0.22 * pow(azar(id + 3.7), 2.0);
    float d = length(f);
    float dentro = smoothstep(r, r * 0.7, d);
    desvio += -f * celda * 2.2 * dentro;
    limpio = max(limpio, dentro);
    brillo += smoothstep(r * 0.45, 0.0, length(f + vec2(r * 0.3, r * 0.35))) * dentro * 0.5;
  }

  // gotas grandes que resbalan dejando un camino limpio
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float ancho = 70.0 + fi * 55.0;
    float col = floor(p.x / ancho + fi * 0.37);
    float h = azar(vec2(col, fi * 7.0));
    if (h > 0.6) continue;
    float x0 = (col + 0.25 + 0.5 * azar(vec2(col, 3.0 + fi))) * ancho - fi * 0.37 * ancho;
    float r = 6.0 + 7.0 * azar(vec2(col, 5.0 + fi));
    float vel = 22.0 + 50.0 * azar(vec2(col, 8.0 + fi));
    // baja a tirones: se detiene y luego corre
    float avance = t * vel + 25.0 * sin(t * (0.8 + h) + h * 20.0);
    float periodo = uVista.y + 300.0;
    float y0 = mod(avance + h * periodo, periodo) - 150.0;
    vec2 f = vec2(p.x - x0 - sin(p.y * 0.03 + col) * 3.0, p.y - y0);
    // la gota
    vec2 fg = f / vec2(r, r * 1.25);
    float d = length(fg);
    float dentro = smoothstep(1.0, 0.8, d);
    desvio += -f * 1.3 * dentro;
    limpio = max(limpio, dentro);
    brillo += smoothstep(0.45, 0.0, length(fg + vec2(0.3, 0.35))) * dentro * 0.7;
    brillo += smoothstep(0.06, 0.0, abs(d - 0.92)) * 0.15;
    // el camino que deja arriba
    float camino = smoothstep(r * 0.45, r * 0.2, abs(f.x)) * step(f.y, 0.0) * smoothstep(-520.0, -60.0, f.y);
    limpio = max(limpio, camino * 0.85);
    // restos: gotitas dentro del camino
    vec2 qc = vec2(f.x, f.y) / 7.0;
    vec2 idc = floor(qc);
    float rc = azar(idc + col);
    if (camino > 0.1 && rc < 0.25) {
      float dc = length(fract(qc) - 0.5);
      float g = smoothstep(0.28, 0.18, dc) * camino;
      desvio += -(fract(qc) - 0.5) * 9.0 * g;
      brillo += g * 0.18;
    }
  }
  return vec4(desvio, clamp(limpio, 0.0, 1.0), brillo);
}

vec3 neon(vec2 p, out vec2 desvio, out float limpio) {
  vec4 v = vidrioMojado(p);
  desvio = v.xy;
  limpio = v.z;
  vec3 borroso = paredBorrosa(p);
  vec3 nitido = paredNitida(p + v.xy);
  vec3 c = mix(borroso, nitido, limpio * 0.9);
  // vaho: el vidrio empañado aclara y apaga los colores, menos donde se limpió
  float vaho = 0.16 + 0.12 * bruma(p * 0.004 + vec2(0.0, uTiempo * 0.01));
  c = mix(c, NIEBLA * (0.55 + luces(p).r * 0.3), vaho * (1.0 - limpio));
  c += vec3(0.85, 0.9, 1.0) * v.w;
  return c;
}

// Resplandor del neón: la escena tiene mipmaps; leerla con sesgo da versiones cada vez más borrosas
vec3 resplandor(vec2 uv) {
  vec3 acc = vec3(0.0);
  vec4 e;
  e = texture2D(uEscena, uv, 1.5); acc += max(e.rgb - 0.10 * e.a, 0.0) * 0.5;
  e = texture2D(uEscena, uv, 3.0); acc += max(e.rgb - 0.08 * e.a, 0.0) * 0.9;
  e = texture2D(uEscena, uv, 4.5); acc += max(e.rgb - 0.06 * e.a, 0.0) * 1.3;
  e = texture2D(uEscena, uv, 6.0); acc += max(e.rgb - 0.05 * e.a, 0.0) * 0.7;
  return acc;
}

vec3 desmultiplicar(vec4 e) {
  return e.a > 0.001 ? pow(max(e.rgb / e.a, 0.0), vec3(1.0 / 2.2)) : vec3(0.0);
}

void main() {
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uVista;
  vec3 c = vec3(0.0);
  vec2 desvio = vec2(0.0);
  float limpio = 1.0;
  if (uPesos.x > 0.001) c += etereo(p) * uPesos.x;
  if (uPesos.y > 0.001) c += sopa(p) * uPesos.y;
  if (uPesos.z > 0.001) {
    vec2 d; float l;
    c += neon(p, d, l) * uPesos.z;
    desvio = d * uPesos.z;
    limpio = mix(1.0, l, uPesos.z);
  }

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

  // El logo: en neón se ve desenfocado tras el vidrio y nítido dentro de las gotas
  vec2 uvE = vUv + vec2(desvio.x, -desvio.y) / uVista;
  vec4 e = texture2D(uEscena, uvE);
  if (uPesos.z > 0.001) {
    // desenfoque suave: varias lecturas borrosas un poco desplazadas
    vec2 px = 1.0 / uVista;
    vec4 eb = texture2D(uEscena, vUv + vec2( 3.0,  2.0) * px, 2.6)
            + texture2D(uEscena, vUv + vec2(-3.0, -2.0) * px, 2.6)
            + texture2D(uEscena, vUv + vec2(-2.0,  3.0) * px, 2.6)
            + texture2D(uEscena, vUv + vec2( 2.0, -3.0) * px, 2.6);
    eb *= 0.25;
    e = mix(e, eb, (1.0 - limpio) * uPesos.z);
  }
  c = mix(c, desmultiplicar(e), e.a);
  if (uPesos.z > 0.001) {
    c += pow(resplandor(vUv), vec3(1.0 / 2.2)) * 1.4 * uPesos.z;
    // el vaho también cubre el letrero
    float vaho = 0.12 * (1.0 - limpio);
    c = mix(c, NIEBLA * 0.7, vaho * uPesos.z);
  }

  vec2 v = vUv - 0.5;
  c *= 1.0 - dot(v, v) * 0.55;
  gl_FragColor = vec4(c, 1.0);
}
`
