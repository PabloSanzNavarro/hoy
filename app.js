// Hoy: rutina, sesiones, comida, compra y libros. Los datos viven en el repositorio privado del tracker,
// donde también escribe Instinct y del que lee Claude Code. Aquí no hay servidor ni datos personales.
import { cliente } from "./github.js";
import * as L from "./logica.js";

const $ = id => document.getElementById(id), CLAVE = "hoy.ajustes", COPIA = "hoy.copia.";
const LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname) && new URLSearchParams(location.search).get("local");
const DIA = LOCAL && new URLSearchParams(location.search).get("dia"), ahora = () => L.ahora(DIA ? new Date(DIA) : new Date());   // ?dia= solo para probar
const esc = t => String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const minus = t => t[0].toLowerCase() + t.slice(1), num = (n, d = 1) => n.toLocaleString("es", { maximumFractionDigits: d });
const deDisco = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const aDisco = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin sitio: se sigue sin copia */ } };

/* ---------- Datos ---------- */
/** Para probar en el ordenador (?local=carpeta): lee una copia y guarda los cambios solo en el navegador. */
const deCopia = base => {
  const leer = async ruta => { const g = localStorage.getItem("prueba." + ruta); if (g != null) return { texto: g };
    const r = await fetch(`${base}/${ruta}`, { cache: "no-store" }); if (!r.ok) throw Object.assign(new Error("no está"), { status: r.status }); return { texto: await r.text() }; };
  return { leer, leerGrande: async r => (await leer(r)).texto, listar: async () => [],
    editar: async (ruta, cambio) => { const t = await leer(ruta).then(x => x.texto, () => ""), n = cambio(t); localStorage.setItem("prueba." + ruta, n); return n; } };
};
let gh = null, diario = null, claves = null, D = null, sinRed = false, T = ahora();
/** Un fichero que no existe es null. Si falla la red, la última copia. */
async function trae(ruta) {
  try { const t = await gh.leerGrande(ruta); aDisco(COPIA + ruta, t); return t; }
  catch (e) { if (e.status === 404) return null; if (e.status === 401 || e.status === 403) throw e; const c = deDisco(COPIA + ruta); if (c == null) throw e; sinRed = true; return c; }
}
const json = async (ruta, si) => { const t = await trae(ruta); try { return t ? JSON.parse(t) : si; } catch { return si; } };
/** El diario es otro repositorio privado, donde escribe Muse. Si falta o la clave no llega a él, la app sigue igual. */
async function delDiario(f) {
  if (!diario) return null; const k = COPIA + "diario/" + f;
  try { const t = await diario.leerGrande(`dias/${f}.json`); aDisco(k, t); return JSON.parse(t); }
  catch (e) { if (e.status) return null; try { return JSON.parse(deDisco(k)); } catch { return null; } }
}
async function carga() {
  sinRed = false; T = ahora();
  const l = L.lunes(T.fecha), meses = [...new Set([L.suma(T.fecha, -7), l, T.fecha, L.suma(l, 6)].map(f => f.slice(0, 7)))];
  const largo = []; for (let m = T.fecha.slice(0, 7), i = 0; i < 6; i++) { largo.push(m); m = L.suma(m + "-01", -1).slice(0, 7); }   // medio año para los datos de fuerza y los libros
  const [plan, oraciones, registro, informe, consultada, cuerpo, libros, estado, agenda, actividad, revision, comidas, ratos, cierre, ayer] = await Promise.all([
    json("config/plan.json"), json("config/oraciones.json", { oraciones: [] }), trae("datos/registro.csv"), json(`datos/informes/${T.fecha}.json`),
    json("datos/agenda/consultada.json"), json("datos/cuerpo.json", []), json("datos/libros/libros.json", []), json("datos/app.json", {}),
    Promise.all(meses.map(m => json(`datos/agenda/${m}.json`, []))), Promise.all(largo.map(m => json(`datos/actividad/${m}.json`, []))),
    json(`datos/revisiones/${semanaISO(L.suma(l, -7))}.json`), json(`datos/comidas/${T.fecha.slice(0, 7)}.json`, []), Promise.all(largo.map(m => json(`datos/libros/${m}.json`, []))),
    json(`datos/cierres/${T.fecha}.json`), json(`datos/cierres/${L.suma(T.fecha, -1)}.json`)]);
  if (!plan) throw new Error("Falta config/plan.json en el repositorio");
  D = { plan, oraciones: oraciones.oraciones.filter(o => o.estado === "lista" && o.texto.length), registro: registro ?? "fecha,habito,valor,nota,hora\n", informe, angelus: oraciones.angelus ?? [], evangelio: informe?.evangelio, consultada, cuerpo, libros, estado, agenda: agenda.flat(), actividad: actividad.flat(), revision, comidas, ratos: ratos.flat(), cierre, ayer };
  if (plan.diario) { diario = LOCAL ? deCopia(LOCAL + "/diario") : cliente({ repo: plan.diario, token: claves.token }); await traeCierres(); }
}
/** Lo que Muse cerró hoy y ayer. Se copia al tracker, de donde lo leen Instinct y los informes. */
async function traeCierres() {
  const f = [T.fecha, L.suma(T.fecha, -1)], l = await Promise.all(f.map(delDiario)), d = D;
  ["cierre", "ayer"].forEach((k, i) => { const x = L.cierreDe(l[i]); if (!x || x.texto === d[k]?.texto) return; const c = d[k] = { ...x, fecha: f[i] }; guarda(`datos/cierres/${f[i]}.json`, () => JSON.stringify(c, null, 2) + "\n", `Cierre ${f[i]}`); });
}
/** Salud solo se pide al abrirla: son años de datos y una semana de diario. */
async function traeSalud() {
  const d = D; if (d.pidiendo) return; d.pidiendo = true;
  try { const [pasos, diaria, sueno, ...dias] = await Promise.all([trae("datos/pasos.csv"), trae("datos/salud_diaria.csv"), trae("datos/sueno.csv"), ...Array.from({ length: 10 }, (_, i) => delDiario(L.suma(T.fecha, -i)))]);
    d.salud = L.salud({ pasos, diaria, sueno, cuerpo: d.cuerpo, dias }); d.conDiario = dias.some(x => x?.salud?.length); }
  catch { d.salud = null; } d.pidiendo = false;
  if (d === D && location.hash.startsWith("#salud")) pinta(true);
}
function semanaISO(f) { const j = L.suma(L.lunes(f), 3), a = j.slice(0, 4), u = L.lunes(a + "-01-04"); return `${a}-W${String(Math.round(L.entre(u, L.lunes(f)) / 7) + 1).padStart(2, "0")}`; }

/* Cada cambio se ve al momento y se guarda detrás, de uno en uno. Si falla, se relee lo que hay de verdad */
let cola = Promise.resolve(), pendientes = 0;
function guarda(ruta, cambio, mensaje) {
  pendientes++;
  cola = cola.then(() => gh.editar(ruta, cambio, mensaje)).then(t => aDisco(COPIA + ruta, t))
    .catch(async () => { avisa("No se ha guardado. Comprueba la conexión y repítelo."); try { await carga(); } catch { /* se queda lo que se ve */ } pinta(); })
    .finally(() => pendientes--);
}
const habito = (id, si) => { const { fecha, hora } = T = ahora(); D.registro = L.marca(D.registro, fecha, id, si, hora); guarda("datos/registro.csv", t => L.marca(t || "fecha,habito,valor,nota,hora\n", fecha, id, si, hora), `${id}: ${si ? "hecho" : "corregido"} ${fecha}`); };
const hecho = id => L.marcado(D.registro, T.fecha, id);
const lista = l => "[\n" + l.map(x => "  " + JSON.stringify(x)).join(",\n") + "\n]\n";
function apunta(a) { const f = `datos/actividad/${a.fecha.slice(0, 7)}.json`; D.actividad.push(a); guarda(f, t => lista([...JSON.parse(t || "[]"), a]), `Sesión: ${a.nota.split(".")[0]} ${a.fecha}`); }
function quitaActividad(nota) {
  const es = a => a.fecha === T.fecha && (a.nota ?? "").startsWith(nota); D.actividad = D.actividad.filter(a => !es(a));
  guarda(`datos/actividad/${T.fecha.slice(0, 7)}.json`, t => lista(JSON.parse(t || "[]").filter(a => !es(a))), `Sesión corregida ${T.fecha}`); }
let reposo = null, cambios = [];
/** Despensa, molestias y lo que hoy no toca van juntos: varios toques seguidos son un solo guardado. */
function estado(cambio) { cambio(D.estado); cambios.push(cambio); clearTimeout(reposo); reposo = setTimeout(vuelca, 1500); }
function vuelca() { clearTimeout(reposo); if (!cambios.length) return; const c = cambios; cambios = []; guarda("datos/app.json", t => { const e = JSON.parse(t || "{}"); c.forEach(f => f(e)); return JSON.stringify(e, null, 1) + "\n"; }, "App: despensa y rutina"); }

const anade = (ruta, x, mensaje) => guarda(ruta, t => lista([...JSON.parse(t || "[]"), x]), mensaje);
const mes = () => T.fecha.slice(0, 7);
/* «Hoy no» también es una respuesta: se guarda para no volver a preguntar */
const saltado = id => D.estado.hoyNo?.fecha === T.fecha && D.estado.hoyNo.l.includes(id);
function salta(id, si = true) { const f = T.fecha; estado(e => { const l = e.hoyNo?.fecha === f ? e.hoyNo.l.filter(x => x !== id) : []; e.hoyNo = { fecha: f, l: si ? [...l, id] : l }; }); }
const manana = () => ["evangelio", "cama", "peso"].find(x => !hecho(x) && !saltado(x));
const sigueManana = () => ve("hoy");
const comido = () => saltado("plato") || D.comidas.some(c => c.fecha === T.fecha && (c.momento === "comida" || c.receta && c.receta === L.plato(D.plan, T.fecha)?.id));
const pesoHoy = () => D.cuerpo.filter(m => m.fecha === T.fecha && m.medidas?.peso_kg).at(-1)?.medidas.peso_kg;
function apuntaPeso(kg) { const m = { fecha: T.fecha, hora: T.hora, fuente: "app", medidas: { peso_kg: kg } }, pon = l => [...l.filter(x => !(x.fecha === m.fecha && x.fuente === "app")), m];
  D.cuerpo = pon(D.cuerpo); guarda("datos/cuerpo.json", t => JSON.stringify(pon(JSON.parse(t || "[]")), null, 2) + "\n", `Peso ${m.fecha}`); if (!hecho("peso")) habito("peso", true); }
function come(c) { const x = { fecha: T.fecha, hora: T.hora, fuente: "app", ...c }; D.comidas.push(x); anade(`datos/comidas/${mes()}.json`, x, `Comida ${T.fecha}`); if (!hecho("comida")) habito("comida", true); }
const casa = () => D.estado.despensa ?? {};
const cambiaCasa = l => estado(e => { e.despensa ??= {}; for (const [k, n] of l) { e.despensa[k] = Math.max(0, (e.despensa[k] ?? 0) + n); if (!e.despensa[k]) delete e.despensa[k]; } });

/* ---------- Lo que toca ---------- */
const laSemana = l => L.semana(D.plan, D.agenda, D.actividad, l, T.fecha, L.min(T.hora));
const sesionHoy = () => laSemana(L.lunes(T.fecha))[T.fecha] ?? null;
const paseo = () => D.actividad.some(a => a.fecha === T.fecha && (a.nota ?? "").startsWith("Paseo corto"));
/** Tras una semana sin sesiones ni marcas (el Evangelio no cuenta), se vuelve por algo pequeño. */
const vuelve = () => { const f = L.suma(T.fecha, -7); return f >= D.plan.inicio && !D.actividad.some(a => a.fecha >= f && a.tipo !== "descanso") && !D.registro.split("\n").some(x => { const [d, h] = x.split(","); return d >= f && h && h !== "evangelio" && d !== "fecha"; }); };
const nSemana = () => Math.min(12, Math.max(1, L.semanaDelPlan(D.plan, T.fecha)));
const conBrazo = () => !D.estado.hombro;
const ejercicios = s => D.plan.sesiones[s].ejercicios.filter(e => conBrazo() || !e.brazo);
const oracion = () => D.oraciones.length ? D.oraciones[L.entre("2027-01-04", T.fecha) % D.oraciones.length + (L.entre("2027-01-04", T.fecha) % D.oraciones.length < 0 ? D.oraciones.length : 0)] : null;

/* ---------- Pantallas ---------- */
const h1 = t => `<h1 class="t34" tabindex="-1">${t}</h1>`, rot = t => `<h2 class="t13 dos rotulo">${t}</h2>`, volver = (a, t) => `<a class="enlace t17" href="#${a}">‹ ${t}</a>`;
const casilla = (id, t, si, sub = "") => `<button class="fila t17" data-hab="${id}" aria-pressed="${si}"><span>${t}${sub ? `<span class="t13 dos">${sub}</span>` : ""}</span><span class="marca"></span></button>`;
/* ---------- Avisos del móvil ---------- */
const AVISOS_PUB = "BJpk8Qz3I7HpOXDB3RLxCytEiaoZRX7G5J8GuTv0tO3jlOEJVAv2tAwJ64TLKBcplkqgAb74EkInYEeE4PHppfk";   // pública: solo sirve para comprobar quién envía
const puedeAvisar = () => !LOCAL && "PushManager" in window && "Notification" in window && "serviceWorker" in navigator;
/** Guarda en el tracker a qué móvil hay que avisar. Se repasa al abrir, porque el móvil puede cambiar esa dirección. */
async function apuntaMovil() {
  const r = await navigator.serviceWorker.ready, s = await r.pushManager.getSubscription() ?? await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(atob(AVISOS_PUB.replace(/-/g, "+").replace(/_/g, "/")), x => x.charCodeAt(0)) });
  const t = JSON.stringify({ angelus: true, movil: s.toJSON() }, null, 2) + "\n"; if (deDisco("hoy.movil") === t) return;
  await gh.editar("datos/avisos.json", () => t, "Avisos: móvil"); aDisco("hoy.movil", t);
}
async function activaAvisos() {
  if (await Notification.requestPermission() !== "granted") return avisa("Sin permiso no puedo avisarte. Se cambia en Ajustes, Notificaciones, Hoy.");
  try { await apuntaMovil(); avisa("Te avisaré a las 12:00."); } catch { avisa("No se ha podido activar. Comprueba la conexión y repítelo."); } pinta(true);
}
let justo = deDisco("hoy.justo") === T.fecha;

const P = {
  oracion() { const o = oracion(); if (!o) return P.evangelio();
    return { sola: true, html: `<div class="pila t20" tabindex="-1">${o.texto.map(x => `<p>${esc(x)}</p>`).join("")}</div>`, pie: ["Seguir", () => ve("evangelio")] }; },
  evangelio() { const e = D.evangelio, seguir = ["Seguir", () => { if (e && !hecho("evangelio")) habito("evangelio", true); if (!e && !hecho("evangelio")) salta("evangelio"); sigueManana(); }];
    if (!e) return { sola: true, html: `<div class="junto">${h1("El Evangelio de hoy aún no ha llegado.")}<a class="enlace t17" href="https://www.vaticannews.va/es/evangelio-de-hoy.html" target="_blank" rel="noopener">Leerlo en Vatican News</a></div>`, pie: seguir };
    const f = e.fuentes?.[0];
    return { html: `<div class="junto">${h1(esc(e.cita))}<p class="t13 dos">${esc(e.liturgia)}</p></div><div class="pila t20">${e.texto.map(x => `<p>${esc(x)}</p>`).join("")}</div>${f && /^https:\/\//.test(f.url) ? `<a class="enlace t13" href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.nombre)}</a>` : ""}`, pie: seguir }; },

  angelus() { return { html: `${volver("hoy", "Hoy")}${h1("Ángelus.")}<div class="pila t20">${D.angelus.map(x => `<p style="white-space:pre-line">${esc(x)}</p>`).join("")}</div>` }; },
  informe(n) { const i = D.informe, volverI = volver("informe", "Informe"), pct = x => typeof x === "number" ? `${x > 0 ? "+" : ""}${num(x)} %` : "—";
    if (!i) return { html: `${volver("hoy", "Hoy")}<div class="junto">${h1("Informe.")}<p class="t20 dos">El de hoy aún no ha llegado.</p></div>` };
    const enlaces = f => (f ?? []).filter(x => /^https:\/\//.test(x.url)).map(x => `<a class="enlace t13" href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.nombre)}</a>`).join(""), s = i.secciones?.[n];
    if (s) return { html: `${volverI}${h1(esc(s.titulo) + ".")}<section>${(s.noticias ?? []).map(x => `<details class="noticia"><summary class="t17">${esc(x.titular)}<span class="t13 dos">${esc(x.entradilla)}</span></summary><div class="junto t20">${[].concat(x.texto ?? []).map(p => `<p>${esc(p)}</p>`).join("")}${x.lectura ? `<p class="dos">${esc(x.lectura)}</p>` : ""}${enlaces(x.fuentes)}</div></details>`).join("")}</section>` };
    if (n === "mercados") return { html: `${volverI}${h1("Mercados.")}${i.prediccion ? `<section class="junto">${rot("Predicción")}${[].concat(i.prediccion.resumen ?? []).map(x => `<p class="t17">${esc(x)}</p>`).join("")}</section>` : ""}${(i.bolsa ?? []).map(b => `<details class="noticia"><summary class="t17">${esc(b.titulo)}<span class="t13 dos">${esc(b.subtitulo)}</span></summary>${(b.empresas ?? []).map(e => `<div class="fila t17"><span>${esc(e.nombre)}<span class="t13 dos">${esc(e.cap)}. Año, ${pct(e.ytd)}</span></span><span class="dos">${pct(e.dia)}</span></div>`).join("")}</details>`).join("")}${i.evolucion?.length ? `<section>${rot("Evolución en un año")}${i.evolucion.map(e => `<div class="fila t17"><span>${esc(e.nombre)}<span class="t13 dos">${esc(e.ultimo)}</span></span><span class="dos">${pct(e.anual)}</span></div>`).join("")}</section>` : ""}` };
    const t = i.tiempo, h = t?.dias?.[0], a = i.agenda, evs = l => l.map(e => `<div class="fila t17"><span class="dos">${esc(e.inicio || "Día")}</span><span>${esc(e.titulo)}${e.lugar ? `<span class="t13 dos">${esc(e.lugar)}</span>` : ""}</span></div>`).join(""), b = i.sonrisa?.buena_noticia;
    return { html: `${volver("hoy", "Hoy")}<div class="junto">${h1("Informe.")}${t ? `<p class="t17 dos">${esc(t.ciudad)}. ${h ? `${num(h.min, 0)} a ${num(h.max, 0)} °C. ` : ""}${esc(t.resumen)}</p>` : ""}</div>
      ${i.esencial?.length ? `<section class="pila">${rot("Lo esencial")}${i.esencial.map(x => `<div class="junto"><p class="t20">${esc(x.titular)}</p><p class="t17 dos">${esc(x.texto)}</p></div>`).join("")}</section>` : ""}
      ${a?.hoy?.length ? `<section class="fechas">${rot("Hoy")}${evs(a.hoy)}</section>` : ""}${(a?.proximos ?? []).map(d => `<section class="fechas">${rot(esc(d.dia))}${evs(d.eventos ?? [])}</section>`).join("")}
      <section>${rot("Noticias")}${(i.secciones ?? []).map((x, k) => `<a class="fila t17" href="#informe/${k}"><span>${esc(x.titulo)}</span><span class="dos">${x.noticias?.length ?? 0}</span></a>`).join("")}${i.bolsa || i.prediccion ? `<a class="fila t17" href="#informe/mercados"><span>Mercados</span><span class="dos">Ver</span></a>` : ""}</section>
      ${b ? `<section class="junto">${rot("Una buena noticia")}<p class="t20">${esc(b.titular)}</p><p class="t17">${esc(b.texto)}</p>${enlaces(b.fuentes)}</section>` : ""}${i.sonrisa?.chiste ? `<section class="junto">${rot("Para sonreír")}${[].concat(i.sonrisa.chiste).map(x => `<p class="t20">${esc(x)}</p>`).join("")}</section>` : ""}` }; },

  cama() { return { sola: true, html: h1("Haz la cama."), pie: ["Hecho", () => { if (!hecho("cama")) habito("cama", true); sigueManana(); }], otra: ["Hoy no", () => { salta("cama"); sigueManana(); }] }; },
  peso() { const k = pesoHoy(); return { sola: true, html: `<form class="pila" id="fpeso"><div class="junto">${h1("Pésate.")}<p class="t20 dos">Un número suelto no dice nada. Cuenta la media.</p></div><label class="kilos t20"><input class="grande" name="kg" inputmode="decimal" autocomplete="off" value="${k ? num(k) : ""}" aria-label="Peso en kilos"><span class="dos">kg</span></label></form>`,
    pie: ["Guardar", () => { const n = numero($("fpeso").elements.kg.value); if (!(n > 40 && n < 200)) return avisa("Escribe tu peso con números, por ejemplo 86,2."); apuntaPeso(n); sigueManana(); }], otra: ["No tengo la báscula", () => { salta("peso"); sigueManana(); }] }; },

  /** Una sola cosa cada vez: la que toca ahora. La lista entera está en «Todo lo de hoy». */
  hoy() {
    const m = L.min(T.hora), am = m < 14 * 60, x = am && manana(), rezo = m >= 715 && m < 780 && D.angelus.length && !saltado("angelus"); if (x && !rezo && (m < 720 || x === "evangelio")) return P[x === "evangelio" ? "oracion" : x]();
    const una = (t, sub, pie, otra, mas = {}) => ({ sola: true, baja: true, html: `<div class="pila"><div class="junto conpablo">${h1(t)}${sub ? `<p class="t20 dos">${sub}</p>` : ""}${mas.oro ? "<i></i>" : ""}</div><div class="linea${mas.oro ? " hecha" : ""}"></div>${mas.html ?? ""}</div>`, pie, otra, neutra: mas.neutra });
    const luego = id => () => { salta(id); pinta(); }, ir = (id, h) => () => { salta(id); ve(h); };
    if (rezo) return una("Ángelus.", "Un minuto.", ["Rezar", ir("angelus", "angelus")], ["Hoy no", luego("angelus")]);
    if (am && D.informe && !saltado("informe")) return una("El informe está listo.", "Noticias, tiempo y tu agenda.", ["Leer", ir("informe", "informe")], ["Luego", luego("informe")]);
    const noche = m >= 21 * 60, w = sesionHoy(), s = w && D.plan.sesiones[w.s], empezado = T.fecha >= D.plan.inicio, fin = w?.estado === "hecha" || paseo(), pl = L.plato(D.plan, T.fecha);
    const entreno = () => justo || (w?.estado !== "calendario" && vuelve()) ? una(justo ? "Hoy basta con esto." : "Me alegra verte.", "Un paseo de diez minutos, cuando puedas.", ["Hecho", () => { F.paseo(); pinta(); }], justo ? ["Hacer el día entero", () => { F.entero(); pinta(); }] : null)
      : w && una(`${w.s === "P" ? "Piscina y sauna" : s.nombre}.`, `${w.hora ? w.hora + (w.estado === "calendario" ? "" : ", si te va bien") + ". " : ""}${s.min} minutos.`, ["Ver la sesión", () => ve("entrenar/" + w.s)], ["Hoy, lo justo", () => { F.justo(); pinta(); }]);
    const toca = empezado && !fin && !noche;
    if (toca && w?.hora && m >= L.min(w.hora) - 60) return entreno();
    if (!fin && pl && m >= 780 && m < 960 && !comido()) return una(esc(pl.nombre) + ".", `Para comer. ${pl.tiempo}.`, ["Ver la receta", () => ve("comer/" + pl.id)], ["Comeré otra cosa", luego("plato")]);
    if (toca) { const e = entreno(); if (e) return e; }
    if (noche && !hecho("lectura") && !saltado("lectura")) return una("Lee una página.", leyendo() ? esc(leyendo().titulo) + "." : "Del libro que quieras.", ["Hecho", () => { habito("lectura", true); pinta(); }], ["Hoy no", luego("lectura")]);
    if (noche && !D.cierre) return una("Cierra el día.", "Cinco minutos con Muse.", ["Empezar", () => ve("cierre")]);
    const cuida = (D.ayer?.texto ?? "").match(/^mañana:\s*(.+)$/im)?.[1], aviso = puedeAvisar() && Notification.permission === "default" ? ["Avisarme del Ángelus a las 12:00", () => activaAvisos()] : null, todo = ["Todo lo de hoy", () => ve("dia")];
    const nota = cuida && !noche ? { html: `<p class="t17 dos">Anoche quisiste cuidar: ${esc(minus(cuida))}</p>` } : {};
    if (D.cierre && !am) return una("Buenas noches.", "Por hoy, es todo.", todo, aviso, { oro: true, neutra: true });
    if (fin) return una("Hecho.", "Por hoy, es todo.", todo, aviso, { oro: true, neutra: true, ...nota });
    if (!empezado) return una(`Empiezas el ${L.enPalabras(D.plan.inicio)}.`, "Hasta entonces, nada que cumplir.", todo, aviso, { neutra: true });
    return una("Hoy, descanso.", L.deViaje(D.agenda, T.fecha) ? "Estás de viaje. Camina lo que puedas." : "Nada más por ahora.", todo, aviso, { neutra: true, ...nota }); },

  menu() { return { sola: true, baja: true, html: `<nav class="menu t34" aria-label="Apartados">${MENU.map(([k, t]) => `<a href="#${k}"${k === antes.split("/")[0] ? ` aria-current="page"` : ""}>${t}</a>`).join("")}</nav><div class="alpie t17"><a class="enlace" href="#dia">Todo lo de hoy</a><a class="enlace" href="#ajustes">Ajustes</a></div>` }; },

  dia() {
    const w = sesionHoy(), s = w && D.plan.sesiones[w.s], pl = L.plato(D.plan, T.fecha), man = L.plato(D.plan, L.suma(T.fecha, 1)), v = !["hecha", "calendario"].includes(w?.estado) && vuelve(), corto = justo || v;
    let arriba, linea = false;
    if (w?.estado === "hecha" || paseo()) { linea = true; arriba = h1("Hecho.") + `<p class="t20 dos">Por hoy, es todo.</p>`; }
    else if (T.fecha < D.plan.inicio) arriba = h1(`Empiezas el ${L.enPalabras(D.plan.inicio)}.`) + `<p class="t20 dos">Hasta entonces, nada que cumplir.</p>`;
    else if (corto) arriba = h1(v ? "Me alegra verte." : "Hoy basta con esto.") + `<p class="t20 dos">Un paseo de diez minutos, cuando puedas.</p>`;
    else if (w) arriba = h1(`Hoy, ${w.s === "P" ? "piscina y sauna" : s.nombre}.`) + `<p class="t20 dos">${w.hora}${"ABP".includes(w.s) ? ", Sportrade" : ""}. ${s.min} minutos.</p>`;
    else arriba = h1("Hoy, descanso.") + `<p class="t20 dos">${L.deViaje(D.agenda, T.fecha) ? "Estás de viaje. Camina lo que puedas." : "No hay sesión."}</p>`;
    const boton = linea || T.fecha < D.plan.inicio ? "" : corto ? `<button class="accion t17" data-f="paseo">Hecho</button>${justo ? `<button class="enlace t17" data-f="entero">Hacer el día entero</button>` : ""}`
      : w ? `<a class="accion t17" href="#entrenar/${w.s}">Ver la sesión</a><button class="enlace t17" data-f="justo">Hoy, lo justo</button>` : "";
    const cuida = (D.ayer?.texto ?? "").match(/^mañana:\s*(.+)$/im)?.[1];
    return { html: `${volver("hoy", "Hoy")}<div class="pila"><p class="t13 dos">${L.enPalabras(T.fecha)[0].toUpperCase() + L.enPalabras(T.fecha).slice(1)}</p><div class="junto conpablo">${arriba}${linea ? "<i></i>" : ""}</div><div class="linea${linea ? " hecha" : ""}"></div>${boton}${paseo() && w?.estado !== "hecha" ? `<button class="enlace t17" data-f="sinpaseo">Deshacer</button>` : ""}</div>
      ${cuida ? `<section class="junto">${rot("Anoche dijiste que hoy querías cuidar")}<p class="t20">${esc(cuida)}</p></section>` : ""}
      <section>${rot("Mañana")}<a class="fila t17" href="#oracion"><span>Oración y Evangelio</span><span class="dos">${hecho("evangelio") ? "Leído" : "Leer"}</span></a><a class="fila t17" href="#informe"><span>Informe del día</span><span class="dos">${D.informe ? "Leer" : "Aún no"}</span></a>${casilla("cama", "Hacer la cama", hecho("cama"))}<a class="fila t17" href="#peso"><span>Pesarme</span><span class="dos">${pesoHoy() ? num(pesoHoy()) + " kg" : hecho("peso") ? "Hecho" : saltado("peso") ? "Sin báscula" : "Apuntar"}</span></a></section>
      ${D.angelus.length ? `<section>${rot("Mediodía")}<a class="fila t17" href="#angelus"><span>Ángelus</span><span class="dos">12:00</span></a>${puedeAvisar() && Notification.permission !== "granted" ? `<button class="fila t17" data-f="avisos"><span>Avisarme a las 12:00</span><span class="dos">Activar</span></button>` : ""}</section>` : ""}
      ${pl ? `<section>${rot("Para comer")}<a class="fila t17" href="#comer/${pl.id}"><span>${esc(pl.nombre)}</span><span class="dos">${pl.tiempo}</span></a></section>` : ""}
      <section>${rot("Noche")}${man?.vispera ? `<p class="fila t17"><span>${esc(man.vispera)}</span></p>` : ""}${leer()}<a class="fila t17" href="#cierre"><span>Repasar el día con Muse</span><span class="dos">${D.cierre ? "Hecho" : "Empezar"}</span></a></section>` }; },

  semana(a) {
    const sig = a === "siguiente" || (a !== "esta" && L.suma(L.lunes(T.fecha), 6) < D.plan.inicio), l = L.suma(L.lunes(T.fecha), sig ? 7 : 0), r = laSemana(l), m = L.mediaPeso(D.cuerpo, T.fecha);
    const n = L.semanaDelPlan(D.plan, l), av = !D.consultada ? "Instinct aún no ha copiado tu agenda: comprueba las horas." : L.suma(l, 6) > D.consultada.hasta ? "Tu agenda no está copiada hasta el domingo: comprueba las horas." : `Según la agenda que Instinct copió el ${L.enPalabras(D.consultada.consultada.slice(0, 10))}. El trabajo puede tardar en aparecer.`;
    const filas = [0, 1, 2, 3, 4, 5, 6].map(i => { const f = L.suma(l, i), w = r[f], x = w && D.plan.sesiones[w.s];
      const que = !w ? `<span class="dos">${L.deViaje(D.agenda, f) ? "Viaje" : "—"}</span>` : w.estado === "hecha" ? `<span>${x.nombre}<span class="t13 dos">Hecha</span></span>`
        : `<span>${x.nombre}, ${w.hora}<span class="t13 dos">${w.estado === "calendario" ? "En tu calendario" : (L.festivo(D.agenda, f) ? "Festivo: confirma el horario. " : "") + (x.firme ? "Propuesta. Toca para ponerla en Google Calendar" : "Opcional. Toca para ponerla en Google Calendar")}</span></span>`;
      const d = `<span class="${f === T.fecha ? "hoy" : "dos"}">${L.DIAS[i].slice(0, 3)} ${+f.slice(8)}</span>`;
      return w?.estado === "propuesta" ? `<a class="fila t17" target="_blank" rel="noopener" href="${esc(L.enlaceCalendario(D.plan, w.s, f, w.hora))}">${d}${que}</a>` : `<div class="fila t17">${d}${que}</div>`; }).join("");
    const rev = D.revision?.frases, hs = L.hechas(D.plan, D.actividad, l, L.suma(l, 6)).length;
    return { html: `<div class="junto">${h1(n < 1 ? "Aún no empieza." : `Semana ${n}.`)}<p class="t17 dos">Dos de fuerza. La piscina, si apetece.${hs ? ` Llevas ${hs}.` : ""}</p></div><section class="semana">${filas}</section><div class="junto"><p class="t13 dos">${av}</p>
      <a class="enlace t17" href="#semana/${sig ? "esta" : "siguiente"}">${sig ? "Ver esta semana" : "Ver la siguiente"}</a></div>
      <section>${rot("Peso, media de 7 días")}<p class="t20">${m ? `${num(m.kg)} kg` : "Hacen falta tres pesos esta semana."}</p></section>
      ${rev ? `<section class="pila">${rot("Revisión de la semana pasada")}${["bien", "falla", "paso"].filter(k => rev[k]).map(k => `<p class="t20">${esc(rev[k])}</p>`).join("")}</section>` : ""}` }; },

  entrenar(s) { const entera = s?.endsWith("-todo"); s = s?.split("-")[0]; const x = D.plan.sesiones[s];
    if (s === "hombro") return { html: `${volver("entrenar", "Entrenar")}<div class="junto">${h1("Si se ha salido, no lo recoloques.")}</div><div class="pila t20"><p>Sujeta el brazo donde menos duela y ve a urgencias, sin conducir.</p><p>Llama al 112 si no puedes ir, si la mano está fría, pálida o dormida, o si hay debilidad, deformidad tras un golpe o dolor intenso.</p><p>Si solo molesta, deja los ejercicios de brazo y pide que te lo valoren.</p></div><a class="accion t17" href="tel:112">Llamar al 112</a>
      <button class="enlace t17" data-f="hombro">${conBrazo() ? "Quitar los ejercicios de brazo de mis sesiones" : "Un especialista me ha dado permiso: volver a ponerlos"}</button>` };
    if (!x) return { html: `${h1("Entrenar.")}<section>${Object.entries(D.plan.sesiones).map(([k, y]) => `<a class="fila t17" href="#entrenar/${k}"><span>${y.nombre}<span class="t13 dos">${y.cambio ? (k === "V" ? "De viaje o en casa" : "Si algún día prefieres salir") : k === "P" ? "Opcional" : "Cada semana"}</span></span><span class="dos">${y.min} min</span></a>`).join("")}</section>
      <a class="enlace t17" href="#datos">Tus pesos y repeticiones</a><a class="enlace t17" href="#entrenar/hombro">Molestias</a>` };
    const n = nSemana(), ya = L.hechas(D.plan, D.actividad, T.fecha, T.fecha).some(a => a.s === s), b = borrador(s), algo = Object.values(b).some(l => l.some(Boolean));
    if (!ya && !entera) return P.serie(s, x, n, b, algo);
    const ficha = e => { const u = L.historial(D.actividad.filter(a => a.fecha < T.fecha), e.id).at(-1), k = b[e.id] ?? [];
      if (!e.serie) return `<div class="ejercicio"><button class="t17" data-paso="${e.id}" aria-pressed="${!!k[0]}"><span class="t20">${esc(e.n)}</span><span class="marca"></span></button><p class="t17">${esc(e.r)}</p><p class="t13 dos">${esc(e.nota)}</p></div>`;
      const filas = Array.from({ length: L.series(e, n) }, (_, i) => { const v = k[i], p = v ?? { kg: (k.slice(0, i).filter(Boolean).at(-1) ?? u?.series[i] ?? u?.series.at(-1))?.kg, reps: (u?.series[i] ?? u?.series.at(-1))?.reps ?? e.max };
        return `<div class="serie t17" data-e="${e.id}" data-i="${i}"><span class="dos">${i + 1}</span>${e.peso ? `<label><input inputmode="decimal" data-v="kg" value="${p.kg != null ? num(p.kg) : ""}" aria-label="Kilos, serie ${i + 1}"><span class="dos">kg</span></label>` : ""}<label><input inputmode="numeric" data-v="reps" value="${p.reps}" aria-label="Repeticiones, serie ${i + 1}"><span class="dos">rep.</span></label><button data-serie aria-pressed="${!!v}" aria-label="Serie ${i + 1} hecha"><span class="marca"></span></button></div>`; }).join("");
      return `<div class="ejercicio"><a class="t20" href="#datos/${e.id}">${esc(e.n)}</a><p class="t17 dos">${esc(e.r)} repeticiones. ${esc(e.nota)}</p>${filas}${u ? `<p class="t13 dos">La última vez: ${enSeries(u.series)}</p>` : ""}</div>`; };
    return { html: `${entera && !ya ? volver("entrenar/" + s, "De una en una") : volver("entrenar", "Entrenar")}<div class="junto">${h1(x.nombre + ".")}<p class="t17 dos">${x.semanas ? esc(x.semanas[n - 1]) + ". " : ""}${esc(x.llevar ?? (x.tipo === "gimnasio" ? D.plan.llevar_gimnasio : "En la habitación, sin nada."))}</p>${x.tipo === "gimnasio" ? `<p class="t17 dos">Acaba cada serie pudiendo hacer 2 o 3 repeticiones más. Descansa minuto y medio.</p>` : ""}</div>
      <section class="pila">${ya ? `<p class="t20">Hecha hoy.</p>` : ejercicios(s).map(ficha).join("")}</section>${x.aviso ? `<p class="t13 dos">${esc(x.aviso)}</p>` : ""}`,
      pie: ya ? ["Deshacer", () => { const a = D.actividad.find(a => a.fecha === T.fecha && L.cual(D.plan, a.nota) === s); if (a?.ejercicios) aDisco("hoy.borrador", { fecha: T.fecha, s, l: Object.fromEntries(a.ejercicios.map(e => [e.id, e.series])) }); quitaActividad(x.nombre); pinta(); }] : [algo ? "Terminar" : "Hecho", () => termina(s)], neutra: ya }; },

  serie(s, x, n, b, algo) {
    const l = ejercicios(s).flatMap(e => Array.from({ length: e.serie ? L.series(e, n) : 1 }, (_, i) => ({ e, i }))), van = l.filter(({ e, i }) => b[e.id]?.[i] || saltos.has(s + e.id)).length, t = l.find(({ e, i }) => !b[e.id]?.[i] && !saltos.has(s + e.id));
    const pon = (h, pie, otra) => ({ sola: true, baja: true, html: `<div class="pila">${h}<div class="linea avance"><i style="width:${van / l.length * 100}%"></i></div></div>`, pie, otra }), toda = ["Ver toda la sesión", () => ve(`entrenar/${s}-todo`)];
    if (!algo && enSesion !== s) return pon(`<div class="junto">${h1(x.nombre + ".")}<p class="t20 dos">${x.min} minutos. ${esc(x.semanas ? x.semanas[n - 1] + ". " : "")}${esc(x.llevar ?? (x.tipo === "gimnasio" ? D.plan.llevar_gimnasio : "En la habitación, sin nada."))}</p>${x.aviso ? `<p class="t17 dos">${esc(x.aviso)}</p>` : ""}</div>`, ["Empezar", () => { enSesion = s; pinta(); }], toda);
    if (!t) return pon(`<div class="junto">${h1("Eso es todo.")}<p class="t20 dos">Guarda la sesión y listo.</p></div>`, ["Guardar", () => { enSesion = null; termina(s); }], toda);
    const { e, i } = t, k = b[e.id] ?? [], u = L.historial(D.actividad.filter(a => a.fecha < T.fecha), e.id).at(-1), p = { kg: (k.slice(0, i).filter(Boolean).at(-1) ?? u?.series[i] ?? u?.series.at(-1))?.kg, reps: (u?.series[i] ?? u?.series.at(-1))?.reps ?? e.max }, pasa = [e.serie ? "Saltar este ejercicio" : "Saltar", () => { saltos.add(s + e.id); pinta(); }];
    if (!e.serie) return pon(`<div class="junto"><p class="t13 dos">${esc(x.nombre)}</p>${h1(esc(e.n) + ".")}<p class="t20">${esc(e.r)}${e.r ? ". " : ""}<span class="dos">${esc(e.nota)}</span></p></div>`, ["Hecho", () => { marcaSerie(s, e.id, 0, { reps: 1 }); pinta(); }], pasa);
    return pon(`<div class="junto"><p class="t13 dos">${esc(x.nombre)}</p>${h1(esc(e.n) + ".")}<p class="t20">${esc(e.nota)}</p><p class="t17 dos">Serie ${i + 1} de ${L.series(e, n)}, de ${esc(e.r)}.${i ? " Descansa antes minuto y medio." : ""}${u && !i ? ` La última vez: ${enSeries(u.series)}.` : ""}</p></div><div class="serie una t20" data-e="${e.id}" data-i="${i}">${e.peso ? `<label><input inputmode="decimal" data-v="kg" value="${p.kg != null ? num(p.kg) : ""}" aria-label="Kilos"><span class="dos">kg</span></label>` : ""}<label><input inputmode="numeric" data-v="reps" value="${p.reps}" aria-label="Repeticiones"><span class="dos">rep.</span></label></div>`,
      ["Serie hecha", () => { const v = serieDe($("sitio").querySelector(".serie")); if (v) { marcaSerie(s, e.id, i, v); pinta(); } }], pasa); },

  datos(id) { const todos = [...new Map(Object.values(D.plan.sesiones).flatMap(x => x.ejercicios).filter(e => e.serie).map(e => [e.id, e])).values()], e = todos.find(x => x.id === id);
    if (!e) { const con = todos.map(x => [x, L.historial(D.actividad, x.id)]).filter(([, h]) => h.length);
      return { html: `${volver("entrenar", "Entrenar")}${h1("Tus datos.")}${con.length ? `<section>${con.map(([x, h]) => `<a class="fila t17" href="#datos/${x.id}"><span>${esc(x.n)}<span class="t13 dos">${h.length} ${h.length === 1 ? "sesión" : "sesiones"}</span></span><span class="dos">${num(L.mejor(h.at(-1)))} ${x.peso ? "kg" : "rep."}</span></a>`).join("")}</section>` : `<p class="t20 dos">Aparecerán cuando apuntes tu primera sesión.</p>`}` }; }
    const h = L.historial(D.actividad, id), a = h[0], z = h.at(-1);
    return { html: `${volver("datos", "Tus datos")}<div class="junto">${h1(esc(e.n) + ".")}${z ? `<p class="t20 dos">${L.consejo(e, h, nSemana())}</p>` : `<p class="t20 dos">Aún sin apuntar.</p>`}</div>${h.length > 1 ? `<section class="junto">${rot(e.peso ? "Peso máximo de cada sesión" : "Más repeticiones en una serie")}${curva(h.map(L.mejor))}<p class="t17">De ${num(L.mejor(a))} a ${num(L.mejor(z))} ${e.peso ? "kg" : "repeticiones"}, en ${h.length} sesiones.</p></section>` : ""}
      ${h.length ? `<section class="fechas">${rot("Sesiones")}${[...h].reverse().slice(0, 20).map(x => `<div class="fila t17"><span class="dos">${corta(x.fecha)}</span><span>${enSeries(x.series)}</span></div>`).join("")}</section>` : ""}` }; },

  comer(id) {
    if (id === "compra") { const l = lunesCompra(), q = L.compraDe(D.plan, L.necesita(D.plan, l, T.fecha), casa()), carro = D.estado.carro ?? {}, n = Object.keys(q).filter(k => carro[k]).length;
      return { html: `${volver("comer/todo", "Comer")}<div class="junto">${h1("Compra.")}<p class="t17 dos">${Object.keys(q).length ? "Para los platos de la semana, descontando lo que hay en casa." : "No falta nada para esta semana."}</p></div>${D.plan.compra.map(z => { const i = z.items.filter(x => q[x.id]); return i.length ? `<section>${rot(z.zona)}${i.map(x => `<button class="fila t17" data-item="${x.id}" aria-pressed="${!!carro[x.id]}"><span>${esc(x.n)}${q[x.id] > 1 ? ` <span class="dos" style="display:inline">× ${q[x.id]}</span>` : ""}</span><span class="marca"></span></button>`).join("")}</section>` : ""; }).join("")}
        <section class="junto">${rot("Comprueba en casa")}<p class="t17">${basicos()}</p></section><div class="junto">${D.plan.conservar.map(c => `<p class="t13 dos">${esc(c)}</p>`).join("")}</div>${n ? "" : `<button class="enlace t17" data-f="copia">Copiar la lista</button>`}`,
        ...(n ? { pie: ["Compra hecha", () => { cambiaCasa(D.plan.compra.flatMap(z => z.items).filter(i => q[i.id] && carro[i.id]).map(i => [i.id, i.r * q[i.id]])); estado(e => { delete e.carro; }); ve("comer/casa"); avisa("Guardado en casa."); }] } : {}) }; }
    if (id === "casa") return { html: `${volver("comer/todo", "Comer")}<div class="junto">${h1("En casa.")}<p class="t17 dos">Raciones, más o menos. Se restan solas cuando comes una receta.</p></div>${D.plan.compra.map(z => `<section>${rot(z.zona)}${z.items.map(i => `<div class="fila t17"><span${casa()[i.id] ? "" : ` class="dos"`}>${esc(i.n.split(",")[0])}</span><span class="cuenta"><button data-casa="${i.id}" data-n="-1" aria-label="Quitar una ración de ${esc(i.n)}">−</button><b>${casa()[i.id] ?? 0}</b><button data-casa="${i.id}" data-n="1" aria-label="Añadir una ración de ${esc(i.n)}">+</button></span></div>`).join("")}</section>`).join("")}` };
    if (id === "apuntar") return { html: `${volver("comer/todo", "Comer")}<form class="pila" id="fcomida">${h1("¿Qué has comido?")}<textarea class="t20" name="texto" rows="4" placeholder="Lentejas, pan y un yogur" aria-label="Qué has comido"></textarea><div class="ops t17" role="group" aria-label="Momento">${MOMENTOS.map(([k, t]) => `<label><input type="radio" name="momento" value="${k}"${k === L.momento(T.hora) ? " checked" : ""}><span>${t}</span></label>`).join("")}</div></form>`,
      pie: ["Guardar", () => { const f = new FormData($("fcomida")), t = f.get("texto").trim(); if (!t) return avisa("Escribe qué has comido."); come({ momento: f.get("momento"), descripcion: t, alimentos: [] }); ve("comer"); }] };
    const r = D.plan.recetas.find(x => x.id === +id);
    if (r) return { pie: ["Lo he comido", () => { const g = r.gramos; come({ momento: L.momento(T.hora), descripcion: r.nombre, receta: r.id, gastado: r.compra.filter(k => casa()[k]), alimentos: [{ nombre: r.nombre, gramos: g, por_100g: Object.fromEntries(Object.entries(r.macros).map(([k, v]) => [k, Math.round(v / g * 1000) / 10])) }] }); cambiaCasa(r.compra.map(k => [k, -1])); ve("comer"); }],
      html: `${volver("comer/todo", "Comer")}${r.foto ? `<img class="foto" src="${esc(r.foto.src)}" alt="${esc(r.nombre)}"><a class="t13 dos" href="${esc(r.foto.enlace)}" target="_blank" rel="noopener">${esc(r.foto.credito)}</a>` : ""}<div class="junto">${h1(esc(r.nombre) + ".")}<p class="t17 dos">${r.tiempo}. ${r.proteina} g de proteína. Una ración.</p></div><section>${rot("Ingredientes")}<ul class="t17 junto">${r.ingredientes.map(i => `<li>${esc(i)}</li>`).join("")}</ul></section><ol class="t20">${r.pasos.map(p => `<li>${esc(p)}</li>`).join("")}</ol><section class="junto">${rot("Para cambiarlo")}<p class="t17">${esc(r.cambios)}</p></section>` };
    const hoyP = L.plato(D.plan, T.fecha);
    if (id !== "todo" && hoyP && !comido()) return { sola: true, baja: true, html: `<div class="pila"><div class="junto">${h1(esc(hoyP.nombre) + ".")}<p class="t20 dos">${hoyP.tiempo}.${hoyP.compra.every(k => casa()[k]) ? " Tienes todo en casa." : ""}</p></div><div class="linea"></div></div>`, pie: ["Ver la receta", () => ve("comer/" + hoyP.id)], otra: ["Otra cosa, despensa y compra", () => ve("comer/todo")] };
    const l = lunesCompra();
    return { html: `<div class="junto">${h1("Comer.")}<p class="t17 dos">Un plato pensado cada día laborable. El resto, como siempre.</p></div><section class="semana">${[0, 1, 2, 3, 4].map(i => { const f = L.suma(l, i), p = L.plato(D.plan, f); return p ? `<a class="fila t17" href="#comer/${p.id}"><span class="${f === T.fecha ? "hoy" : "dos"}">${L.DIAS[i].slice(0, 3)} ${+f.slice(8)}</span><span>${esc(p.nombre)}</span></a>` : ""; }).join("")}</section>
      <section>${rot("Hoy he comido")}${D.comidas.filter(c => c.fecha === T.fecha).map(c => `<div class="fila t17"><span>${esc(c.descripcion)}<span class="t13 dos">${MOMENTOS.find(m => m[0] === c.momento)?.[1] ?? ""}</span></span>${c.fuente === "app" ? `<button class="dos" data-borra="${esc(c.hora)}" data-que="${esc(c.descripcion)}">Quitar</button>` : ""}</div>`).join("")}<a class="fila t17" href="#comer/apuntar"><span>Apuntar otra cosa</span><span class="dos">Escribir</span></a></section>
      <section>${rot("Despensa")}<a class="fila t17" href="#comer/casa"><span>Lo que hay en casa</span><span class="dos">${Object.keys(casa()).length || "Vacío"}</span></a><a class="fila t17" href="#comer/compra"><span>Lista de la compra</span><span class="dos">${Object.keys(L.compraDe(D.plan, L.necesita(D.plan, l, T.fecha), casa())).length || "Nada"}</span></a></section><section>${rot("Todas las recetas")}${D.plan.recetas.map(p => `<a class="fila t17" href="#comer/${p.id}"><span>${esc(p.nombre)}${p.id === D.plan.desayuno ? `<span class="t13 dos">Buen desayuno</span>` : ""}</span><span class="dos">${p.tiempo}</span></a>`).join("")}</section>` }; },

  salud(id) {
    if (D.salud === undefined) { traeSalud(); return { html: `${h1("Salud.")}<p class="t20 dos">Un momento.</p>` }; }
    if (!D.salud) { D.salud = undefined; return { html: `<div class="junto">${h1("Salud.")}<p class="t20 dos">No he podido leer los datos. Vuelve a entrar en un rato.</p></div>` }; }
    const de = k => D.salud[k].filter(x => !L.SALUD.find(s => s[0] === k)[3] || x.fecha < T.fecha), en = (k, v, u) => k === "sueno_min" ? `${Math.floor(Math.round(v) / 60)} h ${Math.round(v) % 60} min` : `${num(v, k === "peso_kg" ? 1 : 0)}${u ? " " + u : ""}`;
    const s = L.SALUD.find(x => x[0] === id);
    if (s) { const l = de(id), z = l.at(-1), u = z ? l.filter(x => L.entre(x.fecha, z.fecha) < 30) : [], m = z && L.media7(l, z.fecha), antes = z && L.media7(l, L.suma(z.fecha, -7));
      return { html: `${volver("salud", "Salud")}<div class="junto">${h1(s[1] + ".")}<p class="t20 dos">${!z ? "Aún no hay datos." : m == null ? `${en(id, z.v, s[2])} el ${corta(z.fecha)}.` : `${en(id, m, s[2])} de media${L.entre(z.fecha, T.fecha) > 7 ? `, hasta el ${corta(z.fecha)}` : ""}${antes == null ? "." : `. La semana anterior, ${en(id, antes, s[2])}.`}`}</p></div>${u.length > 1 ? `<section class="junto">${rot("Últimos 30 días con datos")}${curva(u.map(x => x.v))}<p class="t17">Entre ${en(id, Math.min(...u.map(x => x.v)), s[2])} y ${en(id, Math.max(...u.map(x => x.v)), s[2])}.</p></section>` : ""}
        ${u.length ? `<section class="fechas">${rot("Por día")}${[...u].reverse().slice(0, 14).map(x => `<div class="fila t17"><span class="dos">${corta(x.fecha)}</span><span>${en(id, x.v, s[2])}</span></div>`).join("")}</section>` : ""}` }; }
    const con = L.SALUD.map(x => [x, de(x[0])]).filter(([, l]) => l.length && L.entre(l.at(-1).fecha, T.fecha) < 90), ult = con.filter(([x]) => x[0] !== "peso_kg").map(([, l]) => l.at(-1).fecha).sort().at(-1), viejo = !ult || L.entre(ult, T.fecha) > 3;
    return { html: `<div class="junto">${h1("Salud.")}<p class="t17 dos">${viejo ? `${ult ? `Del iPhone, datos hasta el ${corta(ult)}. ` : ""}Muse los traerá cada noche, al cerrar el día.` : "Medias de siete días. Un día suelto no dice nada."}</p></div><section>${con.map(([x, l]) => { const m = L.media7(l, T.fecha), z = l.at(-1);
      return `<a class="fila t17" href="#salud/${x[0]}"><span>${x[1]}<span class="t13 dos">${m == null ? `Último, ${corta(z.fecha)}${z.fecha.slice(0, 4) === T.fecha.slice(0, 4) ? "" : " de " + z.fecha.slice(0, 4)}` : "Media de 7 días"}</span></span><span class="dos">${en(x[0], m ?? z.v, x[2])}</span></a>`; }).join("")}</section>` }; },

  libros(id) {
    const b = D.libros.find(x => x.id === id), sabe = new Set(D.libros.map(x => L.idLibro(x.titulo))), idea = D.plan.libros.find(x => L.idLibro(x.titulo) === id);
    if (b) { const p = L.pagina(b, D.ratos), fin = b.estado === "terminado";
      return { html: `${volver("libros", "Libros")}<div class="junto">${h1(esc(b.titulo) + ".")}<p class="t17 dos">${esc(b.autor)}. ${fin ? "Terminado" : `Página ${p} de ${b.paginas}`}</p></div>${fin ? "" : `<div class="linea avance"><i style="width:${Math.min(100, p / b.paginas * 100)}%"></i></div><form class="pila" id="fpagina"><label class="kilos t20"><span class="dos">Voy por la página</span><input name="pagina" inputmode="numeric" aria-label="Página"></label></form>`}
        <form class="pila" id="fresena">${rot("Reseña")}<div class="ops estrellas t17" role="group" aria-label="Estrellas">${[1, 2, 3, 4, 5].map(n => `<label><input type="radio" name="estrellas" value="${n}"${Math.round(b.estrellas) === n ? " checked" : ""}><span>${n} ★</span></label>`).join("")}</div><textarea class="t20" name="review" rows="4" placeholder="Qué te ha parecido" aria-label="Reseña">${esc(b.review)}</textarea></form>
        <button class="enlace t17" data-f="resena">Guardar reseña</button>${fin ? "" : `<button class="enlace t17" data-f="terminado">Lo he terminado</button><button class="enlace t17" data-f="dejado">${b.estado === "pausado" ? "Retomarlo" : "Dejarlo aparcado"}</button>`}`,
        ...(fin ? {} : { pie: ["Guardar página", () => { const n = numero($("fpagina").elements.pagina.value); if (!(Number.isInteger(n) && n > 0 && n <= b.paginas)) return avisa(`Escribe una página entre 1 y ${b.paginas}.`); lee(b, n); ve("libros"); }] }) }; }
    if (id === "nuevo" || idea) return { html: `${volver("libros", "Libros")}<form class="pila" id="flibro">${h1(idea ? "Empezar este libro." : "Un libro nuevo.")}${[["titulo", "Título", idea?.titulo], ["autor", "Autor", idea?.autor], ["paginas", "Páginas de tu edición", ""]].map(([k, t, v]) => `<label class="t17"><span class="dos">${t}</span><input type="text" name="${k}"${k === "paginas" ? ` inputmode="numeric"` : ""} value="${esc(v)}"></label>`).join("")}</form>${idea ? `<p class="t17 dos">${esc(idea.por)}</p><a class="enlace t17" href="${esc(idea.enlace)}" target="_blank" rel="noopener">Ver el libro</a>` : ""}`,
      pie: ["Empezar", () => { const f = new FormData($("flibro")), t = f.get("titulo").trim(), a = f.get("autor").trim(), n = numero(f.get("paginas")), k = L.idLibro(t); if (!t || !a || !(Number.isInteger(n) && n > 0)) return avisa("Faltan el título, el autor o las páginas."); if (D.libros.some(x => x.id === k)) return avisa("Ese libro ya está.");
        const x = { id: k, titulo: t, autor: a, paginas: n, formato: "papel", empezado: T.fecha, pagina_inicio: 0, estado: "leyendo", terminado: null, estrellas: null, review: "", citas: [], nota: "" }; D.libros.push(x); anade("datos/libros/libros.json", x, `Libro nuevo: ${t}`); ve("libros"); }] };
    const act = D.libros.filter(x => x.estado === "leyendo"), otros = D.libros.filter(x => x.estado !== "leyendo"), l = D.plan.libros.filter(x => !sabe.has(L.idLibro(x.titulo)));
    const uno = x => `<a class="fila t17" href="#libros/${x.id}"><span>${esc(x.titulo)}<span class="t13 dos">${esc(x.autor)}${x.review ? `. ${esc(x.review)}` : ""}</span></span><span class="dos">${x.estado === "leyendo" ? `${L.pagina(x, D.ratos)} / ${x.paginas}` : x.estrellas ? `${num(x.estrellas)} ★` : x.estado === "pausado" ? "Aparcado" : ""}</span></a>`;
    return { html: `${h1("Libros.")}<section>${rot("Leyendo")}${act.map(uno).join("")}${leer()}</section>${otros.length ? `<section>${rot("Tu biblioteca")}${otros.map(uno).join("")}</section>` : ""}<section>${rot(act.length ? "Después, uno cada vez" : "Para empezar")}${l.slice(0, act.length ? 8 : 3).map(x => `<a class="fila t17" href="#libros/${L.idLibro(x.titulo)}"><span>${esc(x.titulo)}<span class="t13 dos">${esc(x.autor)}. ${esc(x.por)}</span></span></a>`).join("")}<a class="fila t17" href="#libros/nuevo"><span>Otro libro</span><span class="dos">Añadir</span></a></section>` }; },

  cierre() { const c = D.cierre;
    return { html: `${volver("hoy", "Hoy")}<div class="junto">${h1(c ? "Día cerrado." : "Repasa el día con Muse.")}<p class="t20 dos">${c ? "Buenas noches." : "Cinco minutos. Dile: «cerramos el día». Al acabar, aprueba el guardado y aparecerá aquí."}</p></div>${c ? `<p class="t20" style="white-space:pre-line">${esc(c.texto)}</p>` : `<a class="accion t17" href="https://muse.ai" target="_blank" rel="noopener">Abrir Muse</a><section class="junto">${rot("Te preguntará")}<ul class="t17 junto"><li>Qué ha ido bien</li><li>Qué ha costado</li><li>Qué has comido y cuánto has leído</li><li>Qué quieres cuidar mañana</li></ul></section><form class="junto" id="fcierre">${rot("Si no aparece, pega su resumen")}<textarea class="t20" name="texto" rows="5" placeholder="Pégalo aquí al acabar" aria-label="Resumen de Muse"></textarea></form><button class="enlace t17" data-f="cierra">Guardar resumen</button>`}` }; },

  ajustes(m) { const a = deDisco(CLAVE);
    return { sola: true, html: `<form class="pila" id="conecta"><div class="junto">${h1("Conectar.")}<p class="t17 dos">${esc(m || "Una sola vez. La clave se queda en este móvil.")}</p></div><label class="t17"><span class="dos">Repositorio</span><input type="text" name="repo" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="usuario/repositorio" value="${esc(a?.repo ?? "")}" required></label><label class="t17"><span class="dos">Clave de GitHub</span><input type="password" name="token" autocomplete="off" required></label><button class="accion t17">Conectar</button></form>`, sinBarra: true }; }
};
const MOMENTOS = [["desayuno", "Desayuno"], ["media_manana", "Media mañana"], ["comida", "Comida"], ["merienda", "Merienda"], ["cena", "Cena"], ["picoteo", "Picoteo"]];
const numero = t => { t = String(t ?? "").trim().replace(",", "."); return t === "" ? NaN : Number(t); };
const enSeries = l => { const t = l.map(x => x.kg ? `${num(x.kg)} kg × ${x.reps}` : `${x.reps}`); return t.length > 1 && t.every(x => x === t[0]) ? `${t.length} de ${t[0]}` : t.join(" · "); };
const corta = f => `${+f.slice(8)} ${L.enPalabras(f).split(" ").at(-1).slice(0, 3)}`;
/** Leer por la noche: hecho, o «Hoy no» sin más explicaciones. */
function leer() { const si = hecho("lectura"), no = !si && saltado("lectura"), b = leyendo();
  return `<div class="fila t17"><span>Leer una página${b ? `<span class="t13 dos">${esc(b.titulo)}</span>` : ""}</span><span class="cuenta">${si ? "" : `<button class="dos" data-f="${no ? "silee" : "nolee"}">${no ? "Hoy no. Cambiar" : "Hoy no"}</button>`}${no ? "" : `<button data-hab="lectura" aria-pressed="${si}" aria-label="Leer una página"><span class="marca"></span></button>`}</span></div>`; }
function lee(b, n) { const r = { fecha: T.fecha, hora: T.hora, libro: b.id, pagina: n }; D.ratos.push(r); anade(`datos/libros/${mes()}.json`, r, `Lectura ${T.fecha}`); if (!hecho("lectura")) habito("lectura", true); }
function cambiaLibro(id, c, m) { Object.assign(D.libros.find(b => b.id === id), c); guarda("datos/libros/libros.json", t => JSON.stringify(JSON.parse(t).map(b => b.id === id ? { ...b, ...c } : b), null, 2) + "\n", m); }
const resena = () => { const f = new FormData($("fresena")); return { estrellas: f.get("estrellas") ? +f.get("estrellas") : null, review: f.get("review").trim() }; };
/** Una línea de pocos puntos: la forma basta, las cifras van debajo. */
function curva(v) { const a = Math.min(...v), b = Math.max(...v), W = 320, H = 72, p = v.map((x, i) => [6 + i * (W - 12) / (v.length - 1), b === a ? H / 2 : H - 8 - (x - a) / (b - a) * (H - 16)]);
  return `<svg class="curva" viewBox="0 0 ${W} ${H}" role="img" aria-label="De ${num(v[0])} a ${num(v.at(-1))}"><polyline points="${p.map(x => x.map(y => y.toFixed(1)).join()).join(" ")}"/><circle cx="${p.at(-1)[0]}" cy="${p.at(-1)[1]}" r="5"/></svg>`; }
const leyendo = () => D.libros.find(b => b.estado === "leyendo");
const lunesCompra = () => { const l = L.lunes(T.fecha); return l < D.plan.inicio ? D.plan.inicio : L.diaSemana(T.fecha) > 4 ? L.suma(l, 7) : l; };   // el fin de semana se compra para la siguiente
const basicos = () => { const s = new Set(); for (let i = 0; i < 5; i++) L.plato(D.plan, L.suma(lunesCompra(), i))?.basicos.split(", ").forEach(b => s.add(b)); const t = [...s].join(", "); return t ? t[0].toUpperCase() + t.slice(1) + "." : ""; };
/* Las series se guardan en el móvil mientras entrenas y suben juntas al terminar */
const borrador = s => { const g = deDisco("hoy.borrador"); return g?.fecha === T.fecha && g.s === s ? g.l : {}; };
function marcaSerie(s, id, i, v) { const l = borrador(s); (l[id] ??= [])[i] = v; aDisco("hoy.borrador", { fecha: T.fecha, s, l }); }
function termina(s) { const x = D.plan.sesiones[s], b = borrador(s), ej = ejercicios(s).filter(e => e.serie).map(e => ({ id: e.id, series: (b[e.id] ?? []).filter(Boolean) })).filter(e => e.series.length);
  const ev = D.agenda.find(e => e.fecha === T.fecha && e.estado !== "cancelado" && L.cual(D.plan, e.titulo) === s);
  apunta({ fecha: T.fecha, hora: ev?.inicio ?? "", tipo: x.tipo, duracion_min: x.min, intensidad: x.intensidad ?? "media", nota: x.nombre, ...(ej.length ? { ejercicios: ej } : {}), ...(ev?.id ? { agenda_id: ev.id } : {}) }); aDisco("hoy.borrador", null); ve("hoy"); }

/* ---------- Moverse ---------- */
const MENU = [["hoy", "Hoy"], ["evangelio", "Evangelio"], ["informe", "Informe"], ["entrenar", "Entrenar"], ["semana", "Semana"], ["comer", "Comer"], ["libros", "Libros"], ["salud", "Salud"], ["cierre", "Conversar"]];
let antes = "hoy", enSesion = null; const saltos = new Set();
const ve = h => { if (location.hash === "#" + h) pinta(); else location.hash = h; };
let mensajeAjustes = "";
function pinta(sigue) {
  let [z, a] = location.hash.slice(1).split("/"); if (!D) z = "ajustes"; else if (!P[z] || z === "serie") z = "hoy"; if (z !== "menu") antes = location.hash.slice(1) || "hoy";
  T = ahora(); const v = P[z](z === "ajustes" ? mensajeAjustes : a), y = scrollY;
  $("sitio").innerHTML = `<section class="vista${v.sola ? " sola" : ""}${v.baja ? " baja" : ""}"${sigue ? ` style="animation:none"` : ""}>${sinRed && ["hoy", "dia"].includes(z) ? `<p class="t13 dos">Sin conexión. Ves la última copia.</p>` : ""}${v.html}</section>${v.pie ? `<div class="pie">${v.otra ? `<button class="enlace t17" id="otra">${v.otra[0]}</button>` : ""}<button class="accion t17" id="pie"${v.neutra ? ` style="background:var(--neutro);color:var(--tinta)"` : ""}>${v.pie[0]}</button></div>` : ""}`;
  if (v.pie) $("pie").onclick = v.pie[1]; if (v.otra) $("otra").onclick = v.otra[1];
  $("icono").hidden = !D; $("icono").setAttribute("aria-expanded", z === "menu"); $("icono").setAttribute("aria-label", z === "menu" ? "Cerrar el menú" : "Menú");
  if (sigue) scrollTo(0, y); else { scrollTo(0, 0); $("sitio").querySelector("[tabindex='-1']")?.focus({ preventScroll: true }); }
}
let reloj = 0; function avisa(t) { $("aviso").textContent = t; $("aviso").hidden = false; clearTimeout(reloj); reloj = setTimeout(() => $("aviso").hidden = true, 5000); }

const F = {
  avisos() { activaAvisos(); },
  justo() { justo = true; aDisco("hoy.justo", T.fecha); }, entero() { justo = false; aDisco("hoy.justo", null); },
  paseo() { apunta({ fecha: T.fecha, hora: "", tipo: "caminar", duracion_min: 10, intensidad: "suave", nota: "Paseo corto" }); }, sinpaseo() { quitaActividad("Paseo corto"); },
  hombro() { const quita = conBrazo(), f = T.fecha; estado(e => { if (quita) e.hombro = { desde: f }; else delete e.hombro; }); avisa(quita ? "Quitados." : "Vuelven a tus sesiones."); },
  nolee() { salta("lectura"); }, silee() { salta("lectura", false); },
  resena() { const id = location.hash.split("/")[1]; cambiaLibro(id, resena(), `Reseña: ${id}`); avisa("Guardada."); },
  terminado() { const id = location.hash.split("/")[1], b = D.libros.find(x => x.id === id), r = resena(); if (L.pagina(b, D.ratos) < b.paginas) lee(b, b.paginas); cambiaLibro(id, { ...r, estado: "terminado", terminado: T.fecha }, `Libro terminado: ${id}`); },
  dejado() { const id = location.hash.split("/")[1], b = D.libros.find(x => x.id === id); cambiaLibro(id, { estado: b.estado === "pausado" ? "leyendo" : "pausado" }, `Libro: ${id}`); },
  cierra() { const t = new FormData($("fcierre")).get("texto").trim(); if (!t) return avisa("Pega antes el resumen."); D.cierre = { fecha: T.fecha, fuente: "muse", texto: t }; const c = D.cierre; guarda(`datos/cierres/${T.fecha}.json`, () => JSON.stringify(c, null, 2) + "\n", `Cierre ${T.fecha}`); },
  copia() { const q = L.compraDe(D.plan, L.necesita(D.plan, lunesCompra(), T.fecha), casa()), t = D.plan.compra.flatMap(z => z.items).filter(i => q[i.id]).map(i => i.n + (q[i.id] > 1 ? ` × ${q[i.id]}` : "")).join("\n"); navigator.clipboard.writeText(t).then(() => avisa("Copiada."), () => avisa("No se ha podido copiar.")); }
};
$("icono").addEventListener("click", () => ve(location.hash === "#menu" ? antes : "menu"));
$("sitio").addEventListener("click", ev => {
  const b = ev.target.closest("button"); if (!b) return; const d = b.dataset;
  if (d.hab) habito(d.hab, !hecho(d.hab));
  else if (d.paso) { const s = location.hash.split("/")[1].split("-")[0]; marcaSerie(s, d.paso, 0, borrador(s)[d.paso]?.[0] ? null : { reps: 1 }); }
  else if ("serie" in d) { const s = location.hash.split("/")[1].split("-")[0], f = b.closest(".serie"), { e, i } = f.dataset; if (borrador(s)[e]?.[i]) marcaSerie(s, e, +i, null); else { const v = serieDe(f); if (!v) return; marcaSerie(s, e, +i, v); } }
  else if (d.item) { const si = !D.estado.carro?.[d.item]; estado(e => { e.carro ??= {}; if (si) e.carro[d.item] = 1; else delete e.carro[d.item]; }); }
  else if (d.casa) cambiaCasa([[d.casa, +d.n]]);
  else if (d.borra != null) { const es = c => c.fecha === T.fecha && c.fuente === "app" && c.hora === d.borra && c.descripcion === d.que, c = D.comidas.find(es); D.comidas = D.comidas.filter(x => !es(x)); guarda(`datos/comidas/${mes()}.json`, t => lista(JSON.parse(t || "[]").filter(x => !es(x))), `Comida corregida ${T.fecha}`); if (c?.gastado?.length) cambiaCasa(c.gastado.map(k => [k, 1])); }
  else if (d.f) F[d.f](); else return;
  pinta(true); });
/** Lo escrito en una serie; null, con aviso, si no son números. */
function serieDe(f) { const kg = f.querySelector("[data-v=kg]"), r = numero(f.querySelector("[data-v=reps]").value), k = kg ? numero(kg.value) : 0;
  if (!(Number.isInteger(r) && r > 0 && r < 200) || !(k >= 0 && k < 500)) { avisa(kg && Number.isNaN(k) ? "Escribe los kilos de la serie." : "Escribe la serie con números."); return null; } return { ...(kg ? { kg: k } : {}), reps: r }; }
$("sitio").addEventListener("change", ev => { const f = ev.target.closest(".serie"); if (!f) return; const s = location.hash.split("/")[1].split("-")[0], { e, i } = f.dataset; if (borrador(s)[e]?.[i]) { const v = serieDe(f); if (v) marcaSerie(s, e, +i, v); } });
$("sitio").addEventListener("submit", async ev => { ev.preventDefault(); if (ev.target.id !== "conecta") return $("pie")?.click(); const f = new FormData(ev.target), a = { repo: f.get("repo").trim(), token: f.get("token").trim() }; if (await conecta(a)) aDisco(CLAVE, a); });
async function conecta(a) { claves = a; gh = LOCAL ? deCopia(LOCAL) : cliente(a); try { await carga(); if (location.hash === "#ajustes") history.replaceState(null, "", location.pathname + location.search); pinta(); if (puedeAvisar() && Notification.permission === "granted") apuntaMovil().catch(() => {}); return true; } catch (e) { mensajeAjustes = e.message; pinta(); return false; } }
addEventListener("hashchange", () => pinta());
addEventListener("pagehide", vuelca);
let vista = Date.now();
document.addEventListener("visibilitychange", async () => { if (document.hidden) { vista = Date.now(); return vuelca(); } if (!D || pendientes || cambios.length || Date.now() - vista < 60000) return;
  const dia = T.fecha; try { await carga(); } catch { return; } if (T.fecha !== dia) { justo = false; history.replaceState(null, "", location.pathname + location.search); } if (!document.activeElement?.matches("input,textarea")) pinta(T.fecha === dia); });
const g = deDisco(CLAVE) ?? (deDisco("tracker.ajustes")?.token ? deDisco("tracker.ajustes") : null); if (LOCAL || g)   // en el navegador donde ya uses el tracker, vale la misma clave
  conecta(g); else pinta();
if (!LOCAL && "serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
