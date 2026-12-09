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
const FUENTES = ['Pauta', 'Orgánico', 'Comfama', 'Eventos', 'Otras fuentes'];
const MFU_MEDIOS = ['Pauta', 'Orgánico', 'Comfama', 'Eventos'];
const SRC = {
  pauta: { sheet: 'PAUTA_DIARIA', tq: `select A,F,G,H,sum(J),sum(K) where A >= date '${DESDE}' and E = '${FORM}' group by A,F,G,H` },
  metas: { sheet: 'PRESUPUESTO_Y_METAS', tq: `select B,C,D,E,G,H,I,J,L where A = '${FORM}'` },
  leads: { sheet: 'CRM_LEADS', tq: `select A,C,E,F,H,sum(M) where D = '${FORM}' and A >= '${DESDE}' group by A,C,E,F,H` },
  est:   { sheet: 'CRM_LEADS', tq: `select C,E,F,H,I,J,sum(M) where D = '${FORM}' and A >= '${DESDE}' group by C,E,F,H,I,J` },
  deals: { sheet: 'CRM_DEALS', tq: `select A,C,E,F,H,sum(N) where D = '${FORM}' and A >= '${DESDE}' group by A,C,E,F,H` },
  fases: { sheet: 'CRM_DEALS', tq: `select C,E,F,H,I,J,sum(N) where D = '${FORM}' and A >= '${DESDE}' group by C,E,F,H,I,J` },
  mat:   { sheet: 'MATRICULAS', tq: `select A,D,F,G,K,Q,sum(O),sum(P) where E = '${FORM}' and A >= '${DESDE}' group by A,D,F,G,K,Q` },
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
  // CRM_LEADS / CRM_DEALS: Fecha | Periodo | Sede | Programa | Fuente agrupada | n
  const crm = (rows, out) => rows.forEach(x => { const d = iso(x[0]); if(d) out.push({ d, per:t(x[1]), sede:t(x[2]), pk:t(x[3]), fu:fuG(t(x[4])), n:numA(x[5]) }) });
  LE = []; crm(le, LE); DE = []; crm(de, DE);
  // estados y fases (sin fecha): Periodo | Sede | Programa | Fuente agrupada | Estado/Fase | Detalle | n
  const sinF = (rows, out) => rows.forEach(x => out.push({ per:t(x[0]), sede:t(x[1]), pk:t(x[2]), fu:fuG(t(x[3])), a:t(x[4]) || 'Sin dato', b:t(x[5]) || 'Sin detalle', n:numA(x[6]) }));
  EST = []; sinF(es, EST); FAS = []; sinF(fa, FAS);
  // MATRICULAS: Fecha liquidación | Periodo | Sede | Programa | Fuente agrupada | Días lead a liquidación | Liquidaciones | Matrículas
  MA = []; ma.forEach(x => { const d = iso(x[0]); if(!d) return; const fu = t(x[4]);
    MA.push({ d, per:t(x[1]), sede:t(x[2]), pk:t(x[3]), fu: fu === 'Sin cruce' ? 'Sin cruce' : fuG(fu), dias: t(x[5]) === '' ? null : numA(x[5]), liq:numA(x[6]), mat:numA(x[7]) }) });
  // PRESUPUESTO_Y_METAS: Sede | Programa | Medio | Periodo | Inicio | Fin | Presupuesto | Meta leads | Meta matrículas
  MET = []; me.forEach(x => { const m = { sede:t(x[0]), pk:t(x[1]), medio:t(x[2]), per:t(x[3]), ini:iso(x[4]), fin:iso(x[5]), ppto:numM(x[6]), lm:numM(x[7]), mm:numM(x[8]) };
    if(PER[m.per] && m.medio !== RUTA && !fueraP(m)) MET.push(m) });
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
function pintarCmp(){
  const el = document.getElementById('f-cmp'), prev = el.value, ops = PERS.filter(p => p !== PSEL);
  const ant = String(+PSEL.slice(0,4) - 1) + PSEL.slice(4), i = PERS.indexOf(PSEL);
  const def = ops.includes(ant) ? ant : i > 0 ? PERS[i - 1] : '';
  el.innerHTML = ops.slice().reverse().map(p => `<option value="${p}">${p}</option>`).join('') + '<option value="">Sin comparar</option>';
  el.value = ops.includes(prev) ? prev : def || '' }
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
function resetFilters(){ ['f-sede','f-prog','f-fu'].forEach(id => document.getElementById(id).value = ''); document.getElementById('q').value = ''; pintarCmp(); setQuick('p') }
function F(){ const g = id => document.getElementById(id).value;
  return { per: PSEL, desde: g('f-desde'), hasta: g('f-hasta'), sede: g('f-sede'), prog: g('f-prog'), fu: g('f-fu'), cmp: g('f-cmp') } }
function cascade(){
  const f = F(), en = r => r.per === f.per;
  const sedes = new Set([...LE.filter(en), ...MA.filter(en)].map(r => r.sede).filter(s => s && s !== 'Sin sede'));
  fillSel('f-sede', [...sedes].sort(), f.sede);
  const sede = document.getElementById('f-sede').value;
  const progs = new Set([...LE.filter(en), ...MA.filter(en), ...MET.filter(en)].filter(r => (!sede || r.sede === sede) && r.pk !== TODOS).map(r => r.pk).filter(Boolean));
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
    (Cm ? ` · comparado con ${f.cmp} al mismo día de campaña (${fDateY(wc.hc)})` : '');
  renderKPIs(T, Cm, f); renderFunnel(T, Cm, f); renderFuentes(f); renderSedes(f); renderMetas(f, T); renderSemana(f);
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

function renderFunnel(T, C, f){
  document.getElementById('embudo-note').textContent = 'Leads del CRM → perfilados (llegan a fases de admisiones) → liquidaciones (informe de matrículas) → matrículas. ' +
    'Cada etapa sale de su propia fuente: la tasa compara cifras, no sigue a cada persona.' + (C ? ` Columna gris: ${f.cmp} al mismo día de campaña.` : '');
  const steps = [['Leads CRM', 'lc', null], ['Perfilados', 'perf', 'cLP'], ['Liquidaciones', 'liq', 'cPL'], ['Matrículas', 'mat', 'cLM']];
  const mx = Math.max(...steps.map(s => T[s[1]]), 1), prev = ['', 'de los leads', 'de los perfilados', 'de las liquidaciones'];
  document.getElementById('funnel').innerHTML =
    `<div class="f-row f-head"><div></div><div></div><div class="f-val"><span>${f.per}</span><span>Tasa vs etapa anterior</span></div><div class="f-cost"><span>${C ? f.cmp : ''}</span></div></div>` +
    steps.map(([l, k, r], i) => `<div class="f-row"><div class="f-lbl">${l}</div><div class="f-track"><div class="f-fill${i === steps.length - 1 ? ' dark' : ''}" style="width:${Math.max(T[k]/mx*100, .4)}%"></div></div>
      <div class="f-val"><b>${fN(T[k])}</b><span class="t-mute">${r ? fP(T[r]) + ' ' + prev[i] : ''}</span></div>
      <div class="f-cost">${C ? `<b>${fN(C[k])}</b><span class="t-mute">${r ? fP(C[r]) : ''} ${fDl(dlt(T[k], C[k]))}</span>` : ''}</div></div>`).join('') }

// Tablas de embudo: columnas comunes
const COLS = [['lc','Leads','n'],['perf','Perfilados','n'],['cLP','Lead → perf.','p'],['liq','Liquidaciones','n'],['cPL','Perf. → liq.','p'],['mat','Matrículas','n'],['cLM','Liq. → mat.','p'],['cLead','Lead → mat.','p']];
const celda = (v, tp) => `<td class="r">${tp === 'p' ? fP(v) : tp === 'c' ? fCOP(v) : tp === 'd' ? fD(v) : fN(v)}</td>`;
const thead = (first, cols) => '<tr><th>' + first + '</th>' + cols.map(c => `<th class="r">${c[1]}</th>`).join('') + '</tr>';
const fila = (lab, e, cols, cl) => `<tr${cl ? ` class="${cl}"` : ''}><td>${lab}</td>` + cols.map(c => celda(e[c[0]], c[2])).join('') + '</tr>';

function renderFuentes(f){
  const w = ventana(f, f.per), G = agg({...f, fu:''}, w, r => r.fu), Gc = f.cmp ? agg({...f, fu:''}, ventana(f, f.cmp), r => r.fu) : {};
  const orden = [...FUENTES, 'Sin cruce'].filter(k => G[k] || Gc[k]), C = FU_COLOR();
  const cols = [...COLS, ['inv','Inversión','c'], ['cplC','CPL CRM','c']];
  document.getElementById('fu-head').innerHTML = thead('Fuente', cols);
  document.getElementById('fu-body').innerHTML = orden.map(k => fila(esc(k), X(G[k] || Z()), cols)).join('') + fila('Total', X(Object.values(G).reduce(add, Z())), cols, 'tr-total');
  const ds = [{ label: f.per, data: orden.map(k => (G[k] || Z()).lc), backgroundColor: orden.map(k => C[k]), maxBarThickness:42 }];
  if(f.cmp) ds.unshift({ label: f.cmp, data: orden.map(k => (Gc[k] || Z()).lc), backgroundColor: ADC.c.piedra, maxBarThickness:42 });
  chart('ch-fu', { type:'bar', data:{ labels: orden, datasets: ds }, options:{ ...anim(), responsive:true, maintainAspectRatio:false, plugins:{ legend:{ position:'bottom' } }, scales:{ x:{grid:{display:false}}, y:yN } } });
  const o2 = orden.filter(k => k !== 'Sin cruce');
  const ds2 = [{ label: f.per, data: o2.map(k => (div((G[k]||Z()).mat, (G[k]||Z()).lc) || 0) * 100), backgroundColor: ADC.c.sumi, maxBarThickness:42 }];
  if(f.cmp) ds2.unshift({ label: f.cmp, data: o2.map(k => (div((Gc[k]||Z()).mat, (Gc[k]||Z()).lc) || 0) * 100), backgroundColor: ADC.c.piedra, maxBarThickness:42 });
  chart('ch-fu2', { type:'bar', data:{ labels: o2, datasets: ds2 }, options:{ ...anim(), responsive:true, maintainAspectRatio:false,
    plugins:{ legend:{ position:'bottom' }, tooltip:{ callbacks:{ label: c => c.dataset.label + ': ' + c.raw.toLocaleString('es-CO',{maximumFractionDigits:1}) + '%' } } },
    scales:{ x:{grid:{display:false}}, y:{ ...yN, ticks:{ maxTicksLimit:5, callback: v => v + '%' } } } } }) }

function renderSedes(f){
  const G = agg(f, ventana(f, f.per), r => r.sede || 'Sin sede'), M = metas(f, f.per, m => m.sede);
  Object.keys(M).forEach(k => { G[k] = G[k] || Z(); ['ppto','lm','mm'].forEach(x => G[k][x] = M[k][x]) });
  const cols = [...COLS, ['mm','Meta mat.','n'], ['cumM','Cumpl. mat.','p']];
  const ks = Object.keys(G).sort((a, b) => G[b].lc - G[a].lc);
  document.getElementById('sede-head').innerHTML = thead('Sede', cols);
  document.getElementById('sede-body').innerHTML = ks.map(k => fila(esc(k), X(G[k]), cols)).join('') + fila('Total', X(Object.values(G).reduce(add, Z())), cols, 'tr-total') }

function renderMetas(f, T){
  const P = PER[f.per], corr = f.hasta < P.ini ? 0 : f.hasta >= P.fin ? 1 : days(P.ini, f.hasta) / days(P.ini, P.fin);
  document.getElementById('metas-note').textContent = `Metas completas del periodo ${f.per}. Ritmo esperado a ${fDate(f.hasta)}: ${fP(corr)} del periodo de pauta (${fDate(P.ini)} – ${fDateY(P.fin)}). La raya marca ese ritmo.`;
  const row = (l, v, m, alt) => { const p = div(v, m); return `<div class="tb-bar"><span>${l}</span><div class="trk"><div class="fil${alt ? ' alt' : ''}" style="width:${Math.min((p || 0) * 100, 100)}%"></div><div style="position:absolute;top:-3px;bottom:-3px;left:${corr*100}%;border-left:2px solid var(--sumi)"></div></div><span class="val">${fN(v)} / ${fN(m || null)}<i class="${clsR(p, corr)}">${fP(p)}</i></span></div>` };
  // metas de leads por fuente (filas «Todos los programas»), solo sin filtro de programa
  const w = ventana(f, f.per), G = agg({...f, fu:''}, w, r => r.fu), MF = {};
  MET.forEach(m => { if(m.per !== f.per || m.pk !== TODOS || !MFU_MEDIOS.includes(m.medio) || (f.sede && m.sede !== f.sede)) return;
    MF[m.medio] = MF[m.medio] || {}; MF[m.medio][m.sede] = (MF[m.medio][m.sede] || 0) + m.lm });
  let h = '<div class="tb-bars">' + row('Inversión (pauta)', T.inv, T.ppto) + row('Leads CRM de pauta', T.lcP, T.lm) + row('Matrículas (todas las fuentes)', T.mat, T.mm);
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
function setSV(k){ SV = k; document.querySelectorAll('[data-sv]').forEach(b => b.classList.toggle('on', b.dataset.sv === k)); renderSemana(F()) }
function renderSemana(f){
  const w = ventana(f, f.per), G = agg(f, w, (r, tp) => (tp === 'p' ? 'p' : r.fu) + '|' + semDe(r.d, f.per));
  const Gc = f.cmp ? agg(f, ventana(f, f.cmp), (r, tp) => 'c|' + semDe(r.d, f.cmp)) : {};
  const n = Math.max(1, semDe(f.hasta, f.per)), S = [...Array(n).keys()].map(i => i + 1);
  const lbl = S.map(s => 'S' + s), get = (k, s) => G[k + '|' + s] || Z(), C = FU_COLOR();
  const acum = arr => { if(SV !== 'acu') return arr; let a = 0; return arr.map(v => a += v) };
  const ws = s => addDays(PER[f.per].crm, (s - 1) * 7);
  const fus = FUENTES.filter(k => S.some(s => get(k, s).lc));
  const ds = fus.map(k => ({ type:'bar', label:k, data: acum(S.map(s => get(k, s).lc)), backgroundColor:C[k], stack:'a', maxBarThickness:28 }));
  if(f.cmp) ds.push({ type:'line', label:'Total ' + f.cmp, data: acum(S.map(s => (Gc['c|' + s] || Z()).lc)), borderColor:ADC.c.suave, borderDash:[4,3], pointRadius:0, tension:.25 });
  const opt = (ycfg, extra) => ({ ...anim(), responsive:true, maintainAspectRatio:false, interaction:{mode:'index', intersect:false},
    plugins:{ legend:{position:'bottom'}, tooltip:{ callbacks:{ title: it => it[0].label + ' · desde ' + fDate(ws(it[0].dataIndex + 1)) } } }, scales:{ x:{stacked:true, grid:{display:false}}, y:ycfg, ...(extra || {}) } });
  chart('ch-sl', { data:{ labels:lbl, datasets:ds }, options: opt({ ...yN, stacked:true }) });
  const tot = k => S.map(s => FUENTES.concat('Sin cruce').reduce((a, fu) => a + get(fu, s)[k], 0));
  chart('ch-se', { type:'line', data:{ labels:lbl, datasets:[
    { label:'Perfilados', data: acum(tot('perf')), borderColor:ADC.c.organico, tension:.25 },
    { label:'Liquidaciones', data: acum(tot('liq')), borderColor:ADC.c.meta, tension:.25 },
    { label:'Matrículas', data: acum(tot('mat')), borderColor:ADC.c.sumi, borderWidth:3, tension:.25 } ] }, options: opt(yN) });
  const inv = S.map(s => get('p', s).inv), lcP = S.map(s => get('Pauta', s).lc);
  chart('ch-sp', { data:{ labels:lbl, datasets:[
    { type:'bar', label:'Inversión', data: acum(inv), backgroundColor:ADC.c.borde, yAxisID:'y', maxBarThickness:28 },
    { type:'line', label:'Leads CRM de pauta', data: acum(lcP), borderColor:ADC.c.sumi, yAxisID:'y1', tension:.25 },
    { type:'line', label:'CPL CRM', data: S.map((s, i) => { const a = acum(inv)[i], b = acum(lcP)[i]; return a && b ? Math.round(a / b) : null }), borderColor:ADC.c.google, borderDash:[4,3], yAxisID:'y2', tension:.25 } ] },
    options:{ ...opt(yCOP, { y1:{ position:'right', beginAtZero:true, grid:{display:false}, border:{display:false}, ticks:{maxTicksLimit:5} }, y2:{ display:false, beginAtZero:true } }),
      plugins:{ legend:{position:'bottom'}, tooltip:{ callbacks:{ label: c => c.dataset.label + ': ' + (c.dataset.label === 'Leads CRM de pauta' ? fN(c.raw) : fCOP(c.raw)) } } }, scales:{ x:{grid:{display:false}}, y:yCOP, y1:{ position:'right', beginAtZero:true, grid:{display:false}, border:{display:false}, ticks:{maxTicksLimit:5} }, y2:{ display:false, beginAtZero:true } } } });
  document.getElementById('semana-note').textContent = `Semana 1 = desde el ${fDateY(PER[f.per].crm)} (inicio del CRM del ${f.per}). Pauta por fecha; CRM y matrículas del periodo.`;
  const cols = [['lc','Leads','n'],['lcP','Leads pauta','n'],['perf','Perfilados','n'],['liq','Liquidaciones','n'],['mat','Matrículas','n'],['inv','Inversión','c'],['cplC','CPL CRM','c']];
  document.getElementById('sem-head').innerHTML = thead('Semana', cols) ;
  document.getElementById('sem-body').innerHTML = S.slice().reverse().map(s => { const e = Z(); FUENTES.concat('Sin cruce','p').forEach(k => add(e, get(k, s)));
    return fila(`S${s} · ${fDate(ws(s))}`, X(e), cols) }).join('') }

function sortBy(k){ SORT = { col:k, dir: SORT.col === k ? -SORT.dir : -1 }; renderProg() }
function renderProg(){
  const f = F(), G = agg(f, ventana(f, f.per), r => r.pk || 'Sin programa'), M = metas(f, f.per, m => m.pk);
  Object.keys(M).forEach(k => { G[k] = G[k] || Z(); ['ppto','pe','lm','mm'].forEach(x => G[k][x] = M[k][x]) });
  const q = norm(document.getElementById('q').value), cols = [['lc','Leads','n'],['lcP','Leads pauta','n'],['lm','Meta leads pauta','n'],['cumL','Cumpl. leads','p'],
    ['perf','Perfilados','n'],['liq','Liquidaciones','n'],['mat','Matrículas','n'],['mm','Meta mat.','n'],['cumM','Cumpl. mat.','p'],['cLead','Lead → mat.','p'],['inv','Inversión','c']];
  const rows = Object.keys(G).filter(k => !q || norm(k).includes(q)).map(k => ({ k, e: X(G[k]) })).sort((a, b) => ((a.e[SORT.col] ?? -1) - (b.e[SORT.col] ?? -1)) * SORT.dir);
  document.getElementById('prog-head').innerHTML = '<tr><th>Programa</th>' + cols.map(c => `<th class="r sortable${SORT.col === c[0] ? ' sort-act' : ''}" onclick="sortBy('${c[0]}')">${c[1]}${SORT.col === c[0] ? (SORT.dir > 0 ? ' ↑' : ' ↓') : ''}</th>`).join('') + '</tr>';
  const P = PER[f.per], corr = f.hasta >= P.fin ? 1 : f.hasta < P.ini ? 0 : days(P.ini, f.hasta) / days(P.ini, P.fin);
  document.getElementById('prog-body').innerHTML = rows.map(({k, e}) => '<tr><td>' + esc(k) + '</td>' + cols.map(c => c[0].startsWith('cum') ? `<td class="r ${clsR(e[c[0]], corr)}">${fP(e[c[0]])}</td>` : celda(e[c[0]], c[2])).join('') + '</tr>').join('') +
    fila('Total', X(rows.reduce((a, r) => add(a, G[r.k]), Z())), cols, 'tr-total') }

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

function renderTiempos(f){
  const B = [['Mismo día', 0, 0], ['1 a 7 días', 1, 7], ['8 a 15 días', 8, 15], ['16 a 30 días', 16, 30], ['31 a 60 días', 31, 60], ['Más de 60', 61, 1e9]];
  const cuenta = per => { const w = ventana(f, per), v = B.map(() => 0); MA.forEach(r => { if(r.dias === null || !enC(r, w) || !dim(r, f)) return; const i = B.findIndex(b => r.dias >= b[1] && r.dias <= b[2]); if(i >= 0) v[i] += r.liq }); return v };
  const a = cuenta(f.per), tot = a.reduce((x, y) => x + y, 0), ds = [{ label: f.per, data: a.map(v => (div(v, tot) || 0) * 100), backgroundColor: ADC.c.sumi, maxBarThickness:42 }];
  if(f.cmp){ const c = cuenta(f.cmp), tc = c.reduce((x, y) => x + y, 0); ds.unshift({ label: f.cmp, data: c.map(v => (div(v, tc) || 0) * 100), backgroundColor: ADC.c.piedra, maxBarThickness:42 }) }
  chart('ch-ti', { type:'bar', data:{ labels: B.map(b => b[0]), datasets: ds }, options:{ ...anim(), responsive:true, maintainAspectRatio:false,
    plugins:{ legend:{position:'bottom'}, tooltip:{ callbacks:{ label: c => c.dataset.label + ': ' + c.raw.toLocaleString('es-CO',{maximumFractionDigits:1}) + '% de las liquidaciones' } } },
    scales:{ x:{grid:{display:false}}, y:{ ...yN, ticks:{ maxTicksLimit:5, callback: v => v + '%' } } } } });
  const G = agg({...f, fu:''}, ventana(f, f.per), r => r.fu), Gc = f.cmp ? agg({...f, fu:''}, ventana(f, f.cmp), r => r.fu) : {};
  document.getElementById('ti-head').innerHTML = `<tr><th>Fuente</th><th class="r">Liquidaciones</th><th class="r">Días promedio ${f.per}</th>${f.cmp ? `<th class="r">Días promedio ${f.cmp}</th>` : ''}</tr>`;
  const ln = (k, e, c) => `<tr${k === 'Total' ? ' class="tr-total"' : ''}><td>${esc(k)}</td><td class="r">${fN(e.liq)}</td><td class="r">${fD(div(e.dl, e.ld))}</td>${f.cmp ? `<td class="r">${fD(div(c.dl, c.ld))}</td>` : ''}</tr>`;
  document.getElementById('ti-body').innerHTML = FUENTES.filter(k => G[k] && G[k].ld).map(k => ln(k, G[k], Gc[k] || Z())).join('') + ln('Total', Object.values(G).reduce(add, Z()), Object.values(Gc).reduce(add, Z())) }

// Comparativo de los tres periodos: acumulado por semana de campaña (filtros de sede, programa y fuente; sin fechas)
const COMP_K = [['lc','Leads'],['perf','Perfilados'],['liq','Liquidaciones'],['mat','Matrículas']];
function setCompV(k){ COMPV = k; renderComp(F()) }
function renderComp(f){
  document.getElementById('comp-tools').innerHTML = COMP_K.map(([k, l]) => `<button class="qbtn${k === COMPV ? ' on' : ''}" onclick="setCompV('${k}')">${l}</button>`).join('');
  document.getElementById('comp-tit').textContent = COMP_K.find(c => c[0] === COMPV)[1] + ' acumulados por semana de campaña';
  const hoy = todayISO(), corte = semDe(f.hasta, f.per), finCRM = p => { const i = PERS.indexOf(p); return i < PERS.length - 1 ? addDays(PER[PERS[i + 1]].crm, -1) : hoy };
  const serie = p => { const w = { per:p, hc: finCRM(p), dc:'' }, G = agg(f, { ...w, dp: PER[p].ini, hp: PER[p].fin }, r => String(semDe(r.d, p))); const n = semDe(finCRM(p), p), out = []; let a = 0;
    for(let s = 1; s <= n; s++){ a += (G[s] || Z())[COMPV]; out.push(a) } return out };
  const SS = PERS.map(serie), n = Math.max(...SS.map(s => s.length)), C = PER_COLOR();
  chart('ch-cmp', { type:'line', data:{ labels: [...Array(n).keys()].map(i => 'S' + (i + 1)), datasets: PERS.map((p, i) => ({ label:p, data: SS[i], borderColor: C[i], borderWidth: p === f.per ? 3 : 2, tension:.25 })) },
    options:{ ...anim(), responsive:true, maintainAspectRatio:false, interaction:{mode:'index', intersect:false}, plugins:{ legend:{position:'bottom'} }, scales:{ x:{grid:{display:false}}, y:yN } } });
  // tabla: al corte (mismo día de campaña que la fecha final) y al cierre de cada periodo
  const cols = [['lc','Leads','n'],['perf','Perfilados','n'],['liq','Liquidaciones','n'],['mat','Matrículas','n'],['cLP','Lead → perf.','p'],['cPL','Perf. → liq.','p'],['cLM','Liq. → mat.','p'],['cLead','Lead → mat.','p'],['inv','Inversión','c'],['cplC','CPL CRM','c']];
  const alCorte = p => total({ ...f, cmp:'' , per: f.per }, p), alCierre = p => { const w = { per:p, hc: '9999-12-31', dc:'', dp: PER[p].ini, hp: PER[p].fin }; return X(agg(f, w).T || Z()) };
  document.getElementById('cmp-head').innerHTML = thead('Periodo', cols);
  document.getElementById('cmp-body').innerHTML = `<tr class="lv1"><td colspan="${cols.length + 1}">Al mismo día de campaña (semana ${corte}, ${fDate(f.hasta)} del ${f.per})</td></tr>` +
    PERS.map(p => fila(p, alCorte(p), cols, 'lv3')).join('') +
    `<tr class="lv1"><td colspan="${cols.length + 1}">Periodo completo (al cierre; el ${ACTUAL} va en curso)</td></tr>` + PERS.map(p => fila(p, alCierre(p), cols, 'lv3')).join('');
  document.getElementById('comp-note').textContent = 'Cada periodo con su CRM (columna Periodo) y su pauta. Aplican sede, programa y fuente; las fechas solo fijan el corte.' }

function renderNotas(f){
  document.getElementById('notas').innerHTML = [
    'Fuente: hoja «[CESDE] Fuente de datos v2» (PAUTA_DIARIA, CRM_LEADS, CRM_DEALS, MATRICULAS y PRESUPUESTO_Y_METAS), solo formación Técnicos.',
    'Leads: CRM_LEADS del periodo (columna Periodo). Perfilados: fases de CRM_DEALS (todo lo que llega a admisiones). Liquidaciones: todas las filas del informe de matrículas, por fecha de liquidación. Matrículas: las marcadas como matrícula.',
    'Pauta: inversión cliente de PAUTA_DIARIA, sin UGC/EGC ni branding, igual que el tablero de pauta. CPL CRM = inversión ÷ leads CRM de pauta. Costo por matrícula = inversión ÷ matrículas de pauta.',
    'Metas: presupuesto y meta de leads son de pauta (suma de programas y medios del plan); la meta de matrículas es de todas las fuentes. Las metas de leads por fuente salen de las filas «Todos los programas».',
    `Comparado: el mismo día de campaña contado desde el inicio del CRM de cada periodo (${PERS.map(p => p + ' desde ' + fDateY(PER[p].crm)).join(' · ')}).`,
  ].map(s => `<p>${s}</p>`).join('') }

load();
