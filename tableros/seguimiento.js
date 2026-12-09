/* Tablero de pauta de CESDE: lectura, homologación y render. La capa visual está en assets/ds. */
const SHEET_ID = '1daVCWDInj2EwLSxMa2wVJkz2mpjnrBlCyE85BQwT6FY';
// Lo que no sale de la hoja: el periodo de Técnicos, desde cuándo se leen los datos y cómo se llaman las cosas.
const CFG = {
  periodo: '2027-1', formPer: 'Técnicos', inicio: '2026-10-01', fin: '2027-02-28',
  datos: '2026-08-01',                       // los datos se piden desde aquí (el CRM del periodo arranca en agosto)
  formaciones: ['Técnicos', 'Empresas'],     // las que entran en los KPI; lo demás va a su sección
  fuentePauta: 'Pauta', metasFuente: ['Pauta', 'Orgánico', 'Comfama', 'Eventos'],
  medioRuta: 'Ruta', todos: 'Todos los programas', sinCruce: 'Sin cruce', otras: 'Orgánico y otras fuentes',
};
// La inversión es siempre la columna "Inversión cliente" (J); el resto de columnas de dinero no se piden.
// Se agrega en Google (group by) para no bajar decenas de miles de filas.
const SRC = {
  pauta: { sheet: 'PAUTA_DIARIA', tq: `select A,E,F,G,H,sum(J),sum(K) where A >= date '${CFG.datos}' group by A,E,F,G,H` },
  metas: { sheet: 'PRESUPUESTO_Y_METAS', tq: 'select A,B,C,D,E,F,G,H,I,J,L' },
  leads: { sheet: 'CRM_LEADS', tq: `select A,C,D,E,F,G,H,sum(M) where A >= '${CFG.datos}' group by A,C,D,E,F,G,H` },
  deals: { sheet: 'CRM_DEALS', tq: `select A,C,D,E,F,G,H,sum(N) where A >= '${CFG.datos}' group by A,C,D,E,F,G,H` },
  mat:   { sheet: 'MATRICULAS', tq: `select A,D,E,F,G,I,J,K,sum(O),sum(P) where A >= '${CFG.datos}' group by A,D,E,F,G,I,J,K` },
};
const MESES = ['','ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
const MEDIOS = [['Facebook Ads','Meta',ADC.c.meta],['Google Adwords','Google',ADC.c.google],['TikTok Ads','TikTok',ADC.c.tiktok],['Programática','Programática',ADC.c.prog]];
const MEDIO_LBL = Object.fromEntries(MEDIOS.map(m => [m[0], m[1]]));
const lblMedio = k => k === CFG.otras ? k : (MEDIO_LBL[k] || k);
const FUENTES = ['Pauta', 'Orgánico', 'Otras fuentes'];
const FU_COLOR = {'Pauta':ADC.c.sumi, 'Orgánico':ADC.c.organico, 'Otras fuentes':ADC.c.borde};
const FU_TAG = {'Pauta':'tag-pau', 'Orgánico':'tag-org', 'Otras fuentes':'tag-otr'};
const FORM_TAG = {'Técnicos':'tag-pre', 'Empresas':'tag-pos'};

let META_TOTAL = true, QUICK = 'p', EVO = 'mes', MEDIO_VISTA = 'form';
let RAW = [], METAS = [], RUTA = [], MFU = [], EC = [], EC_METAS = [], PROG_CRM = {}, MED_CRM = {};
let ULT = {pauta:'', lead:'', liq:''};
let ENT = [], SORT = {col:'inv', dir:-1}, OPEN = {}, OPEN_FORM = {}, OPEN_EVO = {}, CHART = null, CHART_INV = null, CHART_MAT = null, CHART_FU = null, CHART_FU2 = null, CHART_RUTA = null;

// ── Parsers y formato ─────────────────────────────────────────────────────────
const t = v => String(v ?? '').trim();
// Sumas que devuelve Google (punto decimal) y metas (puntos de miles: "11.974.922")
function numA(v){ if(typeof v === 'number') return isFinite(v) ? v : 0; const x = parseFloat(t(v).replace(/\s/g,'')); return isFinite(x) ? x : 0 }
function numM(v){ if(typeof v === 'number') return isFinite(v) ? v : 0; let s = t(v).replace(/[$\s%]/g,''); if(!s) return 0;
  s = s.indexOf(',') >= 0 ? s.replace(/\./g,'').replace(',','.') : s.replace(/\./g,''); return parseFloat(s) || 0 }
function iso(v){ const s = String(v||''), m = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if(m) return `${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;
  const i = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  return i ? `${i[1]}-${i[2].padStart(2,'0')}-${i[3].padStart(2,'0')}` : '' }
function norm(s){ return String(s||'').trim().toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g,'') }
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const fCOP = n => (n === null || n === undefined || !isFinite(n)) ? '—' : '$' + Math.round(n).toLocaleString('es-CO');
const fM = n => (n === null || n === undefined || !isFinite(n)) ? '—' : Math.abs(n) >= 1e6 ? '$' + (n/1e6).toLocaleString('es-CO',{maximumFractionDigits:1}) + ' M' : fCOP(n);
const fN = n => (n === null || n === undefined || !isFinite(n)) ? '—' : (Math.abs(n) < 10 && n % 1 ? n.toLocaleString('es-CO',{maximumFractionDigits:1}) : Math.round(n).toLocaleString('es-CO'));
const fP = n => (n === null || n === undefined || !isFinite(n)) ? '—' : (n*100).toLocaleString('es-CO',{maximumFractionDigits:1}) + '%';
const div = (a,b) => b ? a/b : null;
const fDate = s => { const p = s.split('-'); return `${+p[2]} ${MESES[+p[1]]}` };
const fDateY = s => `${fDate(s)} ${s.slice(0,4)}`;
function days(a,b){ return Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1 }
function addDays(s,n){ const d = new Date(Date.parse(s) + n*864e5); return d.toISOString().slice(0,10) }
function weekStart(s){ const d = new Date(Date.parse(s)); const w = (d.getUTCDay() + 6) % 7; return addDays(s, -w) }
const monthEnd = ym => addDays(new Date(Date.UTC(+ym.slice(0,4), +ym.slice(5,7), 1)).toISOString().slice(0,10), -1);
const todayISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset()*6e4).toISOString().slice(0,10) };
const mesLbl = k => MESES[+k.slice(5,7)].replace(/^./, c => c.toUpperCase()) + ' ' + k.slice(0,4);
function cls(p){ return p === null ? 't-mute' : p >= .8 ? 't-pos' : p >= .5 ? 't-mid' : 't-neg' }
function bgc(p){ return p >= .8 ? 'bg-pos' : p >= .5 ? 'bg-mid' : 'bg-neg' }
function difCls(d){ return d === null ? 't-mute' : Math.abs(d) <= .1 ? 't-pos' : Math.abs(d) <= .25 ? 't-mid' : 't-neg' }
// Un avance se juzga contra el ritmo esperado cuando hay: llevar 44 % a 46 % esperado es ir al día
const clsR = (p, rit) => p === null ? 't-mute' : rit ? cls(p / rit) : cls(p);
const bgR = (p, rit) => p === null ? '' : rit ? bgc(p / rit) : bgc(p);
// La inversión se juzga por cercanía al ritmo (ni muy abajo ni muy arriba)
const clsI = (p, rit) => p === null ? 't-mute' : rit ? difCls(p / rit - 1) : cls(p);

// ── Clasificación ────────────────────────────────────────────────────────────
const KPI = f => CFG.formaciones.includes(f);
const fuG = s => s === CFG.fuentePauta ? 'Pauta' : s === 'Orgánico' ? 'Orgánico' : s === CFG.sinCruce ? 'Sin cruce' : 'Otras fuentes';
// UGC/EGC y las campañas de branding no entran en este tablero: ni su inversión ni su presupuesto
const fuera = x => /^UGC/.test(norm(x.medio)) || /^BRANDING/.test(norm(x.pk));

// ── Carga (CSV de gviz en la web; JSONP al abrir el archivo local, donde no hay CORS) ──
let SEQ = 0;
function gvizRows(res){
  if(res?.status !== 'ok' || !res.table) throw new Error('Respuesta inválida de Google Sheets');
  const cols = res.table.cols || [];
  return (res.table.rows || []).map(row => cols.map((col, i) => { const c = row.c?.[i];
    if(!c || c.v === null || c.v === undefined) return '';
    if(col.type === 'date' || col.type === 'datetime'){ const m = String(c.v).match(/^Date\((\d+),(\d+),(\d+)/); if(m) return `${m[1]}-${+m[2]+1}-${m[3]}`; if(c.f) return c.f }
    return c.v }));
}
function fetchTab(src){ return location.protocol.startsWith('http') ? fetchCSV(src) : fetchJSONP(src) }
function fetchCSV({sheet, tq}){ return new Promise((ok, ko) => {
  const u = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&headers=1&sheet=${encodeURIComponent(sheet)}${tq ? '&tq=' + encodeURIComponent(tq) : ''}&_=${Date.now()}`;
  Papa.parse(u, {download:true, header:false, skipEmptyLines:true, complete: r => ok(r.data.slice(1)), error: ko }) }) }
function fetchJSONP({sheet, tq}){ return new Promise((ok, ko) => {
  const cb = `__cesde_${Date.now()}_${++SEQ}`, s = document.createElement('script');
  const to = setTimeout(() => { cleanup(); ko(new Error('timeout')) }, 60000);
  const cleanup = () => { clearTimeout(to); s.remove(); delete window[cb] };
  window[cb] = r => { cleanup(); try{ ok(gvizRows(r)) } catch(e){ ko(e) } };
  const u = new URL(`https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq`);
  u.searchParams.set('tqx', `out:json;responseHandler:${cb}`); u.searchParams.set('sheet', sheet); u.searchParams.set('headers', '1'); u.searchParams.set('_', Date.now());
  if(tq) u.searchParams.set('tq', tq);
  s.src = u.toString(); s.async = true; s.onerror = () => { cleanup(); ko(new Error('red')) }; document.head.appendChild(s) }) }

function load(){
  document.getElementById('loading').style.display = 'flex';
  document.getElementById('ld-msg').textContent = 'Cargando datos...';
  Promise.all(['pauta','metas','leads','deals','mat'].map(k => fetchTab(SRC[k]))).then(([pa, me, le, de, ma]) => {
    build(pa, me, le, de, ma); prepare();
    const tm = new Date().toLocaleString('es-CO', {day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'});
    document.getElementById('last-upd').textContent = 'Datos cargados: ' + tm;
    document.getElementById('last-upd-side').textContent = tm;
    document.getElementById('loading').style.display = 'none';
    window.__listo = true;
  }).catch(e => { console.error(e); document.getElementById('ld-msg').textContent = 'No se pudo leer la hoja de CESDE. Prueba actualizar en un momento.'; window.__error = String(e) });
}

function build(pa, me, le, de, ma){
  RAW = []; METAS = []; RUTA = []; MFU = []; EC = []; EC_METAS = []; PROG_CRM = {}; MED_CRM = {}; ULT = {pauta:'', lead:'', liq:''};
  CFG.formaciones.forEach(f => { PROG_CRM[f] = new Set(); MED_CRM[f] = new Set() });
  // el medio de una fila de CRM es su fuente si es pauta; lo demás va en un solo renglón de "otras fuentes"
  const mk = (src, medio, fu) => src === 'p' || fu === CFG.fuentePauta ? medio : CFG.otras;
  // PAUTA_DIARIA: Fecha | Formación | Sede | Programa | Medio | Inversión cliente | Leads
  pa.forEach(x => { const d = iso(x[0]); if(!d) return;
    const r = { src:'p', d, form:t(x[1]), sede:t(x[2]), pk:t(x[3]), medio:t(x[4]), inv:numA(x[5]), lp:numA(x[6]) }; if(fuera(r)) return;
    if(!KPI(r.form)){ EC.push(r); return }
    r.mk = r.medio; RAW.push(r); if(r.inv && d > ULT.pauta) ULT.pauta = d });
  // CRM_LEADS: Fecha | Periodo | Formación | Sede | Programa | Fuente CRM | Fuente agrupada | Leads
  // CRM_DEALS: igual, con Fases en vez de Leads. MATRICULAS: Fecha liquidación | Periodo | Formación | Sede | Programa | Cruce | Fuente CRM | Fuente agrupada | Liquidaciones | Matrículas
  const crm = (rows, src, f) => rows.forEach(x => { const d = iso(x[0]); if(!d) return;
    const r = { src, d, per:t(x[1]), form:t(x[2]), sede:t(x[3]), pk:t(x[4]), ...f(x) }; if(!KPI(r.form)) return;
    r.mk = mk(src, r.medio, r.fu); RAW.push(r);
    PROG_CRM[r.form].add(r.pk);
    if(src === 'l'){ if(r.fu === CFG.fuentePauta) MED_CRM[r.form].add(r.medio); if(d > ULT.lead) ULT.lead = d }
    if(src === 'm' && d > ULT.liq) ULT.liq = d });
  crm(le, 'l', x => ({ medio:t(x[5]), fu:t(x[6]), n:numA(x[7]) }));
  crm(de, 'o', x => ({ medio:t(x[5]), fu:t(x[6]), n:numA(x[7]) }));
  crm(ma, 'm', x => ({ cruce:t(x[5]), medio:t(x[6]), fu:t(x[7]), liq:numA(x[8]), mat:numA(x[9]) }));
  // PRESUPUESTO_Y_METAS: Formación | Sede | Programa | Medio | Periodo | Mes | Inicio | Fin | Presupuesto | Meta leads | Meta matrículas
  me.forEach(x => { const m = { form:t(x[0]), sede:t(x[1]), pk:t(x[2]), medio:t(x[3]), per:t(x[4]), mes:t(x[5]), ini:iso(x[6]), fin:iso(x[7]), ppto:numM(x[8]), lm:numM(x[9]), mm:numM(x[10]) };
    if(!m.form || !m.ini || !m.fin || fuera(m)) return;
    if(!KPI(m.form)){ EC_METAS.push(m); return }
    // Técnicos se lee por periodo; Empresas, por mes (su Periodo se ignora)
    if(m.form === CFG.formPer){ if(m.per !== CFG.periodo) return } else if(!m.mes) return;
    if(m.medio === CFG.medioRuta){ RUTA.push(m); return }
    if(CFG.metasFuente.includes(m.medio) && m.pk === CFG.todos){ MFU.push(m); return }
    METAS.push(m) });
  fillSel('f-medio', MEDIOS.map(m => m[0]).filter(k => RAW.some(r => r.mk === k) || METAS.some(m => m.medio === k)), document.getElementById('f-medio').value, lblMedio);
}

// ── Filtros ──────────────────────────────────────────────────────────────────
function fillSel(id, opts, sel, labelFn){ const el = document.getElementById(id), first = el.options[0].outerHTML;
  el.innerHTML = first + opts.map(o => `<option value="${esc(o)}"${o===sel?' selected':''}>${esc(labelFn ? labelFn(o) : o)}</option>`).join('');
  if(sel && !opts.includes(sel)) el.value = '' }
let PARAMS = false, ANIMAR = true;
const anim = () => ANIMAR ? {} : {animation:false};
function prepare(){
  const q = [['p','Periodo ' + CFG.periodo],['sem','Esta semana'],['semAnt','Semana pasada'],['mes','Este mes']];
  document.getElementById('quick').innerHTML = q.map(([k,l]) => `<button class="qbtn" data-q="${k}" onclick="setQuick('${k}')">${l}</button>`).join('')
    + `<span class="f-sep"></span><button class="qbtn" data-mt onclick="toggleMetaTotal()" title="Con el botón encendido, la meta completa del periodo (Técnicos) y de los meses del rango (Empresas); apagado, la parte proporcional a los días del rango">Meta ${CFG.periodo}</button>`;
  const dd = document.getElementById('f-desde'), hh = document.getElementById('f-hasta');
  if(!PARAMS){
    // parámetros de la dirección: ?desde=&hasta=&periodo=1&formacion=&sede=&medio=&programa=&meta=0
    PARAMS = true;
    const P = new URLSearchParams(location.search), set = (id, v) => { if(v) document.getElementById(id).value = v };
    if(P.get('meta') === '0') META_TOTAL = false;
    set('f-form', P.get('formacion'));
    if(P.get('desde') && P.get('hasta')){
      QUICK = P.get('periodo') === '1' ? 'p' : ''; dd.value = P.get('desde'); hh.value = P.get('hasta');
      cascade(); set('f-sede', P.get('sede')); set('f-medio', P.get('medio')); cascade(); set('f-programa', P.get('programa')); render(); return }
  }
  if(dd.value && hh.value){ cascade(); render() } else setQuick(QUICK || 'p');
}
function setQuick(k){
  const hoy = todayISO(), ayer = addDays(hoy, -1); let a, b = hoy;
  if(k === 'p'){ a = CFG.inicio; b = ayer < CFG.fin ? ayer : CFG.fin; if(b < a) b = a }
  else if(k === 'sem'){ a = weekStart(hoy) }
  else if(k === 'semAnt'){ a = addDays(weekStart(hoy), -7); b = addDays(a, 6) }
  else { a = hoy.slice(0,8) + '01' }
  document.getElementById('f-desde').value = a; document.getElementById('f-hasta').value = b;
  QUICK = k; cascade(); render() }
function toggleMetaTotal(){ META_TOTAL = !META_TOTAL; render() }
function onDate(){ QUICK = ''; cascade(); render() }
function onSel(){ cascade(); render() }
function F(){ const g = id => document.getElementById(id).value;
  return { desde: g('f-desde'), hasta: g('f-hasta'), form: g('f-form'), sede: g('f-sede'), medio: g('f-medio'), prog: g('f-programa') } }
const formOk = (x, f) => f.form ? x === f.form : KPI(x);
// Técnicos, con el periodo elegido: el CRM del periodo completo hasta la fecha final (un lead de agosto ya es del 2027-1).
// En los demás casos, todo por fecha. La pauta siempre por fecha.
const PERIODO_MODE = () => QUICK === 'p';
function enRango(r, f){
  if(r.src !== 'p' && PERIODO_MODE() && r.form === CFG.formPer) return r.per === CFG.periodo && r.d <= f.hasta;
  return r.d >= f.desde && r.d <= f.hasta }
const pasa = (r, f) => formOk(r.form, f) && (!f.sede || r.sede === f.sede) && (!f.medio || r.mk === f.medio) && (!f.prog || r.pk === f.prog) && enRango(r, f);
const pasaMeta = (m, f) => formOk(m.form, f) && (!f.sede || m.sede === f.sede) && (!f.medio || m.medio === f.medio) && (!f.prog || m.pk === f.prog);
function cascade(){
  const f = F(), base = RAW.filter(r => formOk(r.form, f) && (!f.medio || r.mk === f.medio) && enRango(r, f));
  const sedes = new Set([...base.map(r => r.sede), ...METAS.filter(m => formOk(m.form, f) && (!f.medio || m.medio === f.medio)).map(m => m.sede)]);
  fillSel('f-sede', [...sedes].filter(Boolean).sort(), f.sede);
  const f2 = {...f, sede: document.getElementById('f-sede').value};
  const progs = new Set([...base.filter(r => !f2.sede || r.sede === f2.sede).map(r => r.pk), ...METAS.filter(m => pasaMeta(m, {...f2, prog:''})).map(m => m.pk)]);
  fillSel('f-programa', [...progs].filter(Boolean).sort((a, b) => a.localeCompare(b, 'es')), f.prog);
}
function resetFilters(){ ['f-form','f-sede','f-medio','f-programa'].forEach(id => document.getElementById(id).value = '');
  document.getElementById('q').value = ''; META_TOTAL = true; setQuick('p') }

// ── Metas: la parte de cada una que entra en el rango ─────────────────────────
// Técnicos: el periodo va de CFG.inicio a CFG.fin (la ruta arranca en octubre, no en la fecha del plan).
const ventana = m => m.form === CFG.formPer ? [CFG.inicio, CFG.fin] : [m.ini, m.fin];
function share(m, f){
  const [ini, fin] = ventana(m);
  if(META_TOTAL) return ini <= f.hasta && fin >= f.desde ? 1 : 0;
  const a = ini > f.desde ? ini : f.desde, b = fin < f.hasta ? fin : f.hasta;
  return a > b ? 0 : days(a, b) / days(ini, fin) }
// Qué parte de la meta toca llevar ya: días transcurridos entre días de su ventana
function corrido(m, f, propia){ const [ini, fin] = propia ? [m.ini, m.fin] : ventana(m); if(f.hasta < ini) return 0; const b = f.hasta < fin ? f.hasta : fin; return days(ini, b) / days(ini, fin) }

// ── Cálculo ──────────────────────────────────────────────────────────────────
const Z = () => ({inv:0, lp:0, lc:0, lcO:0, lcX:0, op:0, liq:0, mat:0, matP:0, matO:0, matX:0, matS:0, ppto:0, pe:0, lm:0, mm:0, n:0, nc:0});
const NUM = Object.keys(Z());
function add(a, b){ NUM.forEach(k => a[k] += b[k] || 0); return a }
function delta(r){
  const z = {};
  if(r.src === 'p'){ z.inv = r.inv; z.lp = r.lp }
  else if(r.src === 'l'){ const g = fuG(r.fu); if(g === 'Pauta') z.lc = r.n; else if(g === 'Orgánico') z.lcO = r.n; else z.lcX = r.n }
  else if(r.src === 'o'){ if(fuG(r.fu) === 'Pauta') z.op = r.n }
  else { const g = fuG(r.fu); z.mat = r.mat; if(g === 'Pauta'){ z.matP = r.mat; z.liq = r.liq } else if(g === 'Orgánico') z.matO = r.mat; else if(g === 'Sin cruce') z.matS = r.mat; else z.matX = r.mat }
  return z }
function M(e){ return { ...e,
  dif: e.lp ? e.lc / e.lp - 1 : null, cplP: div(e.inv, e.lp), cplC: e.inv && e.lc ? e.inv / e.lc : null,
  cpo: e.inv && e.op ? e.inv / e.op : null, cpm: e.inv && e.matP ? e.inv / e.matP : null,
  conv: div(e.matP, e.lc), cumL: div(e.lc, e.lm), cumM: div(e.mat, e.mm), cumI: div(e.inv, e.ppto), rit: div(e.pe, e.ppto), cplMeta: div(e.ppto, e.lm) } }

function entradas(f){
  const E = {}, get = x => { const k = x.form + '|' + x.sede + '|' + x.pk + '|' + x.mk;
    if(!E[k]){ const noCrm = x.mk !== CFG.otras && !(PROG_CRM[x.form]?.has(x.pk) && MED_CRM[x.form]?.has(x.mk));
      E[k] = { ...Z(), form:x.form, sede:x.sede, pk:x.pk, medio:x.mk, n:1, nc:noCrm ? 1 : 0 } }
    return E[k] };
  RAW.forEach(r => { if(pasa(r, f)) add(get(r), delta(r)) });
  METAS.forEach(m => { if(!pasaMeta(m, f)) return; const s = share(m, f); if(!s) return;
    const e = get({form:m.form, sede:m.sede, pk:m.pk, mk:m.medio});
    e.ppto += m.ppto * s; e.pe += m.ppto * s * (META_TOTAL ? corrido(m, f) : 1); e.lm += m.lm * s; e.mm += m.mm * s });
  return Object.values(E);
}
const sumar = list => M(list.reduce((a, e) => add(a, e), Z()));
// Presupuesto previsto por mes (Ruta de Técnicos y plan mensual de Empresas) entre a y b; solo sin filtro de sede, medio ni programa
function metaMes(a, b, f){
  let out = 0; const meses = [];
  for(let ym = a.slice(0,7); ym <= b.slice(0,7); ym = addDays(monthEnd(ym), 1).slice(0,7)) meses.push(ym);
  meses.forEach(ym => { const ini = ym + '-01', fin = monthEnd(ym), x = a > ini ? a : ini, y = b < fin ? b : fin; if(x > y) return;
    const s = days(x, y) / days(ini, fin);
    if(formOk(CFG.formPer, f)) RUTA.forEach(m => { if(m.ini === ini) out += m.ppto * s });
    if(formOk('Empresas', f)) METAS.forEach(m => { if(m.form === 'Empresas' && m.ini === ini) out += m.ppto * s }) });
  return out }

// ── Render ───────────────────────────────────────────────────────────────────
function render(){
  const f = F(); if(!f.desde || !f.hasta) return;
  document.querySelectorAll('.qbtn[data-q]').forEach(b => b.classList.toggle('on', b.dataset.q === QUICK));
  document.querySelectorAll('.qbtn[data-mt]').forEach(b => b.classList.toggle('on', META_TOTAL));
  ENT = entradas(f);
  const T = sumar(ENT);
  document.getElementById('rango-note').textContent = `${fDate(f.desde)} – ${fDateY(f.hasta)} · ${days(f.desde, f.hasta)} días` + (PERIODO_MODE() ? ` · CRM del periodo ${CFG.periodo} hasta esa fecha` : ' · CRM por fecha');
  document.getElementById('embudo-note').textContent = `Solo fuente pauta: inversión del rango entre el volumen de cada etapa. Las etapas salen de fuentes distintas (cuentas de pauta, CRM e informe de matrículas): la tasa compara cifras, no sigue a cada persona. Matrículas totales de todas las fuentes: ${fN(T.mat)}.`;
  renderKPIs(T); renderMedios(f); renderFunnel(T); renderForm(); renderRitmo(f, T); renderFuentes(f); renderSedes(f); renderMedio(f); renderSemana(f); renderDetalle(); renderEC(f); renderNotas(f);
  ANIMAR = false;
}

function bar(p, lbl, rit){ if(p === null) return '';
  return `<div class="kpi-bwrap"><div class="kpi-brow"><span>${lbl}</span><span class="${rit ? clsR(p, rit) : cls(p)}">${fP(p)}</span></div><div class="kpi-bar"><div class="kpi-bfill ${rit ? bgR(p, rit) : bgc(p)}" style="width:${Math.min(p*100,100)}%"></div></div></div>` }
function renderKPIs(T){
  const rit = T.rit, ritTxt = rit === null ? '' : ` · ritmo esperado ${fP(rit)}`;
  const hero = (l, v, sub, extra) => `<div class="stat"><div class="stat-l">${l}</div><div class="stat-n">${v}</div>${sub ? `<div class="stat-s">${sub}</div>` : ''}${extra || ''}</div>`;
  const st = (l, v, sub) => `<div class="stat"><div class="stat-l">${l}</div><div class="stat-n">${v}</div>${sub ? `<div class="stat-s">${sub}</div>` : ''}</div>`;
  document.getElementById('kpi-grid').innerHTML =
    '<div class="stats-hero">' + [
      hero('Inversión', fCOP(T.inv), T.ppto ? `presupuesto ${fCOP(T.ppto)}${ritTxt}` : 'sin presupuesto cargado en el rango', bar(T.cumI, META_TOTAL ? 'Ejecución vs presupuesto' : 'Ejecución vs presupuesto proporcional', rit)),
      hero('Leads CRM de pauta', fN(T.lc), `<span class="${difCls(T.dif)}">${T.dif === null ? '' : (T.dif > 0 ? '+' : '') + fP(T.dif) + ' vs plataforma'}</span>`, bar(T.cumL, 'Meta ' + fN(T.lm), rit)),
      hero('Matrículas', '<span class="ad-fill">' + fN(T.mat) + '</span>', `pauta ${fN(T.matP)} · orgánico ${fN(T.matO)} · otras ${fN(T.matX)} · sin cruce ${fN(T.matS)}`, bar(T.cumM, 'Meta ' + fN(T.mm) + ' (total)')),
    ].join('') + '</div>' +
    '<div class="stats-row">' + [
      st('Leads plataforma', fN(T.lp), 'CPL plataforma ' + fCOP(T.cplP)),
      st('CPL CRM', fCOP(T.cplC), T.cplMeta ? 'CPL meta ' + fCOP(T.cplMeta) : 'inversión entre leads CRM de pauta'),
      st('Oportunidades', fN(T.op), fP(div(T.op, T.lc)) + ' de los leads CRM de pauta'),
      st('Liquidaciones', fN(T.liq), fP(div(T.liq, T.op)) + ' de las oportunidades'),
      st('Costo por matrícula de pauta', fCOP(T.cpm), 'inversión entre matrículas de pauta'),
      st(META_TOTAL ? 'Meta de matrículas' : 'Meta de matrículas del rango', fN(T.mm), (META_TOTAL ? 'total de todas las fuentes, meta completa' : 'proporcional a los días elegidos') + ' · leads CRM de pauta: ' + fN(T.lm)),
    ].join('') + '</div>';
}
function groupE(list, keyFn){ const g = {}; list.forEach(e => { const k = keyFn(e); g[k] = g[k] || Z(); add(g[k], e) }); return g }
function renderMedios(f){
  const g = groupE(ENT.filter(e => e.medio !== CFG.otras), e => e.medio), totalInv = Object.values(g).reduce((a, x) => a + x.inv, 0);
  const cards = MEDIOS.filter(([k]) => g[k] && (g[k].inv || g[k].ppto || g[k].lc || g[k].lp));
  const row = (l, v, sub) => `<div class="med-row"><span>${l}</span><b>${v}${sub ? `<i>${sub}</i>` : ''}</b></div>`;
  document.getElementById('med-grid').innerHTML = cards.map(([k, lbl, col]) => {
    const e = M(g[k]), sin = !e.inv && e.ppto;
    return `<div class="card med-card"><div class="med-head"><span class="med-dot" style="background:${col}${col === ADC.c.google ? ";box-shadow:inset 0 0 0 1px " + ADC.c.googleB : ""}"></span>${lbl}</div>
      <div class="med-inv">${sin ? '—' : fCOP(e.inv)}</div><div class="kpi-sub">${sin ? 'sin ejecución registrada' : 'inversión' + (totalInv && e.inv ? ' · ' + fP(e.inv / totalInv) + ' del total' : '')}</div>
      ${row('Presupuesto', fCOP(e.ppto || null))}${e.ppto && e.inv ? row('Ejecución', fP(e.cumI)) : ''}
      ${row('Leads plataforma', fN(e.lp), 'CPL ' + fCOP(e.cplP))}
      ${row('Leads CRM', e.nc === e.n ? '—' : fN(e.lc), e.nc === e.n ? '' : 'CPL ' + fCOP(e.cplC))}
      ${row('Oportunidades', e.nc === e.n ? '—' : fN(e.op), e.nc === e.n ? '' : fP(div(e.op, e.lc)) + ' de leads')}
      ${row('Matrículas de pauta', e.nc === e.n ? '—' : fN(e.matP), e.nc === e.n ? '' : fP(e.conv) + ' de leads')}</div>` }).join('') }
// Ritmo esperado por formación y la ruta mensual de Técnicos
function renderRitmo(f, T){
  const forms = CFG.formaciones.filter(x => formOk(x, f)), card = (nombre, e) => {
    const sin = !e.ppto, rit = e.rit;
    return `<div class="card nivel-card"><span class="nivel-tag ${FORM_TAG[nombre]}">${nombre}</span><div class="nm-grid">
      <div><div class="nm-label">Presupuesto</div><div class="nm-value">${fM(e.ppto || null)}</div></div>
      <div><div class="nm-label">Inversión</div><div class="nm-value">${fM(e.inv)}</div></div>
      <div><div class="nm-label">Ejecutado</div><div class="nm-value ${clsI(e.cumI, rit)}">${fP(e.cumI)}</div></div>
      <div><div class="nm-label">Ritmo esperado</div><div class="nm-value">${fP(rit)}</div></div></div>
      ${sin ? '<div class="kpi-sub">Sin presupuesto cargado en el rango.</div>' : bar(e.cumI, 'Ejecución', rit)}</div>` };
  document.getElementById('ritmo-cards').innerHTML = forms.map(x => card(x, sumar(ENT.filter(e => e.form === x)))).join('');
  // Ruta de Técnicos: lo que fija el plan por mes contra lo invertido; solo sin filtro de sede, medio ni programa
  const conRuta = formOk(CFG.formPer, f) && !f.sede && !f.medio && !f.prog && RUTA.length;
  document.getElementById('ruta-card').classList.toggle('hidden', !conRuta); document.getElementById('ruta-tabla').classList.toggle('hidden', !conRuta);
  const nota = [`Ritmo esperado = presupuesto × días transcurridos / días del periodo (Técnicos ${fDate(CFG.inicio)} – ${fDateY(CFG.fin)}; Empresas, cada mes)`];
  if(!conRuta){ document.getElementById('ritmo-note').textContent = nota.join(' · '); return }
  const ruta = RUTA.slice().sort((a, b) => a.ini < b.ini ? -1 : 1);
  const invMes = m => RAW.reduce((s, r) => s + (r.src === 'p' && r.form === CFG.formPer && r.d >= m.ini && r.d <= m.fin && r.d <= f.hasta ? r.inv : 0), 0);
  const filas = ruta.map(m => ({ m, inv: m.ini > f.hasta ? null : invMes(m), esp: m.ppto * corrido(m, f, true) }));
  const esperada = filas.reduce((a, x) => a + x.esp, 0), real = filas.reduce((a, x) => a + (x.inv || 0), 0);
  nota.push(`a ${fDate(f.hasta)} la ruta marcaba ${fCOP(esperada)} y la inversión de Técnicos es ${fCOP(real)}`);
  document.getElementById('ritmo-note').textContent = nota.join(' · ');
  document.getElementById('ruta-head').innerHTML = '<tr><th>Mes</th><th class="r">Ruta del mes</th><th class="r">Inversión</th><th class="r">Ejecución del mes</th><th class="r">Ruta esperada a la fecha</th></tr>';
  document.getElementById('ruta-body').innerHTML = filas.map(({m, inv, esp}) => `<tr><td>${mesLbl(m.ini)}</td><td class="r">${fCOP(m.ppto)}</td><td class="r">${inv === null ? '<span class="t-mute">aún no empieza</span>' : fCOP(inv)}</td><td class="r">${inv === null ? '—' : fP(div(inv, m.ppto))}</td><td class="r">${fCOP(esp)}</td></tr>`).join('') +
    `<tr class="tr-total"><td>Total</td><td class="r">${fCOP(ruta.reduce((a, m) => a + m.ppto, 0))}</td><td class="r">${fCOP(real)}</td><td class="r">${fP(div(real, ruta.reduce((a, m) => a + m.ppto, 0)))}</td><td class="r">${fCOP(esperada)}</td></tr>`;
  const C = ADC.c;
  if(CHART_RUTA) CHART_RUTA.destroy();
  CHART_RUTA = new Chart(document.getElementById('chart-ruta'), { type:'bar', data:{ labels: filas.map(x => mesLbl(x.m.ini)), datasets:[
      { label:'Ruta del mes', data: filas.map(x => Math.round(x.m.ppto)), backgroundColor:C.borde, maxBarThickness:36 },
      { label:'Inversión', data: filas.map(x => x.inv === null ? null : Math.round(x.inv)), backgroundColor:C.sumi, maxBarThickness:36 } ] },
    options:{ ...anim(), responsive:true, maintainAspectRatio:false, interaction:{mode:'index', intersect:false},
      plugins:{ legend:{position:'bottom'}, tooltip:{callbacks:{label: c => c.dataset.label + ': ' + fCOP(c.raw)}} },
      scales:{ x:{grid:{display:false}}, y:{beginAtZero:true, border:{display:false}, ticks:{maxTicksLimit:5, callback: v => '$' + (v/1e6).toLocaleString('es-CO') + 'M'}} } } });
}

function renderFunnel(T){
  const cplMeta = T.cplMeta;
  const steps = [['Leads plataforma', T.lp, '', null], ['Leads CRM de pauta', T.lc, T.lp ? fP(div(T.lc, T.lp)) + ' de plataforma' : '', cplMeta],
    ['Oportunidades', T.op, fP(div(T.op, T.lc)) + ' de leads CRM', null], ['Liquidaciones', T.liq, fP(div(T.liq, T.op)) + ' de oportunidades', null],
    ['Matrículas de pauta', T.matP, fP(div(T.matP, T.liq)) + ' de liquidaciones', null]];
  const mx = Math.max(...steps.map(s => s[1]), 1);
  const costo = (v, meta) => { const c = v ? div(T.inv, v) : null; if(!c || !T.inv) return '<span class="t-mute">—</span>';
    const k = meta ? (c <= meta ? 't-pos' : c <= meta * 1.25 ? 't-mid' : 't-neg') : '';
    return `<b class="${k}">${fCOP(c)}</b>${meta ? `<span class="t-mute">meta ${fCOP(meta)}</span>` : ''}` };
  document.getElementById('funnel').innerHTML =
    '<div class="f-row f-head"><div></div><div></div><div class="f-val"><span>Volumen</span><span>Tasa vs etapa anterior</span></div><div class="f-cost"><span>Costo por etapa</span></div></div>' +
    steps.map(([l, v, c, meta], i) => `<div class="f-row"><div class="f-lbl">${l}</div>
    <div class="f-track"><div class="f-fill${i === steps.length - 1 ? ' dark' : ''}" style="width:${Math.max(v/mx*100, .4)}%"></div></div>
    <div class="f-val"><b>${fN(v)}</b><span class="t-mute">${c}</span></div><div class="f-cost">${costo(v, meta)}</div></div>`).join('');
}

// ── Tablas ───────────────────────────────────────────────────────────────────
// Columna: [clave, rótulo, tipo, grupo(borde), crm(se calcula con el CRM: "—" si la fila no existe en él)]
const C = (k, l, tp, grp, crm) => ({k, l, tp, grp, crm});
function cell(e, c){ const v = e[c.k], g = c.grp ? ' grp' : '';
  if(c.crm && e.n && e.nc === e.n) return `<td class="r${g} t-mute">—</td>`;
  switch(c.tp){
    case 'cop': return `<td class="r${g}">${fCOP(v)}</td>`;
    case 'ppto': return `<td class="r${g}">${fCOP(v || null)}</td>`;
    case 'inv': return `<td class="r${g}">${v ? fCOP(v) : e.ppto ? '<span class="t-mute" title="Sin ejecución registrada">Sin ejecución</span>' : '—'}</td>`;
    case 'n': return `<td class="r${g}">${fN(v)}</td>`;
    case 'nm': return `<td class="r${g}">${v ? fN(v) : '—'}</td>`;
    case 'pct': return `<td class="r${g}">${fP(v)}</td>`;
    case 'pm': return `<td class="r${g} t-mute">${fP(v)}</td>`;
    case 'dif': return `<td class="r${g} ${difCls(v)}">${v === null ? '—' : (v > 0 ? '+' : '') + fP(v)}</td>`;
    case 'cum': return `<td class="r${g} ${clsR(v, e.rit)}">${fP(v)}</td>`;
    case 'ej': return `<td class="r${g} ${clsI(v, e.rit)}">${fP(v)}</td>` } }
function head(first, cols, sortable){ return '<tr><th>' + first + '</th>' + cols.map(c => {
  const act = SORT.col === c.k; return `<th class="r${c.grp ? ' grp' : ''}${sortable ? ' sortable' : ''}${sortable && act ? ' sort-act' : ''}"${sortable ? ` onclick="sortBy('${c.k}')"` : ''}>${c.l}${sortable && act ? (SORT.dir > 0 ? ' ↑' : ' ↓') : ''}</th>` }).join('') + '</tr>' }
const tdFila = (lab, e, cols) => `<td>${lab}</td>` + cols.map(c => cell(e, c)).join('');

// Por formación: una fila por formación; el chip abre el detalle
const COLS_FORM = [C('ppto','Presupuesto','ppto'), C('inv','Inversión','inv'), C('cumI','Ejec. ppto','ej'), C('rit','Ritmo esperado','pm'), C('lc','Leads CRM','n',1,1), C('cplC','CPL CRM','cop',0,1), C('cumL','Cumpl. leads','cum',0,1),
  C('op','Oportunidades','n',1,1), C('liq','Liquidaciones','n',0,1), C('mat','Matrículas','n'), C('cumM','Cumpl. mat.','cum'), C('cpm','Costo / mat. pauta','cop',0,1)];
function togForm(n){ OPEN_FORM[n] = !OPEN_FORM[n]; renderForm() }
function renderForm(){
  const v = (l, x, c) => `<span>${l} <i class="${c||''}">${x}</i></span>`, grp = (tt, items) => `<div class="nv-det-grp"><b>${tt}</b>${items.join('')}</div>`;
  const fila = (nombre, e) => { const tag = FORM_TAG[nombre], open = !!OPEN_FORM[nombre];
    let h = `<tr${tag ? '' : ' class="tr-total"'}><td>${tag ? `<span class="nv-chip${open ? ' open' : ''}" onclick="togForm('${nombre}')"><span class="car">▶</span><span class="nivel-tag ${tag}" style="margin:0">${nombre}</span></span>` : 'Total'}</td>` + COLS_FORM.map(c => cell(e, c)).join('') + '</tr>';
    if(tag && open) h += `<tr class="nv-det"><td colspan="${COLS_FORM.length + 1}"><div class="nv-det-grid">` +
      grp('Plataforma', [v('Leads', fN(e.lp)), v('CPL', fCOP(e.cplP)), v('CRM vs plat.', e.dif === null ? '—' : (e.dif > 0 ? '+' : '') + fP(e.dif), difCls(e.dif))]) +
      grp('Embudo', [v('Costo / oport.', fCOP(e.cpo)), v('Lead → oport.', fP(div(e.op, e.lc))), v('Oport. → liquid.', fP(div(e.liq, e.op))), v('Lead → mat. pauta', fP(e.conv))]) +
      grp('Matrículas', [v('Pauta', fN(e.matP)), v('Orgánico', fN(e.matO)), v('Otras fuentes', fN(e.matX)), v('Sin cruce', fN(e.matS))]) +
      grp('Metas', [v('Presupuesto', fCOP(e.ppto || null)), v('Meta leads', fN(e.lm || null)), v('Meta mat.', fN(e.mm || null))]) + '</div></td></tr>';
    return h };
  const por = x => sumar(ENT.filter(e => e.form === x));
  const hay = x => ENT.some(e => e.form === x);
  document.getElementById('form-head').innerHTML = head('Formación', COLS_FORM, false);
  document.getElementById('form-body').innerHTML = CFG.formaciones.filter(hay).map(x => fila(x, por(x))).join('') + fila('Total', sumar(ENT));
}

// Por formación y medio
const COLS_MEDIO = [C('ppto','Presupuesto','ppto'), C('inv','Inversión','inv'), C('cumI','Ejec. ppto','ej'), C('lp','Leads plat.','n',1), C('cplP','CPL plat.','cop'), C('lc','Leads CRM','n',0,1), C('cplC','CPL CRM','cop',0,1),
  C('op','Oportunidades','n',0,1), C('liq','Liquidaciones','n',0,1), C('mat','Matrículas','n',1), C('matP','Mat. pauta','n',0,1), C('cpm','Costo / mat. pauta','cop',0,1)];
function setMedioVista(k){ MEDIO_VISTA = k; document.querySelectorAll('[data-mv]').forEach(b => b.classList.toggle('on', b.dataset.mv === k)); renderMedio(F()) }
function renderMedio(f){
  const orden = (a, b) => (MEDIOS.findIndex(m => m[0] === a) + 1 || 9) - (MEDIOS.findIndex(m => m[0] === b) + 1 || 9);
  document.getElementById('medio-head').innerHTML = head(MEDIO_VISTA === 'form' ? 'Formación / medio' : 'Medio', COLS_MEDIO, false);
  const fila = (cl, lab, e) => `<tr${cl ? ` class="${cl}"` : ''}>` + tdFila(lab, M(e), COLS_MEDIO) + '</tr>';
  const lineas = (list, cl) => { const g = groupE(list, e => e.medio); return Object.keys(g).filter(k => NUM.some(x => g[k][x])).sort(orden).map(k => fila(cl, esc(lblMedio(k)), g[k])).join('') };
  let h = '';
  if(MEDIO_VISTA === 'form'){
    CFG.formaciones.forEach(x => { const l = ENT.filter(e => e.form === x); if(l.length) h += `<tr class="lv1">` + tdFila(esc(x), M(l.reduce((a, e) => add(a, e), Z())), COLS_MEDIO) + '</tr>' + lineas(l, 'lv3') });
  } else h = lineas(ENT, '');
  document.getElementById('medio-body').innerHTML = h + `<tr class="tr-total">` + tdFila('Total', sumar(ENT), COLS_MEDIO) + '</tr>';
}

// Evolución
const COLS_EVO = [C('inv','Inversión','inv'), C('lp','Leads plat.','n',1), C('lc','Leads CRM','n'), C('cplC','CPL CRM','cop'), C('op','Oportunidades','n'), C('liq','Liquidaciones','n'), C('mat','Matrículas','n'), C('cpm','Costo / mat. pauta','cop'),
  C('ppto','Ppto previsto','ppto',1), C('cumI','Ejec. ppto','ej')];
function setEvo(k){ EVO = k; document.querySelectorAll('[data-ev]').forEach(b => b.classList.toggle('on', b.dataset.ev === k)); renderSemana(F()) }
function togEvo(k){ OPEN_EVO[k] = !OPEN_EVO[k]; renderSemana(F()) }
function renderSemana(f){
  const mes = EVO === 'mes', rows = RAW.filter(r => pasa(r, f)), key = r => mes ? r.d.slice(0,7) : weekStart(r.d), g = {};
  rows.forEach(r => { const k = key(r); g[k] = g[k] || Z(); add(g[k], delta(r)) });
  const ks = Object.keys(g).sort();
  // presupuesto previsto: solo sin filtro de sede, medio ni programa (la ruta y el plan mensual son del total)
  const conMeta = !f.sede && !f.medio && !f.prog;
  ks.forEach(k => { g[k].n = 1; g[k].nc = 0;
    if(!conMeta) return;
    let a = mes ? k + '-01' : k, b = mes ? monthEnd(k) : addDays(k, 6);
    if(!(mes && META_TOTAL)){ if(f.desde > a) a = f.desde; if(f.hasta < b) b = f.hasta }
    if(a <= b){ g[k].ppto = metaMes(a, b, f); g[k].pe = 0 } });
  document.getElementById('semana-note').textContent = [mes ? 'por mes calendario' : 'semanas de lunes a domingo', 'cada fila en su fecha (el CRM del periodo trae leads desde agosto)',
    conMeta ? (mes && META_TOTAL ? 'presupuesto previsto del mes completo' : 'presupuesto previsto proporcional a los días del rango') : 'presupuesto previsto solo sin filtro de sede, medio ni programa'].join(' · ');
  const lab = k => mes ? mesLbl(k) : `${fDate(k)} – ${fDate(addDays(k, 6))}`;
  const cols = COLS_EVO;
  document.getElementById('sem-head').innerHTML = head(mes ? 'Mes' : 'Semana', cols, false);
  const T = M(ks.reduce((a, k) => add(a, g[k]), Z())); T.n = 1;
  const subM = k => { const gm = groupE(rows.filter(r => key(r) === k).map(r => ({...delta(r), medio: r.mk})), e => e.medio);
    return Object.keys(gm).filter(m => NUM.some(x => gm[m][x])).sort((a, b) => (MEDIOS.findIndex(x => x[0] === a) + 1 || 9) - (MEDIOS.findIndex(x => x[0] === b) + 1 || 9)).map(m => '<tr class="lv3"><td>' + esc(lblMedio(m)) + '</td>' +
      cols.map(c => c.k === 'ppto' || c.k === 'cumI' ? `<td class="r${c.grp ? ' grp' : ''} t-mute">—</td>` : cell({...M(gm[m]), n:1, nc:0}, c)).join('') + '</tr>').join('') };
  document.getElementById('sem-body').innerHTML = ks.slice().reverse().map(k => { const open = !!OPEN_EVO[k];
    return `<tr><td><span class="nv-chip${open ? ' open' : ''}" onclick="togEvo('${k}')"><span class="car">▶</span>${lab(k)}</span></td>` + cols.map(c => cell(M(g[k]), c)).join('') + '</tr>' + (open ? subM(k) : '') }).join('') +
    '<tr class="tr-total"><td>Total</td>' + cols.map(c => cell(T, c)).join('') + '</tr>';
  const C = ADC.c, labels = ks.map(k => mes ? lab(k) : fDate(k));
  const base = { ...anim(), responsive:true, maintainAspectRatio:false, interaction:{mode:'index', intersect:false},
    scales:{ x:{grid:{display:false}, ticks:{maxRotation:0, autoSkip:true}}, y:{beginAtZero:true, border:{display:false}, ticks:{maxTicksLimit:5}} } };
  const pr = ks.length < 4 ? 4 : 0, tip = c => c.dataset.label + ': ' + fN(c.raw);
  if(CHART_INV) CHART_INV.destroy(); if(CHART) CHART.destroy(); if(CHART_MAT) CHART_MAT.destroy();
  CHART_INV = new Chart(document.getElementById('chart-inv'), { type:'bar', data:{ labels, datasets:[ { label:'Inversión', data: ks.map(k => Math.round(g[k].inv)), backgroundColor:C.sec, maxBarThickness:28 } ] },
    options:{ ...base, plugins:{ legend:{display:false}, tooltip:{callbacks:{label: c => 'Inversión: ' + fCOP(c.raw)}} },
      scales:{ ...base.scales, y:{...base.scales.y, ticks:{maxTicksLimit:5, callback: v => '$' + (v/1e6).toLocaleString('es-CO') + 'M'}} } } });
  CHART = new Chart(document.getElementById('chart-sem'), { type:'line', data:{ labels, datasets:[
    { label:'Leads plataforma', data: ks.map(k => g[k].lp), borderColor:C.otro, backgroundColor:C.otro, tension:.25, pointRadius:pr },
    { label:'Leads CRM de pauta', data: ks.map(k => g[k].lc), borderColor:C.sumi, backgroundColor:C.sumi, tension:.25, pointRadius:pr } ] },
    options:{ ...base, plugins:{ legend:{position:'bottom'}, tooltip:{callbacks:{label: tip}} } } });
  CHART_MAT = new Chart(document.getElementById('chart-mat'), { type:'line', data:{ labels, datasets:[
    { label:'Oportunidades', data: ks.map(k => g[k].op), borderColor:C.meta, backgroundColor:C.meta, tension:.25, pointRadius:pr },
    { label:'Matrículas', data: ks.map(k => g[k].mat), borderColor:C.tiktok, backgroundColor:C.tiktok, borderDash:[5,3], tension:.25, pointRadius:pr } ] },
    options:{ ...base, plugins:{ legend:{position:'bottom'}, tooltip:{callbacks:{label: tip}} } } });
}
// Programa por programa, una formación a la vez: metas, % de cumplimiento y su evolución en el rango
const COLS_DET = [C('cumL','% meta leads','cum',1,1), C('cumM','% meta mat.','cum'), C('cumI','% ejecutado','ej'),
  C('ppto','Presupuesto','ppto',1), C('inv','Inversión','inv'), C('lc','Leads CRM (pauta)','n',1,1), C('lm','Meta leads','nm'), C('cplC','CPL CRM','cop',0,1),
  C('mat','Matrículas','n',1), C('mm','Meta mat.','nm'), C('matP','Mat. pauta','n',0,1), C('cpm','Costo / mat. pauta','cop',0,1)];
let PFORM = '', PEVO = 'mes', PLIST = [], PORD = 'inv', PTODOS = false;
const PTOP = 12;
function setPO(k){ PORD = k; renderDetalle() }
function togPT(){ PTODOS = !PTODOS; renderDetalle() }
function setPF(k){ PFORM = k; renderDetalle() }
function setPE(k){ PEVO = k; renderDetalle() }
function sortBy(col){ SORT.dir = SORT.col === col ? -SORT.dir : -1; SORT.col = col; renderDetalle() }
function sorter(a, b){ const x = a.m[SORT.col], y = b.m[SORT.col];
  if(x === null && y === null) return 0; if(x === null) return 1; if(y === null) return -1; return SORT.dir * (x - y) }
// Barras mínimas: una por mes o semana; la última, en tinta
function spark(vals, titulo){ const w = 132, h = 26, n = vals.length || 1, mx = Math.max(...vals, 1), bw = w / n, C = ADC.c;
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(titulo)}"><title>${esc(titulo)}</title>` +
    vals.map((v, i) => { const y = v ? Math.max(v / mx * (h - 2), 2) : 1; return `<rect x="${(i * bw + .5).toFixed(1)}" y="${(h - y).toFixed(1)}" width="${Math.max(bw - 1.5, 1).toFixed(1)}" height="${y.toFixed(1)}" fill="${v ? (i === n - 1 ? C.sumi : C.otro) : C.piedra}"/>` }).join('') + '</svg>' }
// Lleva el filtro al programa y baja a Evolución, que ya trae sus gráficas
function verProg(i){ verPk(PLIST[i]) }
function verPk(pk){ if(pk === undefined) return;
  document.getElementById('f-form').value = PFORM; cascade();
  const sel = document.getElementById('f-programa'); sel.value = pk; if(sel.value !== pk){ document.getElementById('f-sede').value = ''; cascade(); sel.value = pk }
  onSel(); document.getElementById('sec-semana').scrollIntoView({behavior:'smooth'}) }
// Comparación por programa: leads, matrículas e inversión contra su meta, con la marca del ritmo esperado
function barraMeta(lbl, v, meta, rit, inv){
  const fv = inv ? fM : fN;
  if(!meta) return `<div class="kpi-brow"><span>${lbl}</span><span class="t-mute">${v ? fv(v) + ' · sin meta' : 'sin meta'}</span></div><div class="kpi-bar" style="height:6px"></div>`;
  const p = v / meta, k = inv ? clsI(p, rit) : clsR(p, rit), bg = inv ? ({'t-pos':'bg-pos','t-mid':'bg-mid','t-neg':'bg-neg'}[k] || '') : bgR(p, rit);
  const tick = rit ? `<span title="Ritmo esperado ${fP(rit)}" style="position:absolute;left:calc(${Math.min(rit * 100, 100)}% - 1px);top:-4px;bottom:-4px;width:2px;background:var(--sumi)"></span>` : '';
  return `<div class="kpi-brow"><span>${lbl} <b style="font-weight:500;color:var(--sumi)">${fv(v)}</b> de ${fv(meta)}</span><span class="${k}">${fP(p)}</span></div>` +
    `<div class="kpi-bar" style="position:relative;overflow:visible;height:6px"><div class="kpi-bfill ${bg}" style="width:${Math.min(p * 100, 100)}%"></div>${tick}</div>` }
function renderBarras(P, agg, evo, ritF){
  const lista = Object.entries(P).map(([pk, l]) => { const m = agg(l); return {pk, m, crm: !(m.n && m.nc === m.n)} });
  const asc = v => v === null || v === undefined ? Infinity : v;
  const ord = { inv: (a, b) => b.m.inv - a.m.inv, cumL: (a, b) => asc(a.crm ? a.m.cumL : null) - asc(b.crm ? b.m.cumL : null), cumM: (a, b) => asc(a.m.cumM) - asc(b.m.cumM) }[PORD];
  lista.sort(ord);
  const ver = PTODOS ? lista : lista.slice(0, PTOP), mes = PEVO === 'mes';
  document.getElementById('po-tools').innerHTML = [['inv','Mayor inversión'],['cumL','Más atrasados en leads'],['cumM','Más atrasados en matrículas']]
    .map(([k, l]) => `<button class="qbtn${PORD === k ? ' on' : ''}" onclick="setPO('${k}')">${l}</button>`).join('');
  const grid = 'display:grid;grid-template-columns:minmax(220px,1.3fr) repeat(3,minmax(180px,1fr)) 140px;gap:28px;align-items:center';
  const cab = `<div style="${grid};padding:14px 0 10px;border-bottom:1px solid var(--sumi);font-size:12px;color:var(--txt-suave)"><span>Programa</span><span>Leads CRM de pauta contra meta</span><span>Matrículas contra meta</span><span>Inversión contra presupuesto</span><span>Leads por ${mes ? 'mes' : 'semana'}</span></div>`;
  const fila = ({pk, m, crm}) => { const rit = m.rit || ritF;
    const leads = crm ? barraMeta('Leads', m.lc, m.lm, rit) : '<div class="kpi-brow"><span class="t-mute">Campaña sin programa en el CRM</span></div>';
    return `<div style="${grid};padding:14px 0;border-bottom:1px solid var(--piedra)"><div><div style="color:var(--sumi);font-weight:500;white-space:normal;line-height:1.35">${esc(pk)}</div>` +
      `<a href="#sec-semana" style="font-size:12px;color:var(--txt-suave);text-decoration:underline;text-underline-offset:3px" data-pk="${esc(pk)}" onclick="event.preventDefault();verPk(this.dataset.pk)">Ver evolución</a></div>` +
      `<div>${leads}</div><div>${barraMeta('Mat.', m.mat, m.mm, rit)}</div><div>${barraMeta('Inv.', m.inv, m.ppto, rit, true)}</div><div>${evo(pk, crm)}</div></div>` };
  document.getElementById('prog-bars').innerHTML = lista.length ? cab + ver.map(fila).join('') +
    (lista.length > PTOP ? `<div style="padding:14px 0 2px"><button class="tbtn" onclick="togPT()">${PTODOS ? 'Ver solo los ' + PTOP + ' primeros' : 'Ver los ' + lista.length + ' programas'}</button></div>` : '')
    : `<p class="t-mute" style="padding:16px 0">Sin programas de ${esc(PFORM)} con los filtros elegidos.</p>`;
}
function renderDetalle(){
  const f = F(), q = norm(document.getElementById('q').value);
  const forms = CFG.formaciones.filter(x => ENT.some(e => e.form === x));
  if(f.form) PFORM = f.form; else if(!forms.includes(PFORM)) PFORM = forms[0] || CFG.formaciones[0];
  const mes = PEVO === 'mes';
  document.getElementById('pf-tools').innerHTML = forms.map(x => `<button class="qbtn${x === PFORM ? ' on' : ''}" onclick="setPF('${x}')">${x}</button>`).join('') +
    '<span class="f-sep"></span>' + [['mes','Por mes'],['sem','Por semana']].map(([k, l]) => `<button class="qbtn${PEVO === k ? ' on' : ''}" onclick="setPE('${k}')">${l}</button>`).join('');
  // Evolución: leads CRM de pauta (o de plataforma, si el programa no está en el CRM) en cada mes o semana del rango
  const key = r => mes ? r.d.slice(0,7) : weekStart(r.d);
  const rows = RAW.filter(r => r.form === PFORM && pasa(r, f) && (r.src === 'p' || (r.src === 'l' && fuG(r.fu) === 'Pauta')));
  const ks = [...new Set(rows.map(key))].sort(), S = {};
  rows.forEach(r => { const s = S[r.pk] = S[r.pk] || {lc:{}, lp:{}}, k = key(r); if(r.src === 'l') s.lc[k] = (s.lc[k] || 0) + r.n; else s.lp[k] = (s.lp[k] || 0) + r.lp });
  const lab = k => mes ? mesLbl(k) : 'sem. ' + fDate(k);
  const evo = (pk, crm) => { const s = S[pk]; if(!s || !ks.length) return '<span class="t-mute">—</span>';
    const serie = crm ? s.lc : s.lp, vals = ks.map(k => serie[k] || 0);
    return spark(vals, (crm ? 'Leads CRM de pauta' : 'Leads de plataforma') + ': ' + ks.map((k, i) => lab(k) + ' ' + fN(vals[i])).join(' · ')) };
  document.getElementById('det-head').innerHTML = head('Programa', COLS_DET, true).replace('</th>', `</th><th>Leads por ${mes ? 'mes' : 'semana'}</th>`);
  const ents = ENT.filter(e => e.form === PFORM && (!q || norm(e.pk + ' ' + e.sede).includes(q)));
  const agg = l => M(l.reduce((a, e) => add(a, e), Z()));
  const P = {}; ents.forEach(e => (P[e.pk] = P[e.pk] || []).push(e));
  renderBarras(P, agg, evo, sumar(ENT.filter(e => e.form === PFORM)).rit);
  PLIST = []; let ctr = 0, h = '';
  Object.entries(P).map(([pk, l]) => ({pk, l, m: agg(l)})).sort(sorter).forEach(({pk, l, m}) => {
    const pid = 'p' + (++ctr), op = q ? true : !!OPEN[pid], crm = !(m.n && m.nc === m.n), i = PLIST.push(pk) - 1;
    const sinPauta = !m.inv && (m.lc || m.mat) && !m.ppto ? '<span class="nv nv-gen">sin pauta</span>' : '';
    h += `<tr class="lv1" data-anc="" onclick="tog('${pid}')"><td><span class="tog${op ? ' open' : ''}" id="t-${pid}">▶</span>${esc(pk)}${sinPauta}` +
      `<button class="tbtn" style="min-height:28px;padding:0 10px;margin-left:10px;font-size:12px" onclick="event.stopPropagation();verProg(${i})" title="Filtrar el tablero por este programa">Ver</button></td><td>${evo(pk, crm)}</td>` +
      COLS_DET.map(c => cell(m, c)).join('') + '</tr>';
    l.map(e => ({e, m: M(e)})).sort(sorter).forEach(({e, m}) => {
      h += `<tr class="lv3${op ? '' : ' hidden'}" data-anc="${pid}"><td>${esc(e.sede)} · ${esc(lblMedio(e.medio))}</td><td></td>` + COLS_DET.map(c => cell(m, c)).join('') + '</tr>' }) });
  h += '<tr class="tr-total"><td>Total ' + esc(PFORM) + '</td><td></td>' + COLS_DET.map(c => cell(agg(ents), c)).join('') + '</tr>';
  document.getElementById('det-body').innerHTML = ents.length ? h : `<tr><td colspan="${COLS_DET.length + 2}" class="t-mute" style="padding:16px;text-align:center">Sin programas de ${esc(PFORM)} con los filtros elegidos</td></tr>`;
  const gen = ents.filter(e => !e.n || e.nc === e.n).reduce((a, e) => a + e.inv, 0);
  document.getElementById('gen-note').textContent = (gen ? `Sin comparación con el CRM (campañas generales y medios sin CRM): ${fCOP(gen)} de inversión. ` : '') +
    'Abre un programa para verlo por sede y medio.';
}
function tog(id){
  OPEN[id] = !OPEN[id]; const ic = document.getElementById('t-' + id); if(ic) ic.classList.toggle('open', OPEN[id]);
  document.querySelectorAll('#det-body tr[data-anc]').forEach(r => { const anc = r.dataset.anc.split(' ').filter(Boolean); r.classList.toggle('hidden', !anc.every(a => OPEN[a])) });
}
function expandAll(on){ document.querySelectorAll('#det-body .tog').forEach(x => OPEN[x.id.slice(2)] = on); renderDetalle() }

// Pauta vs orgánico y otras fuentes
function renderFuentes(f){
  const rows = RAW.filter(r => r.src !== 'p' && formOk(r.form, f) && (!f.sede || r.sede === f.sede) && (!f.prog || r.pk === f.prog) && enRango(r, f)), Zf = () => ({lc:0, op:0, liq:0, mat:0});
  const T = {}, MES = {}; let sinC = 0; FUENTES.forEach(k => T[k] = Zf());
  rows.forEach(r => { const g = fuG(r.fu), m = r.d.slice(0,7);
    if(g === 'Sin cruce'){ sinC += r.mat; (MES[m] = MES[m] || Object.fromEntries(FUENTES.map(k => [k, Zf()]))).sc = (MES[m].sc || 0) + r.mat; return }
    MES[m] = MES[m] || Object.fromEntries(FUENTES.map(k => [k, Zf()]));
    const d = r.src === 'l' ? {lc:r.n} : r.src === 'o' ? {op:r.n} : {liq:r.liq, mat:r.mat};
    [T[g], MES[m][g]].forEach(x => Object.keys(d).forEach(k => x[k] += d[k])) });
  const tl = FUENTES.reduce((a, k) => a + T[k].lc, 0), tm = FUENTES.reduce((a, k) => a + T[k].mat, 0) + sinC;
  document.getElementById('fu-note').textContent = `Leads y matrículas del CRM de todas las fuentes. Conversión = matrículas / leads del rango. Aplican fechas, formación, sede y programa. Matrículas sin cruce con un lead (no se asignan a ninguna fuente): ${fN(sinC)}.`;
  const it = (l, v, c) => `<div><div class="nm-label">${l}</div><div class="nm-value ${c||''}">${v}</div></div>`;
  document.getElementById('fuente-cards').innerHTML = FUENTES.map(k => `<div class="card nivel-card"><span class="nivel-tag ${FU_TAG[k]}">${k}</span><div class="nm-grid">
    ${it('Leads CRM', fN(T[k].lc))}${it('% de los leads', fP(div(T[k].lc, tl)))}${it('Oportunidades', fN(T[k].op))}${it('Matrículas', fN(T[k].mat))}
    ${it('% de las matrículas', fP(div(T[k].mat, tm)))}${it('Conversión', fP(div(T[k].mat, T[k].lc)))}</div></div>`).join('');
  const ks = Object.keys(MES).sort(), ML = ks.map(mesLbl);
  document.getElementById('fu-head').innerHTML = '<tr><th>Mes</th>' + FUENTES.map(k => `<th class="r grp">Leads ${k.toLowerCase()}</th><th class="r">Matrículas</th><th class="r">Conversión</th>`).join('') + '<th class="r grp">Mat. sin cruce</th><th class="r">% leads de pauta</th></tr>';
  const tr = (lab, x, sc, tot) => `<tr${tot ? ' class="tr-total"' : ''}><td>${lab}</td>` + FUENTES.map(k => `<td class="r grp">${fN(x[k].lc)}</td><td class="r">${fN(x[k].mat)}</td><td class="r">${fP(div(x[k].mat, x[k].lc))}</td>`).join('') +
    `<td class="r grp">${fN(sc)}</td><td class="r">${fP(div(x['Pauta'].lc, FUENTES.reduce((a, k) => a + x[k].lc, 0)))}</td></tr>`;
  document.getElementById('fu-body').innerHTML = ks.slice().reverse().map(k => tr(mesLbl(k), MES[k], MES[k].sc || 0)).join('') + tr('Total', T, sinC, true);
  const base = { ...anim(), responsive:true, maintainAspectRatio:false, interaction:{mode:'index', intersect:false}, plugins:{ legend:{position:'bottom'} } };
  if(CHART_FU) CHART_FU.destroy(); if(CHART_FU2) CHART_FU2.destroy();
  CHART_FU = new Chart(document.getElementById('chart-fu'), { type:'bar', data:{ labels: ML, datasets: FUENTES.map(k => ({ label: k, data: ks.map(m => MES[m][k].lc), backgroundColor: FU_COLOR[k], stack:'leads', maxBarThickness:36 })) },
    options:{ ...base, plugins:{ ...base.plugins, tooltip:{callbacks:{label: c => c.dataset.label + ': ' + fN(c.raw)}} },
      scales:{ x:{stacked:true, grid:{display:false}, ticks:{maxRotation:0, autoSkip:true}}, y:{stacked:true, beginAtZero:true, border:{display:false}, ticks:{maxTicksLimit:5}} } } });
  CHART_FU2 = new Chart(document.getElementById('chart-fu2'), { type:'line', data:{ labels: ML, datasets: FUENTES.map(k => ({ label: k, data: ks.map(m => MES[m][k].lc ? MES[m][k].mat / MES[m][k].lc * 100 : null), borderColor: FU_COLOR[k], backgroundColor: FU_COLOR[k], tension:.25, spanGaps:true, pointRadius: ks.length < 4 ? 4 : 0, borderWidth: k === 'Pauta' ? 3 : 2 })) },
    options:{ ...base, plugins:{ ...base.plugins, tooltip:{callbacks:{label: c => c.dataset.label + ': ' + (c.raw === null ? '—' : c.raw.toLocaleString('es-CO', {maximumFractionDigits:1}) + '%')}} },
      scales:{ x:{grid:{display:false}, ticks:{maxRotation:0, autoSkip:true}}, y:{beginAtZero:true, border:{display:false}, ticks:{maxTicksLimit:5, callback: v => v + '%'}} } } });
}
// Leads del CRM por sede y fuente contra su meta (solo Técnicos: la meta por fuente es del periodo)
function renderSedes(f){
  const aplica = formOk(CFG.formPer, f) && !f.medio && !f.prog;
  document.getElementById('sedes-card').classList.toggle('hidden', !aplica); if(!aplica) return;
  const meta = {}, real = {}, fu = CFG.metasFuente, rit = META_TOTAL ? corrido({form: CFG.formPer}, f) : null;
  MFU.forEach(m => { if(f.sede && m.sede !== f.sede) return; const s = share(m, f); if(!s) return; const k = m.sede + '|' + m.medio; meta[k] = (meta[k] || 0) + m.lm * s });
  RAW.forEach(r => { if(r.src !== 'l' || r.form !== CFG.formPer || (f.sede && r.sede !== f.sede) || !enRango(r, f)) return; const k = r.sede + '|' + r.fu; real[k] = (real[k] || 0) + r.n });
  const sedes = [...new Set(MFU.filter(m => !f.sede || m.sede === f.sede).map(m => m.sede))].sort((a, b) => fu.reduce((s, x) => s + (meta[b + '|' + x] || 0), 0) - fu.reduce((s, x) => s + (meta[a + '|' + x] || 0), 0));
  document.getElementById('sedes-note').textContent = 'Leads del CRM por sede y fuente contra su meta. Solo Técnicos: la meta por fuente es del periodo. El resto de sedes y fuentes cuenta en los totales, no aquí.';
  document.getElementById('sedes-head').innerHTML = '<tr><th>Sede</th>' + fu.map(x => `<th class="r grp">${x} · leads</th><th class="r">Meta</th><th class="r">Cumpl.</th>`).join('') + '</tr>';
  const fila = (lab, g, tot) => `<tr${tot ? ' class="tr-total"' : ''}><td>${lab}</td>` + fu.map(x => { const l = g(x, 'real'), m = g(x, 'meta'), c = div(l, m);
    return `<td class="r grp">${fN(l)}</td><td class="r">${m ? fN(m) : '—'}</td><td class="r ${clsR(c, rit)}">${fP(c)}</td>` }).join('') + '</tr>';
  document.getElementById('sedes-body').innerHTML = sedes.map(s => fila(esc(s), (x, w) => (w === 'meta' ? meta : real)[s + '|' + x] || 0)).join('') +
    fila('Total', (x, w) => sedes.reduce((a, s) => a + ((w === 'meta' ? meta : real)[s + '|' + x] || 0), 0), true);
}
// Educación continua y microcredenciales: pauta aparte, sin CRM
function renderEC(f){
  const rows = EC.filter(r => r.d >= f.desde && r.d <= f.hasta && (!f.medio || r.medio === f.medio) && (!f.sede || r.sede === f.sede));
  const metas = f.medio ? [] : EC_METAS.filter(m => (!f.sede || m.sede === f.sede));
  const G = {}, Ze = () => ({inv:0, lp:0, ppto:0, lm:0});
  const it = (fo, pk) => { const g = G[fo] = G[fo] || {t:Ze(), items:{}}; return [g.t, g.items[pk] = g.items[pk] || Ze()] };
  rows.forEach(r => it(r.form, r.pk).forEach(x => { x.inv += r.inv; x.lp += r.lp }));
  metas.forEach(m => { const s = share({...m, form:'-'}, f); if(!s) return; it(m.form, m.pk).forEach(x => { x.ppto += m.ppto * s; x.lm += m.lm * s }) });
  const tot = Object.values(G).reduce((a, g) => { Object.keys(a).forEach(k => a[k] += g.t[k]); return a }, Ze());
  document.getElementById('ec-head').innerHTML = '<tr><th>Formación / programa</th><th class="r">Inversión</th><th class="r">Leads plat.</th><th class="r">CPL plat.</th><th class="r grp">Meta leads</th><th class="r">Cumpl. leads</th><th class="r grp">Presupuesto</th><th class="r">Ejecución</th></tr>';
  const fila = (cl, lab, x) => `<tr class="${cl}"><td>${lab}</td><td class="r">${x.inv ? fCOP(x.inv) : x.ppto ? '<span class="t-mute">Sin ejecución</span>' : '—'}</td><td class="r">${fN(x.lp)}</td><td class="r">${fCOP(x.inv && x.lp ? x.inv / x.lp : null)}</td><td class="r grp">${x.lm ? fN(x.lm) : '—'}</td><td class="r ${cls(div(x.lp, x.lm))}">${fP(div(x.lp, x.lm))}</td><td class="r grp">${x.ppto ? fCOP(x.ppto) : '—'}</td><td class="r ${cls(div(x.inv, x.ppto))}">${fP(div(x.inv, x.ppto))}</td></tr>`;
  let h = '';
  Object.entries(G).sort((a, b) => b[1].t.inv - a[1].t.inv).forEach(([fo, g]) => { h += fila('lv1', esc(fo), g.t);
    Object.entries(g.items).sort((a, b) => b[1].inv - a[1].inv || b[1].ppto - a[1].ppto).forEach(([pk, x]) => { h += fila('lv3', esc(pk), x) }) });
  document.getElementById('ec-body').innerHTML = Object.keys(G).length ? h + fila('tr-total', 'Total', tot) : '<tr><td colspan="8" class="t-mute" style="padding:16px;text-align:center">Sin inversión ni metas de educación continua o microcredenciales en el rango</td></tr>';
}
// Cómo se calcula: ventanas, fuentes y cruce de matrículas, con las cifras del rango elegido
function renderNotas(f){
  const cruces = {}, mats = RAW.filter(r => r.src === 'm' && formOk(r.form, f) && (!f.sede || r.sede === f.sede) && (!f.prog || r.pk === f.prog) && enRango(r, f));
  mats.forEach(r => { const k = r.cruce || CFG.sinCruce; cruces[k] = (cruces[k] || 0) + r.liq });
  const tl = Object.values(cruces).reduce((a, x) => a + x, 0), sin = cruces[CFG.sinCruce] || 0;
  const orden = ['Correo', 'Celular', 'Documento'].filter(k => cruces[k]).map(k => `${fN(cruces[k])} por ${k.toLowerCase()}`);
  const p = (tt, x) => `<b>${tt}</b>: ${x} `;
  document.getElementById('notas').innerHTML =
    p('Ventanas', `pauta del ${fDateY(f.desde)} al ${fDateY(f.hasta)}. ` + (PERIODO_MODE()
      ? `Leads, oportunidades y matrículas de Técnicos: el periodo ${CFG.periodo} completo hasta el ${fDateY(f.hasta)}, con leads desde antes del inicio de la pauta (${fDate(CFG.inicio)}); los de Empresas, por fecha dentro del rango.`
      : 'leads, oportunidades y matrículas del CRM, por fecha dentro del rango. Con «Periodo ' + CFG.periodo + '» se leen los de Técnicos por periodo.')) +
    p('Inversión', 'todo va en pesos colombianos y es la inversión del cliente, la misma base del presupuesto y de las metas del plan. Meta, Google y TikTok salen de sus cuentas por API; programática se carga como ajuste y puede no tener ejecución registrada: se muestra así, no como error.') +
    p('Ritmo esperado', 'es el presupuesto por los días transcurridos entre los días del periodo (Técnicos ' + fDate(CFG.inicio) + ' – ' + fDateY(CFG.fin) + '; Empresas, cada mes). La ruta mensual de Técnicos marca otra curva, porque la inversión se reparte distinto por mes: se lee en su gráfico.') +
    p('Leads de plataforma y del CRM', 'el lead de plataforma es el que reporta cada cuenta de pauta; el del CRM es el que llegó a CESDE con esa fuente. No son iguales y se muestran separados. La meta de leads y el costo por lead son de pauta y se leen sobre el CRM; la meta de matrículas es total, de todas las fuentes.') +
    p('Cómo se cruzan las matrículas', `cada matrícula se cruza con su lead del CRM por correo, luego por celular y luego por documento. Lo que no cruza queda como «Sin cruce» y no se asigna a ninguna fuente, así que las matrículas de pauta, orgánico y otras fuentes son un mínimo. ` +
      (tl ? `En el rango: de ${fN(tl)} liquidaciones, ${orden.join(', ')}${orden.length ? ' y ' : ''}${fN(sin)} sin cruce.` : 'En el rango no hay liquidaciones en el informe.')) +
    p('Fuentes', `pauta por API, con datos hasta el ${ULT.pauta ? fDateY(ULT.pauta) : '—'}; CRM de leads y oportunidades hasta el ${ULT.lead ? fDateY(ULT.lead) : '—'}; informe de matrículas más reciente, con liquidaciones hasta el ${ULT.liq ? fDateY(ULT.liq) : '—'}. Las matrículas posteriores a esa fecha aún no están en el informe.`) +
    p('Campañas generales', 'no tienen un programa específico en el CRM: su fila muestra «—» en leads y matrículas del CRM, pero esos leads y matrículas sí suman en los totales y en cada sede.') +
    p('Presupuesto y metas', 'las del plan. Con el botón de meta encendido se toma la meta completa del periodo (Técnicos) o de los meses que toca el rango (Empresas); apagado, la parte proporcional a los días del rango. Lo logrado (inversión, leads, matrículas) se cuenta siempre por las fechas elegidas.') +
    p('Costos', 'el costo por lead y por matrícula se calcula solo cuando hay inversión y resultados; sin alguno de los dos se muestra «—», no cero.');
}
load();
