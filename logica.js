// Cuentas sin pantalla ni red: fechas, huecos y qué toca. Se prueba con node prueba.mjs
export const DIAS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const MESES = "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(" ");
const utc = f => new Date(f + "T12:00:00Z");
export const suma = (f, n) => { const d = utc(f); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const entre = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
export const diaSemana = f => (utc(f).getUTCDay() + 6) % 7;                    // 0 = lunes
export const lunes = f => suma(f, -diaSemana(f));
export const enPalabras = f => `${DIAS[diaSemana(f)].toLowerCase()} ${+f.slice(8)} de ${MESES[+f.slice(5, 7) - 1]}`;
export const semanaDelPlan = (plan, f) => Math.floor(entre(plan.inicio, f) / 7) + 1;   // 1 en la primera; 0 o menos, antes
/** Fecha y hora de Madrid, esté donde esté el móvil. */
export function ahora(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).map(x => [x.type, x.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}
export const min = h => +h.slice(0, 2) * 60 + +h.slice(3, 5);
export const hora = m => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Series de un ejercicio: menos las dos primeras semanas y la última; la mitad en la 7. */
export function series(e, semana) {
  if (semana <= 2 || semana >= 12) return e.s[0];
  return semana === 7 ? Math.max(1, Math.round(e.s[1] / 2)) : e.s[1];
}

const vivos = (agenda, f) => agenda.filter(e => e.fecha === f && e.estado !== "cancelado");
const IDA = /^(→|ir a )/i;
/** Ratos ocupados de un día, en minutos. Entre salir de casa y volver también lo está: no se puede ir al gimnasio. */
export function ocupado(agenda, f, casa) {
  const l = vivos(agenda, f).filter(e => !e.todo_el_dia && e.inicio && e.fin).map(e => ({ de: min(e.inicio), a: min(e.fin) || 1440, t: e.titulo ?? "" }))
    .map(e => e.a < e.de ? { ...e, a: 1440 } : e).sort((a, b) => a.de - b.de);
  const r = l.map(e => [e.de, e.a]); let fuera = null;
  for (const e of l) {
    if (!IDA.test(e.t)) continue;
    if (casa && e.t.toLowerCase().includes(casa.toLowerCase())) { if (fuera != null) r.push([fuera, e.a]); fuera = null; }
    else fuera ??= e.de;
  }
  if (fuera != null) r.push([fuera, 1440]);
  return r;
}
export const deViaje = (agenda, f) => vivos(agenda, f).some(e => e.todo_el_dia && /^viaje/i.test(e.titulo ?? ""));
export const festivo = (agenda, f) => vivos(agenda, f).some(e => e.todo_el_dia && /epifan|festiv|san jos|jueves santo|viernes santo|año nuevo/i.test(e.titulo ?? ""));
/** Primera hora buena en la que cabe la sesión entera, con el camino. null si no hay. */
export function hueco(plan, agenda, f, bloque, desde = 0) {
  const o = ocupado(agenda, f, plan.casa);
  return plan.horas.find(h => { const a = min(h), b = a + bloque; return a >= desde && o.every(([x, y]) => b <= x || a >= y); }) ?? null;
}

/** De qué sesión habla un evento del calendario («Fuerza A») o una actividad apuntada (su nota). */
export const cual = (plan, t) => Object.keys(plan.sesiones).find(k => (t ?? "").toLowerCase().startsWith(plan.sesiones[k].nombre.toLowerCase())) ?? null;
export const hechas = (plan, actividad, desde, hasta) => actividad.filter(a => a.fecha >= desde && a.fecha <= hasta).map(a => ({ fecha: a.fecha, s: cual(plan, a.nota) })).filter(a => a.s);

/**
 * La semana: { fecha: { s, hora, estado } }, con estado hecha, calendario (ya está en Google) o propuesta.
 * Manda lo hecho; después, lo que Pablo puso en el calendario; lo que falta se propone en los días y horas más cómodos,
 * con un día entre las dos de fuerza. La piscina solo se propone si sobra un día.
 */
export function semana(plan, agenda, actividad, L, hoy, ahoraMin = 0) {
  const dias = [0, 1, 2, 3, 4, 5, 6].map(i => suma(L, i)), r = {}, falta = new Set(["A", "B", "P"]);
  if (dias[6] < plan.inicio) return r;
  for (const h of hechas(plan, actividad, dias[0], dias[6])) { r[h.fecha] = { s: h.s, hora: null, estado: "hecha" }; falta.delete(h.s); if (h.s === "V") falta.delete(falta.has("A") ? "A" : "B"); }
  for (const f of dias) for (const e of vivos(agenda, f)) {
    const s = cual(plan, e.titulo);
    if (!s || !falta.has(s) && "ABP".includes(s) || r[f] || f < hoy || e.todo_el_dia) continue;
    r[f] = { s, hora: e.inicio, estado: "calendario" }; falta.delete(s);
  }
  const PREF = [1, 0, 1, 0, 1, 3, 4];                                       // entre semana antes que el fin de semana
  const op = (s, f) => {
    if (r[f] || f < hoy || f < plan.inicio || deViaje(agenda, f)) return null;
    const h = hueco(plan, agenda, f, plan.sesiones[s].bloque, f === hoy ? ahoraMin : 0);
    return h && { f, h, c: PREF[diaSemana(f)] + plan.horas.indexOf(h) * .3 + (festivo(agenda, f) ? 3 : 0) };
  };
  const fuerza = Object.entries(r).filter(([, x]) => "ABV".includes(x.s)).map(([f]) => f);
  const lejos = (f, g) => Math.abs(entre(f, g)) >= 2;
  const pon = (s, o) => { r[o.f] = { s, hora: o.h, estado: "propuesta" }; falta.delete(s); };
  const cand = s => dias.map(f => op(s, f)).filter(o => o && fuerza.every(g => lejos(o.f, g)));
  if (falta.has("A") && falta.has("B")) {
    let mejor = null;
    for (const a of cand("A")) for (const b of cand("B")) if (b.f > a.f && lejos(a.f, b.f) && (!mejor || a.c + b.c < mejor.c)) mejor = { a, b, c: a.c + b.c };
    if (mejor) { pon("A", mejor.a); pon("B", mejor.b); }
    else { const a = cand("A").sort((x, y) => x.c - y.c)[0]; if (a) pon("A", a); }
  } else for (const s of ["A", "B"]) if (falta.has(s)) { const o = cand(s).sort((x, y) => x.c - y.c)[0]; if (o) pon(s, o); }
  if (falta.has("P")) { const o = dias.map(f => op("P", f)).filter(Boolean).sort((x, y) => x.c - y.c)[0]; if (o) pon("P", o); }
  return r;
}

/** El plato de cada día laborable; el fin de semana, libre. */
export function plato(plan, f) {
  const d = diaSemana(f); if (d > 4 || lunes(f) < plan.inicio) return null;
  const s = Math.floor(entre(plan.inicio, lunes(f)) / 7) % plan.menu.length;
  return plan.recetas.find(r => r.id === plan.menu[s][d]);
}
/** Raciones de cada producto que piden los platos que quedan de semana, con tres desayunos. */
export function necesita(plan, L, desde = L) {
  const n = {}, mas = (r, k = 1) => r?.compra.forEach(x => n[x] = (n[x] ?? 0) + k);
  let dias = 0; for (let i = 0; i < 5; i++) { const f = suma(L, i); if (f >= desde) { mas(plato(plan, f)); dias++; } }
  if (dias) mas(plan.recetas.find(r => r.id === plan.desayuno), Math.min(3, dias));
  return n;
}
/** Lo que hay que comprar: { id: envases }, descontando lo que hay en casa. */
export function compraDe(plan, n, casa = {}) {
  const r = {}; for (const i of plan.compra.flatMap(z => z.items)) { const f = (n[i.id] ?? 0) - (casa[i.id] ?? 0); if (f > 0) r[i.id] = Math.ceil(f / i.r); } return r;
}
export const momento = h => { const m = min(h); return m < 660 ? "desayuno" : m < 780 ? "media_manana" : m < 1020 ? "comida" : m < 1200 ? "merienda" : "cena"; };
/** Lo apuntado de un ejercicio, de lo más antiguo a lo último: [{ fecha, series: [{ kg, reps }] }] */
export const historial = (actividad, id) => actividad.filter(a => a.ejercicios).sort((a, b) => a.fecha < b.fecha ? -1 : 1).flatMap(a => a.ejercicios.filter(e => e.id === id && e.series.length).map(e => ({ fecha: a.fecha, series: e.series })));
export const mejor = h => Math.max(...h.series.map(x => x.kg || x.reps));
/** Qué hacer la próxima vez: sube solo si todas las series previstas llegaron al tope de repeticiones. */
export function consejo(e, h, semana) {
  const u = h.at(-1); if (!u) return "";
  if (u.series.length < series(e, semana) || !u.series.every(x => x.reps >= e.max)) return "La próxima vez, mismo peso y alguna repetición más.";
  return e.peso ? "Has llegado al tope en todas las series: sube el peso mínimo." : "Has llegado al tope en todas las series. Mantén y hazlo más despacio.";
}
/** Por qué página va un libro y cuántas ha leído en unos días. */
export function pagina(libro, ratos) { let p = libro.pagina_inicio ?? 0; for (const r of ratos.filter(r => r.libro === libro.id).sort((a, b) => (a.fecha + a.hora) < (b.fecha + b.hora) ? -1 : 1)) p = r.pagina ?? (r.porcentaje != null && libro.paginas ? Math.round(libro.paginas * r.porcentaje / 100) : p + (r.paginas ?? 0)); return p; }
export const idLibro = t => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
/** Media de peso de los últimos 7 días (una por día, la primera). null con menos de 3. */
export function mediaPeso(cuerpo, f) {
  const v = {}; for (const m of [...cuerpo].sort((a, b) => ((a.fecha + a.hora) < (b.fecha + b.hora) ? -1 : 1))) { const n = entre(m.fecha, f); if (n >= 0 && n < 7 && m.medidas?.peso_kg) v[m.fecha] ??= m.medidas.peso_kg; }
  const l = Object.values(v); return l.length < 3 ? null : { kg: l.reduce((a, b) => a + b) / l.length, dias: l.length };
}
/** Una fila más en registro.csv, o una menos. No toca el resto. */
export function marca(csv, fecha, habito, si, h) {
  const l = csv.replace(/\n+$/, "").split("\n"), i = l.findIndex(x => x.startsWith(`${fecha},${habito},`));
  if (si && i < 0) l.push(`${fecha},${habito},1,app,${h}`); else if (!si && i > 0) l.splice(i, 1);
  return l.join("\n") + "\n";
}
export const marcado = (csv, fecha, habito) => csv.split("\n").some(x => x.startsWith(`${fecha},${habito},`));
/** Enlace que abre Google Calendar con el evento relleno: guardar lo decide Pablo. */
export function enlaceCalendario(plan, s, f, h) {
  const x = plan.sesiones[s], t = m => f.replaceAll("-", "") + "T" + hora(m).replace(":", "") + "00", a = min(h);
  return "https://calendar.google.com/calendar/render?" + new URLSearchParams({ action: "TEMPLATE", text: x.nombre, dates: `${t(a)}/${t(a + x.bloque)}`, ctz: "Europe/Madrid", ...("ABP".includes(s) ? { location: plan.lugar } : {}) });
}

/* ---------- Salud ---------- */
/** Qué se enseña de Salud: [clave, nombre, unidad, si el día en curso está a medias]. */
export const SALUD = [["pasos", "Pasos", "", true], ["minutos_ejercicio", "Ejercicio", "min", true], ["sueno_min", "Sueño", "h", false], ["peso_kg", "Peso", "kg", false], ["fc_reposo", "Pulso en reposo", "ppm", false], ["vfc_ms", "Variabilidad del pulso", "ms", false]];
const RANGO = { pasos: [1, 100000], minutos_ejercicio: [0, 1440], sueno_min: [30, 1200], peso_kg: [40, 200], fc_reposo: [25, 150], vfc_ms: [1, 400] };
const deCsv = t => { const [c, ...l] = (t ?? "").trim().split("\n").map(x => x.split(",")); return l.map(x => Object.fromEntries(c.map((k, i) => [k, x[i] ?? ""]))); };
/** Junta lo importado (CSV y báscula) con lo que Muse dejó en el diario, que es más reciente. { clave: [{ fecha, v }] } por fecha. */
export function salud({ pasos, diaria, sueno, cuerpo = [], dias = [] }) {
  const r = Object.fromEntries(SALUD.map(([k]) => [k, {}]));
  const pon = (f, x) => { if (/^\d{4}-\d\d-\d\d$/.test(f ?? "")) for (const [k] of SALUD) { const v = x[k]; if (v == null || v === "") continue; const n = +v; if (n >= RANGO[k][0] && n <= RANGO[k][1]) r[k][f] = n; } };
  for (const t of [pasos, diaria, sueno]) for (const x of deCsv(t)) if (!x.hora) pon(x.fecha, x);   // con hora, el día se copió a medias
  const apuntado = {}; for (const m of [...cuerpo].sort((a, b) => a.fecha + a.hora < b.fecha + b.hora ? -1 : 1)) if (m.medidas?.peso_kg) apuntado[m.fecha] ??= m.medidas.peso_kg;
  for (const d of [...dias].filter(Boolean).sort((a, b) => a.fecha < b.fecha ? -1 : 1)) for (const x of Array.isArray(d.salud) ? d.salud : []) pon(x?.fecha, x);
  for (const f in apuntado) pon(f, { peso_kg: apuntado[f] });                    // lo que apuntó Pablo manda
  return Object.fromEntries(Object.entries(r).map(([k, o]) => [k, Object.keys(o).sort().map(fecha => ({ fecha, v: o[fecha] }))]));
}
/** Media de 7 días hasta una fecha, con tres datos o más; null si no llegan. */
export function media7(l, f) { const v = l.filter(x => { const n = entre(x.fecha, f); return n >= 0 && n < 7; }); return v.length < 3 ? null : v.reduce((a, x) => a + x.v, 0) / v.length; }
/** El cierre que escribe Muse en el diario, como lo guarda la app: un texto y sus partes. null si está vacío. */
export function cierreDe(d) {
  const c = d?.cierre; if (!c || typeof c !== "object") return null;
  const t = k => typeof c[k] === "string" ? c[k].trim() : "", l = [["Bien", "bien"], ["Costó", "costo"], ["Movimiento", "movimiento"], ["Comida", "comida"], ["Lectura", "lectura"], ["Mañana", "manana"]].filter(([, k]) => t(k)).map(([n, k]) => `${n}: ${t(k)}`);
  const texto = [l.join("\n"), t("resumen")].filter(Boolean).join("\n\n"); if (!texto) return null;
  return { fecha: d.fecha, fuente: "muse", texto, ...c };
}
