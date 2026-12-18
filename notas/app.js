{
/* ---------- utilidades ---------- */
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const hoje = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const addDias = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); const t = new Date(y, m - 1, d + n); return t.getFullYear() + '-' + pad(t.getMonth() + 1) + '-' + pad(t.getDate()); };
const br = iso => iso ? iso.split('-').reverse().join('/') : '';
const diaSem = iso => { const [y, m, d] = iso.split('-').map(Number); return ['dom','seg','ter','qua','qui','sex','sáb'][new Date(y, m - 1, d).getDay()]; };
const BRL = new Intl.NumberFormat('pt-BR', {style: 'currency', currency: 'BRL'});
const reais = c => BRL.format((Number(c) || 0) / 100);
const valorTxt = c => c > 0 ? reais(c) : 'sem valor';
const centavos = s => { s = String(s || '').trim().replace(/[^\d,.-]/g, ''); if (!s) return NaN; if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); else if ((s.match(/\./g) || []).length > 1) s = s.replace(/\./g, ''); const v = Math.round(parseFloat(s) * 100); return isFinite(v) ? v : NaN; };
const fmtCnpj = c => String(c || '').replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
const ehChave = k => /^\d{44}$/.test(k || ''); // notas do histórico importado não têm chave de 44 números
const fmtChave = k => String(k || '').replace(/(\d{4})(?=\d)/g, '$1 ');
const novoId = p => p + hoje().replace(/-/g, '') + '-' + Math.random().toString(36).slice(2, 8);
const notasDe = l => Object.entries((l && l.notas) || {}).filter(([, n]) => n).map(([k, n]) => ({chave: k, ...n})).sort((a, b) => (a.em || 0) - (b.em || 0));
const semValor = l => notasDe(l).filter(n => !(n.valor > 0));
const totalDe = l => notasDe(l).reduce((s, n) => s + (n.valor || 0), 0);
let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 3200); }
function confirmar(texto, okTxt) {
  return new Promise(res => {
    const m = $('#modal');
    m.innerHTML = `<div class="card stackv"><p style="margin:0;font-size:17px">${esc(texto)}</p><div class="row"><button class="btn" data-r="0">Cancelar</button><button class="btn pri" data-r="1">${esc(okTxt || 'Confirmar')}</button></div></div>`;
    m.hidden = false;
    m.onclick = e => { const b = e.target.closest('[data-r]'); if (!b && e.target !== m) return; m.hidden = true; m.innerHTML = ''; res(b ? b.dataset.r === '1' : false); };
  });
}

const VELHA = 10;
const diasEntre = (a, b) => { const p = x => { const [y, m, d] = x.split('-').map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((p(b) - p(a)) / 864e5); };
const idade = (envio, emissao) => envio && emissao ? diasEntre(emissao, envio) : 0;
const textoVelha = (envio, emissao) => { const d = idade(envio, emissao); return d > VELHA ? `Nota velha: emitida ${d} dias antes do envio (${br(emissao)}). Confira se ficou parada.` : ''; };
function abreModal(html, onOk) {
  const m = $('#modal');
  m.innerHTML = `<div class="card stackv">${html}<div class="row"><button class="btn" id="mdNo">Cancelar</button><button class="btn pri" id="mdOk">Salvar</button></div></div>`;
  m.hidden = false; m.onclick = null;
  const fecha = () => { m.hidden = true; m.innerHTML = ''; };
  $('#mdNo').onclick = fecha;
  $('#mdOk').onclick = () => { if (onOk() !== false) fecha(); };
}
function mesDe(info) {
  const ini = `${info.ano}-${pad(info.mes)}-01`, fim = addDias(`${info.mes === 12 ? info.ano + 1 : info.ano}-${pad(info.mes === 12 ? 1 : info.mes + 1)}-01`, -1);
  return {ini, fim, sugestao: hoje() >= ini && hoje() <= fim ? hoje() : ''};
}

/* ---------- estado ---------- */
const S = {db: null, user: null, uid: null, dl: null, motoristas: {}, fornecedores: {}, lotes: {}, lote: null, loteId: null, unLote: null,
  loja: null, logoData: null, cidades: {}, prefs: {}, fech: {}, usuarios: {}, lotesTodos: {}, mes: null, cadTab: 'motoristas', ready: {mot: false, forn: false, lotes: false}, conectando: true, podeEscrever: true, rel: null, nomes: {}};
const desde = addDias(hoje(), -180);

/* ---------- conexão com o banco ---------- */
async function iniciar() {
  const timer = setTimeout(() => { if (!S.db) render(); }, 10000);
  let db = null, user = null;
  try { db = await NotasSB.use('db'); user = await NotasSB.use('user'); S.dl = await NotasSB.use('downloads'); } catch (e) {}
  clearTimeout(timer);
  S.conectando = false;
  S.db = db; S.user = user;
  if (!db) { $('#who').textContent = 'Sem conexão com o banco'; render(); return; }
  if (user) {
    try { S.uid = await user.id(); const me = await user.me(); $('#who').innerHTML = 'Olá, ' + esc((me && me.name) || 'usuário') + ' · <a href="#" id="sairLnk" style="color:#fff">sair</a>'; $('#sairLnk').onclick = e => { e.preventDefault(); NotasSB.sair(); }; } catch (e) { $('#who').textContent = 'Conectado'; }
    try { const c = await user.can('data.write'); if (c === false) S.podeEscrever = false; } catch (e) {}
  } else $('#who').textContent = 'Conectado';
  const erro = e => { console.warn(e); toast('Erro ao ler dados: ' + (e && e.code || 'desconhecido')); };
  if (S.uid) db.doc('data/users/' + S.uid + '/prefs').get().then(d => { if (d.exists) { S.prefs = {...d.data(), ...S.prefs}; render(); } }).catch(() => {});
  db.doc('config/loja').onSnapshot(d => { S.loja = d.exists ? d.data() : null; carregaLogo(); }, erro);
  db.collection('fechamentos').onSnapshot(s => { S.fech = {}; s.docs.forEach(d => S.fech[d.id] = d.data()); render(); }, erro);
  db.collection('cidades').onSnapshot(s => { S.cidades = {}; s.docs.forEach(d => S.cidades[d.id] = d.data()); render(); }, erro);
  db.collection('motoristas').onSnapshot(s => { S.motoristas = {}; s.docs.forEach(d => S.motoristas[d.id] = d.data()); S.ready.mot = true; render(); }, erro);
  db.collection('fornecedores').onSnapshot(s => { S.fornUser = {}; s.docs.forEach(d => S.fornUser[d.id] = d.data()); juntaForn(); S.ready.forn = true; render(); }, erro);
  // relação de fornecedores do sistema da loja (importada): carrega uma vez
  db.doc('base/fornecedores').get().then(d => { S.fornBase = (d.exists && d.data()) || {}; juntaForn(); render(); }).catch(e => console.warn('base forn', e));
  db.collection('lotes').where('data', '>=', desde).onSnapshot(s => { S.lotes = {}; S.lotesTodos = {}; s.docs.forEach(d => { const x = d.data(); S.lotesTodos[d.id] = x; if (!x.excluido) S.lotes[d.id] = x; }); if (!S.ready.lotes) setTimeout(carregaIndice, 1500); S.ready.lotes = true; render(); }, erro);
  setTimeout(() => { if (!S.ready.lotes) { $('#view').innerHTML = '<div class="note warn">Os dados estão demorando para chegar. Verifique a internet; a página continua tentando sozinha.</div>'; } }, 10000);
}
window.addEventListener('notas-fila-ok', () => toast('Internet voltou: tudo que estava guardado no aparelho foi enviado.'));
window.addEventListener('notas-fila-erro', e => toast(`${e.detail} alteração(ões) guardada(s) não puderam ser enviadas (sem permissão). Confira o lote.`));
async function nome(uid) {
  if (!uid || !S.user) return '';
  if (S.nomes[uid] !== undefined) return S.nomes[uid];
  try { const p = await S.user.profiles([uid]); S.nomes[uid] = (p[uid] && p[uid].name) || ''; } catch (e) { S.nomes[uid] = ''; }
  return S.nomes[uid];
}
async function nomesDe(uids) {
  const falta = [...new Set(uids.filter(u => u && S.nomes[u] === undefined))];
  if (falta.length && S.user) { try { const p = await S.user.profiles(falta); falta.forEach(u => S.nomes[u] = (p[u] && p[u].name) || ''); } catch (e) { falta.forEach(u => S.nomes[u] = ''); } }
  const r = {}; uids.forEach(u => { if (u) r[u] = S.nomes[u] || ''; }); return r;
}
function falhou(e) {
  console.warn(e);
  const c = e && e.code;
  if (c === 'invalid_argument' && S.podeEscrever) { S.podeEscrever = false; toast('Sua conta só pode ver. Peça ao dono para te dar acesso de edição.'); render(); return; }
  toast(c === 'quota_exceeded' ? 'O banco está cheio. Avise o responsável.' : 'Não foi possível salvar (' + (c || 'erro') + '). Tente de novo.');
}

/* ---------- rotas ---------- */
function rota() { const h = location.hash.slice(1); if (h.startsWith('lote-')) return {v: 'lote', id: h.slice(5)}; return {v: ['relatorios', 'cadastros', 'semvalor'].includes(h) ? h : 'lotes'}; }
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });

function render() {
  const r = rota();
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.dataset.v === (r.v === 'lote' || r.v === 'semvalor' ? 'lotes' : r.v)));
  if (!S.db) { if (S.conectando) return; $('#view').innerHTML = '<div class="card stackv"><h2>Sem conexão com o banco</h2><p class="muted">Não foi possível falar com o servidor. Verifique a internet e recarregue a página.</p></div>'; return; }
  if (r.v !== 'lote' && S.unLote) { S.unLote(); S.unLote = null; S.loteId = null; S.lote = null; S.desenhado = null; }
  if (r.v === 'lote') { if (S.loteId === r.id && S.lote !== undefined && document.getElementById('lPdf')) return; return vLote(r.id); }
  if (!S.ready.lotes || !S.ready.mot) return;
  // os dados chegam ao vivo (outra pessoa lançando nota): redesenhar sem apagar o que está sendo digitado
  const chave = r.v + (r.v === 'cadastros' ? ':' + S.cadTab : ''), g = S.vista === chave ? guardaCampos() : null; S.vista = chave;
  if (r.v === 'lotes') vLotes(); else if (r.v === 'relatorios') vRel(); else if (r.v === 'semvalor') vSemValor(); else vCad();
  if (g) voltaCampos(g);
}
function guardaCampos() {
  const v = $('#view'), campos = {}, a = document.activeElement;
  v.querySelectorAll('input[id],select[id],textarea[id]').forEach(e => { if (e.type !== 'file') campos[e.id] = e.value; });
  let foco = null; if (a && a.id && v.contains(a)) { foco = {id: a.id}; try { foco.ini = a.selectionStart; foco.fim = a.selectionEnd; } catch (e) {} }
  return {campos, foco};
}
function voltaCampos(g) {
  for (const [id, val] of Object.entries(g.campos)) {
    const e = document.getElementById(id); if (!e || e.value === val) continue;
    if (e.tagName === 'SELECT' && ![...e.options].some(o => o.value === val)) continue;
    e.value = val;
  }
  const f = g.foco && document.getElementById(g.foco.id);
  if (f) { f.focus(); try { if (g.foco.ini != null) f.setSelectionRange(g.foco.ini, g.foco.fim); } catch (e) {} }
}

/* ---------- tela: lotes ---------- */
function opcoesMot(sel) {
  const ms = Object.entries(S.motoristas).filter(([, m]) => m.ativo !== false).sort((a, b) => a[1].nome.localeCompare(b[1].nome));
  return '<option value="">Escolha o motorista</option>' + ms.map(([id, m]) => `<option value="${esc(id)}"${id === sel ? ' selected' : ''}>${esc(m.nome)}</option>`).join('');
}
const hid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const H = txt => ({[hid()]: {t: txt, por: S.uid || '', em: Date.now()}});
const LIXO_DIAS = 30;
// cadastro do app por cima da relação do sistema da loja (base: [nome, código])
function juntaForn() {
  const f = {};
  for (const [c, v] of Object.entries(S.fornBase || {})) f[c] = {nome: v[0], codigo: v[1], cnpj: c, base: true};
  for (const [c, v] of Object.entries(S.fornUser || {})) f[c] = {...(f[c] || {}), ...v, base: false};
  S.fornecedores = f;
}
// só os que interessam nas listas: cadastrados no app ou que já apareceram em alguma nota
function fornUsados() {
  const u = new Set(); Object.values(S.lotesTodos || {}).forEach(l => notasDe(l).forEach(n => u.add(n.cnpj)));
  return Object.entries(S.fornecedores).filter(([c, f]) => !f.base || u.has(c));
}
const fornRotulo = c => `${(S.fornecedores[c] && (S.fornecedores[c].apelido || S.fornecedores[c].nome)) || 'Sem nome'} — ${fmtCnpj(c)}`;
function acharForn(v) {
  v = String(v || '').trim(); if (!v) return '';
  const lista = fornUsados(), m = v.match(/(\d[\d.\/-]{7,})\s*$/), d = (m ? m[1] : /^[\d\s.\/-]+$/.test(v) ? v : '').replace(/\D/g, '');
  if (d.length >= 8) { const a = lista.find(([c]) => c === d) || Object.entries(S.fornecedores).find(([c]) => c === d) || lista.find(([c]) => c.includes(d)); return a ? a[0] : null; }
  const q = semAcento(v), ach = lista.filter(([, f]) => [f.nome, f.apelido].some(x => x && semAcento(x).includes(q)));
  const ex = ach.find(([, f]) => [f.nome, f.apelido].some(x => x && semAcento(x) === q));
  return ex ? ex[0] : ach.length ? ach[0][0] : null;
}
const fornNome = n => { const f = S.fornecedores[n.cnpj]; return (f && (f.apelido || f.nome)) || n.fornecedor || fmtCnpj(n.cnpj); };
const LOJA_PADRAO = 'Bom Dia São Luiz Araruna';
const nomeLoja = () => (S.loja && S.loja.nome) || LOJA_PADRAO;
async function carregaLogo() {
  if (S.loja && S.loja.logo) { S.logoData = S.loja.logo; }
  else { try { const b = await (await fetch('logo.png')).blob(); S.logoData = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); }); } catch (e) { S.logoData = null; } }
  $('#brandLogo').src = (S.loja && S.loja.logo) || 'logo.png';
  $('#brandNome').textContent = nomeLoja();
}
const CID_KEY = 'nf-cidade';
const cidadeAtual = () => { let c = S.prefs.cidade; if (c === undefined) { try { c = localStorage.getItem(CID_KEY) || ''; } catch (e) { c = ''; } } return S.cidades[c] ? c : ''; };
const setCidade = c => { try { localStorage.setItem(CID_KEY, c); } catch (e) {} setPref('cidade', c); };
let prefFila = Promise.resolve();
function setPref(k, v) {
  if (S.prefs[k] === v) return;
  S.prefs = {...S.prefs, [k]: v};
  if (!S.uid || !S.db) return;
  const body = {...S.prefs};
  prefFila = prefFila.then(() => S.db.doc('data/users/' + S.uid + '/prefs').set(body)).catch(e => console.warn('prefs', e));
}
function opcoesCid(sel, todas) {
  const cs = Object.entries(S.cidades).filter(([id, c]) => c.ativo !== false || id === sel).sort((a, b) => a[1].nome.localeCompare(b[1].nome));
  return (todas ? '<option value="">Todas as cidades</option>' : '<option value="">Escolha a cidade</option>') + cs.map(([id, c]) => `<option value="${esc(id)}"${id === sel ? ' selected' : ''}>${esc(c.nome)}</option>`).join('');
}
function cartaoLote(id, l) {
  const ns = notasDe(l);
  return `<a class="lote" href="#lote-${esc(id)}"><div class="day">${esc(br(l.data).slice(0, 5))}<small>${esc(diaSem(l.data))}</small></div>
  <div><h3>${esc(l.motoristaNome || 'Sem motorista')}</h3></div><div class="tot">${esc(reais(totalDe(l)))}</div>
  <div class="muted">${ns.length} nota${ns.length === 1 ? '' : 's'}${l.cidadeNome ? ' · ' + esc(l.cidadeNome) : ''}${(() => { const f = semValor(l).length; return f ? ` <span class="pill velha">falta${f === 1 ? '' : 'm'} ${f} valor${f === 1 ? '' : 'es'}</span>` : ''; })()}</div><div class="muted" style="text-align:right">${l.obs ? esc(l.obs) : ''}</div></a>`;
}
const NOMES_MES = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
const diasNoMes = m => new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate();
const mesAnterior = m => { const d = new Date(+m.slice(0, 4), +m.slice(5, 7) - 2, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); };
function resumoMes(lotes, m, ateDia) {
  const r = {n: 0, v: 0, lotes: 0, dias: {}, forn: {}, mot: {}, cid: {}};
  lotes.forEach(([, l]) => {
    if (l.data.slice(0, 7) !== m || (ateDia && +l.data.slice(8) > ateDia)) return;
    const ns = notasDe(l); r.lotes++;
    ns.forEach(n => {
      r.n++; r.v += n.valor || 0;
      const d = r.dias[l.data] || (r.dias[l.data] = {n: 0, v: 0}); d.n++; d.v += n.valor || 0;
      const fk = fornNome(n), f = r.forn[fk] || (r.forn[fk] = {n: 0, v: 0}); f.n++; f.v += n.valor || 0;
      const mo = r.mot[l.motoristaNome] || (r.mot[l.motoristaNome] = {n: 0, v: 0}); mo.n++; mo.v += n.valor || 0;
      const ck = l.cidadeNome || 'Sem cidade', c = r.cid[ck] || (r.cid[ck] = {n: 0, v: 0}); c.n++; c.v += n.valor || 0;
    });
  });
  return r;
}
// variação contra o período anterior: "▲ 18%" / "▼ 5%" / "novo"
function varia(v, ant, titulo) {
  if (!(ant > 0)) return v > 0 && ant === 0 ? `<span class="dl novo" title="${esc(titulo || '')}">novo</span>` : '';
  const p = Math.round((v - ant) * 100 / ant); if (!p) return `<span class="dl" title="${esc(titulo || '')}">= </span>`;
  return `<span class="dl ${p > 0 ? 'up' : 'dn'}" title="${esc(titulo || '')}">${p > 0 ? '▲' : '▼'} ${Math.abs(p)}%</span>`;
}
function painelMes(all, m, meses) {
  const hj = hoje(), atual = m === hj.slice(0, 7), dia = atual ? +hj.slice(8) : 0;
  const tot = resumoMes(all, m), pm = mesAnterior(m), ant = resumoMes(all, pm, dia || 0);
  const nome = NOMES_MES[+m.slice(5) - 1], nomeAnt = NOMES_MES[+pm.slice(5) - 1];
  let comp = '';
  if (ant.v > 0) { const pct = Math.round((tot.v - ant.v) * 100 / ant.v); comp = `<span class="muted">${pct >= 0 ? '▲' : '▼'} ${Math.abs(pct)}% vs ${nomeAnt}${atual ? ` (até dia ${dia})` : ''}</span>`; }
  else if (pm >= desde.slice(0, 7)) comp = `<span class="muted">Sem notas em ${nomeAnt}${atual ? ` até dia ${dia}` : ''}</span>`;
  const nd = diasNoMes(m), vals = []; for (let d = 1; d <= nd; d++) { const k = m + '-' + pad(d); vals.push({d, k, ...(tot.dias[k] || {n: 0, v: 0})}); }
  const max = Math.max(1, ...vals.map(x => x.v));
  const rank = Object.entries(tot.forn).sort((a, b) => b[1].v - a[1].v), top = rank.slice(0, 8), outros = rank.slice(8).reduce((a, [, x]) => ({n: a.n + x.n, v: a.v + x.v}), {n: 0, v: 0});
  if (outros.n) top.push([`Outros (${rank.length - 8})`, outros]);
  const fmax = Math.max(1, ...top.map(([, x]) => x.v));
  const fe = S.fech[m];
  let fechHtml = '';
  if (fe) {
    const mudou = fe.notas !== tot.n || fe.valor !== tot.v;
    fechHtml = `<p style="margin:0"><b>Mês fechado</b> em ${esc(new Date(fe.em).toLocaleDateString('pt-BR'))}${fe.porNome ? ' por ' + esc(fe.porNome) : ''}: ${fe.notas} notas · ${esc(reais(fe.valor))}.</p>${mudou ? `<div class="note warn">Mudou depois do fechamento: agora são ${tot.n} notas · ${esc(reais(tot.v))}.</div>` : ''}`;
  }
  const html = `<section class="card stackv" style="margin-bottom:16px">
    <div class="row" style="align-items:center"><h2 style="flex:1 1 200px">Notas por dia</h2><div style="flex:0 1 200px"><label for="mesSel" class="sr">Mês</label><select id="mesSel">${meses.map(x => `<option value="${x}"${x === m ? ' selected' : ''}>${NOMES_MES[+x.slice(5) - 1]} de ${x.slice(0, 4)}</option>`).join('')}</select></div></div>
    ${tot.n ? `<div class="chart" id="graf" role="img" aria-label="Valor das notas por dia em ${nome}">
      <div class="ymax">${esc(reais(max))}</div>
      <div class="cols">${vals.map(x => `<div class="col${x.k === hj ? ' hoje' : ''}" tabindex="0" data-tip="${esc(br(x.k))}: ${esc(reais(x.v))} · ${x.n} nota${x.n === 1 ? '' : 's'}"><i style="height:${x.v ? Math.max(2, x.v * 100 / max) : 0}%"></i></div>`).join('')}</div>
      <div class="xlab">${vals.map(x => `<span>${x.d === 1 || x.d % 5 === 0 ? x.d : ''}</span>`).join('')}</div>
      <div class="tip" id="gTip" hidden></div></div>
    <details class="sec" style="border:0;padding:0"><summary>Ver em tabela</summary><table class="stack sort"><thead><tr><th>Dia</th><th class="n">Notas</th><th class="n">Valor</th></tr></thead><tbody>${vals.filter(x => x.n).map(x => `<tr><td>${esc(br(x.k))}</td><td class="n">${x.n}</td><td class="n">${esc(reais(x.v))}</td></tr>`).join('')}</tbody></table></details>` : `<p class="empty">Nenhuma nota em ${nome}.</p>`}
    ${top.length ? `<h3>Fornecedores de ${nome}</h3><div class="rank">${top.map(([f, x]) => `<div class="rk"><span class="rn">${esc(f)}</span><span class="rb"><i style="width:${x.v * 100 / fmax}%"></i></span><span class="rv">${esc(reais(x.v))}<small>${x.n} nota${x.n === 1 ? '' : 's'}${ant.n && ant.forn[f] !== undefined ? ' ' + varia(x.v, ant.forn[f].v, `${nomeAnt}: ${reais(ant.forn[f].v)}`) : ant.n && !f.startsWith('Outros (') ? ' ' + varia(x.v, 0) : ''}</small></span></div>`).join('')}</div>${ant.n ? `<p class="muted" style="margin:0;font-size:13px">▲▼ comparado com ${nomeAnt}${atual ? ` até o dia ${dia}` : ''}.</p>` : ''}` : ''}
    <div class="stackv" style="border-top:1px solid var(--line);padding-top:12px">${fechHtml}
      ${S.podeEscrever ? `<div class="row" style="align-items:center"><p class="muted" style="margin:0;flex:1 1 220px">Fechar o mês guarda uma foto do resumo (todas as cidades) para consulta. Os lotes continuam editáveis.</p><button class="btn" id="fechBtn" style="flex:0 1 auto">${fe ? 'Atualizar fechamento' : 'Fechar o mês de ' + nome}</button></div>` : ''}</div>
  </section>`;
  return {nome, tot, comp, html};
}
function ligaGrafico() {
  const g = $('#graf'); if (!g) return;
  ordenavel(g.parentElement);
  const tip = $('#gTip');
  const mostra = c => { tip.textContent = c.dataset.tip; tip.hidden = false; const gr = g.getBoundingClientRect(), cr = c.getBoundingClientRect(); const x = Math.min(Math.max(cr.left - gr.left + cr.width / 2, 70), gr.width - 70); tip.style.left = x + 'px'; };
  g.querySelectorAll('.col').forEach(c => { c.onmouseenter = () => mostra(c); c.onfocus = () => mostra(c); c.onclick = () => mostra(c); });
  g.onmouseleave = () => tip.hidden = true;
}
async function fecharMes(m) {
  const all = Object.entries(S.lotes), r = resumoMes(all, m), nome = NOMES_MES[+m.slice(5) - 1];
  if (!(await confirmar(`Guardar o resumo de ${nome}: ${r.n} notas · ${reais(r.v)} (todas as cidades)? Os lotes continuam editáveis.`, 'Guardar'))) return;
  let porNome = ''; try { porNome = await nome0(); } catch (e) {}
  const lista = o => Object.entries(o).map(([k, x]) => ({nome: k, notas: x.n, valor: x.v})).sort((a, b) => b.valor - a.valor);
  S.db.doc('fechamentos/' + m).set({mes: m, notas: r.n, valor: r.v, lotes: r.lotes, porFornecedor: lista(r.forn), porMotorista: lista(r.mot), porCidade: lista(r.cid), por: S.uid || '', porNome, em: Date.now()})
    .then(() => toast(`Resumo de ${nome} guardado.`)).catch(falhou);
}
async function nome0() { if (!S.uid) return ''; return (await nomesDe([S.uid]))[S.uid] || ''; }
function vLotes() {
  const cid = cidadeAtual(), temCid = Object.keys(S.cidades).length > 0;
  const all = Object.entries(S.lotes).filter(([, l]) => !cid || !l.cidadeId || l.cidadeId === cid).sort((a, b) => (b[1].data + (b[1].criadoEm || 0)).localeCompare(a[1].data + (a[1].criadoEm || 0)));
  const hj = hoje(), mes = hj.slice(0, 7);
  const deHoje = all.filter(([, l]) => l.data === hj), antesTodos = all.filter(([, l]) => l.data !== hj).slice(0, 30);
  const antesCurto = antesTodos.filter(([, l]) => notasDe(l).length).slice(0, 5), antes = S.verMais ? antesTodos : antesCurto;
  const soma = ls => ls.reduce((a, [, l]) => ({n: a.n + notasDe(l).length, v: a.v + totalDe(l)}), {n: 0, v: 0});
  const rh = soma(deHoje);
  const meses = []; for (let i = 0; i < 6; i++) { const d = new Date(+hj.slice(0, 4), +hj.slice(5, 7) - 1 - i, 1); meses.push(d.getFullYear() + '-' + pad(d.getMonth() + 1)); }
  const mSel = meses.includes(S.mes) ? S.mes : mes;
  const painel = painelMes(all, mSel, meses);
  const semMot = !Object.values(S.motoristas).some(m => m.ativo !== false);
  const cont = (() => { const u = S.prefs.ultimoLote, ul = u && S.lotes[u]; if (!ul || ul.concluido || ul.historico) return ''; const n = notasDe(ul).length;
    return `<a class="contLote" href="#lote-${esc(u)}"><span>↩</span><span><b>Continuar lançando</b> no lote de ${esc(br(ul.data).slice(0, 5))} · ${esc(ul.motoristaNome)} · ${n} nota${n === 1 ? '' : 's'}</span><span aria-hidden="true">›</span></a>`; })();
  const nSv = listaSemValor().length;
  const svLink = nSv ? `<a class="contLote sv" href="#semvalor"><span>!</span><span><b>${nSv} nota${nSv === 1 ? '' : 's'} sem valor</b> · ver todas numa lista e completar</span><span aria-hidden="true">›</span></a>` : '';
  $('#view').innerHTML = `<section class="card abrirLote"><h2>Abrir lote</h2>
    ${!S.podeEscrever ? '<div class="note warn">Sua conta pode só ver os lotes.</div>' : ''}
    ${semMot ? '<div class="note warn">Cadastre pelo menos um motorista primeiro, em <a href="#cadastros">Cadastros</a>.</div>' : ''}
    <div class="abrirCampos">
    ${temCid ? `<div><label for="nlCid">Cidade</label><select id="nlCid">${opcoesCid(cid, false)}</select></div>` : ''}
    <div><label for="nlData">Data do envio</label><input id="nlData" type="date" value="${hoje()}"></div>
    <div class="larga"><label for="nlMot">Motorista que vai levar</label><select id="nlMot">${opcoesMot('')}</select></div>
    <div class="larga"><label for="nlObs">Observação (opcional)</label><input id="nlObs" maxlength="120" placeholder="Ex.: carga da manhã"></div>
    <button class="btn pri" id="nlBtn"${!S.podeEscrever || semMot ? ' disabled' : ''}>Abrir e lançar notas</button>
    </div>
  </section>${cont}${svLink}
  <div class="resumo">
    <div class="card"><span class="muted">Hoje</span><b>${esc(reais(rh.v))}</b><span class="muted">${rh.n} nota${rh.n === 1 ? '' : 's'} · ${deHoje.length} lote${deHoje.length === 1 ? '' : 's'}</span></div>
    <div class="card"><span class="muted">Em ${painel.nome}</span><b>${esc(reais(painel.tot.v))}</b><span class="muted">${painel.tot.n} nota${painel.tot.n === 1 ? '' : 's'}</span>${painel.comp}</div></div>
  <div class="homeGrid">
  <section class="stackv"><h2>Lotes de hoje</h2>
    ${deHoje.length ? deHoje.map(([id, l]) => cartaoLote(id, l)).join('') : '<div class="card empty">Nenhum lote hoje ainda.</div>'}
    <h2 style="margin-top:22px">Lotes anteriores</h2>
    ${antes.length ? antes.map(([id, l]) => cartaoLote(id, l)).join('') : `<div class="card empty">${antesTodos.length ? 'Nenhum lote anterior com notas.' : 'Nenhum lote anterior.'}</div>`}
    ${antesTodos.length > antesCurto.length || S.verMais ? `<button class="btn" id="verMais" style="width:100%;margin-top:10px">${S.verMais ? 'Ver menos' : `Ver mais lotes (${antesTodos.length})`}</button>` : ''}
    <p class="muted">${S.verMais ? 'Aparecem os últimos 30 lotes, inclusive os vazios.' : 'Aparecem os 5 últimos lotes com notas.'} Para lotes mais antigos, use Relatórios.</p>
  </section>
  <aside class="stackv">
  <section class="card stackv"><div class="row"><div><label for="bNum">Buscar nota (número, CNPJ, fornecedor ou observação)</label><input id="bNum" placeholder="Ex.: 14639, 78.455.607/0010-44 ou Vendramini" autocomplete="off"></div><div style="flex:0 1 190px"><label for="bPer">Período</label><select id="bPer"><option value="">Últimos 6 meses</option><option value="tudo"${S.buscaTudo ? ' selected' : ''}>Todo o período</option></select></div></div><div id="bOut"></div></section>
  ${temCid ? `<section class="card"><label for="cidSel">Minha cidade (de onde eu envio as notas)</label><select id="cidSel">${opcoesCid(cid, true)}</select></section>` : ''}
  </aside></div><div style="margin-top:16px">${painel.html}</div>`;
  const ms = $('#mesSel'); if (ms) ms.onchange = () => { S.mes = ms.value; vLotes(); };
  const vm = $('#verMais'); if (vm) vm.onclick = () => { S.verMais = !S.verMais; vLotes(); };
  ligaGrafico();
  const fb = $('#fechBtn'); if (fb) fb.onclick = () => fecharMes(mSel);
  const cs = $('#cidSel'); if (cs) cs.onchange = () => { setCidade(cs.value); vLotes(); };
  const bn = $('#bNum'); bn.value = S.busca || ''; bn.oninput = () => { S.busca = bn.value; buscaNota(); }; if (S.busca) buscaNota();
  const bp = $('#bPer'); bp.onchange = () => { S.buscaTudo = bp.value === 'tudo'; buscaNota(); };
  $('#nlBtn').onclick = async () => {
    const data = $('#nlData').value, mid = $('#nlMot').value;
    if (!data) return toast('Escolha a data.');
    if (!mid) return toast('Escolha o motorista.');
    const nc = $('#nlCid'), cidId = nc ? nc.value : '';
    if (nc && !cidId) return toast('Escolha a cidade.');
    if (cidId) setCidade(cidId);
    const id = novoId('l'), b = $('#nlBtn'); b.disabled = true;
    try {
      await S.db.doc('lotes/' + id).set({data, cidadeId: cidId, cidadeNome: cidId ? S.cidades[cidId].nome : '', motoristaId: mid, motoristaNome: S.motoristas[mid].nome, obs: $('#nlObs').value.trim(), criadoPor: S.uid || '', criadoEm: Date.now(), notas: {}, hist: H('Abriu o lote')});
      location.hash = 'lote-' + id;
    } catch (e) { falhou(e); b.disabled = false; }
  };
}

const semAcento = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
function achaNotas(lotes, termo) {
  const r = [], porNum = /^\d+$/.test(termo), q = semAcento(termo), cnpjOk = porNum && termo.length >= 8;
  lotes.forEach(([id, l]) => notasDe(l).forEach(n => {
    const f = S.fornecedores[n.cnpj] || {};
    const ok = porNum ? String(n.numero) === String(+termo) || (cnpjOk && String(n.cnpj || '').includes(termo))
      : [fornNome(n), f.nome, f.apelido, n.fornecedor, n.obs, l.obs].some(x => x && semAcento(x).includes(q));
    if (ok) r.push({id, l, n});
  }));
  return r.sort((a, b) => b.l.data.localeCompare(a.l.data) || (b.n.em || 0) - (a.n.em || 0));
}
function mostraBusca(res, num, tudo) {
  const o = $('#bOut'); if (!o) return;
  const MAX = 40, mais = res.length - MAX, tot = res.reduce((s, x) => s + (x.n.valor || 0), 0); res = res.slice(0, MAX);
  const desc = /^\d+$/.test(num) ? esc(num) : '“' + esc(num) + '”';
  o.innerHTML = res.length ? `<p class="muted" style="margin:0">${res.length + Math.max(mais, 0)} nota${res.length + Math.max(mais, 0) === 1 ? '' : 's'} · ${esc(reais(tot))} · ${tudo ? 'todo o período' : 'últimos 6 meses'}${mais > 0 ? ` · mostrando as ${MAX} mais recentes` : ''}</p>` + res.map(({id, l, n}) => `<a class="lote" href="#lote-${esc(id)}"><div class="day">${esc(br(l.data).slice(0, 5))}<small>${esc(l.data.slice(0, 4))}</small></div>
      <div><h3>Nota ${esc(n.numero)} · ${esc(fornNome(n))}</h3></div><div class="tot">${esc(valorTxt(n.valor))}</div>
      <div class="muted">${esc(fmtCnpj(n.cnpj))} · lote de ${esc(br(l.data))} · ${esc(l.motoristaNome)}${n.obs ? ' · Obs: ' + esc(n.obs) : ''}</div><div></div></a>`).join('')
    + (tudo ? '' : '<button class="btn sm" id="bTudo">Procurar em todo o período</button>')
    : `<p class="muted" style="margin:0">Nenhuma nota ${desc} ${tudo ? 'em nenhum lote' : 'nos últimos 6 meses'}.</p>${tudo ? '' : '<button class="btn sm" id="bTudo">Procurar em todo o período</button>'}`;
  const bt = $('#bTudo'); if (bt) bt.onclick = () => { S.buscaTudo = true; const bp = $('#bPer'); if (bp) bp.value = 'tudo'; buscaNota(); };
}
let todosLotes = null;
async function lotesTodos() {
  if (todosLotes && Date.now() - todosLotes.em < 120000) return todosLotes.ls;
  const s = await S.db.collection('lotes').get();
  todosLotes = {em: Date.now(), ls: s.docs.map(d => [d.id, d.data()]).filter(([, l]) => !l.excluido)};
  return todosLotes.ls;
}
let buscaSeq = 0;
async function buscaNota() {
  const t = (S.busca || '').trim(), o = $('#bOut'); if (!o) return;
  let termo = '';
  if (/^[\d\s.\-/]+$/.test(t)) { const d = t.replace(/\D/g, '').replace(/^0+(?=\d{1,7}$)/, ''); termo = d && +d ? d : ''; }
  else if (t.length >= 3) termo = t;
  if (!termo) { o.innerHTML = ''; return; }
  const seq = ++buscaSeq;
  if (!S.buscaTudo) return mostraBusca(achaNotas(Object.entries(S.lotes), termo), termo, false);
  if (!todosLotes || Date.now() - todosLotes.em >= 120000) o.innerHTML = '<div class="empty"><span class="spin"></span></div>';
  try { const ls = await lotesTodos(); if (seq === buscaSeq) mostraBusca(achaNotas(ls, termo), termo, true); } catch (e) { falhou(e); }
}

/* ---------- tela: todas as notas sem valor ---------- */
function listaSemValor() {
  const m = {...(idxHist ? idxHist.lotes : {}), ...S.lotes}; // os lotes recentes vêm ao vivo
  Object.entries(S.lotesTodos).forEach(([id, l]) => { if (l.excluido) delete m[id]; });
  const r = []; Object.entries(m).forEach(([id, l]) => semValor(l).forEach(n => r.push({id, l, n})));
  return r.sort((a, b) => b.l.data.localeCompare(a.l.data) || (a.n.em || 0) - (b.n.em || 0));
}
function vSemValor() {
  const it = listaSemValor(), g = new Map(); it.forEach(x => (g.get(x.id) || g.set(x.id, []).get(x.id)).push(x));
  const w = S.podeEscrever, idc = (id, k) => 'sv_' + (id + '_' + k).replace(/[^\w-]/g, '_');
  $('#view').innerHTML = `<p style="margin:0 0 12px"><a href="#lotes" class="btn ghost sm">← Lotes</a></p><section class="card stackv">
    <h2>Notas sem valor</h2>
    <p class="muted" style="margin:0">${it.length ? `${it.length} nota${it.length === 1 ? '' : 's'} em ${g.size} lote${g.size === 1 ? '' : 's'}, de todo o período.${w ? ' Digite o valor: Enter ou Tab grava e passa para a próxima.' : ''}` : 'Nenhuma nota sem valor. Tudo certo!'}${idxHist ? '' : ' <span class="spin"></span> Ainda carregando os lotes antigos…'}</p>
    ${[...g.entries()].map(([id, xs]) => { const l = xs[0].l; return `<div class="svLote"><h3><a href="#lote-${esc(id)}">${esc(br(l.data))} · ${esc(l.motoristaNome || 'Sem motorista')}</a>${l.historico ? ' <span class="pill">histórico</span>' : ''}</h3>
      <table class="stack notas"><thead><tr><th>Nota</th><th>Fornecedor</th><th>Emissão</th><th class="n">Valor</th></tr></thead><tbody>${xs.map(({n}) => `<tr><td><b>${esc(n.numero)}</b>${n.obs ? `<br><span class="muted">Obs: ${esc(n.obs)}</span>` : ''}</td><td>${esc(fornNome(n))}<br><span class="muted">${esc(fmtCnpj(n.cnpj))}</span></td><td>${esc(br(n.emissao))}</td><td class="n">${w ? `<input class="vIn" id="${idc(id, n.chave)}" data-sv="${esc(id)}" data-k="${esc(n.chave)}" inputmode="decimal" placeholder="Valor R$" aria-label="Valor da nota ${esc(n.numero)}" autocomplete="off">` : 'sem valor'}</td></tr>`).join('')}</tbody></table></div>`; }).join('')}
  </section>`;
  const ins = [...document.querySelectorAll('[data-sv]')];
  ins.forEach((inp, ix) => {
    const grava = () => {
      if (inp.dataset.ok || !inp.value.trim()) return false;
      const v = centavos(inp.value); if (!(v > 0)) { toast('Valor inválido.'); return null; }
      const id = inp.dataset.sv, k = inp.dataset.k, l = S.lotes[id] || (idxHist && idxHist.lotes[id]), n = l && l.notas[k]; if (!n) return false;
      inp.dataset.ok = '1'; inp.disabled = true;
      S.db.doc('lotes/' + id).update({notas: {[k]: {valor: v}}, hist: H(`Colocou o valor da nota ${n.numero}: ${reais(v)}`)})
        .then(() => { if (idxHist && idxHist.lotes[id] && idxHist.lotes[id].notas[k]) idxHist.lotes[id].notas[k] = {...idxHist.lotes[id].notas[k], valor: v}; toast(`Nota ${n.numero}: ${reais(v)} gravado.`); })
        .catch(e => { inp.dataset.ok = ''; inp.disabled = false; falhou(e); });
      return true;
    };
    inp.onkeydown = e => {
      const tab = e.key === 'Tab'; if (e.key !== 'Enter' && !tab) return;
      e.preventDefault();
      if (grava() === null) return;
      let j = ix + (tab && e.shiftKey ? -1 : 1); while (ins[j] && ins[j].dataset.ok) j += tab && e.shiftKey ? -1 : 1;
      if (ins[j]) { ins[j].focus({preventScroll: true}); ins[j].scrollIntoView({block: 'nearest'}); } else inp.blur();
    };
    inp.onchange = () => grava();
  });
}

/* ---------- tela: um lote ---------- */
let form = {chave: '', info: null, dup: null};
function vLote(id) {
  if (S.loteId !== id) {
    if (S.unLote) S.unLote();
    S.loteId = id; S.lote = undefined; S.desenhado = null; setPref('ultimoLote', id); form = {chave: '', info: null, dup: null};
    S.unLote = S.db.doc('lotes/' + id).onSnapshot(d => { S.lote = d.exists ? d.data() : null; desenhaLote(); }, e => { console.warn(e); S.lote = null; desenhaLote(); });
    $('#view').innerHTML = '<div class="empty"><span class="spin"></span></div>';
    return;
  }
  desenhaLote();
}
function faltaValor(l) {
  const sv = semValor(l); if (!sv.length) return false;
  toast(`Não dá para concluir: falta o valor da${sv.length === 1 ? ' nota' : 's notas'} ${sv.map(n => n.numero).join(', ')}.`);
  const e = document.querySelector(`#slipCol [data-val="${sv[0].chave}"]`); if (e) { e.scrollIntoView({block: 'center'}); e.focus(); }
  return true;
}
function ligaValores(id, l) {
  const ins = [...document.querySelectorAll('#slipCol [data-val]')];
  // vai para o campo de valor de baixo (ou de cima com Shift+Tab), sem pular a tela
  const alvo = (ix, passo) => { let j = ix + passo; while (ins[j] && ins[j].dataset.ok) j += passo; return ins[j] ? ins[j].dataset.val : null; };
  const vai = k => {
    const o = k && document.querySelector(`#slipCol [data-val="${k}"]`); // a lista pode ter sido redesenhada
    if (o) { o.focus({preventScroll: true}); o.scrollIntoView({block: 'nearest'}); } else if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  };
  ins.forEach((inp, ix) => {
    const grava = () => {
      if (inp.dataset.ok || !inp.value.trim()) return false;
      const v = centavos(inp.value);
      if (!(v > 0)) { toast('Valor inválido.'); return null; }
      inp.dataset.ok = '1'; const k = inp.dataset.val, n = l.notas[k];
      S.db.doc('lotes/' + id).update({notas: {[k]: {valor: v}}, hist: H(`Colocou o valor da nota ${n.numero}: ${reais(v)}`)}).catch(e => { inp.dataset.ok = ''; falhou(e); });
      return true;
    };
    inp.onkeydown = e => {
      const tab = e.key === 'Tab', volta = tab && e.shiftKey;
      if (e.key !== 'Enter' && !tab) return;
      e.preventDefault();
      const k = alvo(ix, volta ? -1 : 1);
      S.focoValor = k; // a gravação redesenha a lista na hora; o foco já vai para o próximo
      if (grava() === null) { S.focoValor = null; return; } // valor inválido: fica no campo
      S.focoValor = null; vai(k);
    };
    // saiu do campo tocando em outro lugar: só grava, não mexe no foco
    inp.onchange = () => { S.focoValor = null; grava(); };
  });
}
/* nota repetida: olha os lotes dos últimos 6 meses (ao vivo) e também o histórico inteiro (índice carregado uma vez) */
let idxHist = null;
async function carregaIndice() {
  try {
    todosLotes = null; const ls = await lotesTodos(), k = {}, cn = {};
    ls.forEach(([id, l]) => Object.entries(l.notas || {}).forEach(([ch, n]) => {
      if (!n) return; k[ch] = id;
      if (!ehChave(ch) && n.cnpj && +n.numero) cn[n.cnpj + '|' + (+n.numero)] = [id, ch]; // histórico importado: sem chave, só número + CNPJ
    }));
    idxHist = {k, cn, lotes: Object.fromEntries(ls)};
    if (rota().v === 'lotes' && S.ready.lotes) render();
  } catch (e) { console.warn('indice', e); }
  setTimeout(carregaIndice, idxHist ? 600000 : 60000);
}
function procuraDup(chave) {
  const lotes = {...S.lotes}; if (S.loteId && S.lote) lotes[S.loteId] = S.lote;
  for (const [id, l] of Object.entries(lotes)) { const n = l.notas && l.notas[chave]; if (n) return {id, l, n}; }
  const info = ehChave(chave) ? NFScan.parse(chave) : null, cn = info && info.cnpj + '|' + (+info.numero);
  // notas do histórico (sem chave) com o mesmo número e o mesmo fornecedor
  if (cn) for (const [id, l] of Object.entries(lotes)) for (const [ch, n] of Object.entries(l.notas || {})) if (n && !ehChave(ch) && n.cnpj + '|' + (+n.numero) === cn) return {id, l, n};
  if (!idxHist) return null;
  const vivo = id => S.lotesTodos[id] || id === S.loteId; // lotes recentes já foram olhados acima, com os dados mais novos
  const id = idxHist.k[chave];
  if (id && !vivo(id)) { const l = idxHist.lotes[id]; return {id, l, n: l.notas[chave]}; }
  const h = cn && idxHist.cn[cn];
  if (h && !vivo(h[0])) { const l = idxHist.lotes[h[0]]; return {id: h[0], l, n: l.notas[h[1]]}; }
  return null;
}
function desenhaLote() {
  if (rota().v !== 'lote') return;
  const l = S.lote, id = S.loteId;
  if (l === undefined) return;
  if (l === null) { $('#view').innerHTML = '<div class="card stackv"><h2>Lote não encontrado</h2><p class="muted">Ele pode ter sido excluído.</p><a class="btn" href="#lotes">Voltar aos lotes</a></div>'; return; }
  const ns = notasDe(l), aberto = S.podeEscrever && !l.excluido;
  const estado = aberto ? 'a' : 'r';
  const formHtml = aberto ? `<section class="card stackv" id="fBox"><div class="cont" id="fCont"></div><h2>Lançar nota</h2>
    <button class="btn pri big" id="fCam"><svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M2 5h2v14H2zm3 0h1v14H5zm2 0h2v14H7zm3 0h1v14h-1zm3 0h2v14h-2zm3 0h1v14h-1zm2 0h3v14h-3z"/></svg>Ler código de barras</button>
    <input type="file" id="fFoto" accept="image/*" capture="environment" hidden>
    <input type="file" id="fGal" accept="image/*" hidden>
    <input type="file" id="fMulti" accept="image/*" multiple hidden>
    <input type="file" id="fRefaz" accept="image/*" capture="environment" hidden>
    <button class="btn" id="fMultiBtn" style="width:100%">Várias notas de uma vez (escolher fotos)</button>
    <p class="muted" style="margin:0;text-align:center">Tire a foto bem de perto do código de barras, com boa luz.<br><button class="btn ghost sm" id="fGalBtn">Escolher foto da galeria</button>${modoCam() === 'foto' && NFScan.liveOk() ? '<button class="btn ghost sm" id="fLive">Tentar câmera ao vivo</button>' : ''}</p>
    <div id="fMsg"></div>
    <div><label for="fChave">Leitor USB ou chave digitada (44 números)</label><input id="fChave" class="key" inputmode="numeric" autocomplete="off" placeholder="Clique aqui e vá lendo as notas"><p class="muted" style="margin:4px 0 0;font-size:14px">Cada leitura já entra no lote. O valor você coloca depois, na lista.</p></div>
    <div id="fDados"></div>
    <div id="fila"></div>
  </section>` : `<section class="card stackv"><h2>Somente leitura</h2><p class="muted">Sua conta pode só ver este lote.</p></section>`;
  const slipHtml = `${l.excluido ? `<div class="note err" style="margin-bottom:12px;display:flex;gap:10px;align-items:center"><span style="flex:1">Este lote está na lixeira.</span>${S.podeEscrever ? '<button class="btn sm" id="lRest">Restaurar lote</button>' : ''}</div>` : ''}<section class="slip">
    <div class="slip-head"><div><span class="k">Envio de ${esc(diaSem(l.data))}</span><span class="big">${esc(br(l.data))}</span></div>
      <div><span class="k">Motorista${l.cidadeNome ? ' · ' + esc(l.cidadeNome) : ''}</span><b style="font-size:20px">${esc(l.motoristaNome)}</b></div>
      <div style="text-align:right"><span class="k">${ns.length} nota${ns.length === 1 ? '' : 's'}</span><b style="font-size:24px;font-stretch:112%">${esc(reais(totalDe(l)))}</b></div></div>
    <div style="padding:10px 16px" class="muted"><span id="porQuem"></span>${l.obs ? ' · ' + esc(l.obs) : ''}${l.concluido && !semValor(l).length ? ' · <b style="color:var(--ok)">✓ lote concluído</b>' : ''}</div>
    ${semValor(l).length ? `<div class="note warn" style="margin:0 16px 10px">${semValor(l).length === 1 ? 'Falta o valor de 1 nota' : `Faltam os valores de ${semValor(l).length} notas`}. Digite na lista abaixo: Enter ou Tab grava e passa para a próxima.</div>` : ''}
    ${ns.length ? `<table class="stack notas"><thead><tr><th>Nota</th><th>Fornecedor</th><th>Emissão</th><th class="n">Valor</th>${aberto ? '<th></th>' : ''}</tr></thead><tbody>
      ${ns.map(n => `<tr><td><b>${esc(n.numero)}</b>${n.serie ? ` <span class="muted">série ${esc(n.serie)}</span>` : ''}${n.obs ? `<br><span class="muted">Obs: ${esc(n.obs)}</span>` : ''}</td><td>${esc(fornNome(n))}<br><span class="muted">${esc(fmtCnpj(n.cnpj))}</span></td><td class="${n.emissao ? 'em' : 'em vazio'}">${esc(br(n.emissao))}${idade(l.data, n.emissao) > VELHA ? ` <span class="pill velha">velha · ${idade(l.data, n.emissao)} dias</span>` : ''}${n.por ? `<br><span class="muted" data-por="${esc(n.por)}"></span>` : ''}</td><td class="n">${n.valor > 0 || !aberto ? esc(n.valor > 0 ? reais(n.valor) : 'sem valor') : `<input class="vIn" data-val="${esc(n.chave)}" inputmode="decimal" placeholder="Valor R$" aria-label="Valor da nota ${esc(n.numero)}" autocomplete="off">`}</td>${aberto ? `<td class="n acoes"><button class="btn ghost sm" data-ed="${esc(n.chave)}" aria-label="Editar nota ${esc(n.numero)}">Editar</button><button class="btn ghost sm" data-del="${esc(n.chave)}" aria-label="Remover nota ${esc(n.numero)}">Remover</button></td>` : ''}</tr>`).join('')}
      </tbody><tfoot><tr><td colspan="3">Total (${ns.length})</td><td class="n">${esc(reais(totalDe(l)))}</td>${aberto ? '<td></td>' : ''}</tr></tfoot></table>` : '<div class="empty">Nenhuma nota neste lote ainda.</div>'}
    ${(() => { const lx = Object.entries(l.lixo || {}).filter(([, x]) => x && Date.now() - x.removidoEm < LIXO_DIAS * 864e5); return lx.length && aberto ? `<details class="sec"><summary>Lixeira deste lote (${lx.length})</summary>${lx.map(([k, x]) => `<div class="list-row"><div class="grow"><b>${esc(x.numero)}</b> · ${esc(fornNome(x))} · ${esc(valorTxt(x.valor))}<br><span class="muted">removida em ${esc(new Date(x.removidoEm).toLocaleDateString('pt-BR'))}</span></div><button class="btn sm" data-desf="${esc(k)}">Desfazer</button></div>`).join('')}</details>` : ''; })()}
    <details class="sec"><summary>Histórico do lote</summary><div id="lHist"><p class="muted">Carregando…</p></div></details>
    <div class="row" style="padding:14px 16px;border-top:1px solid var(--line);align-items:stretch">
      ${S.podeEscrever && !l.excluido ? `<button class="btn pri" id="lConc"${ns.length ? '' : ' disabled'}>Concluir lote</button>` : ''}
      <button class="btn${S.podeEscrever && !l.excluido ? '' : ' pri'}" id="lPdf"${ns.length ? '' : ' disabled'}>Baixar PDF do lote</button>
      <button class="btn" id="lXls"${ns.length ? '' : ' disabled'}>Baixar Excel</button>
      ${S.podeEscrever ? '<button class="btn" id="lEdit">Editar lote</button><button class="btn ghost" id="lDel">Excluir lote</button>' : ''}
    </div>
  </section>`;
  const fc = $('#fCol'), rolagem = window.scrollY;
  const vals = {}; document.querySelectorAll('#slipCol [data-val]').forEach(e => { if (e.value) vals[e.dataset.val] = e.value; });
  const foco = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.val;
  const soSlip = S.desenhado === id && fc && fc.dataset.e === estado;
  if (soSlip) $('#slipCol').innerHTML = slipHtml;
  else {
    $('#view').innerHTML = `<p style="margin:0 0 12px"><a href="#lotes" class="btn ghost sm">← Lotes</a></p><div class="grid2 lotegrid"><div id="fCol" data-e="${estado}">${formHtml}</div><div id="slipCol">${slipHtml}</div>${aberto ? '<div class="barra" id="barraLer"><button class="btn pri" id="bLer">Ler código de barras</button><button class="btn" id="bMais">Outras formas</button></div>' : ''}</div>`;
    S.desenhado = id;
    if (aberto) ligaForm();
  }
  qConta();
  const lg = $('#view .lotegrid'); if (lg) lg.classList.toggle('tem', aberto && ns.length > 0);
  const bl = $('#bLer'); if (bl) bl.onclick = () => abreLeitor();
  const bm = $('#bMais'); if (bm) bm.onclick = () => { const f = $('#fBox'); if (f) f.scrollIntoView({behavior: 'smooth', block: 'start'}); };
  const ct = $('#fCont'); if (ct) ct.innerHTML = `<span>${esc(br(l.data).slice(0, 5))} · ${esc(l.motoristaNome)}</span><b>${ns.length} nota${ns.length === 1 ? '' : 's'} · ${esc(reais(totalDe(l)))}</b>`;
  document.querySelectorAll('#slipCol [data-val]').forEach(e => { if (vals[e.dataset.val]) e.value = vals[e.dataset.val]; });
  const proxFoco = S.focoValor || foco; S.focoValor = null;
  if (proxFoco) { const e = document.querySelector(`#slipCol [data-val="${proxFoco}"]`); if (e) e.focus({preventScroll: true}); }
  if (soSlip && Math.abs(window.scrollY - rolagem) > 2) window.scrollTo(0, rolagem); // redesenhar não mexe na rolagem
  ligaValores(id, l);
  nome(l.criadoPor).then(n => { const e = $('#porQuem'); if (e && n) e.textContent = 'Aberto por ' + n; });
  $('#lPdf').onclick = () => { if (faltaValor(l)) return; pdfLote(id, l); };
  const lc = $('#lConc'); if (lc) lc.onclick = () => { if (faltaValor(l)) return; S.db.doc('lotes/' + id).update({concluido: true, concluidoEm: Date.now(), hist: H(`Concluiu o lote (${ns.length} notas · ${reais(totalDe(l))})`)}).then(() => toast('Lote concluído. Ainda dá para editar se precisar.')).catch(falhou); };
  $('#lXls').onclick = () => xlsLote(l);
  nomesDe(ns.map(n => n.por)).then(nm => document.querySelectorAll('[data-por]').forEach(e => { const v = nm[e.dataset.por]; if (v) e.textContent = 'lançada por ' + v; }));
  const de = $('#lDel'); if (de) de.onclick = async () => { if (await confirmar(ns.length ? `Excluir o lote de ${br(l.data)} com ${ns.length} nota${ns.length === 1 ? '' : 's'} (${reais(totalDe(l))})? Ele fica ${LIXO_DIAS} dias na lixeira (em Cadastros) e dá pra restaurar.` : 'Excluir este lote vazio?', 'Excluir')) { await S.db.doc('lotes/' + id).update({excluido: true, excluidoEm: Date.now(), excluidoPor: S.uid || '', hist: H('Excluiu o lote')}).catch(falhou); location.hash = 'lotes'; } };
  const le = $('#lEdit'); if (le) le.onclick = () => abreModal(`<h2>Editar lote</h2>
    <div><label for="eData">Data do envio</label><input id="eData" type="date" value="${esc(l.data)}"></div>
    <div><label for="eMot">Motorista</label><select id="eMot">${opcoesMot(l.motoristaId)}</select></div>
    ${Object.keys(S.cidades).length ? `<div><label for="eCid">Cidade</label><select id="eCid">${opcoesCid(l.cidadeId || '', false)}</select></div>` : ''}
    <div><label for="eObs">Observação</label><input id="eObs" maxlength="120" value="${esc(l.obs || '')}"></div>`, () => {
      const d = $('#eData').value, m = $('#eMot').value; if (!d || !m) { toast('Preencha data e motorista.'); return false; }
      const ec = $('#eCid'), cId = ec ? ec.value : (l.cidadeId || '');
      S.db.doc('lotes/' + id).update({data: d, cidadeId: cId, cidadeNome: cId && S.cidades[cId] ? S.cidades[cId].nome : '', motoristaId: m, motoristaNome: S.motoristas[m].nome, obs: $('#eObs').value.trim(), hist: H(`Editou o lote (${br(d)} · ${S.motoristas[m].nome}${cId && S.cidades[cId] ? ' · ' + S.cidades[cId].nome : ''})`)}).then(() => toast('Lote atualizado.')).catch(falhou);
    });
  document.querySelectorAll('[data-ed]').forEach(b => b.onclick = () => {
    const k = b.dataset.ed, n = l.notas[k], mm = ehChave(k) ? mesDe(NFScan.parse(k)) : {ini: '', fim: ''};
    abreModal(`<h2>Editar nota ${esc(n.numero)}</h2><p class="muted" style="margin:0">${esc(fornNome(n))}</p>
      <div><label for="eValor">Valor total (R$)</label><input id="eValor" inputmode="decimal" placeholder="0,00" value="${n.valor > 0 ? esc((n.valor / 100).toFixed(2).replace('.', ',')) : ''}"></div>
      ${S.fornecedores[n.cnpj] || !n.cnpj ? '' : '<div><label for="eForn">Nome do fornecedor (novo)</label><input id="eForn" maxlength="80"></div>'}
      <div><label for="eEmis">Data de emissão (opcional)</label><input id="eEmis" type="date"${mm.ini ? ` min="${mm.ini}" max="${mm.fim}"` : ''} value="${esc(n.emissao || '')}"></div>
      <div><label for="eObs2">Observação</label><input id="eObs2" maxlength="80" value="${esc(n.obs || '')}"></div>
      <div><label for="eLote">Lote (para mover a nota)</label><select id="eLote">${Object.entries({...S.lotes, [id]: l}).sort((a, b) => b[1].data.localeCompare(a[1].data)).slice(0, 60).map(([lid, x]) => `<option value="${esc(lid)}"${lid === id ? ' selected' : ''}>${esc(br(x.data))} · ${esc(x.motoristaNome)}${x.cidadeNome ? ' · ' + esc(x.cidadeNome) : ''}${lid === id ? ' (este)' : ''}</option>`).join('')}</select></div>`, () => {
        const v = centavos($('#eValor').value), e = $('#eEmis').value, ob = $('#eObs2').value.trim(), dest = $('#eLote').value;
        if (!(v > 0)) { toast('Digite o valor da nota.'); return false; }
        const ef = $('#eForn'); if (ef && ef.value.trim()) S.db.doc('fornecedores/' + n.cnpj).set({nome: ef.value.trim(), cnpj: n.cnpj, criadoEm: Date.now()}).catch(falhou);
        const mud = []; if (v !== n.valor) mud.push(`valor ${valorTxt(n.valor)} → ${reais(v)}`); if (e !== n.emissao) mud.push(`emissão ${br(n.emissao)} → ${br(e)}`); if (ob !== (n.obs || '')) mud.push('observação');
        if (dest === id) { if (!mud.length) return; S.db.doc('lotes/' + id).update({notas: {[k]: {valor: v, emissao: e, obs: ob}}, hist: H(`Editou a nota ${n.numero}: ${mud.join(', ')}`)}).then(() => toast('Nota atualizada.')).catch(falhou); return; }
        const nova = {...n, valor: v, emissao: e, obs: ob}; delete nova.chave;
        const dl = S.lotes[dest] || {}, dTxt = `${br(dl.data)} · ${dl.motoristaNome || ''}`;
        S.db.doc('lotes/' + dest).update({notas: {[k]: nova}, hist: H(`Recebeu a nota ${n.numero} movida do lote ${br(l.data)} · ${l.motoristaNome}`)}).then(() => S.db.doc('lotes/' + id).update({notas: {[k]: null}, hist: H(`Moveu a nota ${n.numero} para o lote ${dTxt}`)})).then(() => toast('Nota movida para o lote de ' + br(S.lotes[dest] ? S.lotes[dest].data : '') + '.')).catch(falhou);
      });
  });
  document.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    const k = b.dataset.del, n = l.notas[k];
    if (!(await confirmar(`Remover a nota ${n.numero} (${valorTxt(n.valor)}) deste lote?`, 'Remover'))) return;
    const lx = {...n, removidoPor: S.uid || '', removidoEm: Date.now()}; delete lx.chave;
    S.db.doc('lotes/' + id).update({notas: {[k]: null}, lixo: {[k]: lx}, hist: H(`Removeu a nota ${n.numero} (${valorTxt(n.valor)})`)}).then(() => toast('Nota removida. Dá pra desfazer na lixeira do lote.')).catch(falhou);
  });
  document.querySelectorAll('[data-desf]').forEach(b => b.onclick = () => {
    const k = b.dataset.desf, x = l.lixo[k]; const d = procuraDup(k);
    if (d) { toast(`A nota ${x.numero} já está no lote de ${br(d.l.data)}.`); return; }
    const nova = {...x}; delete nova.removidoPor; delete nova.removidoEm;
    S.db.doc('lotes/' + id).update({notas: {[k]: nova}, lixo: {[k]: null}, hist: H(`Desfez a remoção da nota ${x.numero}`)}).then(() => toast('Nota de volta no lote.')).catch(falhou);
  });
  const rl = $('#lRest'); if (rl) rl.onclick = () => S.db.doc('lotes/' + id).update({excluido: false, hist: H('Restaurou o lote da lixeira')}).then(() => toast('Lote restaurado.')).catch(falhou);
  const hs = $('#lHist'); if (hs) { const ents = Object.values(l.hist || {}); nomesDe(ents.map(h => h.por)).then(nm => { const e = $('#lHist'); if (e) e.innerHTML = ents.sort((a, b) => b.em - a.em).map(h => `<div class="list-row"><div class="grow">${esc(h.t)}<br><span class="muted">${esc(nm[h.por] || 'alguém')} · ${esc(new Date(h.em).toLocaleString('pt-BR', {dateStyle: 'short', timeStyle: 'short'}))}</span></div></div>`).join('') || '<p class="muted">Sem registros ainda.</p>'; }); }
}
/* ---------- leitor rápido: telinha com a câmera em cima e o valor logo abaixo ---------- */
const MODO_KEY = 'nf-modo-camera';
const modoCam = () => { try { return localStorage.getItem(MODO_KEY) || 'live'; } catch (e) { return 'live'; } };
const setModo = m => { try { localStorage.setItem(MODO_KEY, m); } catch (e) {} };
let pararLive = null;
const Q = {aberto: false, modo: 'live', pend: null, ultima: '', aviso: ''};
function achou(k) {
  try { navigator.vibrate && navigator.vibrate(80); } catch (e) {}
  $('#fChave').value = fmtChave(k); msg('', ''); atualizaChave();
}
function bipe() {
  try { navigator.vibrate && navigator.vibrate(80); } catch (e) {}
  try { const a = bipe.ctx || (bipe.ctx = new (window.AudioContext || window.webkitAudioContext)()), o = a.createOscillator(), g = a.createGain(); o.frequency.value = 1800; g.gain.value = .08; o.connect(g); g.connect(a.destination); o.start(); o.stop(a.currentTime + .09); } catch (e) {}
}
function paraLive() { if (pararLive) { try { pararLive(); } catch (e) {} pararLive = null; } }
function fechaCam() { paraLive(); const lt = $('#camLuz'); if (lt) { lt.hidden = true; lt.textContent = 'Lanterna'; } Q.aberto = false; Q.pend = null; $('#cam').hidden = true; }
function qConta() {
  const l = S.lote, e = $('#qCont'); if (!e || !l) return;
  const ns = notasDe(l);
  e.innerHTML = `<span>${esc(br(l.data).slice(0, 5))} · ${esc(l.motoristaNome)}</span><b>${ns.length} nota${ns.length === 1 ? '' : 's'} · ${esc(reais(totalDe(l)))}</b>`;
}
function qMsg(t) { const m = $('#camMsg'); if (m) m.textContent = t; }
function abreLeitor() {
  Q.aberto = true; Q.pend = null; Q.aviso = '';
  Q.modo = (modoCam() === 'live' && NFScan.liveOk()) ? 'live' : 'foto';
  $('#cam').hidden = false; qConta();
  $('#camX').onclick = fechaCam;
  $('#camFoto').onclick = () => { if (Q.modo === 'live') { paraLive(); Q.modo = 'foto'; } qModo(); $('#fFoto').click(); };
  qModo(); qDesenha();
  // sem câmera ao vivo: abre direto a câmera de foto (precisa ser no mesmo toque)
  if (Q.modo === 'foto') { $('#fFoto').click(); return; }
  qLive();
}
function qModo() {
  const live = Q.modo === 'live';
  $('#cam').classList.toggle('foto', !live);
  $('#camFoto').textContent = live ? 'Usar foto' : 'Tirar foto do código';
}
function qLive() {
  qMsg('Abrindo a câmera…');
  NFScan.startLive($('#camV'), k => {
    if (!Q.aberto) return true;
    if (Q.pend) return false; // ainda digitando o valor da nota anterior
    qRecebe(k); return false; // continua com a câmera ligada para a próxima
  }, {pausado: () => !!Q.pend}).then(stop => {
    pararLive = stop;
    const lt = $('#camLuz'); lt.hidden = !stop.lanterna; let luz = false;
    lt.onclick = () => { luz = !luz; stop.lanterna(luz).catch(() => {}); lt.textContent = luz ? 'Apagar lanterna' : 'Lanterna'; };
    if (!Q.aberto) { paraLive(); return; }
    qMsg('Aponte para o código de barras, deitado, dentro da faixa');
  }).catch(e => {
    console.warn('camera', e);
    setModo('foto'); Q.modo = 'foto'; qModo();
    qMsg('A câmera ao vivo não está liberada aqui. Toque em "Tirar foto do código".');
  });
}
function qRecebe(k) {
  const d = procuraDup(k);
  if (d) {
    if (Q.aviso !== k) { Q.aviso = k; bipe(); }
    qMsg(`Nota ${d.n.numero} já lançada${d.id === S.loteId ? ' neste lote' : ' no lote de ' + br(d.l.data)}. Aponte para a próxima.`);
    if (Q.modo === 'foto') qDesenha(`Nota ${esc(d.n.numero)} já lançada${d.id === S.loteId ? ' neste lote' : ' no lote de ' + esc(br(d.l.data)) + ' (' + esc(d.l.motoristaNome) + ')'}.`, 'err');
    return;
  }
  bipe(); Q.aviso = '';
  const info = NFScan.parse(k);
  Q.pend = {chave: k, info};
  qMsg(`Nota ${info.numero} lida. Digite o valor.`);
  qDesenha();
}
function qDesenha(aviso, cls) {
  const box = $('#qSheet'); if (!box) return;
  const p = Q.pend;
  if (!p) {
    box.innerHTML = `${aviso ? `<div class="note ${cls || 'warn'}">${aviso}</div>` : ''}
      <p class="qEsp">${Q.modo === 'live' ? 'Aponte a câmera para o código de barras da nota.' : 'Toque em "Tirar foto do código" para ler a nota.'}</p>
      ${Q.ultima ? `<p class="qUlt">✓ ${Q.ultima}${S.ultima ? ' <button class="btn sm" id="qDesf">Desfazer</button>' : ''}</p>` : ''}
      <button class="btn" id="qFim" style="width:100%">Concluir</button>`;
    $('#qFim').onclick = fechaCam;
    const qd = $('#qDesf'); if (qd) qd.onclick = desfazUltima;
    return;
  }
  const i = p.info, forn = S.fornecedores[i.cnpj], mm = mesDe(i);
  box.innerHTML = `<div class="qNota"><div><b>Nota ${esc(i.numero)}</b> <span class="muted">série ${esc(i.serie)}</span><br>
      <span>${forn ? esc(fornNome({cnpj: i.cnpj})) : '<span class="muted">Fornecedor novo</span>'}</span> <span class="muted">${esc(fmtCnpj(i.cnpj))}</span></div>
      <button class="btn ghost sm" id="qPula">Pular</button></div>
    ${i.modelo !== '55' ? `<div class="note warn">Chave do modelo ${esc(i.modelo)} (não é NF-e 55).</div>` : ''}
    <div class="qLinha"><input id="qValor" inputmode="decimal" placeholder="Valor R$ 0,00" autocomplete="off" aria-label="Valor total da nota (R$)"><button class="btn pri" id="qOk">OK</button></div>
    ${forn ? '' : '<input id="qForn" maxlength="80" placeholder="Nome do fornecedor (opcional)" aria-label="Nome do fornecedor (opcional)">'}
    <div class="qEmis"><label for="qEmissao">Emissão (opcional)</label><input id="qEmissao" type="date" min="${mm.ini}" max="${mm.fim}" value="${mm.sugestao}"></div>
    <div id="qVelha"></div>`;
  const avisa = () => {
    const em = $('#qEmissao').value, envio = S.lote && S.lote.data;
    let t = em ? textoVelha(envio, em) : '';
    if (!em && envio && mm.fim < envio && diasEntre(mm.fim, envio) > VELHA) t = `Nota velha: é de ${pad(i.mes)}/${i.ano}, mais de ${VELHA} dias antes do envio.`;
    $('#qVelha').innerHTML = t ? `<div class="note warn">${esc(t)}</div>` : '';
  };
  $('#qEmissao').onchange = avisa; $('#qEmissao').oninput = avisa; avisa();
  $('#qPula').onclick = () => { Q.pend = null; qMsg('Aponte para o código de barras'); qDesenha(); };
  $('#qOk').onclick = qSalva;
  $('#qValor').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); qSalva(); } };
  const qf = $('#qForn'); if (qf) qf.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); qSalva(); } };
  $('#qValor').focus();
}
async function gravaNota(info, chave, v, em, fn, obs) {
  const forn = (S.fornecedores[info.cnpj] && S.fornecedores[info.cnpj].nome) || fn;
  if (fn && !S.fornecedores[info.cnpj]) await S.db.doc('fornecedores/' + info.cnpj).set({nome: fn, cnpj: info.cnpj, criadoEm: Date.now()});
  await S.db.doc('lotes/' + S.loteId).update({notas: {[chave]: {numero: info.numero, serie: info.serie, cnpj: info.cnpj, uf: info.uf, fornecedor: forn, valor: v, emissao: em, obs: obs || '', por: S.uid || '', em: Date.now()}}, hist: H(`Lançou a nota ${info.numero} (${reais(v)})`)});
}
async function qSalva() {
  const p = Q.pend; if (!p || salvando) return;
  const v = centavos($('#qValor').value), em = $('#qEmissao').value, qf = $('#qForn'), fn = qf ? qf.value.trim() : '';
  if (!(v > 0)) { toast('Digite o valor da nota.'); $('#qValor').focus(); return; }
  if (procuraDup(p.chave)) { Q.pend = null; qRecebe(p.chave); return; }
  salvando = true; $('#qOk').disabled = true;
  // no modo foto já abre a câmera para a próxima, no mesmo toque
  if (Q.modo === 'foto') $('#fFoto').click();
  try {
    await gravaNota(p.info, p.chave, v, em, fn, '');
    Q.ultima = `Nota ${esc(p.info.numero)} salva · ${esc(reais(v))}`;
    S.ultima = {k: p.chave, numero: p.info.numero, lote: S.loteId, p: Promise.resolve()};
    if (Q.pend === p) Q.pend = null;
    qMsg('Salva! Aponte para a próxima nota.');
    if (Q.aberto) qDesenha();
  } catch (e) { falhou(e); const b = $('#qOk'); if (b) b.disabled = false; }
  salvando = false;
}
function msg(html, cls) { const m = $('#fMsg'); if (m) m.innerHTML = html ? `<div class="note ${cls}">${html}</div>` : ''; }
function ligaForm() {
  $('#fCam').onclick = () => abreLeitor();
  $('#fGalBtn').onclick = () => $('#fGal').click();
  $('#fMultiBtn').onclick = () => $('#fMulti').click();
  $('#fRefaz').onchange = e => { const f = e.target.files[0]; e.target.value = ''; refazFoto(f); };
  $('#fMulti').onchange = e => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) lerVarias(fs); };
  desenhaFila();
  const fl = $('#fLive'); if (fl) fl.onclick = () => { setModo('live'); fl.remove(); abreLeitor(); };
  const ler = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    const b = $('#fCam'); b.disabled = true; if (Q.aberto) qDesenha('<span class="spin"></span> Lendo o código de barras…', 'warn'); else msg('<span class="spin"></span> Lendo o código de barras…', 'warn');
    let k = null; try { k = await NFScan.fromFile(f); } catch (er) { console.warn(er); }
    b.disabled = false;
    if (Q.aberto) { if (k) { qRecebe(k); } else qDesenha('Não consegui ler o código. Tire outra foto mais de perto, sem reflexo.', 'err'); return; }
    if (!k) { msg('Não consegui ler o código. Tente outra foto mais de perto e sem reflexo, ou digite os 44 números da chave.', 'err'); return; }
    achou(k);
  };
  $('#fFoto').onchange = ler; $('#fGal').onchange = ler;
  $('#fChave').oninput = () => atualizaChave();
  $('#fChave').onkeydown = e => {
    if (e.key !== 'Enter') return; e.preventDefault();
    const n = e.target.value.replace(/\D/g, '').length;
    if (n && n < 44) { bipe(); msg(`Leitura incompleta (${n} de 44 números). Leia a nota de novo.`, 'err'); e.target.value = ''; $('#fDados').innerHTML = ''; }
  };
}
const adicionando = new Set();
function atualizaChave() {
  const inp = $('#fChave'), raw = inp.value.replace(/\D/g, '');
  const box = $('#fDados');
  if (raw.length < 44) { box.innerHTML = raw.length ? `<p class="muted" style="margin:0">${raw.length} de 44 números</p>` : ''; return; }
  box.innerHTML = '';
  if (raw.length > 44 || !NFScan.dvOk(raw)) { bipe(); msg('Essa chave não confere (dígito verificador errado). Leia de novo ou confira os números.', 'err'); inp.select(); return; }
  const dup = procuraDup(raw);
  if (dup || adicionando.has(raw)) {
    bipe();
    msg(dup ? `Nota <b>${esc(dup.n.numero)}</b> já lançada${dup.id === S.loteId ? ' neste lote' : ` no lote de ${esc(br(dup.l.data))}, motorista ${esc(dup.l.motoristaNome)}`}.` : 'Essa nota acabou de ser lida.', 'err');
    inp.value = ''; return;
  }
  inp.value = ''; adicionaRapida(raw);
}
// leitor USB / chave digitada: a nota aparece na lista na hora; o banco é gravado por trás, sem esperar
function adicionaRapida(k) {
  const i = NFScan.parse(k), lote = S.loteId; adicionando.add(k); bipe();
  const forn = (S.fornecedores[i.cnpj] && S.fornecedores[i.cnpj].nome) || '';
  msg(`<span style="display:flex;gap:10px;align-items:center"><span style="flex:1">✓ Nota <b>${esc(i.numero)}</b> adicionada${forn ? ' · ' + esc(fornNome({cnpj: i.cnpj})) : ' · fornecedor novo'}. Pode ler a próxima.</span><button class="btn sm" id="fDesf">Desfazer</button></span>`, 'ok');
  const fd = $('#fDesf'); if (fd) { fd.onmousedown = e => e.preventDefault(); fd.onclick = desfazUltima; } // não tira o foco do campo do leitor
  const pr = S.db.doc('lotes/' + lote).update({notas: {[k]: {numero: i.numero, serie: i.serie, cnpj: i.cnpj, uf: i.uf, fornecedor: forn, valor: null, emissao: '', obs: '', por: S.uid || '', em: Date.now()}}, hist: H(`Lançou a nota ${i.numero} (sem valor ainda)`)})
    .catch(e => { falhou(e); msg(`A nota ${esc(i.numero)} não foi salva. Leia de novo.`, 'err'); })
    .finally(() => adicionando.delete(k));
  S.ultima = {k, numero: i.numero, lote, p: pr.catch(() => {})};
}
// tira a última nota lida (leu a nota errada)
async function desfazUltima() {
  const u = S.ultima; if (!u) return; S.ultima = null;
  msg('', ''); if (Q.ultima) { Q.ultima = ''; if (Q.aberto && !Q.pend) qDesenha(); }
  await u.p;
  S.db.doc('lotes/' + u.lote).update({notas: {[u.k]: null}, hist: H(`Desfez a leitura da nota ${u.numero}`)}).then(() => toast(`Nota ${u.numero} tirada do lote.`)).catch(falhou);
  const f = $('#fChave'); if (f && !Q.aberto) f.focus();
}
/* ---------- várias notas de uma vez ---------- */
let fila = [], lendo = null;
async function lerVarias(files) {
  if (lendo) { toast('Espere terminar a leitura das fotos anteriores.'); return; }
  lendo = {feitas: 0, total: files.length}; desenhaFila();
  for (const f of files) {
    let k = null; try { k = await NFScan.fromFile(f); } catch (e) { console.warn(e); }
    const it = {id: Math.random().toString(36).slice(2), foto: f.name || 'foto', chave: k, valor: '', forn: ''};
    if (k) { it.info = NFScan.parse(k); it.emissao = mesDe(it.info).sugestao; } else it.url = URL.createObjectURL(f);
    fila.push(it); lendo.feitas++; desenhaFila();
  }
  lendo = null; desenhaFila();
  const v = document.querySelector('#fila input[data-c="valor"]'); if (v) v.focus();
}
function velhaItem(it) {
  const envio = S.lote && S.lote.data; if (!envio || !it.info) return '';
  let t = it.emissao ? textoVelha(envio, it.emissao) : '';
  if (!it.emissao) { const fim = mesDe(it.info).fim; if (fim < envio && diasEntre(fim, envio) > VELHA) t = `Nota velha: é de ${pad(it.info.mes)}/${it.info.ano}, mais de ${VELHA} dias antes do envio.`; }
  return t ? `<div class="note warn" style="padding:6px 10px;font-size:14px">${esc(t)}</div>` : '';
}
let refazId = null;
function resolveItem(it, k) {
  it.chave = k; it.info = NFScan.parse(k); it.emissao = mesDe(it.info).sugestao;
  if (it.url) { URL.revokeObjectURL(it.url); it.url = null; }
  desenhaFila();
  const v = document.querySelector(`#fila input[data-i="${it.id}"][data-c="valor"]`); if (v) v.focus();
}
async function refazFoto(f) {
  const it = fila.find(o => o.id === refazId); refazId = null; if (!it || !f) return;
  toast('Lendo a nova foto…');
  let k = null; try { k = await NFScan.fromFile(f); } catch (e) {}
  if (k) { try { navigator.vibrate && navigator.vibrate(80); } catch (e) {} resolveItem(it, k); toast('Pronto, nota ' + it.info.numero + ' lida.'); }
  else toast('Ainda não consegui ler. Tente mais de perto ou digite a chave.');
}
function estadoItem(it) {
  if (!it.chave) return {t: 'erro', m: 'Não consegui ler o código desta foto. Tire outra mais de perto ou digite a chave lá em cima.'};
  const d = procuraDup(it.chave); if (d) return {t: 'dup', m: `Nota ${d.n.numero} já lançada no lote de ${br(d.l.data)} (${d.l.motoristaNome}).`};
  if (fila.find(o => o.chave === it.chave) !== it) return {t: 'dup', m: 'Foto repetida: essa nota já está na lista.'};
  return {t: 'ok'};
}
function desenhaFila() {
  const box = $('#fila'); if (!box) return;
  if (!fila.length && !lendo) { box.innerHTML = ''; return; }
  const oks = fila.filter(it => estadoItem(it).t === 'ok');
  const fornNovo = {};
  box.innerHTML = `<div class="stackv" style="border-top:2px solid var(--line);padding-top:12px"><h3>Notas lidas das fotos${lendo ? ` <span class="muted">(lendo ${lendo.feitas + 1} de ${lendo.total}…)</span> <span class="spin"></span>` : ''}</h3>
    ${fila.map(it => {
      const e = estadoItem(it);
      if (e.t === 'erro') return `<div class="note err stackv"><div style="display:flex;gap:10px;align-items:center">${it.url ? `<img src="${esc(it.url)}" alt="" style="width:64px;height:64px;object-fit:cover;border-radius:8px">` : ''}<span style="flex:1"><b>Não lida.</b> As outras continuam normais. Refaça a foto ou digite a chave.</span></div>
        <input data-i="${it.id}" data-c="chave" class="key" inputmode="numeric" placeholder="Digite os 44 números da chave" value="${esc(it.digitada || '')}">
        <div class="row"><button class="btn sm" data-rf="${it.id}">Refazer foto</button><button class="btn ghost sm" data-fx="${it.id}">Tirar da lista</button></div></div>`;
      if (e.t !== 'ok') return `<div class="note warn" style="display:flex;gap:8px;align-items:center"><span style="flex:1">${it.info ? '<b>' + esc(it.info.numero) + '</b> · ' : ''}${esc(e.m)}</span><button class="btn ghost sm" data-fx="${it.id}">Tirar</button></div>`;
      const fr = S.fornecedores[it.info.cnpj], pedir = !fr && !fornNovo[it.info.cnpj]; if (!fr) fornNovo[it.info.cnpj] = 1;
      const mm = mesDe(it.info);
      return `<div class="parsed" style="grid-template-columns:minmax(0,1fr) minmax(0,1fr)"><div><span>Nota nº ${esc(it.info.numero)} · série ${esc(it.info.serie)}</span><b>${fr ? esc(fr.nome) : esc(fmtCnpj(it.info.cnpj))}</b></div><div style="text-align:right"><button class="btn ghost sm" data-fx="${it.id}">Tirar</button></div>
        ${pedir ? `<div style="grid-column:1/-1"><label>Nome do fornecedor novo</label><input data-i="${it.id}" data-c="forn" maxlength="80" value="${esc(it.forn)}"></div>` : ''}
        <div><label>Valor (R$)</label><input data-i="${it.id}" data-c="valor" inputmode="decimal" placeholder="0,00" value="${esc(it.valor)}"></div>
        <div><label>Emissão</label><input data-i="${it.id}" data-c="emissao" type="date" min="${mm.ini}" max="${mm.fim}" value="${esc(it.emissao || '')}"></div>
        <div style="grid-column:1/-1" data-velha="${it.id}">${velhaItem(it)}</div></div>`;
    }).join('')}
    ${oks.length ? `<button class="btn pri big" id="filaSalva">Salvar ${oks.length} nota${oks.length === 1 ? '' : 's'} no lote</button>` : ''}
    ${!lendo ? '<button class="btn ghost sm" id="filaLimpa">Limpar a lista</button>' : ''}</div>`;
  box.querySelectorAll('[data-fx]').forEach(b => b.onclick = () => { fila = fila.filter(it => it.id !== b.dataset.fx); desenhaFila(); });
  box.querySelectorAll('input[data-i]').forEach(inp => {
    inp.oninput = () => {
      const it = fila.find(o => o.id === inp.dataset.i); if (!it) return;
      if (inp.dataset.c === 'chave') { it.digitada = inp.value; const d = inp.value.replace(/\D/g, ''); if (d.length === 44) { if (NFScan.dvOk(d)) { resolveItem(it, d); } else toast('Essa chave não confere. Confira os números.'); } return; }
      it[inp.dataset.c] = inp.value;
      if (inp.dataset.c === 'emissao') { const e = box.querySelector(`[data-velha="${it.id}"]`); if (e) e.innerHTML = velhaItem(it); }
    };
    if (inp.dataset.c === 'valor') inp.onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); const all = [...box.querySelectorAll('input[data-c="valor"]')], i = all.indexOf(inp); if (all[i + 1]) all[i + 1].focus(); else inp.blur(); } };
  });
  box.querySelectorAll('[data-rf]').forEach(b => b.onclick = () => { refazId = b.dataset.rf; $('#fRefaz').click(); });
  const sv = $('#filaSalva'); if (sv) sv.onclick = salvaFila;
  const lp = $('#filaLimpa'); if (lp) lp.onclick = () => { fila = []; desenhaFila(); };
}
async function salvaFila() {
  const oks = fila.filter(it => estadoItem(it).t === 'ok');
  const prontas = [], faltando = [];
  oks.forEach(it => { const v = centavos(it.valor); (v > 0 ? prontas : faltando).push(it); });
  if (!prontas.length) { toast('Digite o valor das notas.'); return; }
  const nomes = {}; oks.forEach(it => { if (it.forn && it.forn.trim()) nomes[it.info.cnpj] = it.forn.trim(); });
  const notas = {};
  prontas.forEach(it => { const i = it.info; notas[it.chave] = {numero: i.numero, serie: i.serie, cnpj: i.cnpj, uf: i.uf, fornecedor: (S.fornecedores[i.cnpj] && S.fornecedores[i.cnpj].nome) || nomes[i.cnpj] || '', valor: centavos(it.valor), emissao: it.emissao || '', por: S.uid || '', em: Date.now()}; });
  const b = $('#filaSalva'); b.disabled = true;
  try {
    for (const c in nomes) if (!S.fornecedores[c]) await S.db.doc('fornecedores/' + c).set({nome: nomes[c], cnpj: c, criadoEm: Date.now()});
    const hh = {}; prontas.forEach(it => Object.assign(hh, H(`Lançou a nota ${it.info.numero} (${reais(centavos(it.valor))})`)));
    await S.db.doc('lotes/' + S.loteId).update({notas, hist: hh});
    const ids = new Set(prontas.map(it => it.id));
    fila = fila.filter(it => !ids.has(it.id) && estadoItem(it).t === 'ok');
    toast(`${prontas.length} nota${prontas.length === 1 ? '' : 's'} salva${prontas.length === 1 ? '' : 's'}.` + (faltando.length ? ` Faltam ${faltando.length} sem valor.` : ''));
  } catch (e) { falhou(e); }
  desenhaFila();
}
function limpaForm() { form = {chave: '', info: null, dup: null}; $('#fChave').value = ''; $('#fDados').innerHTML = ''; msg('', ''); }
let salvando = false;
async function salvaNota(proxima) {
  if (salvando || !form.info) return;
  const v = centavos($('#fValor').value), em = $('#fEmissao').value, fn = $('#fForn') ? $('#fForn').value.trim() : '';
  if (!(v > 0)) { toast('Digite o valor da nota.'); $('#fValor').focus(); return; }
  const dup = procuraDup(form.chave); if (dup) { atualizaChave(); return; }
  const i = form.info, chave = form.chave;
  salvando = true; $('#fSalva').disabled = true; $('#fSalvaProx').disabled = true;
  // abre o leitor já no mesmo toque, enquanto a nota é salva em segundo plano
  if (proxima) abreLeitor();
  try {
    await gravaNota(i, chave, v, em, fn, ($('#fObs') && $('#fObs').value.trim()) || '');
    toast(`Nota ${i.numero} salva: ${reais(v)}`);
    if (!$('#fChave').value || $('#fChave').value.replace(/\D/g, '') === chave) limpaForm();
    if (!proxima) $('#fChave').focus();
  } catch (e) { falhou(e); ['#fSalva', '#fSalvaProx'].forEach(q => { const b = $(q); if (b) b.disabled = false; }); }
  salvando = false;
}

/* ---------- importar a "Relação de fornecedores" do sistema da loja (PDF ou texto) ---------- */
const cnpjOk = c => {
  if (!/^\d{14}$/.test(c) || /^(\d)\1+$/.test(c)) return false;
  const dv = (b, w) => { const r = [...b].reduce((s, x, i) => s + +x * w[i], 0) % 11; return r < 2 ? 0 : 11 - r; };
  const w1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  return dv(c.slice(0, 12), w1) === +c[12] && dv(c.slice(0, 13), [6, ...w1]) === +c[13];
};
async function linhasDoPdf(file, prog) {
  const pdfjs = await import(new URL('pdfjs/pdf.min.mjs', location.href).href);
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs/pdf.worker.min.mjs', location.href).href;
  const doc = await pdfjs.getDocument({data: await file.arrayBuffer()}).promise, linhas = [];
  for (let p = 1; p <= doc.numPages; p++) {
    prog(p, doc.numPages);
    const tc = await (await doc.getPage(p)).getTextContent(), porY = {};
    tc.items.forEach(it => { if (!it.str) return; const y = Math.round(it.transform[5] / 2); (porY[y] = porY[y] || []).push(it); });
    Object.keys(porY).sort((a, b) => b - a).forEach(y => linhas.push(porY[y].sort((a, b) => a.transform[4] - b.transform[4]).map(i => i.str).join(' ')));
  }
  return linhas;
}
async function importaRelacao(file) {
  const ehPdf = /pdf$/i.test(file.type) || /\.pdf$/i.test(file.name);
  toast('Lendo a relação de fornecedores…');
  let linhas;
  try { linhas = ehPdf ? await linhasDoPdf(file, (p, n) => { if (p % 10 === 1) toast(`Lendo a página ${p} de ${n}…`); }) : (await file.text()).split(/\r?\n/); }
  catch (e) { console.warn(e); toast('Não consegui ler esse arquivo.'); return; }
  // linha: CÓDIGO  NOME  CNPJ  ...  (um CNPJ pode aparecer várias vezes: impostos, salários etc. — fica o nome que parece de empresa)
  const rx = /^\s*(\d+)\s+(.+?)\s+(\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})(\s|$)/;
  const RUIM = /^(COFINS|PIS|ICMS|FGTS|SALARIO|SEG|ALUGUEL|DESPESA|DIARIA|IMPOSTO|INSS|INNS|JUROS|GUIA|REFEICAO|PEDAGIO|VALE|OUTROS|PAGAMENTO|SANEPAR|COPEL|METAS|NOTINHAS|PREDIO|ANTHROPIC|FILIAL|IPTU|IRRF|TAXA|MULTA|EMPRESTIMO|TARIFA|DARF|SIMPLES|ISS|IPVA|LUZ|AGUA|ENERGIA|TELEFONE|INTERNET|ADIANTAMENTO)/;
  const BOM = /(LTDA|LTD|S\/A|S\.A|EIRELI|\bME\b|IND|COM|DISTR|ALIMENT|ATACAD)/;
  const nota = n => (RUIM.test(n) ? -5 : 0) + (BOM.test(n) ? 2 : 0);
  const base = {}; let lidas = 0;
  linhas.forEach(l => {
    const m = l.match(rx); if (!m) return;
    const c = m[3].replace(/\D/g, ''); if (!cnpjOk(c)) return; lidas++;
    const nm = m[2].replace(/\s+/g, ' ').trim();
    if (!base[c] || nota(nm) > nota(base[c][0])) base[c] = [nm, m[1]];
  });
  const n = Object.keys(base).length;
  if (n < 10) { toast('Não achei fornecedores nesse arquivo. Use o PDF "Relação de fornecedores" do sistema.'); return; }
  if (!(await confirmar(`Achei ${n.toLocaleString('pt-BR')} fornecedores com CNPJ válido. Carregar no app? Os nomes que vocês já cadastraram aqui continuam valendo.`, 'Carregar'))) return;
  try { await S.db.doc('base/fornecedores').set(base); S.fornBase = base; juntaForn(); render(); toast(`${n.toLocaleString('pt-BR')} fornecedores carregados.`); }
  catch (e) { falhou(e); }
}

/* ---------- PDF ---------- */
async function salvaArquivo(nomeArq, blob) {
  if (!S.dl) { toast('Baixar arquivos não está disponível nesta tela. Abra o app no navegador.'); return; }
  try { await S.dl.save({filename: nomeArq, data: blob}); }
  catch (e) { if (e && e.code === 'declined') return; toast(e && e.code === 'host_unavailable' ? 'Este aplicativo não salva arquivos. Abra o link no navegador.' : 'Não foi possível baixar o arquivo.'); }
}
function novoPdf(titulo, sub) {
  const doc = new jspdf.jsPDF({unit: 'mm', format: 'a4'});
  doc.setFillColor(185, 28, 28); doc.rect(0, 0, 210, 26, 'F');
  let x = 14;
  if (S.logoData) { try { doc.setFillColor(255, 255, 255); doc.roundedRect(12, 3, 20, 20, 2, 2, 'F'); doc.addImage(S.logoData, S.logoData.startsWith('data:image/png') ? 'PNG' : 'JPEG', 13, 4, 18, 18); x = 37; } catch (e) { console.warn(e); } }
  doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.text(titulo, x, 12);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.text(nomeLoja(), x, 19);
  doc.setFontSize(8); doc.text('Gerado em ' + new Date().toLocaleString('pt-BR'), 196, 19, {align: 'right'});
  doc.setTextColor(20); doc.setFontSize(11); let y = 35; sub.forEach(s => { doc.text(s, 14, y); y += 6; });
  return {doc, y};
}
function rodape(doc) { const n = doc.getNumberOfPages(); for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(120); doc.text(`Página ${i} de ${n}`, 196, 290, {align: 'right'}); } }
async function pdfLote(id, l) {
  const ns = notasDe(l), nm = await nomesDe([l.criadoPor, ...ns.map(n => n.por)]), por = nm[l.criadoPor];
  const {doc, y} = novoPdf('Lote de notas enviadas ao CD', [`Data do envio: ${br(l.data)} (${diaSem(l.data)})`, `Motorista: ${l.motoristaNome}${l.cidadeNome ? ' · Cidade: ' + l.cidadeNome : ''}`, `${por ? 'Aberto por ' + por : ''}${l.obs ? (por ? ' · ' : '') + l.obs : ''}`]);
  doc.autoTable({startY: y + 2, head: [['#', 'Nota', 'Série', 'Fornecedor', 'CNPJ', 'Emissão', 'Lançada por', 'Valor']],
    body: ns.map((n, i) => [i + 1, n.numero, n.serie, fornNome(n) + (n.obs ? '\nObs: ' + n.obs : ''), fmtCnpj(n.cnpj), br(n.emissao), nm[n.por] || '', reais(n.valor)]),
    foot: [['', '', '', `Total: ${ns.length} nota${ns.length === 1 ? '' : 's'}`, '', '', '', reais(totalDe(l))]],
    headStyles: {fillColor: [27, 21, 22]}, footStyles: {fillColor: [255, 210, 63], textColor: 20}, styles: {fontSize: 8.5},
    columnStyles: {0: {halign: 'right', cellWidth: 8}, 7: {halign: 'right'}}});
  let yy = doc.lastAutoTable.finalY + 26; if (yy > 270) { doc.addPage(); yy = 40; }
  doc.setDrawColor(80); doc.line(14, yy, 94, yy); doc.line(116, yy, 196, yy);
  doc.setFontSize(9); doc.setTextColor(20);
  doc.text('Responsável pelas notas (loja)', 14, yy + 5); if (por) doc.text(por, 14, yy + 10);
  doc.text('Motorista responsável por levar as notas', 116, yy + 5); doc.setFont('helvetica', 'bold'); doc.text(l.motoristaNome || '', 116, yy + 10); doc.setFont('helvetica', 'normal');
  rodape(doc);
  await salvaArquivo(`lote-${l.data}-${(l.motoristaNome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '-').toLowerCase()}.pdf`, doc.output('blob'));
}

/* ---------- Excel ---------- */
async function linhasXls(ls, filtro) {
  const nm = await nomesDe(ls.flatMap(l => notasDe(l).map(n => n.por)));
  const rows = [];
  ls.forEach(l => notasDe(l).forEach(n => { if (!filtro || notaOk(filtro, n)) rows.push({'Data do envio': br(l.data), 'Cidade': l.cidadeNome || '', 'Motorista': l.motoristaNome, 'Nota': +n.numero, 'Série': n.serie ? +n.serie : '', 'Fornecedor': fornNome(n), 'Observação': n.obs || '', 'CNPJ': fmtCnpj(n.cnpj), 'Emissão': br(n.emissao), 'Valor (R$)': (n.valor || 0) / 100, 'Lançada por': nm[n.por] || '', 'Dias da emissão ao envio': idade(l.data, n.emissao), 'Nota velha': idade(l.data, n.emissao) > VELHA ? 'SIM' : '', 'Chave de acesso': ehChave(n.chave) ? n.chave : ''}); }));
  return rows;
}
async function baixaXls(rows, nomeArq, ag) {
  if (!window.XLSX) { toast('O Excel ainda está carregando. Tente de novo.'); return; }
  const ws = XLSX.utils.json_to_sheet(rows);
  const total = rows.reduce((s, r) => s + r['Valor (R$)'], 0);
  XLSX.utils.sheet_add_aoa(ws, [['', '', '', '', '', 'TOTAL (' + rows.length + ' notas)', '', '', '', Math.round(total * 100) / 100]], {origin: -1});
  ws['!cols'] = [{wch: 12}, {wch: 16}, {wch: 18}, {wch: 9}, {wch: 6}, {wch: 28}, {wch: 24}, {wch: 20}, {wch: 11}, {wch: 12}, {wch: 16}, {wch: 10}, {wch: 10}, {wch: 48}];
  const ref = XLSX.utils.decode_range(ws['!ref']);
  for (let r = 1; r <= ref.e.r; r++) { const c = ws[XLSX.utils.encode_cell({r, c: 9})]; if (c) c.z = '#,##0.00'; }
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Notas');
  if (ag) {
    const wf = XLSX.utils.json_to_sheet(ag.porForn.map(f => ({'Fornecedor': f.nome, 'CNPJ': fmtCnpj(f.cnpj), 'Notas': f.n, 'Valor (R$)': f.v / 100})));
    wf['!cols'] = [{wch: 30}, {wch: 20}, {wch: 8}, {wch: 14}];
    const wm = XLSX.utils.json_to_sheet(ag.porMot.map(([m, x]) => ({'Motorista': m, 'Lotes': x.lotes, 'Notas': x.n, 'Valor (R$)': x.v / 100})));
    wm['!cols'] = [{wch: 24}, {wch: 8}, {wch: 8}, {wch: 14}];
    XLSX.utils.book_append_sheet(wb, wf, 'Por fornecedor'); XLSX.utils.book_append_sheet(wb, wm, 'Por motorista');
    if (ag.porCid.length > 1) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(ag.porCid.map(([c, x]) => ({'Cidade': c, 'Notas': x.n, 'Valor (R$)': x.v / 100}))), 'Por cidade');
  }
  const buf = XLSX.write(wb, {type: 'array', bookType: 'xlsx'});
  await salvaArquivo(nomeArq, new Blob([buf]));
}
async function xlsLote(l) { await baixaXls(await linhasXls([l]), `lote-${l.data}-${(l.motoristaNome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '-').toLowerCase()}.xlsx`); }

function ordenavel(root) {
  root.querySelectorAll('table.sort').forEach(t => {
    t.querySelectorAll('thead th').forEach((th, i) => {
      th.tabIndex = 0; th.classList.add('ord'); th.title = 'Ordenar';
      const f = () => {
        const asc = th.dataset.dir !== 'asc'; t.querySelectorAll('thead th').forEach(x => { delete x.dataset.dir; x.removeAttribute('aria-sort'); });
        th.dataset.dir = asc ? 'asc' : 'desc'; th.setAttribute('aria-sort', asc ? 'ascending' : 'descending');
        const val = td => { const tx = (td && td.textContent || '').trim(); const num = tx.replace(/R\$|%|\s/g, '').replace(/\./g, '').replace(',', '.'); return /^-?\d+(\.\d+)?$/.test(num) ? parseFloat(num) : tx.toLowerCase(); };
        const tb = t.tBodies[0]; [...tb.rows].sort((a, b) => { const x = val(a.cells[i]), y = val(b.cells[i]); return (x > y ? 1 : x < y ? -1 : 0) * (asc ? 1 : -1); }).forEach(r => tb.appendChild(r));
      };
      th.onclick = f; th.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f(); } };
    });
    // no celular o cabeçalho some: barra de botões para ordenar
    if (!t.previousElementSibling || !t.previousElementSibling.classList.contains('ordbar')) {
      const bar = document.createElement('div'); bar.className = 'ordbar';
      bar.innerHTML = '<span class="muted">Ordenar:</span>' + [...t.querySelectorAll('thead th')].map((th, i) => `<button class="btn sm" data-oi="${i}">${esc(th.textContent.replace(/[▲▼]/g, '').trim())}</button>`).join('');
      bar.querySelectorAll('[data-oi]').forEach(b => b.onclick = () => t.querySelectorAll('thead th')[+b.dataset.oi].click());
      t.parentNode.insertBefore(bar, t);
    }
  });
}

/* ---------- tela: relatórios ---------- */
function vRel() {
  const r = S.rel || (S.rel = {de: hoje(), ate: hoje(), mot: '', dados: null, carregando: false, p: 'hoje'});
  const temCid = Object.keys(S.cidades).length > 0, nEsp = [r.forn, r.num, r.val].filter(Boolean).length;
  const PER = [['hoje', 'Hoje'], ['ontem', 'Ontem'], ['7', '7 dias'], ['mes', 'Este mês'], ['mesant', 'Mês passado'], ['tudo', 'Todo o período']];
  $('#view').innerHTML = `<section class="card relFiltro"><h2>Relatórios</h2>
    <div class="chips" role="group" aria-label="Período">${PER.map(([k, t]) => `<button class="chip${r.p === k ? ' on' : ''}" data-p="${k}" aria-pressed="${r.p === k}">${t}</button>`).join('')}</div>
    <div class="relCampos">
      <div><label for="rDe">De</label><input id="rDe" type="date" value="${esc(r.de)}"></div>
      <div><label for="rAte">Até</label><input id="rAte" type="date" value="${esc(r.ate)}"></div>
      ${temCid ? `<div><label for="rCid">Cidade</label><select id="rCid">${opcoesCid(r.cid === undefined ? cidadeAtual() : r.cid, true)}</select></div>` : ''}
      <div><label for="rMot">Motorista</label><select id="rMot"><option value="">Todos</option>${Object.entries(S.motoristas).sort((a, b) => a[1].nome.localeCompare(b[1].nome)).map(([id, m]) => `<option value="${esc(id)}"${id === r.mot ? ' selected' : ''}>${esc(m.nome)}</option>`).join('')}</select></div>
    </div>
    <details class="maisF"${nEsp ? ' open' : ''}><summary>Procurar fornecedor, número ou valor de nota${nEsp ? ` <span class="pill open">${nEsp} filtro${nEsp === 1 ? '' : 's'}</span>` : ''}</summary>
      <div class="relCampos esp">
        <div class="larga"><label for="rForn">Fornecedor (nome ou CNPJ)</label><input id="rForn" list="rFornL" autocomplete="off" placeholder="Todos" value="${esc(r.forn ? fornRotulo(r.forn) : '')}"><datalist id="rFornL">${fornUsados().sort((a, b) => a[1].nome.localeCompare(b[1].nome)).map(([c]) => `<option value="${esc(fornRotulo(c))}">`).join('')}</datalist></div>
        <div><label for="rNum">Número da nota</label><input id="rNum" inputmode="numeric" autocomplete="off" placeholder="Todas" value="${esc(r.num || '')}"></div>
        <div><label for="rVal">Valor exato (R$)</label><input id="rVal" inputmode="decimal" autocomplete="off" placeholder="Todos" value="${r.val ? esc(reais(r.val)) : ''}"></div>
      </div>
      ${nEsp ? '<button class="btn ghost sm" id="rLimpa">Limpar estes filtros</button>' : ''}
    </details>
    <button class="btn pri" id="rBtn">Ver relatório</button>
  </section>
  <div id="rOut"></div>
  ${Object.keys(S.fech).length ? `<details class="card fechados"><summary><b>Meses fechados</b> <span class="muted">(${Object.keys(S.fech).length})</span></summary><div class="scroll"><table class="stack sort"><thead><tr><th>Mês</th><th class="n">Lotes</th><th class="n">Notas</th><th class="n">Valor</th><th>Fechado em</th></tr></thead><tbody>${Object.values(S.fech).sort((a, b) => b.mes.localeCompare(a.mes)).map(f => `<tr><td><b>${esc(NOMES_MES[+f.mes.slice(5) - 1])} de ${esc(f.mes.slice(0, 4))}</b></td><td class="n">${f.lotes}</td><td class="n">${f.notas}</td><td class="n">${esc(reais(f.valor))}</td><td>${esc(new Date(f.em).toLocaleDateString('pt-BR'))}${f.porNome ? ' · ' + esc(f.porNome) : ''}</td></tr>`).join('')}</tbody></table></div></details>` : ''}`;
  ordenavel($('#view'));
  const marca = () => document.querySelectorAll('.chip[data-p]').forEach(c => { const on = c.dataset.p === r.p; c.classList.toggle('on', on); c.setAttribute('aria-pressed', on); });
  const busca = async (tudo) => {
    tudo = tudo === true;
    r.de = $('#rDe').value; r.ate = $('#rAte').value; r.mot = $('#rMot').value; r.forn = acharForn($('#rForn').value); if (r.forn === null) { r.forn = ''; return toast('Fornecedor ou CNPJ não encontrado.'); } r.cid = $('#rCid') ? $('#rCid').value : '';
    { const d = $('#rNum').value.replace(/\D/g, ''); r.num = d && +d ? String(+d) : ''; const vt = $('#rVal').value.trim(), v = vt ? centavos(vt) : 0; if (vt && !(v > 0)) return toast('Confira o valor.'); r.val = v || 0; }
    if (!tudo && (!r.de || !r.ate || r.de > r.ate)) return toast('Confira as datas.');
    $('#rOut').innerHTML = '<div class="empty"><span class="spin"></span></div>';
    try {
      let q = tudo ? S.db.collection('lotes') : S.db.collection('lotes').where('data', '>=', r.de).where('data', '<=', r.ate);
      if (r.mot) q = q.where('motoristaId', '==', r.mot);
      if (r.cid) q = q.where('cidadeId', '==', r.cid);
      r.ant = null;
      const pa = tudo ? null : periodoAnterior(r.de, r.ate);
      let qa = pa && S.db.collection('lotes').where('data', '>=', pa.de).where('data', '<=', pa.ate);
      if (qa && r.mot) qa = qa.where('motoristaId', '==', r.mot);
      if (qa && r.cid) qa = qa.where('cidadeId', '==', r.cid);
      const pAnt = qa ? qa.get().then(sa => ({...pa, dados: sa.docs.map(d => ({id: d.id, ...d.data()})).filter(l => !l.excluido)})).catch(e => { console.warn('anterior', e); return null; }) : Promise.resolve(null);
      const s = await q.get(); r.ant = await pAnt; r.dados = s.docs.map(d => ({id: d.id, ...d.data()})).filter(l => !l.excluido).sort((a, b) => a.data.localeCompare(b.data) || (a.criadoEm || 0) - (b.criadoEm || 0));
      if (tudo) { r.de = r.dados.length ? r.dados[0].data : hoje(); r.ate = r.dados.length && r.dados[r.dados.length - 1].data > hoje() ? r.dados[r.dados.length - 1].data : hoje(); $('#rDe').value = r.de; $('#rAte').value = r.ate; }
      desenhaRel();
    } catch (e) { console.warn(e); $('#rOut').innerHTML = '<div class="note err">Não foi possível buscar. Tente de novo.</div>'; }
  };
  $('#rBtn').onclick = () => busca(r.p === 'tudo');
  ['rDe', 'rAte'].forEach(id => $('#' + id).onchange = () => { r.p = ''; marca(); });
  const lp = $('#rLimpa'); if (lp) lp.onclick = () => { $('#rForn').value = $('#rNum').value = $('#rVal').value = ''; busca(r.p === 'tudo').then(vRel); };
  document.querySelectorAll('.chip[data-p]').forEach(b => b.onclick = () => {
    const h = hoje(), p = b.dataset.p; let de = h, ate = h;
    r.p = p; marca();
    if (p === 'tudo') return busca(true);
    if (p === 'ontem') de = ate = addDias(h, -1);
    else if (p === '7') de = addDias(h, -6);
    else if (p === 'mes') de = h.slice(0, 8) + '01';
    else if (p === 'mesant') { ate = addDias(h.slice(0, 8) + '01', -1); de = ate.slice(0, 8) + '01'; }
    $('#rDe').value = de; $('#rAte').value = ate; busca();
  });
  if (r.dados) desenhaRel(); else busca();
}
// período anterior do mesmo tamanho (mês inteiro → mês anterior; "este mês" → mesmo trecho do mês passado)
function periodoAnterior(de, ate) {
  const ultimo = m => addDias((+m.slice(5, 7) === 12 ? (+m.slice(0, 4) + 1) + '-01' : m.slice(0, 5) + pad(+m.slice(5, 7) + 1)) + '-01', -1);
  if (de.slice(8) === '01' && de.slice(0, 7) === ate.slice(0, 7)) {
    const pm = mesAnterior(de.slice(0, 7)), fimPm = ultimo(pm);
    if (ate === ultimo(de.slice(0, 7))) return {de: pm + '-01', ate: fimPm};
    const a = pm + '-' + ate.slice(8); return {de: pm + '-01', ate: a > fimPm ? fimPm : a};
  }
  const n = diasEntre(de, ate) + 1; return {de: addDias(de, -n), ate: addDias(de, -1)};
}
const temFiltroNota = r => !!(r.forn || r.num || r.val);
const notaOk = (r, n) => (!r.forn || n.cnpj === r.forn) && (!r.num || String(+n.numero) === r.num) && (!r.val || n.valor === r.val);
function agrega(r) {
  const itens = [];
  (r.dados || []).forEach(l => notasDe(l).forEach(n => { if (notaOk(r, n)) itens.push({l, n}); }));
  const porMot = {}, porForn = {}, lotesMot = {}, porCid = {};
  itens.forEach(({l, n}) => {
    const m = porMot[l.motoristaNome] || (porMot[l.motoristaNome] = {n: 0, v: 0, lotes: 0}); m.n++; m.v += n.valor || 0;
    const k = l.motoristaNome + '|' + l.id; if (!lotesMot[k]) { lotesMot[k] = 1; m.lotes++; }
    const cn = l.cidadeNome || 'Sem cidade', c = porCid[cn] || (porCid[cn] = {n: 0, v: 0}); c.n++; c.v += n.valor || 0;
    const fn = fornNome(n);
    const f = porForn[n.cnpj] || (porForn[n.cnpj] = {nome: fn, cnpj: n.cnpj, n: 0, v: 0}); f.n++; f.v += n.valor || 0;
  });
  const lotes = new Set(itens.map(i => i.l.id)).size, velhas = itens.filter(i => idade(i.l.data, i.n.emissao) > VELHA);
  return {itens, porCid: Object.entries(porCid).sort((a, b) => b[1].v - a[1].v), porMot: Object.entries(porMot).sort((a, b) => b[1].v - a[1].v), porForn: Object.values(porForn).sort((a, b) => b.v - a.v),
    nt: itens.length, tot: itens.reduce((s, i) => s + (i.n.valor || 0), 0), lotes, velhas};
}
function desenhaRel() {
  const r = S.rel, ag = agrega(r), ls = r.dados.filter(l => ag.itens.some(i => i.l === l) || (!temFiltroNota(r) && !notasDe(l).length)).reverse(), nt = ag.nt, tot = ag.tot;
  const o = $('#rOut'); if (!o) return;
  if (!nt) { o.innerHTML = `<div class="card empty">Nenhuma nota ${r.de === r.ate ? 'em ' + esc(br(r.de)) : 'de ' + esc(br(r.de)) + ' a ' + esc(br(r.ate))} com esses filtros.</div>`; return; }
  const filtros = [r.cid && S.cidades[r.cid] && 'Cidade: ' + S.cidades[r.cid].nome, r.mot && S.motoristas[r.mot] && 'Motorista: ' + S.motoristas[r.mot].nome, r.forn && 'Fornecedor: ' + fornRotulo(r.forn), r.num && 'Nota nº ' + r.num, r.val && 'Valor: ' + reais(r.val)].filter(Boolean);
  const agA0 = r.ant ? agrega({...r, dados: r.ant.dados}) : null, agA = agA0 && agA0.nt ? agA0 : null, perA = r.ant ? (r.ant.de === r.ant.ate ? br(r.ant.de) : `${br(r.ant.de)} a ${br(r.ant.ate)}`) : '';
  const fA = {}, mA = {}; if (agA) { agA.porForn.forEach(f => fA[f.cnpj || '?'] = f.v); agA.porMot.forEach(([k, x]) => mA[k] = x.v); }
  const vA = (v, a) => agA ? ' ' + varia(v, a || 0, `Período anterior (${perA}): ${reais(a || 0)}`) : '';
  const pct = v => tot ? v * 100 / tot : 0, pctTxt = v => pct(v).toFixed(1).replace('.', ',') + '%';
  const barra = v => `<span class="mini"><i style="width:${Math.max(2, pct(v)).toFixed(1)}%"></i></span>`;
  const pl = (n, um, varios) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;
  // agrupamentos para abrir em cascata
  const porLote = new Map(); ls.forEach(l => porLote.set(l.id, {l, it: []})); ag.itens.forEach(i => porLote.get(i.l.id).it.push(i));
  const porForn = new Map(); ag.itens.forEach(i => { const k = i.n.cnpj || '?'; (porForn.get(k) || porForn.set(k, []).get(k)).push(i); });
  const gLotes = chave => { const m = new Map(); [...porLote.values()].forEach(g => { const k = chave(g.l); if (g.it.length || !temFiltroNota(r)) (m.get(k) || m.set(k, []).get(k)).push(g); }); return m; };
  const lotesMot = gLotes(l => l.motoristaNome), lotesCid = gLotes(l => l.cidadeNome || 'Sem cidade');
  const soma = it => it.reduce((s, i) => s + (i.n.valor || 0), 0);
  const conteudo = {}; let seq = 0;
  const linha = (titulo, sub, meta, v, fn, nivel) => { const k = 'g' + (seq++); conteudo[k] = fn;
    return `<details class="dd${nivel ? ' n2' : ''}" data-k="${k}"><summary><span class="ch" aria-hidden="true"></span><span class="ddN"><b>${titulo}</b>${sub ? `<small>${sub}</small>` : ''}</span><span class="ddQ">${meta}</span><span class="ddV">${esc(reais(v))}</span>${nivel ? '' : `<span class="ddP">${barra(v)}${pctTxt(v)}</span>`}</summary><div class="ddC"></div></details>`; };
  const tabNotas = (it, cols) => `<div class="scroll"><table class="stack sort mini-t"><thead><tr>${cols.includes('envio') ? '<th>Envio</th>' : ''}<th>Nota</th>${cols.includes('forn') ? '<th>Fornecedor</th>' : ''}${cols.includes('mot') ? '<th>Motorista</th>' : ''}<th>Emissão</th><th class="n">Valor</th></tr></thead><tbody>${it.map(({l, n}) => `<tr>${cols.includes('envio') ? `<td>${esc(br(l.data))}</td>` : ''}<td><b>${esc(n.numero)}</b>${n.obs ? `<br><span class="muted">${esc(n.obs)}</span>` : ''}</td>${cols.includes('forn') ? `<td>${esc(fornNome(n))}</td>` : ''}${cols.includes('mot') ? `<td>${esc(l.motoristaNome)}</td>` : ''}<td>${esc(br(n.emissao))}${idade(l.data, n.emissao) > VELHA ? ' <span class="pill velha">velha</span>' : ''}</td><td class="n">${esc(valorTxt(n.valor))}</td></tr>`).join('')}</tbody></table></div>`;
  const loteLinha = (g, nivel, comMot) => linha(`${esc(br(g.l.data))} <span class="muted">${esc(diaSem(g.l.data))}</span>`, esc([comMot ? g.l.motoristaNome : '', g.l.cidadeNome, g.l.obs].filter(Boolean).join(' · ')), pl(g.it.length, 'nota', 'notas'), soma(g.it),
    () => (g.it.length ? tabNotas(g.it, ['forn']) : '<p class="muted" style="margin:6px 0">Lote sem notas.</p>') + `<a class="btn sm" href="#lote-${esc(g.l.id)}">Abrir o lote ›</a>`, nivel);
  const listaLotes = (gs, comMot) => gs.map(g => loteLinha(g, true, comMot)).join('');
  const grupoLotes = (m) => [...m.entries()].map(([k, gs]) => ({k, gs, it: gs.flatMap(g => g.it)})).sort((a, b) => soma(b.it) - soma(a.it));
  const abas = [['forn', `Fornecedores (${porForn.size})`], ['mot', `Motoristas (${lotesMot.size})`], ...(lotesCid.size > 1 ? [['cid', `Cidades (${lotesCid.size})`]] : []), ['lotes', `Lotes (${ls.length})`], ['notas', `Todas as notas (${nt})`]];
  if (!abas.some(([k]) => k === r.aba)) r.aba = r.num || r.val ? 'notas' : 'forn';
  const MAXN = 400, dica = '<p class="muted ddDica">Toque numa linha para ver o que tem dentro.</p>';
  const corpo = {
    forn: () => dica + [...porForn.entries()].sort((a, b) => soma(b[1]) - soma(a[1])).map(([c, it]) => linha(esc(fornNome(it[0].n)), esc(fmtCnpj(c === '?' ? '' : c)), pl(it.length, 'nota', 'notas') + vA(soma(it), fA[c]), soma(it), () => tabNotas(it.slice().reverse(), ['envio', 'mot']))).join(''),
    mot: () => dica + grupoLotes(lotesMot).map(x => linha(esc(x.k), '', `${pl(x.gs.length, 'lote', 'lotes')} · ${pl(x.it.length, 'nota', 'notas')}` + vA(soma(x.it), mA[x.k]), soma(x.it), () => listaLotes(x.gs, false))).join(''),
    cid: () => dica + grupoLotes(lotesCid).map(x => linha(esc(x.k), '', `${pl(x.gs.length, 'lote', 'lotes')} · ${pl(x.it.length, 'nota', 'notas')}`, soma(x.it), () => listaLotes(x.gs, true))).join(''),
    lotes: () => dica + listaLotes([...porLote.values()], true),
    notas: () => { const it = ag.itens.slice().reverse(); return `${it.length > MAXN ? `<p class="muted" style="margin:0 0 8px">Mostrando as ${MAXN} mais recentes de ${it.length}. O PDF e o Excel trazem todas.</p>` : ''}<div class="card abaCorpo">${tabNotas(it.slice(0, MAXN), ['envio', 'forn', 'mot'])}</div>`; }
  };
  o.innerHTML = `<div class="relHead"><div><span class="muted">${r.p === 'tudo' ? 'Todo o período' : 'Período'}</span><h2>${r.de === r.ate ? esc(br(r.de)) : esc(br(r.de)) + ' a ' + esc(br(r.ate))}</h2>${filtros.length ? `<div class="fAtivos">${filtros.map(f => `<span class="pill">${esc(f)}</span>`).join('')}</div>` : ''}</div>
    <div class="relAcoes"><button class="btn" id="rPdf">Baixar PDF</button><button class="btn" id="rXls">Baixar Excel</button></div></div>
    <div class="resumo relRes">
      <div class="card"><span class="muted">Total</span><b>${esc(reais(tot))}</b>${agA ? `<span class="muted cmp">${varia(tot, agA.tot)} vs ${esc(perA)} (${esc(reais(agA.tot))})</span>` : ''}</div>
      <div class="card"><span class="muted">Notas</span><b>${nt.toLocaleString('pt-BR')}</b>${agA ? `<span class="muted cmp">${varia(nt, agA.nt)} vs ${agA.nt.toLocaleString('pt-BR')}</span>` : ''}</div>
      <div class="card"><span class="muted">Lotes</span><b>${ag.lotes.toLocaleString('pt-BR')}</b></div>
      <div class="card"><span class="muted">Média por nota</span><b>${esc(reais(Math.round(tot / nt)))}</b></div>
    </div>
    ${ag.velhas.length ? `<details class="note warn velhas"><summary>${ag.velhas.length} nota${ag.velhas.length === 1 ? '' : 's'} velha${ag.velhas.length === 1 ? '' : 's'} (emitida${ag.velhas.length === 1 ? '' : 's'} mais de ${VELHA} dias antes do envio)</summary>${ag.velhas.slice(0, 60).map(i => esc(i.n.numero)).join(', ')}${ag.velhas.length > 60 ? '…' : ''}</details>` : ''}
    <div class="abas" role="tablist">${abas.map(([k, t]) => `<button role="tab" class="aba${r.aba === k ? ' on' : ''}" aria-selected="${r.aba === k}" data-aba="${k}">${t}</button>`).join('')}</div>
    <div id="rAba" role="tabpanel">${corpo[r.aba]()}</div>`;
  const abre = d => { const c = d.querySelector(':scope > .ddC'); if (d.open && !c.dataset.ok) { c.dataset.ok = 1; c.innerHTML = conteudo[d.dataset.k](); ordenavel(c); } };
  if (o._tg) o.removeEventListener('toggle', o._tg, true);
  o._tg = e => { if (e.target.matches && e.target.matches('details.dd')) abre(e.target); }; o.addEventListener('toggle', o._tg, true);
  ordenavel(o);
  o.querySelectorAll('[data-aba]').forEach(b => b.onclick = () => { r.aba = b.dataset.aba; desenhaRel(); });
  $('#rPdf').onclick = pdfPeriodo;
  $('#rXls').onclick = async () => baixaXls(await linhasXls(r.dados, r), `relatorio-notas-${r.de}-a-${r.ate}.xlsx`, ag);
}
async function pdfPeriodo() {
  const r = S.rel, ag = agrega(r), tot = ag.tot, nt = ag.nt;
  const motNome = r.mot && S.motoristas[r.mot] ? S.motoristas[r.mot].nome : 'Todos';
  const cidNome = r.cid && S.cidades[r.cid] ? S.cidades[r.cid].nome : 'Todas';
  const fornTxt = r.forn ? ((S.fornecedores[r.forn] && S.fornecedores[r.forn].nome) || fmtCnpj(r.forn)) : 'Todos';
  const {doc, y} = novoPdf('Relatório de notas enviadas ao CD', [`Período: ${br(r.de)} a ${br(r.ate)}`, `Cidade: ${cidNome} · Motorista: ${motNome} · Fornecedor: ${fornTxt}${r.num ? ' · Nota: ' + r.num : ''}${r.val ? ' · Valor: ' + reais(r.val) : ''}`, `${ag.lotes} lotes · ${nt} notas · total ${reais(tot)}${ag.velhas.length ? ` · ${ag.velhas.length} nota(s) velha(s)` : ''}`]);
  const est = {headStyles: {fillColor: [27, 21, 22]}, footStyles: {fillColor: [255, 210, 63], textColor: 20}, styles: {fontSize: 8.5}};
  const tit = (t, yy) => { doc.setFontSize(11); doc.setTextColor(20); doc.setFont('helvetica', 'bold'); doc.text(t, 14, yy); doc.setFont('helvetica', 'normal'); };
  let y0 = y + 4;
  if (ag.porCid.length > 1) { tit('Por cidade', y0); doc.autoTable({...est, startY: y0 + 2, head: [['Cidade', 'Notas', 'Valor']], body: ag.porCid.map(([c, x]) => [c, x.n, reais(x.v)]), columnStyles: {1: {halign: 'right'}, 2: {halign: 'right'}}}); y0 = doc.lastAutoTable.finalY + 9; }
  tit('Por motorista', y0);
  doc.autoTable({...est, startY: y0 + 2, head: [['Motorista', 'Lotes', 'Notas', 'Valor']], body: ag.porMot.map(([m, x]) => [m, x.lotes, x.n, reais(x.v)]), columnStyles: {1: {halign: 'right'}, 2: {halign: 'right'}, 3: {halign: 'right'}}});
  tit('Por fornecedor', doc.lastAutoTable.finalY + 9);
  doc.autoTable({...est, startY: doc.lastAutoTable.finalY + 11, head: [['Fornecedor', 'CNPJ', 'Notas', 'Valor', '%']], body: ag.porForn.map(f => [f.nome, fmtCnpj(f.cnpj), f.n, reais(f.v), (tot ? (f.v * 100 / tot).toFixed(1) : '0').replace('.', ',') + '%']), columnStyles: {2: {halign: 'right'}, 3: {halign: 'right'}, 4: {halign: 'right'}}});
  tit('Notas', doc.lastAutoTable.finalY + 9);
  const body = [], nm = await nomesDe(ag.itens.map(i => i.n.por));
  ag.itens.forEach(({l, n}) => { const d = idade(l.data, n.emissao); body.push([br(l.data), l.motoristaNome, n.numero, fornNome(n), br(n.emissao) + (d > VELHA ? ` (velha, ${d}d)` : ''), nm[n.por] || '', reais(n.valor)]); });
  doc.autoTable({...est, startY: doc.lastAutoTable.finalY + 11, head: [['Envio', 'Motorista', 'Nota', 'Fornecedor', 'Emissão', 'Lançada por', 'Valor']], body,
    foot: [['', '', '', `Total: ${nt} notas`, '', '', reais(tot)]], columnStyles: {6: {halign: 'right'}}});
  rodape(doc);
  await salvaArquivo(`relatorio-notas-${r.de}-a-${r.ate}.pdf`, doc.output('blob'));
}

/* ---------- tela: cadastros ---------- */
function vCad() {
  const w = S.podeEscrever, tab = S.cadTab;
  S.vista = 'cadastros:' + tab;
  const tabs = [['loja', 'Loja'], ['motoristas', 'Motoristas'], ['cidades', 'Cidades'], ['fornecedores', 'Fornecedores'], ['usuarios', 'Usuários'], ['lixeira', 'Lixeira'], ['backup', 'Backup']];
  if (tab === 'usuarios' || tab === 'lixeira' || tab === 'backup' || tab === 'loja') return vCadExtra(tabs, tab);
  const lista = (col, titulo, ajuda, ph) => {
    const itens = Object.entries(S[col]).sort((a, b) => (a[1].ativo === false) - (b[1].ativo === false) || a[1].nome.localeCompare(b[1].nome));
    return `<section class="card stackv"><h2>${titulo}</h2>${ajuda ? `<p class="muted" style="margin:0">${ajuda}</p>` : ''}
    ${w ? `<div class="row"><div><label for="nNome">Nome</label><input id="nNome" maxlength="60" placeholder="${ph}"></div><div style="flex:0 1 auto"><button class="btn pri" id="nAdd">Cadastrar</button></div></div>` : ''}
    <div>${itens.length ? itens.map(([id, m]) => `<div class="list-row"><div class="grow"><b>${esc(m.nome)}</b>${m.ativo === false ? ' <span class="pill">inativo</span>' : ''}</div>${w ? `<button class="btn sm" data-ren="${esc(id)}">Renomear</button><button class="btn sm ghost" data-at="${esc(id)}">${m.ativo === false ? 'Reativar' : 'Desativar'}</button>` : ''}</div>`).join('') : '<p class="empty">Nenhum cadastro ainda.</p>'}</div></section>`;
  };
  const qf = (S.fornBusca || '').trim().toUpperCase(), qd = qf.replace(/\D/g, '');
  const fs = (qf ? Object.entries(S.fornecedores).filter(([c, f]) => (f.nome || '').toUpperCase().includes(qf) || (f.apelido || '').toUpperCase().includes(qf) || (qd.length >= 3 && c.includes(qd)) || (f.codigo && f.codigo === qf)).slice(0, 80) : fornUsados()).sort((a, b) => a[1].nome.localeCompare(b[1].nome));
  const nBase = Object.keys(S.fornBase || {}).length;
  const corpo = tab === 'fornecedores' ? `<section class="card stackv"><h2>Fornecedores</h2><p class="muted" style="margin:0">O fornecedor é reconhecido pelo CNPJ que vem na chave da nota. Quando aparece um CNPJ novo, o app pede o nome uma vez só.${nBase ? ` A relação do sistema da loja (${nBase.toLocaleString('pt-BR')} fornecedores) já está carregada: abaixo aparecem só os que já vieram em alguma nota ou foram cadastrados aqui. Use a busca para achar qualquer um.` : ''}</p>
    ${w ? `<div class="row" style="align-items:center"><button class="btn" id="fImp">Importar relação de fornecedores (PDF do sistema)</button><input type="file" id="fImpArq" accept=".pdf,.txt,application/pdf,text/plain" hidden></div>` : ''}
    <div><label for="fBusca">Buscar fornecedor (nome, CNPJ ou código)</label><input id="fBusca" autocomplete="off" value="${esc(S.fornBusca || '')}"></div>
    ${w ? `<div class="row"><div><label for="cCnpj">CNPJ</label><input id="cCnpj" inputmode="numeric" placeholder="00.000.000/0000-00"></div><div><label for="cNome">Nome</label><input id="cNome" maxlength="80"></div><div style="flex:0 1 auto"><button class="btn" id="cAdd">Salvar</button></div></div>` : ''}
    <div>${fs.length ? fs.map(([id, f]) => `<div class="list-row"><div class="grow"><b>${esc(f.nome)}</b>${f.apelido ? ` <span class="pill">${esc(f.apelido)}</span>` : ''}<br><span class="muted">${esc(fmtCnpj(id))}${f.codigo ? ' · cód. ' + esc(f.codigo) : ''}</span></div>${w ? `<button class="btn sm" data-fren="${esc(id)}">Editar</button>` : ''}</div>`).join('') : `<p class="empty">${qf ? 'Nenhum fornecedor encontrado.' : 'Nenhum fornecedor ainda.'}</p>`}</div></section>`
    : tab === 'cidades' ? lista('cidades', 'Cidades', 'A cidade é de quem envia as notas. Cada pessoa escolhe a sua na tela de Lotes, o app lembra, e os lotes que ela abrir já ficam com essa cidade.', 'Ex.: Araruna')
    : lista('motoristas', 'Motoristas', '', 'Ex.: João');
  $('#view').innerHTML = `<div class="row" role="tablist" style="margin-bottom:14px;flex-wrap:wrap">${tabs.map(([k, t]) => `<button class="btn ${k === tab ? 'pri' : ''}" data-tab="${k}" role="tab" aria-selected="${k === tab}">${t}</button>`).join('')}</div>${corpo}`;
  document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { S.cadTab = b.dataset.tab; vCad(); });
  const fb = $('#fBusca'); if (fb) { let t; fb.oninput = () => { clearTimeout(t); t = setTimeout(() => { S.fornBusca = fb.value; vCad(); const n = $('#fBusca'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); }; }
  if (!w) return;
  const renomear = (titulo, atual, salvar) => {
    const m = $('#modal'); m.innerHTML = `<div class="card stackv"><label for="rnInp">${esc(titulo)}</label><input id="rnInp" maxlength="80"><div class="row"><button class="btn" id="rnNo">Cancelar</button><button class="btn pri" id="rnOk">Salvar</button></div></div>`;
    $('#rnInp').value = atual; m.hidden = false; m.onclick = null; $('#rnInp').focus();
    $('#rnNo').onclick = () => { m.hidden = true; m.innerHTML = ''; };
    $('#rnOk').onclick = () => { const v = $('#rnInp').value.trim(); if (!v) return; m.hidden = true; m.innerHTML = ''; salvar(v).catch(falhou); };
  };
  if (tab === 'fornecedores') {
    $('#fImp').onclick = () => $('#fImpArq').click();
    $('#fImpArq').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) importaRelacao(f); };
    $('#cAdd').onclick = async () => { const c = $('#cCnpj').value.replace(/\D/g, ''), n = $('#cNome').value.trim(); if (c.length !== 14) return toast('O CNPJ tem 14 números.'); if (!n) return toast('Digite o nome.'); await S.db.doc('fornecedores/' + c).set({nome: n, cnpj: c, criadoEm: Date.now()}).then(() => toast('Fornecedor salvo.')).catch(falhou); };
    document.querySelectorAll('[data-fren]').forEach(b => b.onclick = () => { const c = b.dataset.fren, f = S.fornecedores[c];
      abreModal(`<h2>Editar fornecedor</h2><p class="muted" style="margin:0">${esc(fmtCnpj(c))}</p><div><label for="fnN">Nome</label><input id="fnN" maxlength="80" value="${esc(f.nome)}"></div>
        <div><label for="fnA">Apelido (opcional, aparece no lugar do nome)</label><input id="fnA" maxlength="40" value="${esc(f.apelido || '')}" placeholder="Ex.: Bom Dia Araruna"></div>`, () => {
        const nn = $('#fnN').value.trim(); if (!nn) { toast('Digite o nome.'); return false; }
        (f.base && !(S.fornUser || {})[c] ? S.db.doc('fornecedores/' + c).set({nome: nn, apelido: $('#fnA').value.trim(), cnpj: c, codigo: f.codigo || '', criadoEm: Date.now()}) : S.db.doc('fornecedores/' + c).update({nome: nn, apelido: $('#fnA').value.trim()})).then(() => toast('Fornecedor salvo.')).catch(falhou); }); });
    return;
  }
  const col = tab, pre = tab === 'cidades' ? 'c' : 'm', rot = tab === 'cidades' ? 'Cidade' : 'Motorista';
  $('#nAdd').onclick = async () => { const n = $('#nNome').value.trim(); if (!n) return toast('Digite o nome.'); if (Object.values(S[col]).some(m => m.nome.toLowerCase() === n.toLowerCase())) return toast('Esse nome já existe.'); await S.db.collection(col).doc(novoId(pre)).set({nome: n, ativo: true, criadoEm: Date.now()}).then(() => toast(rot + ' cadastrad' + (tab === 'cidades' ? 'a.' : 'o.'))).catch(falhou); };
  $('#nNome').onkeydown = e => { if (e.key === 'Enter') $('#nAdd').click(); };
  document.querySelectorAll('[data-ren]').forEach(b => b.onclick = () => renomear('Novo nome', S[col][b.dataset.ren].nome, v => S.db.doc(col + '/' + b.dataset.ren).update({nome: v})));
  document.querySelectorAll('[data-at]').forEach(b => b.onclick = () => S.db.doc(col + '/' + b.dataset.at).update({ativo: S[col][b.dataset.at].ativo === false}).catch(falhou));
}

function vCadExtra(tabs, tab) {
  const w = S.podeEscrever;
  const topo = `<div class="row" role="tablist" style="margin-bottom:14px;flex-wrap:wrap">${tabs.map(([k, t]) => `<button class="btn ${k === tab ? 'pri' : ''}" data-tab="${k}" role="tab" aria-selected="${k === tab}">${t}</button>`).join('')}</div>`;
  const liga = () => document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { S.cadTab = b.dataset.tab; vCad(); });
  if (tab === 'loja') {
    $('#view').innerHTML = topo + `<section class="card stackv"><h2>Loja</h2><p class="muted" style="margin:0">O nome e a logo aparecem no topo do app e no cabeçalho dos PDFs.</p>
      <div style="display:flex;gap:14px;align-items:center"><img id="ljImg" src="${esc((S.loja && S.loja.logo) || 'logo.png')}" alt="Logo da loja" style="width:88px;height:88px;object-fit:contain;background:#fff;border-radius:12px;border:1px solid var(--line)">
        ${w ? '<div class="stackv"><button class="btn" id="ljTroca">Trocar logo</button>' + (S.loja && S.loja.logo ? '<button class="btn ghost sm" id="ljPadrao">Voltar à logo Bom Dia</button>' : '') + '</div>' : ''}</div>
      <input type="file" id="ljFile" accept="image/*" hidden>
      <div><label for="ljNome">Nome do estabelecimento</label><input id="ljNome" maxlength="80" value="${esc(nomeLoja())}"${w ? '' : ' disabled'}></div>
      ${w ? '<button class="btn pri" id="ljSalva">Salvar</button>' : ''}</section>`;
    liga();
    if (!w) return;
    let novaLogo = null;
    $('#ljTroca').onclick = () => $('#ljFile').click();
    $('#ljFile').onchange = async e => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      try {
        const im = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = URL.createObjectURL(f); });
        const sc = Math.min(1, 256 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
        c.width = Math.round(im.naturalWidth * sc); c.height = Math.round(im.naturalHeight * sc);
        const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
        novaLogo = c.toDataURL('image/jpeg', 0.88); $('#ljImg').src = novaLogo; toast('Logo carregada. Toque em Salvar.');
      } catch (er) { toast('Não consegui abrir essa imagem.'); }
    };
    const pd = $('#ljPadrao'); if (pd) pd.onclick = () => { novaLogo = ''; $('#ljImg').src = 'logo.png'; toast('Toque em Salvar para voltar à logo Bom Dia.'); };
    $('#ljSalva').onclick = () => {
      const nn = $('#ljNome').value.trim() || LOJA_PADRAO;
      const body = {nome: nn, logo: novaLogo === null ? ((S.loja && S.loja.logo) || '') : novaLogo, por: S.uid || '', em: Date.now()};
      S.db.doc('config/loja').set(body).then(() => toast('Loja salva.')).catch(falhou);
    };
    return;
  }
  if (tab === 'usuarios') {
    $('#view').innerHTML = topo + `<section class="card stackv"><h2>Usuários</h2>
      <p style="margin:0">Quem entra aqui é definido no <b>Metas Loja</b>, em <b>Usuários e acessos</b>: marque a opção <b>Envio de notas</b> para a pessoa. O gerente sempre tem acesso. O login é o mesmo e-mail e senha do Metas Loja.</p>
      <a class="btn" href="https://luizzgustavoo76-dot.github.io/meta-lojas/" target="_blank" rel="noopener">Abrir o Metas Loja</a>
      <button class="btn ghost" id="uSair">Sair desta conta</button></section>`;
    liga();
    $('#uSair').onclick = () => NotasSB.sair();
    return;
  }
  if (tab === 'lixeira') {
    $('#view').innerHTML = topo + `<section class="card stackv"><h2>Lixeira</h2><p class="muted" style="margin:0">Lotes e notas removidos ficam aqui por ${LIXO_DIAS} dias e dá pra desfazer. Depois disso, somem de vez.</p><div id="lxOut"><div class="empty"><span class="spin"></span></div></div></section>`;
    liga();
    (async () => {
      let lotes = [];
      try { const sn = await S.db.collection('lotes').where('excluido', '==', true).get(); lotes = sn.docs.map(d => [d.id, d.data()]); } catch (e) { falhou(e); }
      const lim = Date.now() - LIXO_DIAS * 864e5, velhos = lotes.filter(([, l]) => (l.excluidoEm || 0) < lim), vivos = lotes.filter(([, l]) => (l.excluidoEm || 0) >= lim);
      if (w) for (const [id] of velhos) { try { await S.db.doc('lotes/' + id).delete(); } catch (e) {} }
      const notas = []; Object.entries(S.lotes).forEach(([id, l]) => Object.entries(l.lixo || {}).forEach(([k, x]) => { if (x && x.removidoEm >= lim) notas.push({id, l, k, x}); }));
      const o = $('#lxOut'); if (!o) return;
      o.innerHTML = `<h3>Lotes excluídos</h3>${vivos.length ? vivos.map(([id, l]) => `<div class="list-row"><div class="grow"><b>${esc(br(l.data))} · ${esc(l.motoristaNome)}</b>${l.cidadeNome ? ' · ' + esc(l.cidadeNome) : ''}<br><span class="muted">${notasDe(l).length} notas · ${esc(reais(totalDe(l)))} · excluído em ${esc(new Date(l.excluidoEm).toLocaleDateString('pt-BR'))}</span></div><a class="btn sm" href="#lote-${esc(id)}">Abrir</a>${w ? `<button class="btn sm pri" data-rl="${esc(id)}">Restaurar</button>` : ''}</div>`).join('') : '<p class="muted">Nenhum lote na lixeira.</p>'}
        <h3 style="margin-top:14px">Notas removidas</h3>${notas.length ? notas.map(({id, l, x}) => `<div class="list-row"><div class="grow"><b>${esc(x.numero)}</b> · ${esc(fornNome(x))} · ${esc(valorTxt(x.valor))}<br><span class="muted">do lote ${esc(br(l.data))} · ${esc(l.motoristaNome)} · removida em ${esc(new Date(x.removidoEm).toLocaleDateString('pt-BR'))}</span></div><a class="btn sm" href="#lote-${esc(id)}">Ver no lote</a></div>`).join('') : '<p class="muted">Nenhuma nota removida.</p>'}`;
      o.querySelectorAll('[data-rl]').forEach(b => b.onclick = () => S.db.doc('lotes/' + b.dataset.rl).update({excluido: false, hist: H('Restaurou o lote da lixeira')}).then(() => { toast('Lote restaurado.'); vCad(); }).catch(falhou));
    })();
    return;
  }
  $('#view').innerHTML = topo + `<section class="card stackv"><h2>Backup</h2><p class="muted" style="margin:0">Baixa um Excel com tudo: todas as notas de todos os lotes, lotes, motoristas, cidades, fornecedores, lixeira, histórico e fechamentos de mês. Guarde no computador de tempos em tempos.</p><button class="btn pri big" id="bkBtn">Baixar backup completo (Excel)</button></section>`;
  liga();
  $('#bkBtn').onclick = backup;
}
async function backup() {
  const b = $('#bkBtn'); b.disabled = true; b.textContent = 'Juntando os dados…';
  try {
    const sn = await S.db.collection('lotes').get(), lotes = sn.docs.map(d => ({id: d.id, ...d.data()})).sort((a, b) => a.data.localeCompare(b.data));
    const uids = []; lotes.forEach(l => { uids.push(l.criadoPor); notasDe(l).forEach(n => uids.push(n.por)); Object.values(l.hist || {}).forEach(h => uids.push(h.por)); });
    const nm = await nomesDe(uids);
    const notas = [], lixo = [], hist = [];
    lotes.forEach(l => {
      notasDe(l).forEach(n => notas.push({'Lote': l.id, 'Lote excluído': l.excluido ? 'SIM' : '', 'Data do envio': br(l.data), 'Cidade': l.cidadeNome || '', 'Motorista': l.motoristaNome, 'Nota': +n.numero, 'Série': n.serie ? +n.serie : '', 'Fornecedor': fornNome(n), 'CNPJ': fmtCnpj(n.cnpj), 'UF': n.uf || '', 'Emissão': br(n.emissao), 'Valor (R$)': (n.valor || 0) / 100, 'Observação': n.obs || '', 'Lançada por': nm[n.por] || '', 'Lançada em': n.em ? new Date(n.em).toLocaleString('pt-BR') : '', 'Chave de acesso': ehChave(n.chave) ? n.chave : ''}));
      Object.entries(l.lixo || {}).forEach(([k, x]) => { if (x) lixo.push({'Lote': l.id, 'Data do envio': br(l.data), 'Nota': +x.numero, 'Fornecedor': fornNome(x), 'Valor (R$)': (x.valor || 0) / 100, 'Removida em': new Date(x.removidoEm).toLocaleString('pt-BR'), 'Chave de acesso': k}); });
      Object.values(l.hist || {}).forEach(h => hist.push({'Lote': l.id, 'Data do envio': br(l.data), 'Motorista': l.motoristaNome, 'Quando': new Date(h.em).toLocaleString('pt-BR'), 'Quem': nm[h.por] || '', 'O que': h.t, _em: h.em}));
    });
    hist.sort((a, b) => a._em - b._em).forEach(h => delete h._em);
    const sh = rows => XLSX.utils.json_to_sheet(rows.length ? rows : [{'(vazio)': ''}]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sh(notas), 'Notas');
    XLSX.utils.book_append_sheet(wb, sh(lotes.map(l => ({'Lote': l.id, 'Data do envio': br(l.data), 'Cidade': l.cidadeNome || '', 'Motorista': l.motoristaNome, 'Observação': l.obs || '', 'Notas': notasDe(l).length, 'Valor (R$)': totalDe(l) / 100, 'Aberto por': nm[l.criadoPor] || '', 'Excluído': l.excluido ? 'SIM' : ''}))), 'Lotes');
    XLSX.utils.book_append_sheet(wb, sh(Object.entries(S.motoristas).map(([id, m]) => ({'Id': id, 'Motorista': m.nome, 'Ativo': m.ativo === false ? 'não' : 'sim'}))), 'Motoristas');
    XLSX.utils.book_append_sheet(wb, sh(Object.entries(S.cidades).map(([id, c]) => ({'Id': id, 'Cidade': c.nome, 'Ativa': c.ativo === false ? 'não' : 'sim'}))), 'Cidades');
    XLSX.utils.book_append_sheet(wb, sh(fornUsados().map(([c, f]) => ({'CNPJ': fmtCnpj(c), 'Código': f.codigo || '', 'Nome': f.nome, 'Apelido': f.apelido || ''}))), 'Fornecedores');
    XLSX.utils.book_append_sheet(wb, sh(lixo), 'Notas removidas');
    XLSX.utils.book_append_sheet(wb, sh(hist), 'Histórico');
    XLSX.utils.book_append_sheet(wb, sh(Object.values(S.fech).sort((a, b) => a.mes.localeCompare(b.mes)).map(f => ({'Mês': f.mes, 'Notas': f.notas, 'Valor (R$)': f.valor / 100, 'Lotes': f.lotes, 'Fechado em': new Date(f.em).toLocaleString('pt-BR'), 'Por': f.porNome || ''}))), 'Fechamentos');
    const buf = XLSX.write(wb, {type: 'array', bookType: 'xlsx'});
    await salvaArquivo(`backup-notas-cd-${hoje()}.xlsx`, new Blob([buf]));
  } catch (e) { falhou(e); }
  b.disabled = false; b.textContent = 'Baixar backup completo (Excel)';
}

/* ---------- início ---------- */
render();
setTimeout(() => { try { NFScan.warm(); } catch (e) {} }, 1500);
carregaLogo();
NotasSB.entrar().then(ok => { if (ok) iniciar(); }).catch(e => { console.warn(e); S.conectando = false; render(); });
}
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
