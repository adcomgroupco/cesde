/* Tablero de Técnicos de CESDE: CRM (leads, perfilados), matrículas y pauta de la Fuente de datos v2.
   La pauta se calcula igual que en seguimiento.js (inversión cliente, sin UGC ni branding) para que cuadre con ese tablero. */
const SHEET_ID = '1daVCWDInj2EwLSxMa2wVJkz2mpjnrBlCyE85BQwT6FY';
// Periodos de Técnicos. crm: primer día del CRM del periodo (LISTAS). ini–fin: ventana de pauta y presupuesto
// (2027-1 arranca el 1-oct como en el tablero de pauta: la ruta empieza en octubre).
const PER = {
  '2026-1': { crm: '2025-08-18', ini: '2025-09-22', fin: '2026-02-22' },
  '2026-2': { crm: '2026-02-23', ini: '2026-04-06', fin: '2026-08-09' },
  '2027-1': { crm: '2026-08-10', ini: '2026-10-01', fin: '2027-02-28' },
};
const PERS = Object.keys(PER);
const ACTUAL = PERS[PERS.length - 1];
const DESDE = PER[PERS[0]].crm;
const FORM = 'Técnicos', TODOS = 'Todos los programas', RUTA = 'Ruta';
// Bolsas de presupuesto/meta que no son programas: en el CRM nadie llega con ese programa (la campaña general apunta a todos)
const NOPROG = k => /^(campa[ñn]a general|becas comfama|branding)/i.test(k || '');
const FUENTES = ['Pauta', 'Orgánico', 'Comfama', 'Eventos', 'Otras fuentes'];
const MFU_MEDIOS = ['Pauta', 'Orgánico', 'Comfama', 'Eventos'];
const SRC = {
  pauta: { sheet: 'PAUTA_DIARIA', tq: `select A,F,G,H,sum(J),sum(K) where A >= date '${DESDE}' and E = '${FORM}' group by A,F,G,H` },
  metas: { sheet: 'PRESUPUESTO_Y_METAS', tq: `select B,C,D,E,G,H,I,J,L where A = '${FORM}'` },
  leads: { sheet: 'CRM_LEADS', tq: `select A,C,E,F,H,G,sum(M) where D = '${FORM}' and A >= '${DESDE}' group by A,C,E,F,H,G` },
  est:   { sheet: 'CRM_LEADS', tq: `select C,E,F,H,I,J,sum(M) where D = '${FORM}' and A >= '${DESDE}' group by C,E,F,H,I,J` },
  deals: { sheet: 'CRM_DEALS', tq: `select A,C,E,F,H,G,sum(N) where D = '${FORM}' and A >= '${DESDE}' group by A,C,E,F,H,G` },
  fases: { sheet: 'CRM_DEALS', tq: `select C,E,F,H,I,J,sum(N) where D = '${FORM}' and A >= '${DESDE}' group by C,E,F,H,I,J` },
  mat:   { sheet: 'MATRICULAS', tq: `select A,D,F,G,K,Q,J,sum(O),sum(P) where E = '${FORM}' and A >= '${DESDE}' group by A,D,F,G,K,Q,J` },
};
const MESES = ['','ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];

let PA = [], LE = [], EST = [], DE = [], FAS = [], MA = [], MET = [];
let PSEL = ACTUAL, QUICK = 'p', SV = 'sem', COMPV = 'lc', SORT = { col: 'lc', dir: -1 }, CH = {}, ANIMAR = true;

// ── Formato y parsers (los mismos de seguimiento.js) ────────────────────────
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
const fD = n => !ok(n) ? '—' : n.toLocaleString('es-CO',{maximumFractionDigits:1});
const div = (a,b) => b ? a/b : null;
const fDate = s => { const p = s.split('-'); return `${+p[2]} ${MESES[+p[1]]}` };
const fDateY = s => `${fDate(s)} ${s.slice(0,4)}`;
function days(a,b){ return Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1 }
function addDays(s,n){ return new Date(Date.parse(s) + n*864e5).toISOString().slice(0,10) }
const todayISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset()*6e4).toISOString().slice(0,10) };
function cls(p){ return p === null ? 't-mute' : p >= .8 ? 't-pos' : p >= .5 ? 't-mid' : 't-neg' }
function bgc(p){ return p >= .8 ? 'bg-pos' : p >= .5 ? 'bg-mid' : 'bg-neg' }
const clsR = (p, rit) => p === null ? 't-mute' : rit ? cls(p / rit) : cls(p);
const bgR = (p, rit) => rit ? bgc(p / rit) : bgc(p);
const dlt = (a, b) => b ? a / b - 1 : null;
const fDl = d => d === null ? '' : `<span class="${d >= 0 ? 't-pos' : 't-neg'}">${d >= 0 ? '▲ +' : '▼ '}${fP(d)}</span>`;

// ── Clasificación ───────────────────────────────────────────────────────────
const fuG = s => FUENTES.includes(s) && s !== 'Otras fuentes' ? s : s === 'Sin cruce' ? 'Sin cruce' : 'Otras fuentes';
const fueraP = x => /^UGC/.test(norm(x.medio)) || /^BRANDING/.test(norm(x.pk));   // como en seguimiento.js
const FU_COLOR = () => ({ 'Pauta': ADC.c.sumi, 'Orgánico': ADC.c.organico, 'Comfama': ADC.c.meta, 'Eventos': ADC.c.tiktok, 'Otras fuentes': ADC.c.otro, 'Sin cruce': ADC.c.borde });
const PER_COLOR = () => [ADC.c.borde, ADC.c.organico, ADC.c.sumi];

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
  const cb = `__tec_${Date.now()}_${++SEQ}`, s = document.createElement('script');
  const to = setTimeout(() => { cleanup(); rej(new Error('timeout')) }, 60000);
  const cleanup = () => { clearTimeout(to); s.remove(); delete window[cb] };
  window[cb] = r => { cleanup(); try{ res(gvizRows(r)) } catch(e){ rej(e) } };
  const u = new URL(`https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq`);
  u.searchParams.set('tqx', `out:json;responseHandler:${cb}`); u.searchParams.set('sheet', sheet); u.searchParams.set('headers', '1'); u.searchParams.set('_', Date.now());
  if(tq) u.searchParams.set('tq', tq);
  s.src = u.toString(); s.async = true; s.onerror = () => { cleanup(); rej(new Error('red')) }; document.head.appendChild(s) }) }

function load(){
  document.getElementById('loading').style.display = 'flex';
  const K = ['pauta','metas','leads','est','deals','fases','mat'];
  Promise.all(K.map(k => fetchTab(SRC[k]))).then(r => {
    build(...r); prepare();
    const tm = new Date().toLocaleString('es-CO', {day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'});
    document.getElementById('last-upd').textContent = 'Datos cargados: ' + tm;
    document.getElementById('last-upd-side').textContent = tm;
    document.getElementById('loading').style.display = 'none';
    window.__listo = true;
  }).catch(e => { console.error(e); document.getElementById('ld-msg').textContent = 'No se pudo leer la hoja de CESDE. Prueba actualizar en un momento.'; window.__error = String(e) });
}

function build(pa, me, le, es, de, fa, ma){
  // PAUTA_DIARIA: Fecha | Sede | Programa | Medio | Inversión cliente | Leads
  PA = []; pa.forEach(x => { const d = iso(x[0]); if(!d) return; const r = { d, sede:t(x[1]), pk:t(x[2]), medio:t(x[3]), inv:numA(x[4]), lp:numA(x[5]), fu:'Pauta' }; if(!fueraP(r)) PA.push(r) });
  // CRM_LEADS / CRM_DEALS: Fecha | Periodo | Sede | Programa | Fuente agrupada | Fuente CRM (canal) | n
  const crm = (rows, out) => rows.forEach(x => { const d = iso(x[0]); if(d) out.push({ d, per:t(x[1]), sede:t(x[2]), pk:t(x[3]), fu:fuG(t(x[4])), fa:t(x[4]), canal:t(x[5]), n:numA(x[6]) }) });
  LE = []; crm(le, LE); DE = []; crm(de, DE);
  // estados y fases (sin fecha): Periodo | Sede | Programa | Fuente agrupada | Estado/Fase | Detalle | n
  const sinF = (rows, out) => rows.forEach(x => out.push({ per:t(x[0]), sede:t(x[1]), pk:t(x[2]), fu:fuG(t(x[3])), a:t(x[4]) || 'Sin dato', b:t(x[5]) || 'Sin detalle', n:numA(x[6]) }));
  EST = []; sinF(es, EST); FAS = []; sinF(fa, FAS);
  // MATRICULAS: Fecha liquidación | Periodo | Sede | Programa | Fuente agrupada | Días lead a liquidación | Fuente CRM (canal) | Liquidaciones | Matrículas
  MA = []; ma.forEach(x => { const d = iso(x[0]); if(!d) return; const fu = t(x[4]);
    // Sin cruce = la liquidación no cruzó con la base de aspirantes: llegó sola → Orgánico / Tráfico Orgánico (decisión 9-dic)
    const sc = fu === 'Sin cruce';
    MA.push({ d, per:t(x[1]), sede:t(x[2]), pk:t(x[3]), fu: sc ? 'Orgánico' : fuG(fu), fa: sc ? 'Orgánico' : fu, canal: sc ? 'Tráfico Orgánico' : t(x[6]), sc, dias: t(x[5]) === '' ? null : numA(x[5]), liq:numA(x[7]), mat:numA(x[8]) }) });
  // PRESUPUESTO_Y_METAS: Sede | Programa | Medio | Periodo | Inicio | Fin | Presupuesto | Meta leads | Meta matrículas
  MET = []; me.forEach(x => { const m = { sede:t(x[0]), pk:t(x[1]), medio:t(x[2]), per:t(x[3]), ini:iso(x[4]), fin:iso(x[5]), ppto:numM(x[6]), lm:numM(x[7]), mm:numM(x[8]) };
    if(PER[m.per] && m.medio !== RUTA && !fueraP(m)) MET.push(m) });
  // Bogotá ya no aplica en Técnicos: fuera de todo el tablero
  const noBog = r => r.sede !== 'Bogotá';
  PA = PA.filter(noBog); LE = LE.filter(noBog); DE = DE.filter(noBog); EST = EST.filter(noBog); FAS = FAS.filter(noBog); MA = MA.filter(noBog); MET = MET.filter(noBog);
}

// ── Filtros ─────────────────────────────────────────────────────────────────
function fillSel(id, opts, sel, first){ const el = document.getElementById(id);
  el.innerHTML = (first !== undefined ? first : el.options[0].outerHTML) + opts.map(o => `<option value="${esc(o)}"${o===sel?' selected':''}>${esc(o)}</option>`).join('');
  if(sel && !opts.includes(sel)) el.value = '' }
function prepare(){
  fillSel('f-per', PERS.slice().reverse(), PSEL, '');
  document.getElementById('f-per').value = PSEL;
  fillSel('f-fu', FUENTES, document.getElementById('f-fu').value);
  pintarCmp(); setQuick(QUICK || 'p') }
// Comparación: las tarjetas siempre se comparan con el mismo periodo del año anterior; cada gráfica tiene su botón
// (apagado al abrir) y «Comparar todo» los prende o apaga todos a la vez.
const CMP_KEYS = ['emb','fu','fu2','sw2','prog','ti'];
let CMPON = {};
const ANT = () => { const a = String(+PSEL.slice(0,4) - 1) + PSEL.slice(4); return PERS.includes(a) && a !== PSEL ? a : '' };
const todoOn = () => CMP_KEYS.every(k => CMPON[k]);
function pintarCmp(){
  const el = document.getElementById('f-cmp'), a = ANT();
  el.closest('.fg').classList.toggle('hidden', !a);
  el.textContent = 'Comparar todo con ' + a; el.classList.toggle('on', !!a && todoOn()); el.setAttribute('aria-pressed', String(!!a && todoOn())) }
function togCmpAll(){ const v = !todoOn(); CMP_KEYS.forEach(k => CMPON[k] = v); pintarCmp(); render() }
function togCmp(k){ CMPON[k] = !CMPON[k]; pintarCmp(); render() }
const conF = (f, k) => ({ ...f, cmp: CMPON[k] ? f.cmp : '' });
const cmpBtn = (k, f) => f.cmp ? `<button class="qbtn${CMPON[k] ? ' on' : ''}" aria-pressed="${!!CMPON[k]}" onclick="togCmp('${k}')">${CMPON[k] ? '✓ ' : ''}Comparar con ${f.cmp}</button>` : '';
function pintarBtns(f){ [['emb','cmp-emb'],['sw2','cmp-sw2'],['ti','cmp-ti']].forEach(([k, id]) => document.getElementById(id).innerHTML = cmpBtn(k, f)) }
function setQuick(k){
  const P = PER[PSEL], hoy = todayISO(), ayer = addDays(hoy, -1);
  const fin = ayer < P.fin ? ayer : P.fin;
  let a = P.ini, b = fin;
  if(k === 'sem'){ const d = new Date(Date.parse(ayer)); a = addDays(ayer, -((d.getUTCDay() + 6) % 7)) }
  else if(k === 'mes'){ a = fin.slice(0,8) + '01' }
  document.getElementById('f-desde').value = a; document.getElementById('f-hasta').value = b;
  QUICK = k; document.getElementById('quick').innerHTML = [['p','Periodo completo'],['mes','Este mes'],['sem','Esta semana']]
    .map(([q,l]) => `<button class="qbtn${q === QUICK ? ' on' : ''}" onclick="setQuick('${q}')">${l}</button>`).join('');
  cascade(); render() }
function onPer(){ PSEL = document.getElementById('f-per').value; pintarCmp(); setQuick('p') }
function onDate(){ QUICK = ''; document.querySelectorAll('#quick .qbtn').forEach(b => b.classList.remove('on')); cascade(); render() }
function onSel(){ cascade(); render() }
function resetFilters(){ ['f-sede','f-prog','f-fu'].forEach(id => document.getElementById(id).value = ''); document.getElementById('q').value = ''; CMPON = {}; pintarCmp(); setQuick('p') }
function F(){ const g = id => document.getElementById(id).value;
  return { per: PSEL, desde: g('f-desde'), hasta: g('f-hasta'), sede: g('f-sede'), prog: g('f-prog'), fu: g('f-fu'), cmp: ANT() } }
function cascade(){
  const f = F(), en = r => r.per === f.per;
  const sedes = new Set([...LE.filter(en), ...MA.filter(en)].map(r => r.sede).filter(s => s && s !== 'Sin sede'));
  fillSel('f-sede', [...sedes].sort(), f.sede);
  const sede = document.getElementById('f-sede').value;
  const progs = new Set([...LE.filter(en), ...MA.filter(en), ...MET.filter(en)].filter(r => (!sede || r.sede === sede) && r.pk !== TODOS && !NOPROG(r.pk)).map(r => r.pk).filter(Boolean));
  fillSel('f-prog', [...progs].sort((a, b) => a.localeCompare(b, 'es')), f.prog) }

// ── Ventanas de tiempo ──────────────────────────────────────────────────────
// En el periodo elegido: el CRM es el del periodo hasta la fecha final (desde la fecha inicial si se movieron las fechas);
// la pauta va por fecha. El comparado se corta en el mismo día de campaña.
function ventana(f, per){
  const P = PER[f.per], C = PER[per], dC = days(P.crm, f.hasta) - 1, dP = days(P.ini, f.hasta) - 1;
  // periodo cerrado y completo: también las liquidaciones y matrículas registradas después del cierre
  if(per === f.per) return { per, hc: QUICK === 'p' && f.hasta >= P.fin ? '9999-12-31' : f.hasta, dc: QUICK === 'p' ? '' : f.desde, dp: f.desde, hp: f.hasta };
  return { per, hc: addDays(C.crm, dC), dc: QUICK === 'p' ? '' : addDays(C.crm, days(P.crm, f.desde) - 1),
    dp: addDays(C.ini, days(P.ini, f.desde) - 1), hp: addDays(C.ini, dP) } }
const dim = (r, f) => (!f.sede || r.sede === f.sede) && (!f.prog || r.pk === f.prog) && (!f.fu || r.fu === f.fu);
const enC = (r, w) => r.per === w.per && r.d <= w.hc && (!w.dc || r.d >= w.dc);
const enP = (r, w) => r.d >= w.dp && r.d <= w.hp;

// ── Cálculo ─────────────────────────────────────────────────────────────────
const Z = () => ({ inv:0, lp:0, lc:0, lcP:0, perf:0, liq:0, mat:0, matP:0, dl:0, ld:0, ppto:0, pe:0, lm:0, mm:0 });
const NUM = Object.keys(Z());
const add = (a, b) => { NUM.forEach(k => a[k] += b[k] || 0); return a };
// Suma por llave; key(r, tipo) devuelve la llave o null para dejar la fila fuera
function agg(f, w, key){
  const G = {}, g = k => G[k] = G[k] || Z(), K = (r, tp) => key ? key(r, tp) : 'T';
  PA.forEach(r => { if(!enP(r, w) || !dim(r, f)) return; const k = K(r, 'p'); if(k === null) return; const e = g(k); e.inv += r.inv; e.lp += r.lp });
  LE.forEach(r => { if(!enC(r, w) || !dim(r, f)) return; const k = K(r, 'l'); if(k === null) return; const e = g(k); e.lc += r.n; if(r.fu === 'Pauta') e.lcP += r.n });
  DE.forEach(r => { if(!enC(r, w) || !dim(r, f)) return; const k = K(r, 'o'); if(k === null) return; g(k).perf += r.n });
  MA.forEach(r => { if(!enC(r, w) || !dim(r, f)) return; const k = K(r, 'm'); if(k === null) return; const e = g(k);
    e.liq += r.liq; e.mat += r.mat; if(r.fu === 'Pauta') e.matP += r.mat; if(r.dias !== null){ e.dl += r.dias * r.liq; e.ld += r.liq } });
  return G }
// Metas del periodo (completas). Presupuesto y meta de leads son de pauta; la meta de matrículas es de todas las fuentes.
function metas(f, per, key){
  const G = {}, P = PER[per], hasta = f.hasta;
  MET.forEach(m => { if(m.per !== per || m.pk === TODOS || (f.sede && m.sede !== f.sede) || (f.prog && m.pk !== f.prog)) return;
    const k = key ? key(m) : 'T'; if(k === null) return; const e = G[k] = G[k] || Z();
    const corr = hasta < P.ini ? 0 : hasta >= P.fin ? 1 : days(P.ini, hasta) / days(P.ini, P.fin);
    if(!f.fu || f.fu === 'Pauta'){ e.ppto += m.ppto; e.pe += m.ppto * corr; e.lm += m.lm }
    if(!f.fu) e.mm += m.mm });
  return G }
const X = e => ({ ...e, cplP: div(e.inv, e.lp), cplC: e.inv && e.lcP ? e.inv / e.lcP : null, cpm: e.inv && e.matP ? e.inv / e.matP : null,
  cLP: div(e.perf, e.lc), cPL: div(e.liq, e.perf), cLM: div(e.mat, e.liq), cLead: div(e.mat, e.lc), dias: div(e.dl, e.ld),
  cumL: div(e.lcP, e.lm), cumM: div(e.mat, e.mm), cumI: div(e.inv, e.ppto), rit: div(e.pe, e.ppto) });
function total(f, per){ const w = ventana(f, per), e = agg(f, w).T || Z(), m = metas(f, per).T; if(m) ['ppto','pe','lm','mm'].forEach(k => e[k] = m[k]); return X(e) }

// ── Render ──────────────────────────────────────────────────────────────────
const anim = () => ANIMAR ? {} : { animation:false };
function chart(id, cfg){ if(CH[id]) CH[id].destroy(); CH[id] = new Chart(document.getElementById(id), cfg) }
const yCOP = { beginAtZero:true, border:{display:false}, ticks:{ maxTicksLimit:5, callback: v => '$' + (v/1e6).toLocaleString('es-CO') + 'M' } };
const yN = { beginAtZero:true, border:{display:false}, ticks:{ maxTicksLimit:5 } };
function render(){
  const f = F(); if(!f.desde || !f.hasta) return;
  const T = total(f, f.per), Cm = f.cmp ? total(f, f.cmp) : null, wc = f.cmp ? ventana(f, f.cmp) : null;
  document.getElementById('rango-note').textContent = `Periodo ${f.per} · pauta ${fDate(f.desde)} – ${fDateY(f.hasta)}` +
    (QUICK === 'p' ? ` · CRM y matrículas del periodo ${f.per} hasta esa fecha` : ' · CRM por fecha') +
    (Cm ? ` · las tarjetas se comparan con ${f.cmp} al mismo día de campaña (${fDateY(wc.hc)})` : '');
  pintarBtns(f); renderKPIs(T, Cm, f); renderFunnel(T, CMPON.emb ? Cm : null, f); renderFuentes(f); renderSedes(f); renderMetas(f, T); renderSemana(f);
  renderProg(); renderEstados(f); renderFases(f); renderTiempos(f); renderComp(f); renderNotas(f);
  ANIMAR = false }

function bar(p, lbl, rit){ if(p === null) return '';
  return `<div class="kpi-bwrap"><div class="kpi-brow"><span>${lbl}</span><span class="${clsR(p, rit)}">${fP(p)}</span></div><div class="kpi-bar"><div class="kpi-bfill ${bgR(p, rit)}" style="width:${Math.min(p*100,100)}%"></div></div></div>` }
function renderKPIs(T, C, f){
  const vs = (k, money) => C ? `<div class="stat-s">${fDl(dlt(T[k], C[k]))} vs ${f.cmp} (${money ? fCOP(C[k]) : fN(C[k])})</div>` : '';
  const st = (l, v, sub, k, money, extra) => `<div class="stat"><div class="stat-l">${l}</div><div class="stat-n">${v}</div>${sub ? `<div class="stat-s">${sub}</div>` : ''}${k ? vs(k, money) : ''}${extra || ''}</div>`;
  const ritTxt = T.rit === null ? '' : ` · ritmo esperado ${fP(T.rit)}`;
  document.getElementById('kpi-grid').innerHTML =
    '<div class="stats-hero">' + [
      st('Leads CRM', fN(T.lc), `pauta ${fN(T.lcP)} · otras fuentes ${fN(T.lc - T.lcP)}`, 'lc'),
      st('Perfilados', fN(T.perf), fP(T.cLP) + ' de los leads (llegan a fases)', 'perf'),
      st('Liquidaciones', fN(T.liq), fP(T.cPL) + ' de los perfilados', 'liq'),
      st('Matrículas', '<span class="ad-fill">' + fN(T.mat) + '</span>', `pauta ${fN(T.matP)} · ${fP(T.cLead)} de los leads`, 'mat', false, bar(T.cumM, 'Meta ' + fN(T.mm || null) + ' (todas las fuentes)')),
    ].join('') + '</div>' +
    '<div class="stats-row">' + [
      st('Inversión', fCOP(T.inv), T.ppto ? `presupuesto ${fCOP(T.ppto)}${ritTxt}` : 'sin presupuesto cargado', 'inv', true, bar(T.cumI, 'Ejecución', T.rit)),
      st('Leads CRM de pauta', fN(T.lcP), 'leads plataforma ' + fN(T.lp), 'lcP', false, bar(T.cumL, 'Meta ' + fN(T.lm || null), T.rit)),
      st('CPL CRM', fCOP(T.cplC), T.ppto && T.lm ? 'CPL meta ' + fCOP(T.ppto / T.lm) : 'inversión entre leads CRM de pauta', 'cplC', true),
      st('Costo por matrícula de pauta', fCOP(T.cpm), 'inversión entre matrículas de pauta', 'cpm', true),
    ].join('') + '</div>' }

// Periodo completo (sin corte): todo lo registrado en ese periodo, con los mismos filtros de sede, programa y fuente
function totalCompleto(f, per){ const P = PER[per]; const e = agg(f, { per, hc:'9999-12-31', dc:'', dp:P.ini, hp:P.fin }).T || Z(); return X(e) }
function renderFunnel(T, C, f){
  const CF = C ? totalCompleto(f, f.cmp) : null, wc = C ? ventana(f, f.cmp) : null;
  document.getElementById('funnel').classList.toggle('f5', !!C);
  document.getElementById('embudo-note').textContent = 'Leads del CRM → perfilados (llegan a fases de admisiones) → liquidaciones (informe de matrículas) → matrículas. ' +
    'Cada etapa sale de su propia fuente: la tasa compara cifras, no sigue a cada persona.' + (C ? ` ${f.cmp} al corte: mismos días de campaña (hasta el ${fDate(wc.hc)}); ${f.cmp} completo: todo el periodo, y cuánto llevamos de esa cifra.` : '');
  const steps = [['Leads CRM', 'lc', null], ['Perfilados', 'perf', 'cLP'], ['Liquidaciones', 'liq', 'cPL'], ['Matrículas', 'mat', 'cLM']];
  const mx = Math.max(...steps.map(s => T[s[1]]), 1), prev = ['', 'de los leads', 'de los perfilados', 'de las liquidaciones'];
  document.getElementById('funnel').innerHTML =
    `<div class="f-row f-head"><div></div><div></div><div class="f-val"><span>${f.per}</span><span>Tasa vs etapa anterior</span></div><div class="f-cost"><span>${C ? f.cmp + ' al corte' : ''}</span></div>${C ? `<div class="f-cost"><span>${f.cmp} completo</span></div>` : ''}</div>` +
    steps.map(([l, k, r], i) => `<div class="f-row"><div class="f-lbl">${l}</div><div class="f-track"><div class="f-fill${i === steps.length - 1 ? ' dark' : ''}" style="width:${Math.max(T[k]/mx*100, .4)}%"></div></div>
      <div class="f-val"><b>${fN(T[k])}</b><span class="t-mute">${r ? fP(T[r]) + ' ' + prev[i] : ''}</span></div>
      <div class="f-cost">${C ? `<b>${fN(C[k])}</b><span class="t-mute">${r ? fP(C[r]) : ''} ${fDl(dlt(T[k], C[k]))}</span>` : ''}</div>${C ? `<div class="f-cost"><b>${fN(CF[k])}</b><span class="t-mute">${r ? fP(CF[r]) + ' · ' : ''}llevamos ${fP(div(T[k], CF[k]))}</span></div>` : ''}</div>`).join('') }

// Tablas de embudo: columnas comunes
const COLS = [['lc','Leads','n'],['perf','Perfilados','n'],['cLP','Lead → perf.','p'],['liq','Liquidaciones','n'],['cPL','Perf. → liq.','p'],['mat','Matrículas','n'],['cLM','Liq. → mat.','p'],['cLead','Lead → mat.','p']];
const celda = (v, tp) => `<td class="r">${tp === 'p' ? fP(v) : tp === 'c' ? fCOP(v) : tp === 'd' ? fD(v) : fN(v)}</td>`;
const thead = (first, cols) => '<tr><th>' + first + '</th>' + cols.map(c => `<th class="r">${c[1]}</th>`).join('') + '</tr>';
const fila = (lab, e, cols, cl) => `<tr${cl ? ` class="${cl}"` : ''}><td>${lab}</td>` + cols.map(c => celda(e[c[0]], c[2])).join('') + '</tr>';

// Etiquetas ▲▼ encima de las barras de un dataset (ds._lbl)
const LBL = { id:'lbls', afterDatasetsDraw(c){ c.data.datasets.forEach((ds, i) => { if(!ds._lbl) return; const m = c.getDatasetMeta(i); if(m.hidden) return;
  m.data.forEach((el, j) => { const tx = ds._lbl[j]; if(!tx) return; const x = c.ctx; x.save(); x.font = '600 11px Inter, sans-serif'; x.textAlign = 'center';
    x.fillStyle = tx.startsWith('▲') ? ADC.c.ok : '#b3261e'; x.fillText(tx, el.x, el.y - 6); x.restore() }) }) } };
/* Etiquetas de valor por serie (ds._lab formatea, ds._col color, ds._pos 'up' encima del punto / 'sub' debajo de la línea del cero) */
const LABS = { id:'labs', afterDatasetsDraw(c){ const x = c.ctx; c.data.datasets.forEach((ds, i) => { const m = c.getDatasetMeta(i); if(!ds._lab || m.hidden) return;
  x.save(); x.textAlign = 'center'; x.font = '600 10px Inter, sans-serif'; x.lineWidth = 3; x.strokeStyle = '#fff'; x.lineJoin = 'round'; x.fillStyle = ds._col || '#333';
  m.data.forEach((el, j) => { const v = ds.data[j]; if(v === null || v === undefined || (ds._pos === 'sub' && !v)) return; const tx = ds._lab(v);
    if(ds._pos === 'sub'){ x.textBaseline = 'top'; x.fillText(tx, el.x, c.chartArea.bottom + 5) }
    else { x.textBaseline = 'bottom'; x.strokeText(tx, el.x, el.y - 6); x.fillText(tx, el.x, el.y - 6) } }); x.restore() }) } };
/* Etiqueta de % sobre cada punto de una línea (ds._pct): verde desde 70 %, amarillo desde 50 %, rojo por debajo */
const PCT = { id:'pct', afterDatasetsDraw(c){ const x = c.ctx; c.data.datasets.forEach((ds, i) => { const m = c.getDatasetMeta(i); if(!ds._pct || m.hidden) return;
  x.save(); x.textAlign = 'center'; x.font = '600 10.5px Inter, sans-serif'; x.lineWidth = 3; x.strokeStyle = '#fff'; x.lineJoin = 'round';
  m.data.forEach((el, j) => { const v = ds.data[j]; if(v === null || v === undefined) return; const vr = ds._pct === 'var';   // 'var': variación, verde si sube y rojo si baja
    const tx = (vr && v > 0 ? '+' : '') + Math.round(v).toLocaleString('es-CO') + '%';
    x.fillStyle = vr ? (v >= 0 ? ADC.c.ok : '#b3261e') : v >= 70 ? ADC.c.ok : v >= 50 ? '#a86b00' : '#b3261e'; x.strokeText(tx, el.x, el.y - 8); x.fillText(tx, el.x, el.y - 8) }); x.restore() }) } };
/* Valor encima de cada barra (ds._fmt) y variación centrada sobre el par de barras de cada categoría (ds._lbl del último dataset). */
const GRP = { id:'grp', afterDatasetsDraw(c){ const x = c.ctx, D = c.data.datasets, M = D.map((d, i) => c.getDatasetMeta(i)).filter(m => !m.hidden);
  if(!M.length) return; x.save(); x.textAlign = 'center';
  M[0].data.forEach((e0, j) => { let top = Infinity, xs = 0;
    M.forEach(m => { const el = m.data[j], ds = D[m.index], v = ds.data[j]; xs += el.x; top = Math.min(top, el.y);
      const sub = ds._sub && ds._sub[j];
      if(sub){ x.font = '400 9.5px Inter, sans-serif'; x.fillStyle = '#8a8a85'; const y0 = c.chartArea.bottom + 14;   // debajo de la línea del cero
        const gap = M.length > 1 ? Math.abs(M[1].data[j].x - M[0].data[j].x) : 999;
        const k = sub.indexOf(' de '); if(k >= 0 && x.measureText(sub).width > gap - 6){ x.fillText(sub.slice(0, k), el.x, y0); x.fillText(sub.slice(k + 1), el.x, y0 + 12) }
        else x.fillText(sub, el.x, y0) }
      if(ds._fmt && v !== null && v !== undefined){ x.font = '500 10.5px Inter, sans-serif'; x.fillStyle = '#5b5b57'; x.fillText(ds._fmt(v), el.x, el.y - 5) } });
    const tx = (D[M[M.length - 1].index]._lbl || [])[j]; if(!tx) return;
    const neutro = !/^[▲▼]/.test(tx); x.font = (neutro ? '500' : '600') + ' 11.5px Inter, sans-serif';
    x.fillStyle = neutro ? '#6b6b66' : tx.startsWith('▲') ? ADC.c.ok : '#b3261e'; x.fillText(tx, xs / M.length, top - (M.some(m => D[m.index]._fmt) ? 22 : 8)) });
  x.restore() } };
const nF = v => Math.round(v).toLocaleString('es-CO'), pF = v => v.toLocaleString('es-CO',{maximumFractionDigits:1}) + '%';
const var1 = (a, b) => { const d = dlt(a, b); return d === null ? '' : (d >= 0 ? '▲ +' : '▼ ') + fP(d) };
const varPP = (a, b) => a === null || b === null ? '' : ((a - b) >= 0 ? '▲ +' : '▼ ') + ((a - b) * 100).toLocaleString('es-CO',{maximumFractionDigits:1}) + ' pp';
const CONV = [['cLP','Lead → perf.'],['cPL','Perf. → liq.'],['cLM','Liq. → mat.'],['cLead','Lead → mat.']];
let FU2 = 'cLead';
const PARTES = { cLP:['perf','lc'], cPL:['liq','perf'], cLM:['mat','liq'], cLead:['mat','lc'] };   // numerador, denominador
const ETAPAS_FU = [['lc','Leads'],['perf','Perfilados'],['liq','Liquidaciones'],['mat','Matrículas']];
let FU1 = 'lc';
function setFu1(k){ FU1 = k; renderFuentes(F()) }
function setFu2(k){ FU2 = k; renderFuentes(F()) }
function renderFuentes(F0){
  // gráfica 1: cantidad por fuente en la etapa elegida (sin comparar: % del total; comparando: variación)
  let f = conF(F0, 'fu');
  let G = agg({...f, fu:''}, ventana(f, f.per), r => r.fu), Gc = f.cmp ? agg({...f, fu:''}, ventana(f, f.cmp), r => r.fu) : {};
  const z = (o, k) => X(o[k] || Z()), et1 = ETAPAS_FU.find(e => e[0] === FU1)[1];
  const btn = (on, js, l) => `<button class="qbtn${on ? ' on' : ''}" onclick="${js}">${l}</button>`;
  document.getElementById('fu1-tools').innerHTML = ETAPAS_FU.map(([k, l]) => btn(k === FU1, `setFu1('${k}')`, l)).join('') + (f.cmp || F0.cmp ? '<span class="f-sep"></span>' + cmpBtn('fu', F0) : '');
  document.getElementById('fu1-tit').textContent = et1 + ' por fuente';
  document.getElementById('fu1-cap').textContent = f.cmp ? `ordenado de mayor a menor variación contra ${f.cmp} al mismo corte` : `de mayor a menor · arriba el % del total de ${et1.toLowerCase()} del ${f.per}, abajo la cantidad`;
  const tot1 = Object.values(G).reduce((a, e) => a + e[FU1], 0);
  const vr1 = k => { const d = dlt(z(G, k)[FU1], z(Gc, k)[FU1]); return d === null ? -Infinity : d };
  const o1 = [...FUENTES, 'Sin cruce'].filter(k => z(G, k)[FU1] || z(Gc, k)[FU1]).sort((a, b) => z(G, b)[FU1] - z(G, a)[FU1]);
  if(f.cmp) o1.sort((a, b) => vr1(b) - vr1(a));   // con comparación: de mayor a menor variación
  const ds = [{ label: f.per, data: o1.map(k => z(G, k)[FU1]), backgroundColor: ADC.c.sumi, maxBarThickness:42, categoryPercentage:.96, _sub: o1.map(k => nF(z(G, k)[FU1])),
    _lbl: f.cmp ? o1.map(k => var1(z(G, k)[FU1], z(Gc, k)[FU1])) : o1.map(k => tot1 ? pF(z(G, k)[FU1] / tot1 * 100) : '') }];
  if(f.cmp) ds.unshift({ label: f.cmp, data: o1.map(k => z(Gc, k)[FU1]), backgroundColor: ADC.c.piedra, maxBarThickness:42, categoryPercentage:.96, _sub: o1.map(k => nF(z(Gc, k)[FU1])) });
  chart('ch-fu', { type:'bar', data:{ labels: o1, datasets: ds }, plugins:[GRP], options:{ ...anim(), responsive:true, maintainAspectRatio:false, layout:{padding:{top:24}}, plugins:{ legend:{ position:'bottom' } }, scales:{ x:{grid:{display:false}, ticks:{ padding:22 }}, y:{ ...yN, grace:'12%' } } } });
  // gráfica 2: conversión por fuente
  f = conF(F0, 'fu2'); G = agg({...f, fu:''}, ventana(f, f.per), r => r.fu); Gc = f.cmp ? agg({...f, fu:''}, ventana(f, f.cmp), r => r.fu) : {};
  const orden = [...FUENTES, 'Sin cruce'].filter(k => G[k] || Gc[k]);
  document.getElementById('fu2-tools').innerHTML = CONV.map(([k, l]) => btn(k === FU2, `setFu2('${k}')`, l)).join('') + (F0.cmp ? '<span class="f-sep"></span>' + cmpBtn('fu2', F0) : '');
  document.getElementById('fu2-tit').textContent = 'Conversión ' + CONV.find(c => c[0] === FU2)[1] + ' por fuente';
  const sub2 = e => { const [a, b] = PARTES[FU2]; return nF(e[a] || 0) + ' de ' + nF(e[b] || 0) };
  const o2 = orden.filter(k => k !== 'Sin cruce' && z(G, k)[FU2] !== null).sort((a, b) => (z(G, b)[FU2] || 0) - (z(G, a)[FU2] || 0));
  const ds2 = [{ label: f.per, data: o2.map(k => (z(G, k)[FU2] || 0) * 100), backgroundColor: ADC.c.sumi, maxBarThickness:42, categoryPercentage:.96, _fmt:pF, _sub: o2.map(k => sub2(z(G, k))), _lbl: f.cmp ? o2.map(k => varPP(z(G, k)[FU2], z(Gc, k)[FU2])) : null }];
  if(f.cmp) ds2.unshift({ label: f.cmp, data: o2.map(k => (z(Gc, k)[FU2] || 0) * 100), backgroundColor: ADC.c.piedra, maxBarThickness:42, categoryPercentage:.96, _fmt:pF, _sub: o2.map(k => sub2(z(Gc, k))) });
  chart('ch-fu2', { type:'bar', data:{ labels: o2, datasets: ds2 }, plugins:[GRP], options:{ ...anim(), responsive:true, maintainAspectRatio:false, layout:{padding:{top:34}},
    plugins:{ legend:{ position:'bottom' }, tooltip:{ callbacks:{ label: c => c.dataset.label + ': ' + c.raw.toLocaleString('es-CO',{maximumFractionDigits:1}) + '%' } } },
    scales:{ x:{grid:{display:false}, ticks:{ padding:30 }}, y:{ ...yN, grace:'12%', ticks:{ maxTicksLimit:5, callback: v => v + '%' } } } } });
  renderCanal(F0) }

// Tabla fuente → canal (la «Fuente CRM» tal como viene del CRM). Sigue el botón «Comparar con» de leads por fuente.
function renderCanal(F0){
  const f = conF(F0, 'fu'), key = (r, tp) => tp === 'p' ? null : r.fu + '|' + (r.canal || 'Sin canal');
  const G = agg(f, ventana(f, f.per), key), Gc = f.cmp ? agg(f, ventana(f, f.cmp), key) : {};
  const cols = [['lc','Leads','n'],['pf','% de la fuente','p'],['perf','Perfilados','n'],['liq','Liquidaciones','n'],['mat','Matrículas','n'],['cLead','Lead → mat.','p']];
  if(f.cmp) cols.splice(2, 0, ['lcA','Leads ' + f.cmp,'n'], ['vr','Var.','v']);
  const ks = [...new Set([...Object.keys(G), ...Object.keys(Gc)])], fus = {};
  const vivo = k => { const e = G[k] || Z(), c = Gc[k] || Z(); return e.lc || e.perf || e.liq || e.mat || (f.cmp && c.lc) };   // fila toda en cero: no se muestra
  ks.filter(vivo).forEach(k => { const [fu, ca] = k.split('|'); (fus[fu] = fus[fu] || []).push(ca) });
  const sum = (o, fu) => (fus[fu] || []).reduce((a, ca) => add(a, o[fu + '|' + ca] || Z()), Z());
  const orden = [...FUENTES, 'Sin cruce'].filter(fu => fus[fu]).sort((a, b) => sum(G, b).lc - sum(G, a).lc || sum(G, b).mat - sum(G, a).mat);
  const td = (e, c) => c[2] === 'v' ? (() => { const tx = var1(e.lc, e.lcA); return `<td class="r" style="color:${tx.startsWith('▲') ? ADC.c.ok : tx ? '#b3261e' : 'inherit'};font-weight:600">${tx || '—'}</td>` })() : celda(e[c[0]], c[2]);
  const ln = (lab, e, c, cl) => `<tr${cl ? ` class="${cl}"` : ''}><td>${lab}</td>` + cols.map(x => td({ ...X(e), lcA: c.lc, pf: e._pf }, x)).join('') + '</tr>';
  document.getElementById('fc-head').innerHTML = thead('Fuente / canal', cols);
  let html = '', T = Z(), Tc = Z();
  orden.forEach(fu => { const e = sum(G, fu), c = sum(Gc, fu); T = add(T, e); Tc = add(Tc, c);
    html += ln(`<b>${esc(fu)}</b>`, { ...e, _pf: e.lc ? 1 : null }, c, 'tr-grp');
    fus[fu].map(ca => [ca, G[fu + '|' + ca] || Z(), Gc[fu + '|' + ca] || Z()]).sort((a, b) => b[1].lc - a[1].lc || b[1].mat - a[1].mat || b[2].lc - a[2].lc)
      .forEach(([ca, x, y]) => html += ln(`<span style="padding-left:18px">${esc(ca)}</span>` + (fu === 'Otras fuentes' ? ' <span style="font-size:11px;color:#b3261e">· sin fuente asignada</span>' : ''), { ...x, _pf: e.lc ? x.lc / e.lc : null }, y)) });
  document.getElementById('fc-body').innerHTML = html + ln('Total', { ...T, _pf: null }, Tc, 'tr-total');
  const w = ventana(f, f.per), sc = MA.filter(r => r.sc && enC(r, w) && dim(r, f)).reduce((a, r) => a + r.liq, 0);
  document.getElementById('fc-nota').textContent = sc ? `${fN(sc)} ${sc === 1 ? 'registro de liquidación no cruzó' : 'registros de liquidaciones no cruzaron'} con la base de aspirantes y ${sc === 1 ? 'queda' : 'quedan'} como Orgánico (Tráfico Orgánico).` : '' }


function renderSedes(f){
  const G = agg(f, ventana(f, f.per), r => r.sede || 'Sin sede'), M = metas(f, f.per, m => m.sede);
  Object.keys(M).forEach(k => { G[k] = G[k] || Z(); ['ppto','lm','mm'].forEach(x => G[k][x] = M[k][x]) });
  const cols = [...COLS, ['mm','Meta mat.','n'], ['cumM','Cumpl. mat.','p']];
  delete G['Todas'];
  const ks = Object.keys(G).filter(k => NUM.some(x => G[k][x])).sort((a, b) => G[b].lc - G[a].lc);
  document.getElementById('sede-head').innerHTML = thead('Sede', cols);
  document.getElementById('sede-body').innerHTML = ks.map(k => fila(esc(k), X(G[k]), cols)).join('') + fila('Total', X(ks.reduce((a, k) => add(a, G[k]), Z())), cols, 'tr-total') +
    (G['Sin sede'] ? `<tr><td colspan="${cols.length + 1}" class="t-neg">«Sin sede»: fases creadas en el CRM sin programa ni sede. Deben corregirse en el CRM.</td></tr>` : '') }

function renderMetas(f, T){
  const P = PER[f.per], corr = f.hasta < P.ini ? 0 : f.hasta >= P.fin ? 1 : days(P.ini, f.hasta) / days(P.ini, P.fin);
  document.getElementById('metas-note').textContent = `Metas completas del periodo ${f.per}. Ritmo esperado a ${fDate(f.hasta)}: ${fP(corr)} del periodo de pauta (${fDate(P.ini)} – ${fDateY(P.fin)}). La raya marca ese ritmo.`;
  const row = (l, v, m, alt, fm = fN) => { const p = div(v, m); return `<div class="tb-bar"><span>${l}</span><div class="trk"><div class="fil${alt ? ' alt' : ''}" style="width:${Math.min((p || 0) * 100, 100)}%"></div><div style="position:absolute;top:-3px;bottom:-3px;left:${corr*100}%;border-left:2px solid var(--sumi)"></div></div><span class="val">${fm(v)} / ${fm(m || null)}<i class="${clsR(p, corr)}">${fP(p)}</i></span></div>` };
  // metas de leads por fuente (filas «Todos los programas»), solo sin filtro de programa
  const w = ventana(f, f.per), G = agg({...f, fu:''}, w, r => r.fu), MF = {};
  MET.forEach(m => { if(m.per !== f.per || m.pk !== TODOS || !MFU_MEDIOS.includes(m.medio) || (f.sede && m.sede !== f.sede)) return;
    MF[m.medio] = MF[m.medio] || {}; MF[m.medio][m.sede] = (MF[m.medio][m.sede] || 0) + m.lm });
  let h = '<div class="tb-bars">' + row('Inversión (pauta)', T.inv, T.ppto, false, fCOP) + row('Leads CRM de pauta', T.lcP, T.lm) + row('Matrículas (todas las fuentes)', T.mat, T.mm);
  if(!f.prog) MFU_MEDIOS.forEach(k => { if(!MF[k] || (f.fu && f.fu !== k)) return; const m = Object.values(MF[k]).reduce((a, b) => a + b, 0); h += row('Leads ' + k, (G[k] || Z()).lc, m, k !== 'Pauta') });
  document.getElementById('metas-bars').innerHTML = h + '</div>';
  const sedes = [...new Set(Object.values(MF).flatMap(o => Object.keys(o)))].sort(), Gs = agg({...f, fu:''}, w, r => r.fu + '|' + r.sede);
  const card = document.getElementById('mfu-head').closest('.card'); card.classList.toggle('hidden', !sedes.length || !!f.prog);
  document.getElementById('mfu-head').innerHTML = '<tr><th>Fuente / sede</th><th class="r">Meta leads</th><th class="r">Leads CRM</th><th class="r">Cumplimiento</th></tr>';
  document.getElementById('mfu-body').innerHTML = MFU_MEDIOS.filter(k => MF[k]).map(k => {
    const mt = Object.values(MF[k]).reduce((a, b) => a + b, 0), lc = (G[k] || Z()).lc;
    return `<tr class="lv1"><td>${k}</td><td class="r">${fN(mt)}</td><td class="r">${fN(lc)}</td><td class="r ${clsR(div(lc, mt), corr)}">${fP(div(lc, mt))}</td></tr>` +
      sedes.filter(s => MF[k][s]).map(s => { const v = (Gs[k + '|' + s] || Z()).lc; return `<tr class="lv3"><td>${esc(s)}</td><td class="r">${fN(MF[k][s])}</td><td class="r">${fN(v)}</td><td class="r ${clsR(div(v, MF[k][s]), corr)}">${fP(div(v, MF[k][s]))}</td></tr>` }).join('') }).join('') }

// Semana de campaña: semana 1 empieza el primer día del CRM del periodo
const semDe = (d, per) => Math.floor((Date.parse(d) - Date.parse(PER[per].crm)) / (7 * 864e5)) + 1;
const wsLbl = (s, per) => 'S' + s + ' · ' + fDate(addDays(PER[per].crm, (s - 1) * 7));
const ETAPAS_S = [['lc','Leads'],['perf','Perfilados'],['liq','Liquidaciones'],['mat','Matrículas'],['inv','Inversión']];
let SWE = 'lc', SWF = [];
function setSV(k){ SV = k; renderSemana(F()) }
function setSWE(k){ SWE = k; renderSemana(F()) }
function togSWF(k){ const all = SWF.length ? SWF : FUENTES.slice(); SWF = all.includes(k) ? all.filter(x => x !== k) : all.concat(k); if(!SWF.length || SWF.length === FUENTES.length) SWF = []; renderSemana(F()) }
// Meta total de la etapa para las fuentes elegidas
function metaEtapa(f, per, k, fus, Gc){
  const T = total({ ...f, fu:'' }, per), todas = fus.length === FUENTES.length;
  const mfu = {}; MET.forEach(m => { if(m.per === per && m.pk === TODOS && MFU_MEDIOS.includes(m.medio) && (!f.sede || m.sede === f.sede)) mfu[m.medio] = (mfu[m.medio] || 0) + m.lm });
  const part = key => { if(todas || !Gc) return 1; const t = FUENTES.reduce((a, x) => a + (Gc[x] ? Gc[x][key] : 0), 0); return t ? fus.reduce((a, x) => a + (Gc[x] ? Gc[x][key] : 0), 0) / t : null };
  if(k === 'inv') return fus.includes('Pauta') ? T.ppto : 0;
  if(k === 'lc') return Object.keys(mfu).length && !f.prog ? fus.reduce((a, x) => a + (mfu[x] || 0), 0) : fus.includes('Pauta') ? T.lm : 0;
  const mm = T.mm ? T.mm * (part('mat') ?? 0) : 0;
  if(k === 'mat') return mm;
  if(!Gc) return 0;
  const s = key => fus.reduce((a, x) => a + (Gc[x] ? Gc[x][key] : 0), 0), cm = s('mat');
  return cm ? mm * s(k) / cm : 0 }
function renderSemana(f){
  const fus = f.fu ? [f.fu] : (SWF.length ? SWF : FUENTES.slice()), P = PER[f.per];
  const n = Math.max(1, semDe(P.fin, f.per)), nHoy = Math.min(n, Math.max(1, semDe(f.hasta, f.per))), S = [...Array(n).keys()].map(i => i + 1);
  const key = (r, tp) => (tp === 'p' ? 'Pauta' : r.fu) + '|' + semDe(r.d, f.per);
  const G = agg({ ...f, fu:'' }, ventana(f, f.per), key), get = (o, k, s) => o[k + '|' + s] || Z();
  const cw = f.cmp ? { per: f.cmp, hc:'9999-12-31', dc:'', dp: PER[f.cmp].ini, hp: PER[f.cmp].fin } : null;
  const Gcw = f.cmp ? agg({ ...f, fu:'' }, cw, (r, tp) => (tp === 'p' ? 'Pauta' : r.fu) + '|' + semDe(r.d, f.cmp)) : {};
  const Gcf = f.cmp ? agg({ ...f, fu:'' }, cw, r => r.fu) : null;
  const val = (o, s, k) => fus.reduce((a, x) => a + get(o, x, s)[k], 0);
  const acu = arr => { let a = 0; return arr.map(v => v === null ? null : a += v) };
  const vis = arr => SV === 'acu' ? acu(arr) : arr;
  const lbl = S.map(s => wsLbl(s, f.per)), C = FU_COLOR(), et = ETAPAS_S.find(e => e[0] === SWE)[1], money = SWE === 'inv';
  // botones
  const btn = (on, js, l) => `<button class="qbtn${on ? ' on' : ''}" onclick="${js}">${l}</button>`;
  const tools = ETAPAS_S.map(([k, l]) => btn(k === SWE, `setSWE('${k}')`, l)).join('') + '<span class="f-sep"></span>' + btn(SV === 'sem', "setSV('sem')", 'Semanal') + btn(SV === 'acu', "setSV('acu')", 'Acumulado') +
    (f.fu ? '' : '<span class="f-sep"></span>' + FUENTES.map(k => btn(fus.includes(k), `togSWF('${k}')`, k)).join(''));
  document.querySelectorAll('.sw-tools').forEach(el => el.innerHTML = tools);
  document.querySelectorAll('.sw-tools2').forEach(el => el.innerHTML = btn(SV === 'sem', "setSV('sem')", 'Semanal') + btn(SV === 'acu', "setSV('acu')", 'Acumulado'));
  // meta repartida por semana con la curva del comparado (o pareja si no hay comparado)
  const metaT = metaEtapa(f, f.per, SWE, fus, Gcf);
  const curva = S.map(s => f.cmp ? val(Gcw, s, SWE) : 0), tc = curva.reduce((a, b) => a + b, 0);
  const metaS = S.map((s, i) => metaT ? metaT * (tc ? curva[i] / tc : 1 / n) : null);
  const real = S.map(s => s <= nHoy ? val(G, s, SWE) : null);
  const fusV = money ? ['Pauta'] : fus;
  const ds = fusV.filter(k => S.some(s => get(G, k, s)[SWE])).map(k => ({ type:'bar', label:k + ' ' + f.per, data: vis(S.map(s => s <= nHoy ? get(G, k, s)[SWE] : null)), backgroundColor: C[k], stack:'r', maxBarThickness:22, yAxisID:'y' }));
  if(metaT) ds.push({ type:'bar', label:'Meta', data: vis(metaS), backgroundColor: ADC.alpha(ADC.c.sumi, .12), borderColor: ADC.c.borde, borderWidth:1, stack:'m', maxBarThickness:22, yAxisID:'y' });
  const ra = SV === 'acu' ? acu(real) : real, ma = SV === 'acu' ? acu(metaS) : metaS;
  if(metaT) ds.unshift({ type:'line', label:'Cumplimiento', data: S.map((s, i) => s <= nHoy && ma[i] ? Math.round(ra[i] / ma[i] * 1000) / 10 : null), borderColor: ADC.c.google, yAxisID:'y1', tension:.25, pointRadius:3, _pct:true });
  const fmt = v => money ? fCOP(v) : fN(v);
  const base = (extra) => ({ ...anim(), responsive:true, maintainAspectRatio:false, interaction:{mode:'index', intersect:false},
    plugins:{ legend:{position:'bottom'}, tooltip:{ callbacks:{ label: c => c.dataset.yAxisID === 'y1' ? c.dataset.label + ': ' + (c.raw ?? '—') + '%' : c.dataset.label + ': ' + fmt(c.raw) } } },
    scales:{ x:{ stacked:true, grid:{display:false}, ticks:{ autoSkip:true, maxRotation:60, font:{size:10} } }, y:{ ...(money ? yCOP : yN), stacked:true },
      y1:{ position:'right', beginAtZero:true, grid:{display:false}, border:{display:false}, ticks:{ maxTicksLimit:5, callback: v => v + '%' } }, ...(extra || {}) } });
  document.getElementById('sw1-tit').textContent = `Ejecución de metas ${f.per} · ${et}`;
  chart('ch-sw1', { data:{ labels:lbl, datasets:ds }, plugins:[PCT], options: { ...base(), layout:{ padding:{ top:18 } } } });
  document.getElementById('sw1-note').textContent = metaT ? `Meta de ${et.toLowerCase()} de las fuentes elegidas: ${fmt(metaT)}, repartida por semana con la curva ${f.cmp ? 'del ' + f.cmp : 'pareja'}.` +
    (SWE === 'perf' || SWE === 'liq' ? ` Sin meta propia: sale de la meta de matrículas con la conversión del ${f.cmp}.` : '') : `Sin meta de ${et.toLowerCase()} para estas fuentes.`;
  // gráfica 2: el periodo por semana; con su botón, contra el mismo periodo del año anterior
  const fc = conF(f, 'sw2'), ds2 = [];
  if(fc.cmp){ const cmpV = S.map(s => val(Gcw, s, SWE)), cA = acu(cmpV), rA = acu(real);
    ds2.push({ type:'line', label:'Variación acumulada', data: S.map((s, i) => s <= nHoy && cA[i] ? Math.round((rA[i] / cA[i] - 1) * 1000) / 10 : null), borderColor: ADC.c.google, yAxisID:'y1', tension:.25, pointRadius:3, _pct:'var' });
    ds2.push({ type:'bar', label: f.cmp, data: vis(cmpV), backgroundColor: ADC.c.piedra, maxBarThickness:18, yAxisID:'y' }) }
  ds2.push({ type:'bar', label: f.per, data: vis(real), backgroundColor: ADC.c.sumi, maxBarThickness:18, yAxisID:'y' });
  document.getElementById('sw2-tit').textContent = fc.cmp ? `Comparación ${fc.cmp} vs ${f.per} · ${et}` : `${et} ${f.per} por semana`;
  document.getElementById('sw2-cap').textContent = fc.cmp ? 'barras: cada periodo · línea: variación acumulada' : 'barras: el periodo';
  const o2 = base(); o2.scales.x.stacked = false; o2.scales.y.stacked = false; o2.scales.y1.beginAtZero = false;
  o2.layout = { padding:{ top:18 } };
  chart('ch-sw2', { data:{ labels:lbl, datasets:ds2 }, plugins:[PCT], options: o2 });
  // etapas y pauta (como antes, con la semana en el eje)
  const tot = k => S.slice(0, nHoy).map(s => FUENTES.concat('Sin cruce').reduce((a, x) => a + get(G, x, s)[k], 0));
  const L2 = lbl.slice(0, nHoy), opt = ycfg => ({ ...anim(), responsive:true, maintainAspectRatio:false, interaction:{mode:'index', intersect:false}, plugins:{ legend:{position:'bottom'} },
    scales:{ x:{grid:{display:false}, ticks:{ autoSkip:true, maxRotation:60, font:{size:10} }}, y:ycfg } });
  const v2 = arr => SV === 'acu' ? acu(arr) : arr;
  // se quitan las semanas del inicio sin inversión (la pauta arranca después que el CRM)
  const inv0 = S.slice(0, nHoy).map(s => get(G, 'Pauta', s).inv), ini = Math.max(0, inv0.findIndex(v => v > 0));
  const inv = v2(inv0).slice(ini), lcP = v2(S.slice(0, nHoy).map(s => get(G, 'Pauta', s).lc)).slice(ini), L3 = L2.slice(ini);
  const mM = v => '$' + (v / 1e6).toLocaleString('es-CO', { maximumFractionDigits:1 }) + 'M';
  const op = opt(yCOP); op.scales.y1 = { position:'right', beginAtZero:true, grid:{display:false}, border:{display:false}, ticks:{maxTicksLimit:5} }; op.scales.y2 = { display:false, beginAtZero:true };
  op.plugins.tooltip = { callbacks:{ label: c => c.dataset.label + ': ' + (c.dataset.yAxisID === 'y1' ? fN(c.raw) : fCOP(c.raw)) } };
  op.layout = { padding:{ top:22 } }; op.scales.x.ticks.padding = 20; op.scales.y.grace = '15%'; op.scales.y1.grace = '15%'; op.scales.y2.grace = '25%';
  chart('ch-sp', { data:{ labels:L3, datasets:[
    { type:'bar', label:'Inversión', data: inv, backgroundColor:ADC.c.borde, yAxisID:'y', maxBarThickness:34, _lab: mM, _col:'#6b6b66', _pos:'sub' },
    { type:'line', label:'Leads CRM de pauta', data: lcP, borderColor:ADC.c.sumi, yAxisID:'y1', tension:.25, _lab: nF, _col: ADC.c.sumi, _pos:'up' },
    { type:'line', label:'CPL CRM', data: inv.map((a, i) => a && lcP[i] ? Math.round(a / lcP[i]) : null), borderColor:ADC.c.google, borderDash:[4,3], yAxisID:'y2', tension:.25, _lab: fCOP, _col:'#a86b00', _pos:'up' } ] }, plugins:[LABS], options: op });
  document.getElementById('semana-note').textContent = `Semana 1 = desde el ${fDateY(P.crm)} (inicio del CRM del ${f.per}); el eje muestra el lunes de inicio de cada semana. Pauta por fecha; CRM y matrículas del periodo.` + (f.cmp ? ` El ${f.cmp} se alinea por semana de campaña.` : '');
  const cols = [['lc','Leads','n'],['lcP','Leads pauta','n'],['perf','Perfilados','n'],['liq','Liquidaciones','n'],['mat','Matrículas','n'],['inv','Inversión','c'],['cplC','CPL CRM','c']];
  document.getElementById('sem-head').innerHTML = thead('Semana', cols);
  document.getElementById('sem-body').innerHTML = S.slice(0, nHoy).reverse().map(s => { const e = Z(); FUENTES.concat('Sin cruce').forEach(k => add(e, get(G, k, s)));
    return fila(wsLbl(s, f.per), X(e), cols) }).join('') }

// Programas: una gráfica con selector (leads de pauta, matrículas o conversión entre etapas) y la tabla plegada
let PGV = 'lm', PGC = 'cLead', PGS = 'meta', PGALL = false;
const PG_V = [['lm','Leads de pauta'],['mm','Matrículas'],['conv','Conversiones']];
function setPG(k, v){ if(k === 'v') PGV = v; else if(k === 'c') PGC = v; else if(k === 's') PGS = v; else PGALL = !PGALL; renderProg() }
function sortBy(k){ SORT = { col:k, dir: SORT.col === k ? -SORT.dir : -1 }; renderProg() }
function renderProg(){
  const F0 = F(), f = conF(F0, 'prog'), G = agg(f, ventana(f, f.per), r => r.pk || 'Sin programa'), M = metas(f, f.per, m => m.pk);
  Object.keys(M).forEach(k => { G[k] = G[k] || Z(); ['ppto','pe','lm','mm'].forEach(x => G[k][x] = M[k][x]) });
  const Gc = f.cmp ? agg(f, ventana(f, f.cmp), r => r.pk || 'Sin programa') : {};
  const P = PER[f.per], corr = f.hasta >= P.fin ? 1 : f.hasta < P.ini ? 0 : days(P.ini, f.hasta) / days(P.ini, P.fin);
  const btn = (on, js, l) => `<button class="qbtn${on ? ' on' : ''}" onclick="${js}">${l}</button>`;
  document.getElementById('pg-tools').innerHTML = PG_V.map(([k, l]) => btn(k === PGV, `setPG('v','${k}')`, l)).join('') +
    (PGV === 'conv' ? '<span class="f-sep"></span>' + CONV.map(([k, l]) => btn(k === PGC, `setPG('c','${k}')`, l)).join('') + (F0.cmp ? '<span class="f-sep"></span>' + cmpBtn('prog', F0) : '') : '');
  const sorts = PGV === 'conv' ? [['ejec','Mayor conversión'],['vol','Más leads']] : [['meta','Mayor meta'],['atraso','Más atrasados'],['ejec','Mayor ejecución']];
  if(!sorts.some(s => s[0] === PGS)) PGS = sorts[0][0];
  document.getElementById('pg-sort').innerHTML = sorts.map(([k, l]) => btn(k === PGS, `setPG('s','${k}')`, l)).join('');
  let rows, h = '';
  if(PGV !== 'conv'){
    const ek = PGV === 'lm' ? 'lcP' : 'mat';
    rows = Object.keys(G).filter(k => !NOPROG(k)).map(k => ({ k, m: G[k][PGV], e: G[k][ek] })).filter(r => r.m || r.e);
    rows.forEach(r => r.p = div(r.e, r.m));
    rows.sort(PGS === 'meta' ? (a, b) => b.m - a.m : PGS === 'ejec' ? (a, b) => b.e - a.e : (a, b) => ((a.p ?? 9) - (b.p ?? 9)));
    const mx = Math.max(1, ...rows.map(r => Math.max(r.m, r.e)));
    h = rows.slice(0, PGALL ? 999 : 20).map(r => `<div class="pg-row"><span>${esc(r.k)}</span><div class="pg-trk"><div class="m" style="width:${r.m / mx * 100}%"></div><div class="e" style="width:${r.e / mx * 100}%"></div></div>
      <span class="val">${fN(r.e)} / ${r.m ? fN(r.m) : 'sin meta'}<i class="${clsR(r.p, corr)}">${r.m ? fP(r.p) : ''}</i></span></div>`).join('');
    document.getElementById('prog-note').textContent = `${PGV === 'lm' ? 'Leads CRM de pauta' : 'Matrículas (todas las fuentes)'} de cada programa contra su meta del periodo (barra clara = meta, oscura = ejecución). El % se colorea contra el ritmo esperado (${fP(corr)}).`;
  } else {
    const num = { cLP:['perf','lc'], cPL:['liq','perf'], cLM:['mat','liq'], cLead:['mat','lc'] }[PGC];
    rows = Object.keys(G).map(k => ({ k, b: G[k][num[1]], p: div(G[k][num[0]], G[k][num[1]]), c: Gc[k] ? div(Gc[k][num[0]], Gc[k][num[1]]) : null })).filter(r => r.b >= 10 && r.p !== null);
    rows.sort(PGS === 'vol' ? (a, b) => b.b - a.b : (a, b) => b.p - a.p);
    const mx = Math.max(.0001, ...rows.map(r => Math.max(r.p, r.c || 0)));
    h = rows.slice(0, PGALL ? 999 : 20).map(r => `<div class="pg-row"><span>${esc(r.k)}</span><div class="pg-trk">${r.c !== null ? `<div class="m" style="width:${r.c / mx * 100}%"></div>` : ''}<div class="e" style="width:${r.p / mx * 100}%"></div></div>
      <span class="val">${fP(r.p)}<i>${f.cmp ? varPP(r.p, r.c) : ''}</i></span></div>`).join('');
    document.getElementById('prog-note').textContent = `Conversión ${CONV.find(c => c[0] === PGC)[1]} por programa (oscura = ${f.per}${f.cmp ? ', clara = ' + f.cmp + ' al mismo corte' : ''}). Solo programas con 10 o más en la etapa de partida.`;
  }
  document.getElementById('prog-bars').innerHTML = (h || '<p class="sec-note">Sin datos con estos filtros.</p>') + (rows.length > 20 ? `<div style="padding-top:8px">${btn(false, "setPG('all')", PGALL ? 'Ver solo los primeros 20' : `Ver los ${rows.length} programas`)}</div>` : '');
  // tabla
  const q = norm(document.getElementById('q').value), cols = [['lc','Leads','n'],['lcP','Leads pauta','n'],['lm','Meta leads pauta','n'],['cumL','Cumpl. leads','p'],
    ['perf','Perfilados','n'],['liq','Liquidaciones','n'],['mat','Matrículas','n'],['mm','Meta mat.','n'],['cumM','Cumpl. mat.','p'],['cLead','Lead → mat.','p'],['inv','Inversión','c']];
  const tr = Object.keys(G).filter(k => !q || norm(k).includes(q)).map(k => ({ k, e: X(G[k]) })).sort((a, b) => ((a.e[SORT.col] ?? -1) - (b.e[SORT.col] ?? -1)) * SORT.dir);
  document.getElementById('prog-head').innerHTML = '<tr><th>Programa</th>' + cols.map(c => `<th class="r sortable${SORT.col === c[0] ? ' sort-act' : ''}" onclick="sortBy('${c[0]}')">${c[1]}${SORT.col === c[0] ? (SORT.dir > 0 ? ' ↑' : ' ↓') : ''}</th>`).join('') + '</tr>';
  document.getElementById('prog-body').innerHTML = tr.map(({k, e}) => '<tr><td>' + esc(k) + '</td>' + cols.map(c => c[0].startsWith('cum') ? `<td class="r ${clsR(e[c[0]], corr)}">${fP(e[c[0]])}</td>` : celda(e[c[0]], c[2])).join('') + '</tr>').join('') +
    fila('Total', X(tr.reduce((a, r) => add(a, G[r.k]), Z())), cols, 'tr-total') }

// Estados y fases: barras por estado/fase y tabla con su detalle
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
function renderEstados(f){ const rows = EST.filter(r => r.per === f.per && dim(r, f)); barras('est-bars', detalle('est-head', 'est-body', rows, 'Estado')) }
function renderFases(f){ const rows = FAS.filter(r => r.per === f.per && dim(r, f)); barras('fase-bars', detalle('fase-head', 'fase-body', rows, 'Fase')) }

function renderTiempos(F0){
  const f = conF(F0, 'ti'), B = [['Mismo día', 0, 0], ['1 a 7 días', 1, 7], ['8 a 15 días', 8, 15], ['16 a 30 días', 16, 30], ['31 a 60 días', 31, 60], ['Más de 60', 61, 1e9]];
  const cuenta = per => { const w = ventana(f, per), v = B.map(() => 0); MA.forEach(r => { if(r.dias === null || !enC(r, w) || !dim(r, f)) return; const i = B.findIndex(b => r.dias >= b[1] && r.dias <= b[2]); if(i >= 0) v[i] += r.liq }); return v };
  // encima: % del total de liquidaciones; debajo de la línea del cero: cantidad; con comparación, la diferencia en puntos centrada sobre el par
  const a = cuenta(f.per), tot = a.reduce((x, y) => x + y, 0), pa = a.map(v => (div(v, tot) || 0) * 100);
  const ds = [{ label: f.per, data: pa, backgroundColor: ADC.c.sumi, maxBarThickness:42, categoryPercentage:.96, _fmt:pF, _sub: a.map(nF) }];
  if(f.cmp){ const c = cuenta(f.cmp), tc = c.reduce((x, y) => x + y, 0), pc = c.map(v => (div(v, tc) || 0) * 100);
    ds[0]._lbl = pa.map((v, i) => varPP(v / 100, pc[i] / 100));
    ds.unshift({ label: f.cmp, data: pc, backgroundColor: ADC.c.piedra, maxBarThickness:42, categoryPercentage:.96, _fmt:pF, _sub: c.map(nF) }) }
  chart('ch-ti', { type:'bar', data:{ labels: B.map(b => b[0]), datasets: ds }, plugins:[GRP], options:{ ...anim(), responsive:true, maintainAspectRatio:false, layout:{ padding:{ top: f.cmp ? 34 : 16 } },
    plugins:{ legend:{position:'bottom'}, tooltip:{ callbacks:{ label: c => c.dataset.label + ': ' + c.raw.toLocaleString('es-CO',{maximumFractionDigits:1}) + '% de las liquidaciones' } } },
    scales:{ x:{grid:{display:false}, ticks:{ padding:20 }}, y:{ ...yN, grace:'12%', ticks:{ maxTicksLimit:5, callback: v => v + '%' } } } } });
  const G = agg({...f, fu:''}, ventana(f, f.per), r => r.fu), Gc = f.cmp ? agg({...f, fu:''}, ventana(f, f.cmp), r => r.fu) : {};
  // % = parte de las liquidaciones del periodo; días promedio solo donde hay liquidaciones con fecha de lead
  const TT = Object.values(G).reduce(add, Z()), TC = Object.values(Gc).reduce(add, Z());
  document.getElementById('ti-head').innerHTML = `<tr><th>Fuente</th><th class="r">Liquidaciones ${f.per}</th><th class="r">%</th><th class="r">Días promedio ${f.per}</th>` +
    (f.cmp ? `<th class="r">Liquidaciones ${f.cmp}</th><th class="r">%</th><th class="r">Días promedio ${f.cmp}</th>` : '') + '</tr>';
  const dias = e => e.ld ? fD(div(e.dl, e.ld)) : '—';
  const ln = (k, e, c) => `<tr${k === 'Total' ? ' class="tr-total"' : ''}><td>${esc(k)}</td><td class="r">${fN(e.liq)}</td><td class="r">${fP(div(e.liq, TT.liq))}</td><td class="r">${dias(e)}</td>` +
    (f.cmp ? `<td class="r">${fN(c.liq)}</td><td class="r">${fP(div(c.liq, TC.liq))}</td><td class="r">${dias(c)}</td>` : '') + '</tr>';
  document.getElementById('ti-body').innerHTML = FUENTES.filter(k => (G[k] && G[k].liq) || (f.cmp && Gc[k] && Gc[k].liq)).map(k => ln(k, G[k] || Z(), Gc[k] || Z())).join('') + ln('Total', TT, TC) }

// Comparativo: el periodo elegido contra el mismo periodo del año anterior (2027-1 vs 2026-1, 2027-2 vs 2026-2…)
const COMP_K = [['lc','Leads'],['perf','Perfilados'],['liq','Liquidaciones'],['mat','Matrículas']];
const antDe = p => String(+p.slice(0,4) - 1) + p.slice(4);
function setCompV(k){ COMPV = k; renderComp(F()) }
function renderComp(f){
  const ant = PER[antDe(f.per)] ? antDe(f.per) : null, LST = ant ? [ant, f.per] : [f.per];
  document.getElementById('comp-tools').innerHTML = COMP_K.map(([k, l]) => `<button class="qbtn${k === COMPV ? ' on' : ''}" onclick="setCompV('${k}')">${l}</button>`).join('');
  document.getElementById('comp-h').textContent = ant ? `${f.per} contra ${ant}, el mismo periodo del año anterior.` : `${f.per}: no hay datos del mismo periodo del año anterior.`;
  document.getElementById('comp-tit').textContent = COMP_K.find(c => c[0] === COMPV)[1] + ' acumulados por semana de campaña';
  const hoy = todayISO(), corte = semDe(f.hasta, f.per);
  const finCRM = p => { const i = PERS.indexOf(p); return i < PERS.length - 1 ? addDays(PER[PERS[i + 1]].crm, -1) : hoy };
  const serie = p => { const w = { per:p, hc:'9999-12-31', dc:'', dp: PER[p].ini, hp: PER[p].fin }, G = agg(f, w, r => String(semDe(r.d, p)));
    const n = Math.max(semDe(finCRM(p), p), semDe(PER[p].fin, p)), out = []; let a = 0;
    for(let s = 1; s <= n; s++){ a += (G[s] || Z())[COMPV]; out.push(p === f.per && s > corte ? null : a) } return out };
  const SS = LST.map(serie), n = Math.max(...SS.map(s => s.length)), C = [ADC.c.borde, ADC.c.sumi];
  chart('ch-cmp', { type:'line', data:{ labels: [...Array(n).keys()].map(i => wsLbl(i + 1, f.per)), datasets: LST.map((p, i) => ({ label:p, data: SS[i], borderColor: C[LST.length === 1 ? 1 : i], borderWidth: p === f.per ? 3 : 2, tension:.25 })) },
    options:{ ...anim(), responsive:true, maintainAspectRatio:false, interaction:{mode:'index', intersect:false}, plugins:{ legend:{position:'bottom'} }, scales:{ x:{grid:{display:false}, ticks:{ autoSkip:true, maxRotation:60, font:{size:10} }}, y:yN } } });
  const cols = [['lc','Leads','n'],['perf','Perfilados','n'],['liq','Liquidaciones','n'],['mat','Matrículas','n'],['cLP','Lead → perf.','p'],['cPL','Perf. → liq.','p'],['cLM','Liq. → mat.','p'],['cLead','Lead → mat.','p'],['inv','Inversión','c'],['cplC','CPL CRM','c']];
  const alCorte = p => total(f, p), alCierre = p => X(agg(f, { per:p, hc:'9999-12-31', dc:'', dp: PER[p].ini, hp: PER[p].fin }).T || Z());
  const vr = (a, b) => { const e = X(Z()); cols.forEach(([k, , tp]) => e[k] = tp === 'p' ? (a[k] === null || b[k] === null ? null : a[k] - b[k]) : dlt(a[k], b[k])); return e };
  const filaV = (lab, e) => `<tr class="lv3"><td>${lab}</td>` + cols.map(([k, , tp]) => `<td class="r" style="font-weight:600;color:${e[k] === null ? 'var(--ink-3,#999)' : (k === 'cplC' ? e[k] <= 0 : e[k] >= 0) ? 'var(--est-ok)' : 'var(--est-mal)'}">${e[k] === null ? '—' : (e[k] >= 0 ? '▲ ' : '▼ ') + ''}${e[k] === null ? '' : tp === 'p' ? (e[k] >= 0 ? '+' : '') + (e[k] * 100).toLocaleString('es-CO',{maximumFractionDigits:1}) + ' pp' : (e[k] >= 0 ? '+' : '') + fP(e[k])}</td>`).join('') + '</tr>';
  document.getElementById('cmp-head').innerHTML = thead('Periodo', cols);
  let h = `<tr class="lv1"><td colspan="${cols.length + 1}">Al mismo día de campaña (semana ${corte}, ${fDate(f.hasta)} del ${f.per})</td></tr>` + LST.map(p => fila(p, alCorte(p), cols, 'lv3')).join('');
  if(ant) h += filaV('Variación', vr(alCorte(f.per), alCorte(ant)));
  h += `<tr class="lv1"><td colspan="${cols.length + 1}">Periodo completo${f.per === ACTUAL ? ` (el ${ACTUAL} va en curso)` : ''}</td></tr>` + LST.map(p => fila(p, alCierre(p), cols, 'lv3')).join('');
  document.getElementById('cmp-body').innerHTML = h;
  document.getElementById('comp-note').textContent = 'Siempre contra el mismo periodo del año anterior (cuando exista 2027-2 se comparará con 2026-2). Cada periodo con su CRM (columna Periodo) y su pauta. Aplican sede, programa y fuente; las fechas solo fijan el corte.' }

function renderNotas(f){
  document.getElementById('notas').innerHTML = [
    'Fuente: hoja «[CESDE] Fuente de datos v2» (PAUTA_DIARIA, CRM_LEADS, CRM_DEALS, MATRICULAS y PRESUPUESTO_Y_METAS), solo formación Técnicos.',
    'Leads: CRM_LEADS del periodo (columna Periodo). Perfilados: fases de CRM_DEALS (todo lo que llega a admisiones). Liquidaciones: todas las filas del informe de matrículas, por fecha de liquidación. Matrículas: las marcadas como matrícula.',
    'Pauta: inversión cliente de PAUTA_DIARIA, sin UGC/EGC ni branding, igual que el tablero de pauta. CPL CRM = inversión ÷ leads CRM de pauta. Costo por matrícula = inversión ÷ matrículas de pauta.',
    'Metas: presupuesto y meta de leads son de pauta (suma de programas y medios del plan); la meta de matrículas es de todas las fuentes. Las metas de leads por fuente salen de las filas «Todos los programas».',
    `Comparado: el mismo día de campaña contado desde el inicio del CRM de cada periodo (${PERS.map(p => p + ' desde ' + fDateY(PER[p].crm)).join(' · ')}).`,
  ].map(s => `<p>${s}</p>`).join('') }

load();

// Alto de la barra de filtros fija: los saltos del menú caen debajo de ella
(() => { const tb = document.querySelector('.topbar'); if(!tb || !window.ResizeObserver) return;
  new ResizeObserver(() => document.documentElement.style.setProperty('--tb-h', tb.offsetHeight + 'px')).observe(tb) })();
