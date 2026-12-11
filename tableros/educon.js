/* Tablero de Educación continua de CESDE (cursos, talleres, diplomados y microcredenciales): pauta y leads de la Fuente de datos v2.
   Es nuevo y sencillo: no hay oportunidades ni matrículas, ni periodos académicos (van por oferta o evento). Se mira por semana, como el Dashboard Educon de Analytics.
   La pauta es la inversión cliente de PAUTA_DIARIA (igual que en seguimiento.js); los leads salen de CRM_LEADS (CRM y, de junio a noviembre, las hojas de Google). */
const SHEET_ID = '1daVCWDInj2EwLSxMa2wVJkz2mpjnrBlCyE85BQwT6FY';
const DESDE = '2026-06-01';
const FORMS = `(E = 'Educación Continua' or E = 'Microcredenciales')`;
// Fuera del tablero, como en el Dashboard Educon de Analytics: «Cuida y Actúa» (pauta por error, 7-dic) y el Diplomado en Cuidado Domiciliario
// (pauta de junio sin ninguna fuente de leads: sus leads nunca llegaron al CRM ni a las hojas)
const EXCL = k => /cuida y act|cuidado domiciliario/i.test(k || '');
const SRC = {
  pauta: { sheet: 'PAUTA_DIARIA', tq: `select A,E,G,H,sum(J),sum(K) where A >= date '${DESDE}' and ${FORMS} group by A,E,G,H` },
  metas: { sheet: 'PRESUPUESTO_Y_METAS', tq: `select C,I,G,H where A = 'Educación Continua'` },
  leads: { sheet: 'CRM_LEADS', tq: `select A,D,F,H,G,sum(M) where ${FORMS.replace(/E =/g, 'D =')} and A >= '${DESDE}' group by A,D,F,H,G` },
};
const MESES = ['','ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
const OPS = ['Cursos', 'Talleres', 'Diplomados', 'Microcredenciales'];

let PA = [], LE = [], MET = [], SPAN = {};
let QUICK = 'todo', CH = {}, ANIMAR = true;

// ── Formato y parsers (los mismos de tecnicos.js / empresas.js) ─────────────
const t = v => String(v ?? '').trim();
function numA(v){ if(typeof v === 'number') return isFinite(v) ? v : 0; const x = parseFloat(t(v).replace(/\s/g,'')); return isFinite(x) ? x : 0 }
function numM(v){ if(typeof v === 'number') return isFinite(v) ? v : 0; let s = t(v).replace(/[$\s%]/g,''); if(!s) return 0;
  s = s.indexOf(',') >= 0 ? s.replace(/\./g,'').replace(',','.') : s.replace(/\./g,''); return parseFloat(s) || 0 }
function iso(v){ const s = String(v||''), m = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if(m) return `${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;
  const i = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  return i ? `${i[1]}-${i[2].padStart(2,'0')}-${i[3].padStart(2,'0')}` : '' }
function norm(s){ return String(s||'').trim().toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g,'') }
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const ok = n => n !== null && n !== undefined && isFinite(n);
const fCOP = n => !ok(n) ? '—' : '$' + Math.round(n).toLocaleString('es-CO');
const fN = n => !ok(n) ? '—' : Math.round(n).toLocaleString('es-CO');
const fP = n => !ok(n) ? '—' : (n*100).toLocaleString('es-CO',{maximumFractionDigits:1}) + '%';
const div = (a,b) => b ? a/b : null;
const fDate = s => { const p = s.split('-'); return `${+p[2]} ${MESES[+p[1]]}` };
const fDateY = s => `${fDate(s)} ${s.slice(0,4)}`;
function days(a,b){ return Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1 }
function addDays(s,n){ return new Date(Date.parse(s) + n*864e5).toISOString().slice(0,10) }
const addMes = (k, n) => { const [y, m] = k.split('-').map(Number), d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0,7) };
const lunes = s => addDays(s, -((new Date(s + 'T00:00:00Z').getUTCDay() + 6) % 7));
const todayISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset()*6e4).toISOString().slice(0,10) };
function cls(p){ return p === null ? 't-mute' : p >= .8 ? 't-pos' : p >= .5 ? 't-mid' : 't-neg' }
function bgc(p){ return p >= .8 ? 'bg-pos' : p >= .5 ? 'bg-mid' : 'bg-neg' }
const nF = v => Math.round(v).toLocaleString('es-CO'), pF = v => v.toLocaleString('es-CO',{maximumFractionDigits:1}) + '%';
const kM = v => v >= 1e6 ? '$' + (v / 1e6).toLocaleString('es-CO', { maximumFractionDigits:1 }) + 'M' : '$' + Math.round(v / 1e3).toLocaleString('es-CO') + 'k';

// ── Clasificación ───────────────────────────────────────────────────────────
// Operación (como la columna «Operación» de EDUCON_Consolidado en Analytics)
function opDe(form, pk){ if(/micro/i.test(form) || /micro/i.test(pk)) return 'Microcredenciales'; if(/diplomado/i.test(pk)) return 'Diplomados';
  if(/taller|asados|cena|postres|cata de|maridaje/i.test(pk)) return 'Talleres'; return 'Cursos' }
const fuG = s => s === 'Pauta' || s === 'Orgánico' ? s : 'Otras fuentes';

// ── Carga ───────────────────────────────────────────────────────────────────
let SEQ = 0;
function gvizRows(res){
  if(res?.status !== 'ok' || !res.table) throw new Error('Respuesta inválida de Google Sheets');
  const cols = res.table.cols || [];
  return (res.table.rows || []).map(row => cols.map((col, i) => { const c = row.c?.[i];
    if(!c || c.v === null || c.v === undefined) return '';
    if(col.type === 'date' || col.type === 'datetime'){ const m = String(c.v).match(/^Date\((\d+),(\d+),(\d+)/); if(m) return `${m[1]}-${+m[2]+1}-${m[3]}`; if(c.f) return c.f }
    return c.v })) }
function fetchTab(src){ return location.protocol.startsWith('http') ? fetchCSV(src) : fetchJSONP(src) }
function fetchCSV({sheet, tq}){ return new Promise((res, rej) => {
  const u = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&headers=1&sheet=${encodeURIComponent(sheet)}${tq ? '&tq=' + encodeURIComponent(tq) : ''}&_=${Date.now()}`;
  Papa.parse(u, {download:true, header:false, skipEmptyLines:true, complete: r => res(r.data.slice(1)), error: rej }) }) }
function fetchJSONP({sheet, tq}){ return new Promise((res, rej) => {
  const cb = `__ec_${Date.now()}_${++SEQ}`, s = document.createElement('script');
  const to = setTimeout(() => { cleanup(); rej(new Error('timeout')) }, 60000);
  const cleanup = () => { clearTimeout(to); s.remove(); delete window[cb] };
  window[cb] = r => { cleanup(); try{ res(gvizRows(r)) } catch(e){ rej(e) } };
  const u = new URL(`https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq`);
  u.searchParams.set('tqx', `out:json;responseHandler:${cb}`); u.searchParams.set('sheet', sheet); u.searchParams.set('headers', '1'); u.searchParams.set('_', Date.now());
  if(tq) u.searchParams.set('tq', tq);
  s.src = u.toString(); s.async = true; s.onerror = () => { cleanup(); rej(new Error('red')) }; document.head.appendChild(s) }) }

function load(){
  document.getElementById('loading').style.display = 'flex';
  Promise.all(['pauta','metas','leads'].map(k => fetchTab(SRC[k]))).then(r => {
    build(...r); prepare();
    const tm = new Date().toLocaleString('es-CO', {day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'});
    document.getElementById('last-upd').textContent = 'Datos cargados: ' + tm;
    document.getElementById('last-upd-side').textContent = tm;
    document.getElementById('loading').style.display = 'none';
    window.__listo = true;
  }).catch(e => { console.error(e); document.getElementById('ld-msg').textContent = 'No se pudo leer la hoja de CESDE. Prueba actualizar en un momento.'; window.__error = String(e) });
}

function build(pa, me, le){
  // PAUTA_DIARIA: Fecha | Formación | Programa | Medio | Inversión cliente | Leads plataforma (Meta)
  PA = []; pa.forEach(x => { const d = iso(x[0]), pk = t(x[2]), medio = t(x[3]); if(!d || EXCL(pk) || /^UGC/.test(norm(medio)) || /^BRANDING/.test(norm(pk))) return;
    PA.push({ d, pk, op: opDe(t(x[1]), pk), fu:'Pauta', inv:numA(x[4]), lp:numA(x[5]) }) });
  // CRM_LEADS: Fecha | Formación | Programa | Fuente agrupada | Fuente CRM | n
  LE = []; le.forEach(x => { const d = iso(x[0]), pk = t(x[2]); if(!d || EXCL(pk)) return;
    LE.push({ d, pk, op: opDe(t(x[1]), pk), fu: fuG(t(x[3])), canal: t(x[4]), n:numA(x[5]) }) });
  // PRESUPUESTO_Y_METAS (Educación Continua): Programa | Presupuesto | Inicio | Fin. Hoy solo los 3 talleres.
  MET = []; me.forEach(x => { const pk = t(x[0]), ppto = numM(x[1]); if(pk && ppto && !EXCL(pk)) MET.push({ pk, op: opDe('', pk), ppto, ini: iso(x[2]), fin: iso(x[3]) }) });
  // Vigencia de cada evento: las fechas de la hoja o, si no las trae, del primer al último día con pauta del programa
  SPAN = {}; PA.forEach(r => { const s = SPAN[r.pk] = SPAN[r.pk] || { a: r.d, b: r.d }; if(r.d < s.a) s.a = r.d; if(r.d > s.b) s.b = r.d });
  MET.forEach(m => { const s = SPAN[m.pk] || {}; m.a = m.ini || s.a || ''; m.b = m.fin || s.b || '' });
}

// ── Filtros ─────────────────────────────────────────────────────────────────
function fillSel(id, opts, sel){ const el = document.getElementById(id);
  el.innerHTML = el.options[0].outerHTML + opts.map(o => `<option value="${esc(o)}"${o===sel?' selected':''}>${esc(o)}</option>`).join('');
  if(sel && !opts.includes(sel)) el.value = '' }
function prepare(){
  fillSel('f-fu', ['Pauta', 'Orgánico', ...(LE.some(r => r.fu === 'Otras fuentes') ? ['Otras fuentes'] : [])], document.getElementById('f-fu').value);
  setQuick(QUICK || 'todo') }
const QUICKS = [['todo','Desde junio 2026'],['mes','Este mes'],['m3','Últimos 3 meses'],['anio','Este año']];
function setQuick(k){
  const hoy = todayISO(), mes = hoy.slice(0,7);
  const a = k === 'mes' ? mes + '-01' : k === 'm3' ? addMes(mes, -2) + '-01' : k === 'anio' ? hoy.slice(0,4) + '-01-01' : DESDE;
  document.getElementById('f-desde').value = a; document.getElementById('f-hasta').value = hoy;
  QUICK = k; document.getElementById('quick').innerHTML = QUICKS.map(([q,l]) => `<button class="qbtn${q === QUICK ? ' on' : ''}" onclick="setQuick('${q}')">${l}</button>`).join('');
  cascade(); render() }
function onDate(){ QUICK = ''; document.querySelectorAll('#quick .qbtn').forEach(b => b.classList.remove('on')); cascade(); render() }
function onSel(){ cascade(); render() }
function resetFilters(){ ['f-op','f-prog','f-fu'].forEach(id => document.getElementById(id).value = ''); setQuick('todo') }
function F(){ const g = id => document.getElementById(id).value;
  return { desde: g('f-desde'), hasta: g('f-hasta'), op: g('f-op'), prog: g('f-prog'), fu: g('f-fu') } }
const enR = (r, f) => r.d >= f.desde && r.d <= f.hasta;
const dim = (r, f) => (!f.op || r.op === f.op) && (!f.prog || r.pk === f.prog) && (!f.fu || r.fu === f.fu);
function cascade(){
  const f = F(), rows = [...PA, ...LE].filter(r => enR(r, f));
  fillSel('f-op', OPS.filter(o => rows.some(r => r.op === o)), f.op);
  const op = document.getElementById('f-op').value;
  fillSel('f-prog', [...new Set(rows.filter(r => !op || r.op === op).map(r => r.pk))].sort((a, b) => a.localeCompare(b, 'es')), f.prog) }

// ── Cálculo ─────────────────────────────────────────────────────────────────
const Z = () => ({ inv:0, lp:0, lc:0, lcP:0, lcO:0, ppto:0, invE:0 });
const add = (a, b) => { Object.keys(a).forEach(k => a[k] += b[k] || 0); return a };
function agg(f, key){
  const G = {}, g = k => G[k] = G[k] || Z(), K = r => key ? key(r) : 'T';
  PA.forEach(r => { if(!enR(r, f) || !dim(r, f)) return; const e = g(K(r)); e.inv += r.inv; e.lp += r.lp });
  LE.forEach(r => { if(!enR(r, f) || !dim(r, f)) return; const e = g(K(r)); e.lc += r.n; if(r.fu === 'Pauta') e.lcP += r.n; else e.lcO += r.n });
  return G }
// Presupuesto por evento: entra si el evento está vigente en algún día del rango. invE = lo invertido en el rango por los eventos con presupuesto.
function pptos(f, key){
  const G = {}, fu = f.fu && f.fu !== 'Pauta';
  MET.forEach(m => { if(fu || (f.op && m.op !== f.op) || (f.prog && m.pk !== f.prog) || !m.a || m.a > f.hasta || m.b < f.desde) return;
    const k = key ? key(m) : 'T', e = G[k] = G[k] || Z(); e.ppto += m.ppto;
    PA.forEach(r => { if(r.pk === m.pk && enR(r, f)) e.invE += r.inv }) });
  return G }
// CPL solo con 10 o más leads: con 2 leads en una semana saldría un CPL de $74.000 que no dice nada
const X = e => ({ ...e, cplM: e.lp >= 10 ? e.inv / e.lp : null, cplC: e.inv && e.lcP >= 10 ? e.inv / e.lcP : null, ejec: div(e.invE, e.ppto), pInt: div(e.lcP, e.lp) });
function total(f){ const e = agg(f).T || Z(), p = pptos(f).T; if(p){ e.ppto = p.ppto; e.invE = p.invE } return X(e) }

// ── Render ──────────────────────────────────────────────────────────────────
const anim = () => ANIMAR ? {} : { animation:false };
function chart(id, cfg){ if(CH[id]) CH[id].destroy(); CH[id] = new Chart(document.getElementById(id), cfg) }
const yCOP = { beginAtZero:true, border:{display:false}, ticks:{ maxTicksLimit:5, callback: v => kM(v) } };
const yN = { beginAtZero:true, border:{display:false}, ticks:{ maxTicksLimit:5 } };
function render(){
  const f = F(); if(!f.desde || !f.hasta || f.desde > f.hasta) return;
  const T = total(f);
  document.getElementById('rango-note').textContent = `Educación continua · ${fDateY(f.desde)} – ${fDateY(f.hasta)} · ${days(f.desde, f.hasta)} días`;
  renderKPIs(T); renderSemanas(f); renderPpto(f); renderProg(f); renderOper(f); renderNotas();
  ANIMAR = false }

function bar(p, lbl){ if(p === null) return '';
  return `<div class="kpi-bwrap"><div class="kpi-brow"><span>${lbl}</span><span class="${cls(p)}">${fP(p)}</span></div><div class="kpi-bar"><div class="kpi-bfill ${bgc(p)}" style="width:${Math.min(p*100,100)}%"></div></div></div>` }
function renderKPIs(T){
  const st = (l, v, sub, extra) => `<div class="stat"><div class="stat-l">${l}</div><div class="stat-n">${v}</div>${sub ? `<div class="stat-s">${sub}</div>` : ''}${extra || ''}</div>`;
  document.getElementById('kpi-grid').innerHTML =
    '<div class="stats-hero">' + [
      st('Inversión', fCOP(T.inv), T.ppto ? `presupuesto de eventos ${fCOP(T.ppto)} · invertido en ellos ${fCOP(T.invE)}` : 'sin presupuesto cargado para lo elegido', bar(T.ejec, 'Ejecución de los eventos con presupuesto')),
      st('Leads de Meta', fN(T.lp), 'formularios que cuenta la plataforma · CPL Meta ' + fCOP(T.cplM)),
      st('Leads CRM', '<span class="ad-fill">' + fN(T.lc) + '</span>', `pauta ${fN(T.lcP)} · orgánico ${fN(T.lcO)}`),
      st('CPL CRM', fCOP(T.cplC), 'inversión ÷ leads CRM de pauta'),
    ].join('') + '</div>' +
    '<div class="stats-row">' + [
      st('Leads CRM de pauta ÷ leads de Meta', fP(T.pInt), 'Meta cuenta cada formulario; el CRM une a la persona que se inscribe a varios'),
      st('Programas con pauta', fN(new Set(PA.filter(r => enR(r, F()) && dim(r, F()) && r.inv).map(r => r.pk)).size), 'en el rango elegido'),
    ].join('') + '</div>' }

/* Valor encima (ds._fmt) y texto debajo de la línea del cero (ds._sub) */
const GRP = { id:'grp', afterDatasetsDraw(c){ const x = c.ctx, D = c.data.datasets, M = D.map((d, i) => c.getDatasetMeta(i)).filter(m => !m.hidden);
  if(!M.length) return; x.save(); x.textAlign = 'center';
  M.forEach(m => { const ds = D[m.index]; m.data.forEach((el, j) => { const v = ds.data[j], sub = ds._sub && ds._sub[j];
    if(sub){ x.font = '400 9.5px Inter, sans-serif'; x.fillStyle = '#8a8a85'; x.fillText(sub, el.x, c.chartArea.bottom + 14) }
    if(ds._fmt && v !== null && v !== undefined){ x.font = '500 10.5px Inter, sans-serif'; x.fillStyle = '#5b5b57'; x.fillText(ds._fmt(v), el.x, el.y - 5) } }) });
  x.restore() } };
/* Texto centrado encima de cada grupo de barras (options._top) */
const TOP = { id:'top', afterDatasetsDraw(c){ const v = c.options._top; if(!v) return; const x = c.ctx, M = c.data.datasets.map((d, i) => c.getDatasetMeta(i)).filter(m => !m.hidden);
  if(!M.length) return; x.save(); x.textAlign = 'center'; x.font = '600 11.5px Inter, sans-serif'; x.fillStyle = '#1a1a18';
  v.forEach((s, j) => { const els = M.map(m => m.data[j]).filter(Boolean); if(!els.length || !s) return;
    const xs = [...new Set(els.map(e => Math.round(e.x)))], cx = xs.reduce((a, b) => a + b, 0) / xs.length, top = Math.min(...els.map(e => e.y));
    x.fillText(s, cx, top - 7) }); x.restore() } };
/* Etiquetas por serie (ds._lab, ds._col, ds._pos 'up' / 'sub') */
const LABS = { id:'labs', afterDatasetsDraw(c){ const x = c.ctx; c.data.datasets.forEach((ds, i) => { const m = c.getDatasetMeta(i); if(!ds._lab || m.hidden) return;
  x.save(); x.textAlign = 'center'; x.font = '600 10px Inter, sans-serif'; x.lineWidth = 3; x.strokeStyle = '#fff'; x.lineJoin = 'round'; x.fillStyle = ds._col || '#333';
  m.data.forEach((el, j) => { const v = ds.data[j]; if(v === null || v === undefined || (ds._pos === 'sub' && !v)) return; const tx = ds._lab(v);
    if(ds._pos === 'sub'){ x.textBaseline = 'top'; x.fillText(tx, el.x, c.chartArea.bottom + 5) }
    else { x.textBaseline = 'bottom'; x.strokeText(tx, el.x, el.y - 6); x.fillText(tx, el.x, el.y - 6) } }); x.restore() }) } };
// Nombre de programa en varias líneas para el eje
const corto = s => s.replace(/^Taller de /i, '').replace(/ \(Medellín\)$/, '');
function lineas(s, n = 22){ const out = []; let l = ''; corto(s).split(' ').forEach(w => { if((l + ' ' + w).trim().length > n && l){ out.push(l); l = w } else l = (l + ' ' + w).trim() }); if(l) out.push(l); return out }

// ── Semana a semana ─────────────────────────────────────────────────────────
function renderSemanas(f){
  const G = agg(f, r => lunes(r.d)), ks = Object.keys(G).filter(k => G[k].inv || G[k].lc || G[k].lp).sort(), S = ks.map(k => X(G[k]));
  const lbl = ks.map(k => fDate(k < f.desde ? f.desde : k));
  chart('ch-s1', { type:'bar', data:{ labels: lbl, datasets:[
      { type:'line', label:'Leads de Meta', data: S.map(e => e.lp), borderColor: ADC.c.google, yAxisID:'y1', tension:.25, pointRadius:3, _lab: nF, _col:'#a86b00', _pos:'up' },
      { type:'line', label:'Leads CRM', data: S.map(e => e.lc), borderColor: ADC.c.sumi, yAxisID:'y1', tension:.25, pointRadius:3, _lab: nF, _col: ADC.c.sumi, _pos:'up' },
      { type:'bar', label:'Inversión', data: S.map(e => e.inv), backgroundColor: ADC.c.borde, yAxisID:'y', maxBarThickness:34, _lab: kM, _col:'#6b6b66', _pos:'sub' } ] }, plugins:[LABS],
    options:{ ...anim(), responsive:true, maintainAspectRatio:false, layout:{padding:{top:14}}, interaction:{ mode:'index', intersect:false },
      plugins:{ legend:{ position:'bottom' }, tooltip:{ callbacks:{ title: it => 'Semana del ' + fDate(ks[it[0].dataIndex]), label: c => c.dataset.label + ': ' + (c.dataset.yAxisID === 'y' ? fCOP(c.raw) : fN(c.raw)) } } },
      scales:{ x:{ grid:{display:false}, ticks:{ padding:18 } }, y:{ ...yCOP, position:'left', grace:'10%' }, y1:{ ...yN, position:'right', grid:{display:false}, grace:'15%' } } } });
  chart('ch-s2', { type:'line', data:{ labels: lbl, datasets:[
      { label:'CPL Meta', data: S.map(e => e.cplM === null ? null : Math.round(e.cplM)), borderColor: ADC.c.google, tension:.25, pointRadius:3, spanGaps:true, _lab: fCOP, _col:'#a86b00', _pos:'up' },
      { label:'CPL CRM', data: S.map(e => e.cplC === null ? null : Math.round(e.cplC)), borderColor: ADC.c.sumi, tension:.25, pointRadius:3, spanGaps:true, _lab: fCOP, _col: ADC.c.sumi, _pos:'up' } ] }, plugins:[LABS],
    options:{ ...anim(), responsive:true, maintainAspectRatio:false, layout:{padding:{top:14}}, interaction:{ mode:'index', intersect:false },
      plugins:{ legend:{ position:'bottom' }, tooltip:{ callbacks:{ label: c => c.dataset.label + ': ' + fCOP(c.raw) } } },
      scales:{ x:{ grid:{display:false} }, y:{ beginAtZero:true, border:{display:false}, grace:'15%', ticks:{ maxTicksLimit:5, callback: v => fCOP(v) } } } } });
  // por día
  const D = {}; LE.forEach(r => { if(!enR(r, f) || !dim(r, f)) return; const e = D[r.d] = D[r.d] || { p:0, o:0 }; if(r.fu === 'Pauta') e.p += r.n; else e.o += r.n });
  const dd = Object.keys(D).sort();
  chart('ch-s3', { type:'bar', data:{ labels: dd.map(fDate), datasets:[
      { label:'Pauta', data: dd.map(d => D[d].p), backgroundColor: ADC.c.sumi, stack:'l' },
      { label:'Orgánico', data: dd.map(d => D[d].o), backgroundColor: ADC.c.organico, stack:'l' } ] },
    options:{ ...anim(), responsive:true, maintainAspectRatio:false, plugins:{ legend:{ position:'bottom' } }, scales:{ x:{ stacked:true, grid:{display:false}, ticks:{ autoSkip:true, maxRotation:0 } }, y:{ ...yN, stacked:true } } } });
  // tabla
  const cols = [['inv','Inversión','c'],['lp','Leads de Meta','n'],['cplM','CPL Meta','c'],['lcP','Leads CRM pauta','n'],['lcO','Leads CRM orgánico','n'],['lc','Leads CRM','n'],['cplC','CPL CRM','c']];
  document.getElementById('sem-head').innerHTML = thead('Semana del', cols);
  document.getElementById('sem-body').innerHTML = ks.map((k, i) => fila(fDateY(k), S[i], cols)).join('') + fila('Total', total(f), cols, 'tr-total') }
const celda = (v, tp) => `<td class="r">${tp === 'p' ? fP(v) : tp === 'c' ? (v ? fCOP(v) : '—') : fN(v)}</td>`;
const thead = (first, cols) => '<tr><th>' + first + '</th>' + cols.map(c => `<th class="r">${c[1]}</th>`).join('') + '</tr>';
const fila = (lab, e, cols, cl) => `<tr${cl ? ` class="${cl}"` : ''}><td>${lab}</td>` + cols.map(c => celda(e[c[0]], c[2])).join('') + '</tr>';

// ── Presupuesto por evento ──────────────────────────────────────────────────
function renderPpto(f){
  const G = pptos(f, m => m.pk), ks = Object.keys(G).sort((a, b) => G[b].ppto - G[a].ppto);
  const card = document.getElementById('ch-pp').closest('.card');
  document.getElementById('ppto-note').textContent = ks.length
    ? 'Gris: presupuesto del evento · negro: invertido en el rango · arriba el % de ejecución. Hoy solo los talleres tienen presupuesto cargado; el evento entra si está vigente en algún día del rango.'
    : 'Ningún evento con presupuesto está vigente en lo elegido. Hoy solo los talleres de noviembre y diciembre tienen presupuesto cargado.';
  card.style.display = ks.length ? '' : 'none'; if(!ks.length) return;
  chart('ch-pp', { type:'bar', data:{ labels: ks.map(k => lineas(k)), datasets:[
      { label:'Presupuesto', data: ks.map(k => G[k].ppto), backgroundColor: ADC.alpha(ADC.c.sumi, .28), barPercentage:.94, categoryPercentage:.4, _sub: ks.map(k => fCOP(G[k].ppto)) },
      { label:'Invertido', data: ks.map(k => G[k].invE), backgroundColor: ADC.c.sumi, barPercentage:.94, categoryPercentage:.4, _sub: ks.map(k => fCOP(G[k].invE)) } ] }, plugins:[GRP, TOP],
    options:{ ...anim(), responsive:true, maintainAspectRatio:false, layout:{padding:{top:22}}, _top: ks.map(k => fP(div(G[k].invE, G[k].ppto))),
      plugins:{ legend:{ position:'bottom', onClick: () => {} }, tooltip:{ callbacks:{ title: it => ks[it[0].dataIndex], label: c => c.dataset.label + ': ' + fCOP(c.raw) } } },
      scales:{ x:{ grid:{display:false}, ticks:{ padding:22 } }, y:{ ...yCOP, grace:'14%' } } } }) }

// ── Programas ───────────────────────────────────────────────────────────────
function renderProg(f){
  const G = agg(f, r => r.pk), P = pptos(f, m => m.pk);
  Object.keys(P).forEach(k => { G[k] = G[k] || Z(); G[k].ppto = P[k].ppto; G[k].invE = P[k].invE });
  const ks = Object.keys(G).filter(k => G[k].inv || G[k].lc || G[k].lp).sort((a, b) => (G[b].lp + G[b].lc) - (G[a].lp + G[a].lc));
  const op = k => (PA.find(r => r.pk === k) || LE.find(r => r.pk === k) || MET.find(r => r.pk === k) || {}).op || 'Cursos';
  chart('ch-pg', { type:'bar', data:{ labels: ks.map(k => lineas(k)), datasets:[
      { label:'Leads de Meta', data: ks.map(k => G[k].lp), backgroundColor: ADC.alpha(ADC.c.sumi, .28), stack:'m', barPercentage:.94, categoryPercentage:.5, _sub: ks.map(k => fN(G[k].lp)) },
      { label:'Leads CRM de pauta', data: ks.map(k => G[k].lcP), backgroundColor: ADC.c.sumi, stack:'c', barPercentage:.94, categoryPercentage:.5, _sub: ks.map(k => fN(G[k].lcP)) },
      { label:'Leads CRM orgánico', data: ks.map(k => G[k].lcO), backgroundColor: ADC.c.organico, stack:'c', barPercentage:.94, categoryPercentage:.5 } ] }, plugins:[GRP, TOP],
    options:{ ...anim(), responsive:true, maintainAspectRatio:false, layout:{padding:{top:22}}, _top: ks.map(k => { const c = X(G[k]).cplC; return c === null ? '' : 'CPL ' + fCOP(c) }),
      plugins:{ legend:{ position:'bottom', onClick: () => {} }, tooltip:{ callbacks:{ title: it => ks[it[0].dataIndex], label: c => c.dataset.label + ': ' + fN(c.raw) } } },
      scales:{ x:{ grid:{display:false}, ticks:{ padding:22, font:{ size:11 } } }, y:{ ...yN, grace:'14%' } } } });
  const cols = [['ppto','Presupuesto','c'],['inv','Inversión','c'],['ejec','Ejecución','p'],['lp','Leads de Meta','n'],['cplM','CPL Meta','c'],['lcP','Leads CRM pauta','n'],['cplC','CPL CRM','c'],['lcO','Leads CRM orgánico','n'],['lc','Leads CRM','n']];
  document.getElementById('prog-head').innerHTML = thead('Operación / programa', cols);
  let html = ''; const T = Z();
  OPS.forEach(o => { const ps = ks.filter(k => op(k) === o); if(!ps.length) return; const e = ps.reduce((a, k) => add(a, G[k]), Z()); add(T, e);
    html += fila(`<b>${o}</b>`, X(e), cols, 'tr-grp') + (ps.length === 1 && ps[0] === o ? '' : ps.map(k => fila(`<span style="padding-left:18px">${esc(k)}</span>`, X(G[k]), cols)).join('')) });
  document.getElementById('prog-body').innerHTML = html + fila('Total', X(T), cols, 'tr-total') }

// ── Por operación ───────────────────────────────────────────────────────────
function renderOper(f){
  const G = agg(f, r => r.op), os = OPS.filter(o => G[o]);
  const dib = (id, campo, fm, color) => { const ks = os.filter(o => G[o][campo]).sort((a, b) => G[b][campo] - G[a][campo]), tot = ks.reduce((a, o) => a + G[o][campo], 0);
    chart(id, { type:'bar', data:{ labels: ks, datasets:[{ data: ks.map(o => G[o][campo]), backgroundColor: color, maxBarThickness:52, _fmt: v => tot ? pF(v / tot * 100) : '', _sub: ks.map(o => fm(G[o][campo])) }] }, plugins:[GRP],
      options:{ ...anim(), responsive:true, maintainAspectRatio:false, layout:{padding:{top:18}}, plugins:{ legend:{ display:false }, tooltip:{ callbacks:{ label: c => fm(c.raw) } } },
        scales:{ x:{ grid:{display:false}, ticks:{ padding:22 } }, y:{ ...(campo === 'inv' ? yCOP : yN), grace:'12%' } } } }) };
  dib('ch-op', 'inv', fCOP, ADC.c.borde); dib('ch-op2', 'lc', fN, ADC.c.sumi) }

function renderNotas(){
  document.getElementById('notas').innerHTML = [
    'Fuente: hoja «[CESDE] Fuente de datos v2» (PAUTA_DIARIA, CRM_LEADS y PRESUPUESTO_Y_METAS), formaciones Educación Continua y Microcredenciales. No hay periodos académicos: cada curso, taller o microcredencial va por su oferta.',
    'Inversión: inversión cliente de PAUTA_DIARIA, igual que el tablero de pauta. Leads de Meta: los formularios que cuenta la plataforma. CPL Meta = inversión ÷ leads de Meta. CPL CRM = inversión ÷ leads CRM de pauta.',
    'Leads CRM: los talleres (desde noviembre) salen del CRM; los cursos de junio a septiembre y la microcredencial (octubre y noviembre) llegaron por hojas de Google y nunca entraron al CRM, por eso no tienen estado ni gestión.',
    'Operación: Microcredenciales; Diplomados (nombre con «diplomado»); Talleres (asados, cena, postres, cata, maridaje); lo demás, Cursos. Igual que el filtro de operación del Dashboard Educon en Analytics.',
    'Presupuesto: por evento, de PRESUPUESTO_Y_METAS. Hoy solo lo tienen los 3 talleres. El evento entra si está vigente en algún día del rango (sus fechas o, si no las trae, del primer al último día con pauta). La ejecución compara lo invertido en esos eventos con su presupuesto.',
    'No se muestran «Cuida y Actúa» (pauta cargada por error) ni el Diplomado en Cuidado Domiciliario Integral (pauta de junio, sin ninguna fuente de leads), igual que en el Dashboard Educon de Analytics.',
    'Los CPL solo se muestran con 10 o más leads.',
    'No hay oportunidades ni matrículas de Educación continua en el CRM, por eso el tablero llega hasta leads.',
  ].map(s => `<p>${s}</p>`).join('') }

load();

// Alto de la barra de filtros fija: los saltos del menú caen debajo de ella
(() => { const tb = document.querySelector('.topbar'); if(!tb || !window.ResizeObserver) return;
  new ResizeObserver(() => document.documentElement.style.setProperty('--tb-h', tb.offsetHeight + 'px')).observe(tb) })();
