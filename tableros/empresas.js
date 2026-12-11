/* Tablero de Empresas de CESDE: CRM (leads, oportunidades), matrículas y pauta de la Fuente de datos v2, mes a mes.
   Empresas se mira por mes (como el dashboard de Zoho Empresas): sin periodos ni comparativo; metas y presupuesto son mensuales.
   La pauta se calcula igual que en seguimiento.js (inversión cliente, sin UGC ni branding) para que cuadre con ese tablero. */
const SHEET_ID = '1daVCWDInj2EwLSxMa2wVJkz2mpjnrBlCyE85BQwT6FY';
const FORM = 'Empresas', DESDE = '2025-01-01';
// Bolsas de presupuesto/meta que no son programas (la campaña general apunta a todos)
const NOPROG = k => /^(campa[ñn]a general|branding)/i.test(k || '');
const FUENTES = ['Pauta', 'Orgánico', 'Eventos', 'Comfama', 'Otras fuentes'];
const SRC = {
  pauta: { sheet: 'PAUTA_DIARIA', tq: `select A,F,G,H,sum(J),sum(K) where A >= date '${DESDE}' and E = '${FORM}' group by A,F,G,H` },
  metas: { sheet: 'PRESUPUESTO_Y_METAS', tq: `select B,C,D,F,G,H,I,J,K,L where A = '${FORM}'` },
  leads: { sheet: 'CRM_LEADS', tq: `select A,E,F,H,G,sum(M) where D = '${FORM}' and A >= '${DESDE}' group by A,E,F,H,G` },
  est:   { sheet: 'CRM_LEADS', tq: `select B,E,F,H,I,J,sum(M) where D = '${FORM}' and A >= '${DESDE}' group by B,E,F,H,I,J` },
  deals: { sheet: 'CRM_DEALS', tq: `select A,E,F,H,G,L,I,J,K,sum(N) where D = '${FORM}' and A >= '${DESDE}' group by A,E,F,H,G,L,I,J,K` },
  mat:   { sheet: 'MATRICULAS', tq: `select A,C,F,G,K,Q,J,sum(O),sum(P) where E = '${FORM}' and A >= '${DESDE}' group by A,C,F,G,K,Q,J` },
};
const MESES = ['','ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];

let PA = [], LE = [], EST = [], DE = [], MA = [], MET = [];
let QUICK = 'anio', SORT = { col: 'lc', dir: -1 }, CH = {}, ANIMAR = true;

// ── Formato y parsers (los mismos de tecnicos.js) ───────────────────────────
const t = v => String(v ?? '').trim();
function numA(v){ if(typeof v === 'number') return isFinite(v) ? v : 0; const x = parseFloat(t(v).replace(/\s/g,'')); return isFinite(x) ? x : 0 }
function numM(v){ if(typeof v === 'number') return isFinite(v) ? v : 0; let s = t(v).replace(/[$\s%]/g,''); if(!s) return 0;
  s = s.indexOf(',') >= 0 ? s.replace(/\./g,'').replace(',','.') : s.replace(/\./g,''); return parseFloat(s) || 0 }
function iso(v){ const s = String(v||''), m = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if(m) return `${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;
  const i = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  return i ? `${i[1]}-${i[2].padStart(2,'0')}-${i[3].padStart(2,'0')}` : '' }
function mesK(v){ const s = t(v), m = s.match(/(\d{4})-(\d{1,2})/); return m ? `${m[1]}-${m[2].padStart(2,'0')}` : '' }
function norm(s){ return String(s||'').trim().toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g,'') }
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const ok = n => n !== null && n !== undefined && isFinite(n);
const fCOP = n => !ok(n) ? '—' : '$' + Math.round(n).toLocaleString('es-CO');
const fN = n => !ok(n) ? '—' : Math.round(n).toLocaleString('es-CO');
const fP = n => !ok(n) ? '—' : (n*100).toLocaleString('es-CO',{maximumFractionDigits:1}) + '%';
const fD = n => !ok(n) ? '—' : n.toLocaleString('es-CO',{maximumFractionDigits:1});
const div = (a,b) => b ? a/b : null;
// Tasa entre etapas: con menos de 10 en la base no se muestra (con 1 lead y 47 matrículas saldría 4.700 %)
const tasa = (a,b) => b >= 10 ? a/b : null;
const fDate = s => { const p = s.split('-'); return `${+p[2]} ${MESES[+p[1]]}` };
const fDateY = s => `${fDate(s)} ${s.slice(0,4)}`;
const fMes = k => MESES[+k.slice(5,7)] + ' ' + k.slice(2,4);
function days(a,b){ return Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1 }
function addDays(s,n){ return new Date(Date.parse(s) + n*864e5).toISOString().slice(0,10) }
const finMes = k => { const [y, m] = k.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0,10) };
const addMes = (k, n) => { const [y, m] = k.split('-').map(Number), d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0,7) };
const todayISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset()*6e4).toISOString().slice(0,10) };
function cls(p){ return p === null ? 't-mute' : p >= .8 ? 't-pos' : p >= .5 ? 't-mid' : 't-neg' }
function bgc(p){ return p >= .8 ? 'bg-pos' : p >= .5 ? 'bg-mid' : 'bg-neg' }
const clsR = (p, rit) => p === null ? 't-mute' : rit ? cls(p / rit) : cls(p);
const bgR = (p, rit) => rit ? bgc(p / rit) : bgc(p);
const nF = v => Math.round(v).toLocaleString('es-CO'), pF = v => v.toLocaleString('es-CO',{maximumFractionDigits:1}) + '%';
const mM = v => '$' + (v / 1e6).toLocaleString('es-CO', { maximumFractionDigits:1 }) + 'M';

// ── Clasificación ───────────────────────────────────────────────────────────
const fuG = s => FUENTES.includes(s) && s !== 'Otras fuentes' ? s : 'Otras fuentes';
const fueraP = x => /^UGC/.test(norm(x.medio)) || /^BRANDING/.test(norm(x.pk));   // como en seguimiento.js
const FU_COLOR = () => ({ 'Pauta': ADC.c.sumi, 'Orgánico': ADC.c.organico, 'Comfama': ADC.c.meta, 'Eventos': ADC.c.tiktok, 'Otras fuentes': ADC.c.otro });
// Enviado a empresa (regla del embudo de Analytics, 7-dic): diseño viejo por fase; diseño nuevo por estado de fase o detalle, fuera de «Por prevalidar»
const ENV_VIEJO = ['EMPRESA','NO AVANZA EMPRESA','PRE LIQUIDACION','PRE-MATRICULA','MATRICULADO'];
const ENV_NUEVO = ['EMPRESA','NO AVANZA EMPRESA','EMP - MATRICULA','EMP - NO MATRICULA'];
function enviado(dis, fase, det, est){
  const F = norm(fase), E = norm(est), D = norm(det);
  if(/VIEJO/.test(norm(dis))) return ENV_VIEJO.includes(F) || E === 'EMPRESA';
  return F !== 'POR PREVALIDAR' && (ENV_NUEVO.includes(E) || D === 'EMP - ENVIADO A EMPRESA') }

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
  const cb = `__emp_${Date.now()}_${++SEQ}`, s = document.createElement('script');
  const to = setTimeout(() => { cleanup(); rej(new Error('timeout')) }, 60000);
  const cleanup = () => { clearTimeout(to); s.remove(); delete window[cb] };
  window[cb] = r => { cleanup(); try{ res(gvizRows(r)) } catch(e){ rej(e) } };
  const u = new URL(`https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq`);
  u.searchParams.set('tqx', `out:json;responseHandler:${cb}`); u.searchParams.set('sheet', sheet); u.searchParams.set('headers', '1'); u.searchParams.set('_', Date.now());
  if(tq) u.searchParams.set('tq', tq);
  s.src = u.toString(); s.async = true; s.onerror = () => { cleanup(); rej(new Error('red')) }; document.head.appendChild(s) }) }

function load(){
  document.getElementById('loading').style.display = 'flex';
  const K = ['pauta','metas','leads','est','deals','mat'];
  Promise.all(K.map(k => fetchTab(SRC[k]))).then(r => {
    build(...r); prepare();
    const tm = new Date().toLocaleString('es-CO', {day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'});
    document.getElementById('last-upd').textContent = 'Datos cargados: ' + tm;
    document.getElementById('last-upd-side').textContent = tm;
    document.getElementById('loading').style.display = 'none';
    window.__listo = true;
  }).catch(e => { console.error(e); document.getElementById('ld-msg').textContent = 'No se pudo leer la hoja de CESDE. Prueba actualizar en un momento.'; window.__error = String(e) });
}

function build(pa, me, le, es, de, ma){
  // PAUTA_DIARIA: Fecha | Sede | Programa | Medio | Inversión cliente | Leads
  PA = []; pa.forEach(x => { const d = iso(x[0]); if(!d) return; const r = { d, sede:t(x[1]), pk:t(x[2]), medio:t(x[3]), inv:numA(x[4]), lp:numA(x[5]), fu:'Pauta' }; if(!fueraP(r)) PA.push(r) });
  // CRM_LEADS: Fecha | Sede | Programa | Fuente agrupada | Fuente CRM (canal) | n
  LE = []; le.forEach(x => { const d = iso(x[0]); if(d) LE.push({ d, sede:t(x[1]), pk:t(x[2]), fu:fuG(t(x[3])), canal:t(x[4]), n:numA(x[5]) }) });
  // Estados (por mes de creación del lead): Mes | Sede | Programa | Fuente agrupada | Estado | Detalle | n
  EST = []; es.forEach(x => { const m = mesK(x[0]); if(m) EST.push({ m, sede:t(x[1]), pk:t(x[2]), fu:fuG(t(x[3])), a:t(x[4]) || 'Sin dato', b:t(x[5]) || 'Sin detalle', n:numA(x[6]) }) });
  // CRM_DEALS: Fecha | Sede | Programa | Fuente agrupada | Fuente CRM | Diseño | Fase | Detalle fase | Estado fase | n
  DE = []; de.forEach(x => { const d = iso(x[0]); if(!d) return;
    DE.push({ d, sede:t(x[1]), pk:t(x[2]), fu:fuG(t(x[3])), canal:t(x[4]), fase:t(x[6]) || 'Sin fase', det:t(x[7]) || 'Sin detalle', env: enviado(x[5], x[6], x[7], x[8]), n:numA(x[9]) }) });
  // MATRICULAS: Fecha liquidación | Fecha matrícula | Sede | Programa | Fuente agrupada | Días lead a liquidación | Fuente CRM | Liquidaciones | Matrículas
  MA = []; ma.forEach(x => { const d = iso(x[0]); if(!d) return; const fu = t(x[4]), dm = iso(x[1]);
    // Sin cruce = la liquidación no cruzó con la base de aspirantes: llegó sola → Orgánico / Tráfico Orgánico (como en Técnicos)
    const sc = fu === 'Sin cruce';
    MA.push({ d, sede:t(x[2]), pk:t(x[3]), fu: sc ? 'Orgánico' : fuG(fu), canal: sc ? 'Tráfico Orgánico' : t(x[6]), sc,
      dias: t(x[5]) === '' ? null : numA(x[5]), dlm: dm ? Math.max(0, days(d, dm) - 1) : null, liq:numA(x[7]), mat:numA(x[8]) }) });
  // PRESUPUESTO_Y_METAS: Sede | Programa | Medio | Mes | Inicio | Fin | Presupuesto | Meta leads | Meta leads orgánicos | Meta matrículas
  MET = []; me.forEach(x => { const m = { sede:t(x[0]), pk:t(x[1]), medio:t(x[2]), m:mesK(x[3]), ini:iso(x[4]), fin:iso(x[5]), ppto:numM(x[6]), lm:numM(x[7]), lo:numM(x[8]), mm:numM(x[9]) };
    if(m.m && !fueraP(m)) MET.push(m) });
  // Bogotá ya no aplica en Empresas: fuera de todo el tablero (como en Técnicos)
  const noBog = r => r.sede !== 'Bogotá';
  PA = PA.filter(noBog); LE = LE.filter(noBog); EST = EST.filter(noBog); DE = DE.filter(noBog); MA = MA.filter(noBog); MET = MET.filter(noBog);
}

// ── Filtros ─────────────────────────────────────────────────────────────────
function fillSel(id, opts, sel){ const el = document.getElementById(id);
  el.innerHTML = el.options[0].outerHTML + opts.map(o => `<option value="${esc(o)}"${o===sel?' selected':''}>${esc(o)}</option>`).join('');
  if(sel && !opts.includes(sel)) el.value = '' }
function prepare(){ fillSel('f-fu', FUENTES, document.getElementById('f-fu').value); setQuick(QUICK || 'anio') }
const QUICKS = [['mes','Este mes'],['m3','Últimos 3 meses'],['anio','Este año'],['m12','Últimos 12 meses']];
function setQuick(k){
  const hoy = todayISO(), mes = hoy.slice(0,7);
  const a = k === 'mes' ? mes + '-01' : k === 'm3' ? addMes(mes, -2) + '-01' : k === 'm12' ? addMes(mes, -11) + '-01' : hoy.slice(0,4) + '-01-01';
  document.getElementById('f-desde').value = a; document.getElementById('f-hasta').value = hoy;
  QUICK = k; document.getElementById('quick').innerHTML = QUICKS.map(([q,l]) => `<button class="qbtn${q === QUICK ? ' on' : ''}" onclick="setQuick('${q}')">${l}</button>`).join('');
  cascade(); render() }
function onDate(){ QUICK = ''; document.querySelectorAll('#quick .qbtn').forEach(b => b.classList.remove('on')); cascade(); render() }
function onSel(){ cascade(); render() }
function resetFilters(){ ['f-sede','f-prog','f-fu'].forEach(id => document.getElementById(id).value = ''); document.getElementById('q').value = ''; setQuick('anio') }
function F(){ const g = id => document.getElementById(id).value;
  return { desde: g('f-desde'), hasta: g('f-hasta'), sede: g('f-sede'), prog: g('f-prog'), fu: g('f-fu') } }
function cascade(){
  const f = F(), en = r => r.d >= f.desde && r.d <= f.hasta;
  const sedes = new Set([...LE.filter(en), ...MA.filter(en)].map(r => r.sede).filter(s => s && s !== 'Sin sede'));
  fillSel('f-sede', [...sedes].sort(), f.sede);
  const sede = document.getElementById('f-sede').value;
  const progs = new Set([...LE.filter(en), ...MA.filter(en)].filter(r => (!sede || r.sede === sede) && !NOPROG(r.pk)).map(r => r.pk).filter(p => p && p !== 'Sin programa'));
  fillSel('f-prog', [...progs].sort((a, b) => a.localeCompare(b, 'es')), f.prog) }

// Meses del rango (el primero y el último pueden estar incompletos)
function mesesDe(f){ const out = []; if(!f.desde || !f.hasta || f.desde > f.hasta) return out; let k = f.desde.slice(0,7); const z = f.hasta.slice(0,7);
  while(k <= z){ out.push(k); k = addMes(k, 1) } return out }
const dim = (r, f) => (!f.sede || r.sede === f.sede) && (!f.prog || r.pk === f.prog) && (!f.fu || r.fu === f.fu);
const enR = (r, f) => r.d >= f.desde && r.d <= f.hasta;

// ── Cálculo ─────────────────────────────────────────────────────────────────
const Z = () => ({ inv:0, lp:0, lc:0, lcP:0, opo:0, env:0, liq:0, mat:0, matP:0, dl:0, ld:0, ppto:0, pe:0, lm:0, lo:0, mm:0, glm:0 });
const NUM = Object.keys(Z());
const add = (a, b) => { NUM.forEach(k => a[k] += b[k] || 0); return a };
// Suma por llave; key(r, tipo) devuelve la llave o null para dejar la fila fuera
function agg(f, key){
  const G = {}, g = k => G[k] = G[k] || Z(), K = (r, tp) => key ? key(r, tp) : 'T';
  PA.forEach(r => { if(!enR(r, f) || !dim(r, f)) return; const k = K(r, 'p'); if(k === null) return; const e = g(k); e.inv += r.inv; e.lp += r.lp });
  LE.forEach(r => { if(!enR(r, f) || !dim(r, f)) return; const k = K(r, 'l'); if(k === null) return; const e = g(k); e.lc += r.n; if(r.fu === 'Pauta') e.lcP += r.n });
  DE.forEach(r => { if(!enR(r, f) || !dim(r, f)) return; const k = K(r, 'o'); if(k === null) return; const e = g(k); e.opo += r.n; if(r.env) e.env += r.n });
  MA.forEach(r => { if(!enR(r, f) || !dim(r, f)) return; const k = K(r, 'm'); if(k === null) return; const e = g(k);
    e.liq += r.liq; e.mat += r.mat; if(r.fu === 'Pauta') e.matP += r.mat; if(r.dias !== null){ e.dl += r.dias * r.liq; e.ld += r.liq } });
  return G }
// Metas de los meses del rango (completas). Presupuesto y meta de leads son de pauta; la de orgánicos es de las otras fuentes;
// la de matrículas es de todas las fuentes. pe = presupuesto esperado a la fecha final (ritmo por días de cada mes).
function corrMes(m, hasta){ const ini = m.ini || m.m + '-01', fin = m.fin || finMes(m.m); return hasta < ini ? 0 : hasta >= fin ? 1 : days(ini, hasta) / days(ini, fin) }
function metas(f, key){
  const G = {}, ms = new Set(mesesDe(f));
  MET.forEach(m => { if(!ms.has(m.m) || (f.sede && m.sede !== f.sede) || (f.prog && m.pk !== f.prog)) return;
    const k = key ? key(m) : 'T'; if(k === null) return; const e = G[k] = G[k] || Z();
    // Campañas generales (Charlas, Patrocinio…): su presupuesto sí cuenta, pero su meta de leads va aparte (glm):
    // sus leads llegan al CRM con el nombre de cada programa, así que no tienen contra qué medirse
    const gen = NOPROG(m.pk);
    if(!f.fu || f.fu === 'Pauta'){ e.ppto += m.ppto; e.pe += m.ppto * corrMes(m, f.hasta); if(gen) e.glm += m.lm; else e.lm += m.lm }
    if(gen) return;
    if(!f.fu || f.fu !== 'Pauta') e.lo += m.lo;
    if(!f.fu) e.mm += m.mm });
  return G }
const X = e => ({ ...e, lcO: e.lc - e.lcP, cplP: div(e.inv, e.lp), cplC: e.inv && e.lcP ? e.inv / e.lcP : null, cpm: e.inv && e.matP ? e.inv / e.matP : null,
  cLO: tasa(e.opo, e.lc), cOE: tasa(e.env, e.opo), cOL: tasa(e.liq, e.opo), cLM: tasa(e.mat, e.liq), cLead: tasa(e.mat, e.lc), cPM: tasa(e.matP, e.lcP),
  pP: div(e.matP, e.mat), dias: div(e.dl, e.ld), cumL: div(e.lcP, e.lm), cumO: div(e.lc - e.lcP, e.lo), cumM: div(e.mat, e.mm), cumI: div(e.inv, e.ppto), rit: div(e.pe, e.ppto) });
function total(f){ const e = agg(f).T || Z(), m = metas(f).T; if(m) ['ppto','pe','lm','lo','mm','glm'].forEach(k => e[k] = m[k]); return X(e) }

// ── Render ──────────────────────────────────────────────────────────────────
const anim = () => ANIMAR ? {} : { animation:false };
function chart(id, cfg){ if(CH[id]) CH[id].destroy(); CH[id] = new Chart(document.getElementById(id), cfg) }
const yCOP = { beginAtZero:true, border:{display:false}, ticks:{ maxTicksLimit:5, callback: v => '$' + (v/1e6).toLocaleString('es-CO') + 'M' } };
const yN = { beginAtZero:true, border:{display:false}, ticks:{ maxTicksLimit:5 } };
const btn = (on, js, l) => `<button class="qbtn${on ? ' on' : ''}" onclick="${js}">${l}</button>`;
function render(){
  const f = F(); if(!f.desde || !f.hasta || f.desde > f.hasta) return;
  const T = total(f), ms = mesesDe(f);
  document.getElementById('rango-note').textContent = `Empresas · ${fDateY(f.desde)} – ${fDateY(f.hasta)} · ${ms.length} ${ms.length === 1 ? 'mes' : 'meses'}` +
    ` · metas y presupuesto de ${ms.length === 1 ? fMes(ms[0]) : fMes(ms[0]) + ' a ' + fMes(ms[ms.length - 1])} completos`;
  renderKPIs(T); renderFunnel(T); renderMeses(f); renderMetas(f, T); renderFuentes(f); renderSedes(f);
  renderProg(); renderEstados(f); renderFases(f); renderTiempos(f); renderNotas();
  ANIMAR = false }

function bar(p, lbl, rit){ if(p === null) return '';
  return `<div class="kpi-bwrap"><div class="kpi-brow"><span>${lbl}</span><span class="${clsR(p, rit)}">${fP(p)}</span></div><div class="kpi-bar"><div class="kpi-bfill ${bgR(p, rit)}" style="width:${Math.min(p*100,100)}%"></div></div></div>` }
function renderKPIs(T){
  const st = (l, v, sub, extra) => `<div class="stat"><div class="stat-l">${l}</div><div class="stat-n">${v}</div>${sub ? `<div class="stat-s">${sub}</div>` : ''}${extra || ''}</div>`;
  const ritTxt = T.rit === null ? '' : ` · ritmo esperado ${fP(T.rit)}`;
  document.getElementById('kpi-grid').innerHTML =
    '<div class="stats-hero">' + [
      st('Leads CRM', fN(T.lc), `pauta ${fN(T.lcP)} · otras fuentes ${fN(T.lcO)}`),
      st('Oportunidades', fN(T.opo), fP(T.cLO) + ' de los leads (llegan a fases)'),
      st('Liquidaciones', fN(T.liq), fP(T.cOL) + ' de las oportunidades'),
      st('Matrículas', '<span class="ad-fill">' + fN(T.mat) + '</span>', `pauta ${fN(T.matP)} · ${fP(T.cLead)} de los leads`, bar(T.cumM, 'Meta ' + fN(T.mm || null) + ' (todas las fuentes)', T.rit)),
    ].join('') + '</div>' +
    '<div class="stats-row">' + [
      st('Inversión', fCOP(T.inv), T.ppto ? `presupuesto ${fCOP(T.ppto)}${ritTxt}` : 'sin presupuesto cargado', bar(T.cumI, 'Ejecución', T.rit)),
      st('Leads CRM de pauta', fN(T.lcP), 'leads plataforma ' + fN(T.lp), bar(T.cumL, 'Meta ' + fN(T.lm || null) + ' (programas)', T.rit) + (T.glm ? `<div class="stat-s">* Campañas generales: meta aparte de ${fN(T.glm)} leads, no entra en el cumplimiento</div>` : '')),
      st('Leads de otras fuentes', fN(T.lcO), 'orgánico, eventos, Comfama y otras', bar(T.cumO, 'Meta orgánicos ' + fN(T.lo || null), T.rit)),
      st('CPL CRM', fCOP(T.cplC), T.ppto && (T.lm + T.glm) ? 'CPL meta ' + fCOP(T.ppto / (T.lm + T.glm)) + ' (con generales)' : 'inversión entre leads CRM de pauta'),
      st('Costo por matrícula de pauta', fCOP(T.cpm), 'inversión entre matrículas de pauta'),
      st('Enviados a empresa', fN(T.env), fP(T.cOE) + ' de las oportunidades'),
    ].join('') + '</div>' }

function renderFunnel(T){
  document.getElementById('embudo-note').textContent = 'Leads del CRM → oportunidades (llegan a fases) → enviados a empresa → liquidaciones (informe de matrículas) → matrículas, por fecha dentro del rango. ' +
    'Cada etapa sale de su propia fuente: la tasa compara cifras, no sigue a cada persona.';
  const steps = [['Leads CRM', 'lc', null, ''], ['Oportunidades', 'opo', 'cLO', 'de los leads'], ['Enviados a empresa', 'env', 'cOE', 'de las oportunidades'], ['Liquidaciones', 'liq', 'cOL', 'de las oportunidades'], ['Matrículas', 'mat', 'cLM', 'de las liquidaciones']];
  const mx = Math.max(...steps.map(s => T[s[1]]), 1);
  document.getElementById('funnel').innerHTML =
    `<div class="f-row f-head"><div></div><div></div><div class="f-val"><span>Cantidad</span><span>Tasa</span></div><div class="f-cost"></div></div>` +
    steps.map(([l, k, r, tx], i) => `<div class="f-row"><div class="f-lbl">${l}</div><div class="f-track"><div class="f-fill${i === steps.length - 1 ? ' dark' : ''}" style="width:${Math.max(T[k]/mx*100, .4)}%"></div></div>
      <div class="f-val"><b>${fN(T[k])}</b><span class="t-mute">${r ? fP(T[r]) + ' ' + tx : ''}</span></div><div class="f-cost"></div></div>`).join('') }

// Tablas de embudo: columnas comunes
const COLS = [['lc','Leads','n'],['opo','Oportunidades','n'],['cLO','Lead → opo.','p'],['env','Enviados a empresa','n'],['liq','Liquidaciones','n'],['cOL','Opo. → liq.','p'],['mat','Matrículas','n'],['cLM','Liq. → mat.','p'],['cLead','Lead → mat.','p']];
const celda = (v, tp) => `<td class="r">${tp === 'p' ? fP(v) : tp === 'c' ? fCOP(v) : tp === 'd' ? fD(v) : fN(v)}</td>`;
const thead = (first, cols) => '<tr><th>' + first + '</th>' + cols.map(c => `<th class="r">${c[1]}</th>`).join('') + '</tr>';
const fila = (lab, e, cols, cl) => `<tr${cl ? ` class="${cl}"` : ''}><td>${lab}</td>` + cols.map(c => celda(e[c[0]], c[2])).join('') + '</tr>';

/* Etiquetas de valor por serie (ds._lab formatea, ds._col color, ds._pos 'up' encima del punto / 'sub' debajo de la línea del cero) */
const LABS = { id:'labs', afterDatasetsDraw(c){ const x = c.ctx; c.data.datasets.forEach((ds, i) => { const m = c.getDatasetMeta(i); if(!ds._lab || m.hidden) return;
  x.save(); x.textAlign = 'center'; x.font = '600 10px Inter, sans-serif'; x.lineWidth = 3; x.strokeStyle = '#fff'; x.lineJoin = 'round'; x.fillStyle = ds._col || '#333';
  m.data.forEach((el, j) => { const v = ds.data[j]; if(v === null || v === undefined || (ds._pos === 'sub' && !v)) return; const tx = ds._lab(v);
    if(ds._pos === 'sub'){ x.textBaseline = 'top'; x.fillText(tx, el.x, c.chartArea.bottom + 5) }
    else { x.textBaseline = 'bottom'; x.strokeText(tx, el.x, el.y - 6); x.fillText(tx, el.x, el.y - 6) } }); x.restore() }) } };
/* Total de la pila 'r' (real por fuente) encima de cada barra apilada */
const STK = { id:'stk', afterDatasetsDraw(c){ const x = c.ctx, D = c.data.datasets, M = D.map((d, i) => [d, c.getDatasetMeta(i)]).filter(([d, m]) => d.stack === 'r' && !m.hidden);
  if(!M.length) return; const fm = M[0][0]._tot || nF; x.save(); x.textAlign = 'center'; x.textBaseline = 'bottom'; x.font = '600 10px Inter, sans-serif'; x.fillStyle = '#1a1a1a';
  c.data.labels.forEach((_, j) => { let s = 0, top = Infinity, xs = null; M.forEach(([d, m]) => { const v = d.data[j]; if(v === null || v === undefined) return; s += v; top = Math.min(top, m.data[j].y); xs = m.data[j].x });
    if(xs !== null && s) x.fillText(fm(s), xs, top - 3) }); x.restore() } };
/* Etiqueta de % sobre cada punto de una línea (ds._pct): verde desde 70 %, amarillo desde 50 %, rojo por debajo; ds._pct 'neutro' en gris */
const PCT = { id:'pct', afterDatasetsDraw(c){ const x = c.ctx; c.data.datasets.forEach((ds, i) => { const m = c.getDatasetMeta(i); if(!ds._pct || m.hidden) return;
  x.save(); x.textAlign = 'center'; x.font = '600 10.5px Inter, sans-serif'; x.lineWidth = 3; x.strokeStyle = '#fff'; x.lineJoin = 'round';
  m.data.forEach((el, j) => { const v = ds.data[j]; if(v === null || v === undefined) return;
    const tx = v.toLocaleString('es-CO', { maximumFractionDigits: v < 10 ? 1 : 0 }) + '%';
    x.fillStyle = ds._pct === 'neutro' ? '#6b6b66' : v >= 70 ? ADC.c.ok : v >= 50 ? '#a86b00' : '#b3261e'; x.strokeText(tx, el.x, el.y - 8); x.fillText(tx, el.x, el.y - 8) }); x.restore() }) } };
/* Valor encima de cada barra (ds._fmt) y texto debajo de la línea del cero (ds._sub) */
const GRP = { id:'grp', afterDatasetsDraw(c){ const x = c.ctx, D = c.data.datasets, M = D.map((d, i) => c.getDatasetMeta(i)).filter(m => !m.hidden);
  if(!M.length) return; x.save(); x.textAlign = 'center';
  M.forEach(m => { const ds = D[m.index]; m.data.forEach((el, j) => { const v = ds.data[j], sub = ds._sub && ds._sub[j];
    if(sub){ x.font = '400 9.5px Inter, sans-serif'; x.fillStyle = '#8a8a85'; x.fillText(sub, el.x, c.chartArea.bottom + 14) }
    if(ds._fmt && v !== null && v !== undefined){ x.font = '500 10.5px Inter, sans-serif'; x.fillStyle = '#5b5b57'; x.fillText(ds._fmt(v), el.x, el.y - 5) } }) });
  x.restore() } };

/* % de conversión centrado encima de cada pareja de barras (options._conv) */
const CONVP = { id:'convp', afterDatasetsDraw(c){ const v = c.options._conv; if(!v) return; const x = c.ctx, M = c.data.datasets.map((d, i) => c.getDatasetMeta(i)).filter(m => !m.hidden);
  if(!M.length) return; x.save(); x.textAlign = 'center'; x.font = '600 11.5px Inter, sans-serif'; x.fillStyle = '#1a1a18';
  v.forEach((p, j) => { const els = M.map(m => m.data[j]).filter(Boolean); if(!els.length) return;
    const cx = els.reduce((s, e) => s + e.x, 0) / els.length, top = Math.min(...els.map(e => e.y));
    x.fillText(p === null || p === undefined ? '—' : pF(p * 100), cx, top - 7) }); x.restore() } };

// ── Mes a mes ───────────────────────────────────────────────────────────────
const ETAPAS_M = [['lcP','Leads de pauta'],['lcO','Leads de otras fuentes'],['lc','Leads totales'],['mat','Matrículas'],['inv','Inversión']];
const META_DE = { lcP:'lm', lcO:'lo', mat:'mm', inv:'ppto' };
let M1 = 'lcP', M4 = 'cLead', GEN = true;   // GEN: la meta de campañas generales entra en el cumplimiento (se apaga con clic en la leyenda)
const GEN_LBL = 'Meta campañas generales';
function setM1(k){ M1 = k; renderMeses(F()) }
function setM4(k){ M4 = k; renderMeses(F()) }
const CONV = [['cLO','Lead → opo.'],['cOE','Opo. → enviado'],['cOL','Opo. → liq.'],['cLM','Liq. → mat.'],['cLead','Lead → mat.'],['cPM','Lead pauta → mat. pauta']];
const PARTES = { cLO:['opo','lc'], cOE:['env','opo'], cOL:['liq','opo'], cLM:['mat','liq'], cLead:['mat','lc'], cPM:['matP','lcP'] };
function renderMeses(f){
  const ms = mesesDe(f), lbl = ms.map(fMes), C = FU_COLOR();
  const keyM = (r, tp) => (tp === 'p' ? 'Pauta' : r.fu) + '|' + r.d.slice(0,7);
  const G = agg({ ...f, fu:'' }, keyM), M = metas(f, m => m.m), get = (fu, k) => G[fu + '|' + k] || Z();
  const fus = f.fu ? [f.fu] : FUENTES;
  const porMes = ms.map(k => { const e = Z(); fus.forEach(fu => add(e, get(fu, k))); const m = M[k]; if(m) ['ppto','pe','lm','lo','mm','glm'].forEach(x => e[x] = m[x]); return X(e) });
  // 1) Ejecución de metas por mes
  document.getElementById('m1-tools').innerHTML = ETAPAS_M.map(([k, l]) => btn(k === M1, `setM1('${k}')`, l)).join('');
  const et = ETAPAS_M.find(e => e[0] === M1)[1], money = M1 === 'inv', mk = META_DE[M1];
  const fusK = M1 === 'lcP' || M1 === 'inv' ? ['Pauta'] : M1 === 'lcO' ? fus.filter(x => x !== 'Pauta') : fus;
  const campo = M1 === 'lcP' || M1 === 'lcO' ? 'lc' : M1;
  const ds = fusK.filter(fu => ms.some(k => get(fu, k)[campo])).map(fu => ({ type:'bar', label: fu, data: ms.map(k => get(fu, k)[campo]), backgroundColor: C[fu], stack:'r', maxBarThickness:26, yAxisID:'y' }));
  const meta = mk ? porMes.map(e => e[mk] || null) : ms.map(() => null), hayMeta = meta.some(v => v);
  if(hayMeta){
    const hayGen = M1 === 'lcP' && porMes.some(e => e.glm), conGen = hayGen && GEN;
    ds.push({ type:'bar', label: hayGen ? 'Meta programas' : 'Meta', data: meta, backgroundColor: ADC.alpha(ADC.c.sumi, .12), borderColor: ADC.c.borde, borderWidth:1, stack:'m', maxBarThickness:26, yAxisID:'y' });
    if(hayGen) ds.push({ type:'bar', label: GEN_LBL, hidden: !GEN, data: porMes.map(e => e.glm || null), backgroundColor: 'rgba(255,255,255,0)', borderColor: ADC.c.borde, borderWidth:1, borderDash:[3,3], stack:'m', maxBarThickness:26, yAxisID:'y' });
    const real = porMes.map(e => e[M1]), metaC = meta.map((v, i) => (v || 0) + (conGen ? porMes[i].glm : 0));
    ds.unshift({ type:'line', label: hayGen ? (GEN ? 'Cumplimiento (meta total)' : 'Cumplimiento (meta programas)') : 'Cumplimiento', data: real.map((v, i) => metaC[i] ? Math.round(v / metaC[i] * 1000) / 10 : null), borderColor: ADC.c.google, yAxisID:'y1', tension:.25, pointRadius:3, _pct:true }) }
  ds.filter(d => d.stack === 'r').forEach(d => d._tot = money ? mM : nF);
  const fmt = v => money ? fCOP(v) : fN(v);
  const o1 = { ...anim(), responsive:true, maintainAspectRatio:false, interaction:{mode:'index', intersect:false}, layout:{ padding:{ top:18 } },
    plugins:{ legend:{ position:'bottom', onClick: (e, it) => { if(it.text === GEN_LBL){ GEN = !GEN; renderMeses(F()) } },   // solo «Meta campañas generales» se puede quitar
      onHover: (e, it) => { e.native.target.style.cursor = it.text === GEN_LBL ? 'pointer' : 'default' }, onLeave: e => { e.native.target.style.cursor = 'default' } },
      tooltip:{ callbacks:{ label: c => c.dataset.yAxisID === 'y1' ? c.dataset.label + ': ' + (c.raw ?? '—') + '%' : c.dataset.label + ': ' + fmt(c.raw),
      footer: items => { const j = items[0].dataIndex, s = ds.filter(d => d.stack === 'r').reduce((a, d) => a + (d.data[j] || 0), 0); return 'Total: ' + fmt(s) } } } },
    scales:{ x:{ stacked:true, grid:{display:false} }, y:{ ...(money ? yCOP : yN), stacked:true, grace:'10%' },
      y1:{ position:'right', beginAtZero:true, grid:{display:false}, border:{display:false}, grace:'15%', ticks:{ maxTicksLimit:5, callback: v => v + '%' } } } };
  if(!hayMeta) delete o1.scales.y1;
  document.getElementById('m1-tit').textContent = 'Ejecución de metas por mes · ' + et;
  chart('ch-m1', { data:{ labels:lbl, datasets:ds }, plugins:[PCT, STK], options:o1 });
  document.getElementById('m1-note').textContent = hayMeta ? `Meta de cada mes de la hoja de presupuesto y metas. El mes en curso se compara contra su meta completa.` +
    (M1 === 'lcP' ? (GEN ? ' Cumplimiento contra la meta total: programas + campañas generales (Charlas, Patrocinio), que van punteadas encima. Clic en «Meta campañas generales» para quitarlas y medir solo contra la meta de los programas (los leads de las generales llegan con el nombre de cada programa).'
      : ' Cumplimiento solo contra la meta de los programas. Clic en «Meta campañas generales» para volver a sumarlas.') : '') +
    (M1 === 'lcO' ? ' La meta de orgánicos cubre todo lo que no es pauta.' : '') : `Sin meta de ${et.toLowerCase()} en la hoja.`;
  // 2) Inversión, leads y CPL
  const inv = porMes.map(e => e.inv), lcP = porMes.map(e => e.lcP), lcT = porMes.map(e => e.lc);
  const op = { ...anim(), responsive:true, maintainAspectRatio:false, interaction:{mode:'index', intersect:false}, layout:{ padding:{ top:22 } },
    plugins:{ legend:{position:'bottom'}, tooltip:{ callbacks:{ label: c => c.dataset.label + ': ' + (c.dataset.yAxisID === 'y1' ? fN(c.raw) : fCOP(c.raw)) } } },
    scales:{ x:{ grid:{display:false}, ticks:{ padding:20 } }, y:{ ...yCOP, grace:'15%' }, y1:{ position:'right', beginAtZero:true, grid:{display:false}, border:{display:false}, grace:'15%', ticks:{maxTicksLimit:5} }, y2:{ display:false, beginAtZero:true, grace:'25%' } } };
  chart('ch-m2', { data:{ labels:lbl, datasets:[
    { type:'bar', label:'Inversión', data: inv, backgroundColor:ADC.c.borde, yAxisID:'y', maxBarThickness:34, _lab: mM, _col:'#6b6b66', _pos:'sub' },
    { type:'line', label:'Leads CRM de pauta', data: lcP, borderColor:ADC.c.sumi, yAxisID:'y1', tension:.25, _lab: nF, _col: ADC.c.sumi, _pos:'up' },
    { type:'line', label:'Leads totales', data: lcT, borderColor:ADC.c.organico, borderDash:[2,3], yAxisID:'y1', tension:.25, pointRadius:2 },
    { type:'line', label:'CPL CRM', data: porMes.map(e => e.cplC === null ? null : Math.round(e.cplC)), borderColor:ADC.c.google, borderDash:[4,3], yAxisID:'y2', tension:.25, _lab: fCOP, _col:'#a86b00', _pos:'up' } ] }, plugins:[LABS], options: op });
  // 3) Matrículas por fuente y participación de pauta
  const ds3 = fus.filter(fu => ms.some(k => get(fu, k).mat)).map(fu => ({ type:'bar', label: fu, data: ms.map(k => get(fu, k).mat), backgroundColor: C[fu], stack:'r', maxBarThickness:26, yAxisID:'y' }));
  if(!f.fu) ds3.unshift({ type:'line', label:'% de pauta', data: porMes.map(e => e.pP === null ? null : Math.round(e.pP * 1000) / 10), borderColor: ADC.c.google, yAxisID:'y1', tension:.25, pointRadius:3, _pct:'neutro' });
  chart('ch-m3', { data:{ labels:lbl, datasets:ds3 }, plugins:[PCT, STK], options:{ ...anim(), responsive:true, maintainAspectRatio:false, interaction:{mode:'index', intersect:false}, layout:{ padding:{ top:18 } },
    plugins:{ legend:{position:'bottom'}, tooltip:{ callbacks:{ label: c => c.dataset.label + ': ' + (c.dataset.yAxisID === 'y1' ? (c.raw ?? '—') + '%' : fN(c.raw)) } } },
    scales:{ x:{ stacked:true, grid:{display:false} }, y:{ ...yN, stacked:true, grace:'90%' }, y1:{ display: !f.fu, position:'right', min:-70, max:100, grid:{display:false}, border:{display:false}, ticks:{ stepSize:25, callback: v => v >= 0 ? v + '%' : '' } } } } });
  // 4) Conversión por mes
  document.getElementById('m4-tools').innerHTML = CONV.map(([k, l]) => btn(k === M4, `setM4('${k}')`, l)).join('');
  const [nu, de] = PARTES[M4];
  document.getElementById('m4-tit').textContent = 'Conversión ' + CONV.find(c => c[0] === M4)[1] + ' por mes';
  document.getElementById('m4-cap').textContent = 'arriba la tasa, abajo la cantidad que llegó a la etapa (el detalle en el recuadro del mouse)';
  chart('ch-m4', { type:'bar', data:{ labels:lbl, datasets:[{ label: 'Conversión', data: porMes.map(e => (e[M4] || 0) * 100), backgroundColor: ADC.c.sumi, maxBarThickness:34, _fmt:pF, _sub: porMes.map(e => nF(e[nu])) }] },
    plugins:[GRP], options:{ ...anim(), responsive:true, maintainAspectRatio:false, layout:{ padding:{ top:18 } }, plugins:{ legend:{display:false}, tooltip:{ callbacks:{ label: c => pF(c.raw) + ' (' + nF(porMes[c.dataIndex][nu]) + ' de ' + nF(porMes[c.dataIndex][de]) + ')' } } },
      scales:{ x:{ grid:{display:false}, ticks:{ padding:20 } }, y:{ ...yN, grace:'12%', ticks:{ maxTicksLimit:5, callback: v => v + '%' } } } } });
  // tabla
  const cols = [['lc','Leads','n'],['lcP','Leads pauta','n'],['lm','Meta leads pauta','n'],['cumL','Cumpl.','p'],['glm','Meta generales*','n'],['lcO','Leads otras','n'],['lo','Meta orgánicos','n'],['opo','Oportunidades','n'],['env','Enviados','n'],
    ['liq','Liquidaciones','n'],['mat','Matrículas','n'],['mm','Meta mat.','n'],['cumM','Cumpl. mat.','p'],['inv','Inversión','c'],['ppto','Presupuesto','c'],['cplC','CPL CRM','c'],['cpm','Costo/mat. pauta','c']];
  document.getElementById('mes-head').innerHTML = thead('Mes', cols);
  const vivo = e => NUM.some(k => e[k]);
  const T = porMes.reduce((a, e) => add(a, e), Z());
  document.getElementById('mes-body').innerHTML = ms.map((k, i) => [k, porMes[i]]).filter(([, e]) => vivo(e)).reverse()
    .map(([k, e]) => fila(fMes(k), e, cols)).join('') + fila('Total', X(T), cols, 'tr-total');
  document.getElementById('mes-note').textContent = 'Cada mes con lo registrado ese mes: leads por fecha de creación, oportunidades por fecha de la fase, liquidaciones y matrículas por fecha de liquidación, pauta por fecha.' }

// ── Metas ───────────────────────────────────────────────────────────────────
function renderMetas(f, T){
  document.getElementById('metas-note').textContent = `Metas completas de los meses del rango. Ritmo esperado a ${fDate(f.hasta)}: ${fP(T.rit)} (por días de cada mes). La raya marca ese ritmo.`;
  const corr = T.rit || 0;
  const row = (l, v, m, alt, fm = fN) => { const p = div(v, m); return `<div class="tb-bar"><span>${l}</span><div class="trk"><div class="fil${alt ? ' alt' : ''}" style="width:${Math.min((p || 0) * 100, 100)}%"></div><div style="position:absolute;top:-3px;bottom:-3px;left:${corr*100}%;border-left:2px solid var(--sumi)"></div></div><span class="val">${fm(v)} / ${fm(m || null)}<i class="${clsR(p, corr)}">${fP(p)}</i></span></div>` };
  document.getElementById('metas-bars').innerHTML = '<div class="tb-bars">' + row('Inversión (pauta)', T.inv, T.ppto, false, fCOP) + row('Leads CRM de pauta (meta de programas)', T.lcP, T.lm) +
    row('Leads de otras fuentes', T.lcO, T.lo, true) + row('Matrículas (todas las fuentes)', T.mat, T.mm) + '</div>' +
    (T.glm ? `<p class="sec-note" style="padding:0 20px 16px">* Las campañas generales (Charlas, Patrocinio empresarial) tienen además una meta de ${fN(T.glm)} leads en estos meses. Va aparte y no entra en el cumplimiento: sus leads llegan al CRM con el nombre de cada programa y ya se cuentan ahí. Su presupuesto sí está en la inversión. Con esa meta incluida, el cumplimiento de leads de pauta sería ${fP(div(T.lcP, T.lm + T.glm))}.</p>` : '');
  const G = agg(f, r => r.sede || 'Sin sede'), M = metas(f, m => m.sede);
  Object.keys(M).forEach(k => { G[k] = G[k] || Z(); ['ppto','pe','lm','lo','mm','glm'].forEach(x => G[k][x] = M[k][x]) });
  const ks = Object.keys(G).filter(k => G[k].lm || G[k].lo || G[k].mm || G[k].lc).sort((a, b) => (G[b].lm + G[b].lo) - (G[a].lm + G[a].lo) || G[b].lc - G[a].lc);
  const c = (v, m) => { const p = div(v, m); return `<td class="r">${fN(v)}</td><td class="r">${m ? fN(m) : '—'}</td><td class="r ${clsR(p, corr)}">${fP(p)}</td>` };
  document.getElementById('msede-head').innerHTML = '<tr><th>Sede</th><th class="r">Leads pauta</th><th class="r">Meta</th><th class="r">Cumpl.</th><th class="r">Leads otras</th><th class="r">Meta orgánicos</th><th class="r">Cumpl.</th><th class="r">Matrículas</th><th class="r">Meta</th><th class="r">Cumpl.</th></tr>';
  const ln = (k, e, cl) => `<tr${cl ? ` class="${cl}"` : ''}><td>${esc(k)}</td>${c(e.lcP, e.lm)}${c(e.lc - e.lcP, e.lo)}${c(e.mat, e.mm)}</tr>`;
  document.getElementById('msede-body').innerHTML = ks.map(k => ln(k, G[k])).join('') + ln('Total', ks.reduce((a, k) => add(a, G[k]), Z()), 'tr-total') }

// ── Por fuente ──────────────────────────────────────────────────────────────
const ETAPAS_FU = [['lc','Leads'],['opo','Oportunidades'],['env','Enviados a empresa'],['liq','Liquidaciones'],['mat','Matrículas']];
let FU1 = 'lc', FU2 = 'cLead';
function setFu1(k){ FU1 = k; renderFuentes(F()) }
function setFu2(k){ FU2 = k; renderFuentes(F()) }
function renderFuentes(f){
  const G = agg({...f, fu:''}, r => r.fu), z = k => X(G[k] || Z()), et1 = ETAPAS_FU.find(e => e[0] === FU1)[1];
  document.getElementById('fu1-tools').innerHTML = ETAPAS_FU.map(([k, l]) => btn(k === FU1, `setFu1('${k}')`, l)).join('');
  document.getElementById('fu1-tit').textContent = et1 + ' por fuente';
  document.getElementById('fu1-cap').textContent = `de mayor a menor · arriba el % del total, abajo la cantidad`;
  const tot1 = FUENTES.reduce((a, k) => a + z(k)[FU1], 0);
  const o1 = FUENTES.filter(k => z(k)[FU1]).sort((a, b) => z(b)[FU1] - z(a)[FU1]);
  chart('ch-fu', { type:'bar', data:{ labels: o1, datasets:[{ label: et1, data: o1.map(k => z(k)[FU1]), backgroundColor: o1.map(k => FU_COLOR()[k]), maxBarThickness:52,
    _fmt: v => tot1 ? pF(v / tot1 * 100) : '', _sub: o1.map(k => nF(z(k)[FU1])) }] }, plugins:[GRP],
    options:{ ...anim(), responsive:true, maintainAspectRatio:false, layout:{padding:{top:18}}, plugins:{ legend:{ display:false } }, scales:{ x:{grid:{display:false}, ticks:{ padding:22 }}, y:{ ...yN, grace:'12%' } } } });
  document.getElementById('fu2-tools').innerHTML = CONV.filter(c => c[0] !== 'cPM').map(([k, l]) => btn(k === FU2, `setFu2('${k}')`, l)).join('');
  document.getElementById('fu2-tit').textContent = 'Conversión ' + CONV.find(c => c[0] === FU2)[1] + ' por fuente';
  const [a, b] = PARTES[FU2];
  const o2 = FUENTES.filter(k => z(k)[FU2] !== null).sort((x, y) => (z(y)[FU2] || 0) - (z(x)[FU2] || 0));
  // Dos barras por fuente: etapa de partida (clara) y a la que llega (oscura); abajo la cantidad de cada una, arriba el % de conversión
  const nom = k => (ETAPAS_FU.find(e => e[0] === k) || [k, k])[1];
  chart('ch-fu2', { type:'bar', data:{ labels: o2, datasets:[
      { label: nom(b), data: o2.map(k => z(k)[b]), backgroundColor: ADC.alpha(ADC.c.sumi, .28), barPercentage:.94, categoryPercentage:.34, _sub: o2.map(k => nF(z(k)[b])) },
      { label: nom(a), data: o2.map(k => z(k)[a]), backgroundColor: ADC.c.sumi, barPercentage:.94, categoryPercentage:.34, _sub: o2.map(k => nF(z(k)[a])) } ] },
    plugins:[GRP, CONVP], options:{ ...anim(), responsive:true, maintainAspectRatio:false, layout:{padding:{top:22}}, _conv: o2.map(k => z(k)[FU2]),
      plugins:{ legend:{ position:'bottom', onClick: () => {} }, tooltip:{ callbacks:{ label: c => c.dataset.label + ': ' + nF(c.raw), afterBody: it => 'Conversión: ' + (z(o2[it[0].dataIndex])[FU2] === null ? '—' : pF(z(o2[it[0].dataIndex])[FU2] * 100)) } } },
      scales:{ x:{grid:{display:false}, ticks:{ padding:22 }}, y:{ ...yN, grace:'14%' } } } });
  renderPlataforma(f); renderCanal(f) }

// Inversión por plataforma (medio de la pauta)
function renderPlataforma(f){
  const P = {}; PA.forEach(r => { if(!enR(r, f) || !dim(r, f)) return; const e = P[r.medio || 'Sin medio'] = P[r.medio || 'Sin medio'] || { inv:0, lp:0 }; e.inv += r.inv; e.lp += r.lp });
  const ks = Object.keys(P).filter(k => P[k].inv || P[k].lp).sort((a, b) => P[b].inv - P[a].inv), T = ks.reduce((a, k) => ({ inv: a.inv + P[k].inv, lp: a.lp + P[k].lp }), { inv:0, lp:0 });
  document.getElementById('pl-head').innerHTML = '<tr><th>Plataforma</th><th class="r">Inversión</th><th class="r">% de la inversión</th><th class="r">Leads plataforma</th><th class="r">CPL plataforma</th></tr>';
  const ln = (k, e, cl) => `<tr${cl ? ` class="${cl}"` : ''}><td>${esc(k)}</td><td class="r">${fCOP(e.inv)}</td><td class="r">${fP(div(e.inv, T.inv))}</td><td class="r">${fN(e.lp)}</td><td class="r">${fCOP(div(e.inv, e.lp))}</td></tr>`;
  document.getElementById('pl-body').innerHTML = ks.map(k => ln(k, P[k])).join('') + ln('Total', T, 'tr-total') }

// Tabla fuente → canal (la «Fuente CRM» tal como viene del CRM)
function renderCanal(f){
  const key = (r, tp) => tp === 'p' ? null : r.fu + '|' + (r.canal || 'Sin canal');
  const G = agg(f, key);
  const cols = [['lc','Leads','n'],['pf','% de la fuente','p'],['opo','Oportunidades','n'],['env','Enviados','n'],['liq','Liquidaciones','n'],['mat','Matrículas','n'],['cLead','Lead → mat.','p']];
  const fus = {};
  Object.keys(G).filter(k => { const e = G[k]; return e.lc || e.opo || e.liq || e.mat }).forEach(k => { const [fu, ca] = k.split('|'); (fus[fu] = fus[fu] || []).push(ca) });
  const sum = fu => (fus[fu] || []).reduce((a, ca) => add(a, G[fu + '|' + ca] || Z()), Z());
  const orden = FUENTES.filter(fu => fus[fu]).sort((a, b) => sum(b).lc - sum(a).lc || sum(b).mat - sum(a).mat);
  const ln = (lab, e, cl) => fila(lab, { ...X(e), pf: e._pf }, cols, cl);
  document.getElementById('fc-head').innerHTML = thead('Fuente / canal', cols);
  let html = '', T = Z();
  orden.forEach(fu => { const e = sum(fu); T = add(T, e);
    html += ln(`<b>${esc(fu)}</b>`, { ...e, _pf: e.lc ? 1 : null }, 'tr-grp');
    fus[fu].map(ca => [ca, G[fu + '|' + ca]]).sort((a, b) => b[1].lc - a[1].lc || b[1].mat - a[1].mat)
      .forEach(([ca, x]) => html += ln(`<span style="padding-left:18px">${esc(ca)}</span>` + (fu === 'Otras fuentes' ? ' <span style="font-size:11px;color:#b3261e">· sin fuente asignada</span>' : ''), { ...x, _pf: e.lc ? x.lc / e.lc : null })) });
  document.getElementById('fc-body').innerHTML = html + ln('Total', { ...T, _pf: null }, 'tr-total');
  const sc = MA.filter(r => r.sc && enR(r, f) && dim(r, f)).reduce((a, r) => a + r.liq, 0);
  document.getElementById('fc-nota').textContent = sc ? `${fN(sc)} ${sc === 1 ? 'registro de liquidación no cruzó' : 'registros de liquidaciones no cruzaron'} con la base de aspirantes y ${sc === 1 ? 'queda' : 'quedan'} como Orgánico (Tráfico Orgánico).` : '' }

// ── Por sede ────────────────────────────────────────────────────────────────
function renderSedes(f){
  const G = agg(f, r => r.sede || 'Sin sede'), M = metas(f, m => m.sede);
  Object.keys(M).forEach(k => { G[k] = G[k] || Z(); ['ppto','pe','lm','lo','mm','glm'].forEach(x => G[k][x] = M[k][x]) });
  const cols = [...COLS, ['inv','Inversión','c'], ['cplC','CPL CRM','c']];
  const ks = Object.keys(G).filter(k => ['lc','opo','liq','mat','inv'].some(x => G[k][x])).sort((a, b) => G[b].lc - G[a].lc);
  document.getElementById('sede-head').innerHTML = thead('Sede', cols);
  document.getElementById('sede-body').innerHTML = ks.map(k => fila(esc(k), X(G[k]), cols)).join('') + fila('Total', X(ks.reduce((a, k) => add(a, G[k]), Z())), cols, 'tr-total') +
    (G['Sin sede'] ? `<tr><td colspan="${cols.length + 1}" class="t-mute">«Sin sede»: registros del CRM sin programa ni sede.</td></tr>` : '') }

// ── Programas ───────────────────────────────────────────────────────────────
let PGV = 'lm', PGC = 'cLead', PGS = 'meta', PGALL = false;
const PG_V = [['lm','Leads de pauta'],['mm','Matrículas'],['inv','Inversión y CPL'],['conv','Conversiones']];
function setPG(k, v){ if(k === 'v') PGV = v; else if(k === 'c') PGC = v; else if(k === 's') PGS = v; else PGALL = !PGALL; renderProg() }
function sortBy(k){ SORT = { col:k, dir: SORT.col === k ? -SORT.dir : -1 }; renderProg() }
function renderProg(){
  const f = F(), G = agg(f, r => r.pk || 'Sin programa'), M = metas(f, m => m.pk), corr = total(f).rit || 0;
  Object.keys(M).forEach(k => { G[k] = G[k] || Z(); ['ppto','pe','lm','lo','mm','glm'].forEach(x => G[k][x] = M[k][x]) });
  document.getElementById('pg-tools').innerHTML = PG_V.map(([k, l]) => btn(k === PGV, `setPG('v','${k}')`, l)).join('') +
    (PGV === 'conv' ? '<span class="f-sep"></span>' + CONV.filter(c => c[0] !== 'cPM').map(([k, l]) => btn(k === PGC, `setPG('c','${k}')`, l)).join('') : '');
  const sorts = PGV === 'conv' ? [['ejec','Mayor conversión'],['vol','Más leads']] : PGV === 'inv' ? [['meta','Mayor presupuesto'],['ejec','Mayor inversión'],['cpl','Menor CPL']] : [['meta','Mayor meta'],['atraso','Más atrasados'],['ejec','Mayor ejecución']];
  if(!sorts.some(s => s[0] === PGS)) PGS = sorts[0][0];
  document.getElementById('pg-sort').innerHTML = sorts.map(([k, l]) => btn(k === PGS, `setPG('s','${k}')`, l)).join('');
  let rows, h = '';
  if(PGV !== 'conv'){
    const mk = PGV === 'inv' ? 'ppto' : PGV, ek = PGV === 'lm' ? 'lcP' : PGV === 'mm' ? 'mat' : 'inv', fm = PGV === 'inv' ? fCOP : fN;
    rows = Object.keys(G).filter(k => !NOPROG(k)).map(k => ({ k, m: G[k][mk], e: G[k][ek], cpl: X(G[k]).cplC })).filter(r => r.m || r.e);
    rows.forEach(r => r.p = div(r.e, r.m));
    rows.sort(PGS === 'meta' ? (a, b) => b.m - a.m : PGS === 'ejec' ? (a, b) => b.e - a.e : PGS === 'cpl' ? (a, b) => (a.cpl ?? 1e12) - (b.cpl ?? 1e12) : (a, b) => ((a.p ?? 9) - (b.p ?? 9)));
    const mx = Math.max(1, ...rows.map(r => Math.max(r.m, r.e)));
    h = rows.slice(0, PGALL ? 999 : 20).map(r => `<div class="pg-row"><span>${esc(r.k)}</span><div class="pg-trk"><div class="m" style="width:${r.m / mx * 100}%"></div><div class="e" style="width:${r.e / mx * 100}%"></div></div>
      <span class="val">${fm(r.e)} / ${r.m ? fm(r.m) : 'sin meta'}<i class="${clsR(r.p, corr)}">${r.m ? fP(r.p) : ''}</i>${PGV === 'inv' ? `<i>CPL ${fCOP(r.cpl)}</i>` : ''}</span></div>`).join('');
    document.getElementById('prog-note').textContent = `${PGV === 'lm' ? 'Leads CRM de pauta' : PGV === 'mm' ? 'Matrículas (todas las fuentes)' : 'Inversión'} de cada programa contra su ${PGV === 'inv' ? 'presupuesto' : 'meta'} de los meses elegidos (barra clara = ${PGV === 'inv' ? 'presupuesto' : 'meta'}, oscura = ejecución). El % se colorea contra el ritmo esperado (${fP(corr)}).`;
  } else {
    const [nu, de] = PARTES[PGC];
    rows = Object.keys(G).map(k => ({ k, b: G[k][de], p: div(G[k][nu], G[k][de]) })).filter(r => r.b >= 10 && r.p !== null);
    rows.sort(PGS === 'vol' ? (a, b) => b.b - a.b : (a, b) => b.p - a.p);
    const mx = Math.max(.0001, ...rows.map(r => r.p));
    h = rows.slice(0, PGALL ? 999 : 20).map(r => `<div class="pg-row"><span>${esc(r.k)}</span><div class="pg-trk"><div class="e" style="width:${r.p / mx * 100}%"></div></div>
      <span class="val">${fP(r.p)}<i>${fN(r.b)} en la etapa de partida</i></span></div>`).join('');
    document.getElementById('prog-note').textContent = `Conversión ${CONV.find(c => c[0] === PGC)[1]} por programa. Solo programas con 10 o más en la etapa de partida.`;
  }
  document.getElementById('prog-bars').innerHTML = (h || '<p class="sec-note">Sin datos con estos filtros.</p>') + (rows.length > 20 ? `<div style="padding-top:8px">${btn(false, "setPG('all')", PGALL ? 'Ver solo los primeros 20' : `Ver los ${rows.length} programas`)}</div>` : '');
  // tabla
  const q = norm(document.getElementById('q').value), cols = [['lc','Leads','n'],['lcP','Leads pauta','n'],['lm','Meta leads pauta','n'],['cumL','Cumpl. leads','p'],
    ['opo','Oportunidades','n'],['env','Enviados','n'],['liq','Liquidaciones','n'],['mat','Matrículas','n'],['mm','Meta mat.','n'],['cumM','Cumpl. mat.','p'],['cLead','Lead → mat.','p'],['inv','Inversión','c'],['ppto','Presupuesto','c'],['cplC','CPL CRM','c']];
  const tr = Object.keys(G).filter(k => !q || norm(k).includes(q)).map(k => ({ k, e: X(G[k]) })).filter(r => NUM.some(x => r.e[x])).sort((a, b) => ((a.e[SORT.col] ?? -1) - (b.e[SORT.col] ?? -1)) * SORT.dir);
  document.getElementById('prog-head').innerHTML = '<tr><th>Programa</th>' + cols.map(c => `<th class="r sortable${SORT.col === c[0] ? ' sort-act' : ''}" onclick="sortBy('${c[0]}')">${c[1]}${SORT.col === c[0] ? (SORT.dir > 0 ? ' ↑' : ' ↓') : ''}</th>`).join('') + '</tr>';
  document.getElementById('prog-body').innerHTML = tr.map(({k, e}) => '<tr><td>' + esc(k) + '</td>' + cols.map(c => c[0].startsWith('cum') ? `<td class="r ${clsR(e[c[0]], corr)}">${fP(e[c[0]])}</td>` : celda(e[c[0]], c[2])).join('') + '</tr>').join('') +
    fila('Total', X(tr.reduce((a, r) => add(a, G[r.k]), Z())), cols, 'tr-total') }

// ── Estados y fases ─────────────────────────────────────────────────────────
function barras(id, G){ const tot = Object.values(G).reduce((a, x) => a + x.n, 0), ks = Object.keys(G).sort((a, b) => G[b].n - G[a].n), mx = Math.max(1, ...ks.map(k => G[k].n));
  document.getElementById(id).innerHTML = '<div class="tb-bars">' + ks.map(k => `<div class="tb-bar"><span>${esc(k)}</span><div class="trk"><div class="fil" style="width:${G[k].n / mx * 100}%"></div></div><span class="val">${fN(G[k].n)}<i>${fP(div(G[k].n, tot))}</i></span></div>`).join('') + '</div>' }
function detalle(head, body, rows, t1){
  const G = {}; rows.forEach(r => { const g = G[r.a] = G[r.a] || { n:0, d:{} }; g.n += r.n; g.d[r.b] = (g.d[r.b] || 0) + r.n });
  const tot = Object.values(G).reduce((a, x) => a + x.n, 0);
  document.getElementById(head).innerHTML = `<tr><th>${t1} / detalle</th><th class="r">Cantidad</th><th class="r">% del total</th></tr>`;
  document.getElementById(body).innerHTML = Object.keys(G).sort((a, b) => G[b].n - G[a].n).map((k, i) => `<tr class="lv1" style="cursor:pointer" onclick="this.parentNode.querySelectorAll('[data-g=${body}${i}]').forEach(x => x.classList.toggle('hidden'))"><td>▸ ${esc(k)}</td><td class="r">${fN(G[k].n)}</td><td class="r">${fP(div(G[k].n, tot))}</td></tr>` +
    Object.entries(G[k].d).sort((a, b) => b[1] - a[1]).map(([d, n]) => `<tr class="lv3 hidden" data-g="${body}${i}"><td>${esc(d)}</td><td class="r">${fN(n)}</td><td class="r">${fP(div(n, tot))}</td></tr>`).join('')).join('') +
    `<tr class="tr-total"><td>Total</td><td class="r">${fN(tot)}</td><td class="r">100%</td></tr>`;
  return G }
function renderEstados(f){ const ms = new Set(mesesDe(f)); barras('est-bars', detalle('est-head', 'est-body', EST.filter(r => ms.has(r.m) && dim(r, f)), 'Estado')) }
function renderFases(f){ const rows = DE.filter(r => enR(r, f) && dim(r, f)).map(r => ({ a: r.fase, b: r.det, n: r.n })); barras('fase-bars', detalle('fase-head', 'fase-body', rows, 'Fase')) }

// ── Tiempos ─────────────────────────────────────────────────────────────────
function renderTiempos(f){
  const B = [['Mismo día', 0, 0], ['1 a 7 días', 1, 7], ['8 a 15 días', 8, 15], ['16 a 30 días', 16, 30], ['31 a 60 días', 31, 60], ['Más de 60', 61, 1e9]];
  const cuenta = (campo, peso) => { const v = B.map(() => 0); MA.forEach(r => { if(r[campo] === null || !enR(r, f) || !dim(r, f)) return; const i = B.findIndex(b => r[campo] >= b[1] && r[campo] <= b[2]); if(i >= 0) v[i] += r[peso] }); return v };
  const dib = (id, v, que) => { const tot = v.reduce((a, b) => a + b, 0);
    chart(id, { type:'bar', data:{ labels: B.map(b => b[0]), datasets:[{ label: que, data: v.map(x => (div(x, tot) || 0) * 100), backgroundColor: ADC.c.sumi, maxBarThickness:42, _fmt:pF, _sub: v.map(nF) }] }, plugins:[GRP],
      options:{ ...anim(), responsive:true, maintainAspectRatio:false, layout:{ padding:{ top:16 } }, plugins:{ legend:{display:false}, tooltip:{ callbacks:{ label: c => pF(c.raw) + ' de las ' + que } } },
        scales:{ x:{grid:{display:false}, ticks:{ padding:20 }}, y:{ ...yN, grace:'12%', ticks:{ maxTicksLimit:5, callback: v => v + '%' } } } } }) };
  dib('ch-ti', cuenta('dias', 'liq'), 'liquidaciones'); dib('ch-ti2', cuenta('dlm', 'mat'), 'matrículas');
  // tabla por fuente: días promedio lead → liquidación y liquidación → matrícula
  const G = {}; MA.forEach(r => { if(!enR(r, f) || !dim(r, f)) return; const e = G[r.fu] = G[r.fu] || { liq:0, mat:0, dl:0, ld:0, dm:0, md:0 };
    e.liq += r.liq; e.mat += r.mat; if(r.dias !== null){ e.dl += r.dias * r.liq; e.ld += r.liq } if(r.dlm !== null && r.mat){ e.dm += r.dlm * r.mat; e.md += r.mat } });
  const T = Object.values(G).reduce((a, e) => { Object.keys(e).forEach(k => a[k] += e[k]); return a }, { liq:0, mat:0, dl:0, ld:0, dm:0, md:0 });
  document.getElementById('ti-head').innerHTML = '<tr><th>Fuente</th><th class="r">Liquidaciones</th><th class="r">%</th><th class="r">Días prom. lead → liq.</th><th class="r">Matrículas</th><th class="r">Días prom. liq. → mat.</th></tr>';
  const ln = (k, e, cl) => `<tr${cl ? ` class="${cl}"` : ''}><td>${esc(k)}</td><td class="r">${fN(e.liq)}</td><td class="r">${fP(div(e.liq, T.liq))}</td><td class="r">${e.ld ? fD(e.dl / e.ld) : '—'}</td><td class="r">${fN(e.mat)}</td><td class="r">${e.md ? fD(e.dm / e.md) : '—'}</td></tr>`;
  document.getElementById('ti-body').innerHTML = FUENTES.filter(k => G[k] && G[k].liq).map(k => ln(k, G[k])).join('') + ln('Total', T, 'tr-total') }

function renderNotas(){
  document.getElementById('notas').innerHTML = [
    'Fuente: hoja «[CESDE] Fuente de datos v2» (PAUTA_DIARIA, CRM_LEADS, CRM_DEALS, MATRICULAS y PRESUPUESTO_Y_METAS), solo formación Empresas. Se mira por mes; no hay periodos ni comparativo.',
    'Leads: CRM_LEADS por fecha de creación. Oportunidades: fases de CRM_DEALS por fecha de creación. Liquidaciones: todas las filas del informe de matrículas, por fecha de liquidación. Matrículas: las marcadas como matrícula, también por fecha de liquidación.',
    'Enviados a empresa: oportunidades del diseño viejo en fase Empresa, No avanza empresa, Pre liquidación, Pre-matrícula o Matriculado; en el diseño nuevo (Estándar), las que no están en «Por prevalidar» y tienen estado Empresa, No avanza empresa, EMP - Matrícula o EMP - No matrícula, o detalle «EMP - Enviado a empresa». Se cuentan oportunidades, no personas.',
    'Pauta: inversión cliente de PAUTA_DIARIA, sin UGC/EGC ni branding, igual que el tablero de pauta. CPL CRM = inversión ÷ leads CRM de pauta. Costo por matrícula = inversión ÷ matrículas de pauta.',
    'Metas: mensuales. Se suman las metas completas de cada mes que toca el rango. Presupuesto y meta de leads son de pauta. La meta de leads de las campañas generales (Charlas, Patrocinio empresarial) se muestra aparte con * y no entra en el cumplimiento, porque sus leads llegan con el nombre de cada programa; su presupuesto sí cuenta; la meta de leads orgánicos cubre todo lo que no es pauta; la de matrículas es de todas las fuentes. Ritmo esperado = presupuesto de cada mes × días transcurridos ÷ días del mes.',
    'Las tasas entre etapas solo se muestran cuando la etapa de partida tiene 10 o más.',
    'Las oportunidades y matrículas del CRM empiezan en septiembre de 2025 (inicio de la base fija); antes solo hay leads y pauta.',
  ].map(s => `<p>${s}</p>`).join('') }

load();

// Alto de la barra de filtros fija: los saltos del menú caen debajo de ella
(() => { const tb = document.querySelector('.topbar'); if(!tb || !window.ResizeObserver) return;
  new ResizeObserver(() => document.documentElement.style.setProperty('--tb-h', tb.offsetHeight + 'px')).observe(tb) })();
