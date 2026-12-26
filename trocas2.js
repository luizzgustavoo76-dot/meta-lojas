/* ===================== Trocas — melhorias (18/12/2026) =====================
   1) avisa quando o relatório importado é igual a outro já salvo (mesmos produtos e valores, outro período)
   2) dia a dia: separa "dia sem troca" (o acumulado não mudou) de "dia sem relatório"
   3) produtos que voltam para troca em semanas diferentes do mês
   4) troca comparada com a venda do próprio produto (relatório de vendas do mesmo período)
   5) lista de períodos limpa: acumulado do mês primeiro; parciais já somados ficam em "ver todos" */

const diaDepois = k => isoOf(new Date(new Date(k+'T12:00:00').getTime()+864e5));
const trItens = r => (r?.dados?.itens||[]).map(i=>({...i, tc:+i.tc||0, q:+i.q||0, tv:+i.tv||0}));
function trMenos(a, b){ // itens de a menos itens de b (por código)
  const m=new Map(b.map(i=>[String(i.c),i]));
  return a.map(i=>{ const o=m.get(String(i.c)); return {...i, tc:round2(i.tc-(o?.tc||0)), q:round2(i.q-(o?.q||0)), tv:round2(i.tv-(o?.tv||0))}; })
          .filter(i=>Math.abs(i.tc)>0.009 || Math.abs(i.q)>0.0009);
}
function trSomaItens(listas){ const m=new Map();
  for(const l of listas) for(const i of l){ const k=String(i.c), x=m.get(k); if(x){ x.tc=round2(x.tc+i.tc); x.q=round2(x.q+i.q); x.tv=round2(x.tv+i.tv); } else m.set(k,{...i}); }
  return [...m.values()]; }

/* dia a dia de um setor no mês: { D:{dia:{tipo,v,itens,de,ate,n}}, ultimo } a partir dos relatórios salvos
   tipo 'dia' = relatório só desse dia (ou diferença de dois acumulados seguidos)
   tipo 'zero' = o acumulado não mudou → não teve troca
   tipo 'junto' = o relatório juntou alguns dias e não dá para separar */
function trocaDias(rows, ini, fim){
  const D={}; const cum=rows.filter(r=>r.periodo_inicio===ini && r.periodo_fim<=fim).sort((a,b)=>a.periodo_fim.localeCompare(b.periodo_fim));
  const unico=new Map(rows.filter(r=>r.periodo_inicio===r.periodo_fim).map(r=>[r.periodo_fim,r]));
  let prevK=diaAnt(ini), prevR=null;
  for(const r of cum){ const k=r.periodo_fim; if(k<=prevK) continue;
    const de=diaDepois(prevK), v=round2((+r.custo||0)-(+prevR?.custo||0)), itens=prevR? trMenos(trItens(r),trItens(prevR)) : trItens(r);
    if(de===k) D[k]= (Math.abs(v)<0.01 && !itens.some(i=>i.tc>0.009))? {tipo:'zero', v:0, itens:[], de, ate:k} : {tipo:'dia', v, itens, de, ate:k};
    else if(Math.abs(v)<0.01 && !itens.some(i=>i.tc>0.009)){ for(let d=de; d<=k; d=diaDepois(d)) if(!lojaFechada(d)) D[d]={tipo:'zero', v:0, itens:[], de, ate:k}; }
    else { let resto=v, rIts=itens; const sem=[];
      for(let d=de; d<=k; d=diaDepois(d)){ const u=unico.get(d); if(u){ D[d]={tipo:'dia', v:+u.custo||0, itens:trItens(u), de:d, ate:d}; resto=round2(resto-(+u.custo||0)); rIts=trMenos(rIts,trItens(u)); } else if(!lojaFechada(d)) sem.push(d); }
      if(sem.length===1) D[sem[0]]={tipo:'dia', v:resto, itens:rIts, de:sem[0], ate:sem[0]};
      else if(sem.length && Math.abs(resto)<0.01) for(const d of sem) D[d]={tipo:'zero', v:0, itens:[], de:sem[0], ate:sem[sem.length-1]};
      else for(const d of sem) D[d]={tipo:'junto', v:resto, itens:rIts, de:sem[0], ate:sem[sem.length-1], n:sem.length}; }
    prevK=k; prevR=r; }
  for(const [d,u] of unico) if(d>prevK && d<=fim && d.startsWith(ini.slice(0,7))) D[d]={tipo:'dia', v:+u.custo||0, itens:trItens(u), de:d, ate:d};
  return { D, ultimo:prevK };
}

/* produtos que voltam: aparecem em semanas diferentes (segunda a domingo) */
function trocaRecorrentes(D){
  const ev=[]; const visto=new Set();
  for(const d of Object.keys(D).sort()){ const x=D[d]; if(x.tipo==='zero') continue; const key=x.de+'|'+x.ate; if(x.tipo==='junto'){ if(visto.has(key)) continue; visto.add(key); } ev.push({dia:x.ate, itens:x.itens}); }
  const semRel=new Set(Object.keys(D).map(semanaDe));
  const P=new Map();
  for(const e of ev) for(const i of e.itens){ if(i.tc<=0.009) continue; const k=String(i.c); let p=P.get(k); if(!p){ p={c:i.c, d:i.d, sem:new Set(), dias:[], tc:0, q:0, tv:0}; P.set(k,p); }
    p.sem.add(semanaDe(e.dia)); p.dias.push(e.dia); p.tc=round2(p.tc+i.tc); p.q=round2(p.q+i.q); p.tv=round2(p.tv+i.tv); }
  const ls=[...P.values()].filter(p=>p.sem.size>=2).sort((a,b)=>b.sem.size-a.sem.size || b.tc-a.tc);
  return { ls, semanas:semRel.size };
}

/* venda por produto (relatório de vendas do mesmo período) → Map código → {v,q,ate} */
async function trVendaProdutos(ini, fim, sid){
  try{ const rows=await todasLinhas(()=>S.sb.rpc('venda_produtos',{p_ini:ini, p_fim:fim, p_setor:sid||null}));
    const m=new Map(); let ate=null; for(const r of rows){ const k=String(r.c), x=m.get(k); if(x){ x.v+= +r.v||0; x.q+= +r.q||0; } else m.set(k,{v:+r.v||0, q:+r.q||0}); if(!ate||r.ate>ate) ate=r.ate; }
    return { m, ate };
  }catch(_){ return { m:new Map(), ate:null }; } }
const trPctVenda = (i, VP) => { const s=VP?.m?.get(String(i.c)); if(!s || !(s.v>0)) return null; return (+i.tv||0)/s.v; };
const trPctTag = p => p==null? '<span class="muted">—</span>' : `<span style="font-weight:600;color:${p>=0.2?'var(--bad)':p>=0.08?'var(--warn)':'inherit'}">${pctBR(p, p<0.1?1:0)}</span>`;

/* 5) lista limpa de períodos: por mês, o acumulado mais recente + parciais que ainda não entraram em acumulado */
function trPeriodosLimpos(ls){ // ls: [{periodo_inicio, periodo_fim, ...}]
  const ultAc={}; for(const x of ls) if(x.periodo_inicio.endsWith('-01')){ const m=x.periodo_inicio.slice(0,7); if(!ultAc[m] || x.periodo_fim>ultAc[m]) ultAc[m]=x.periodo_fim; }
  return ls.filter(x=>{ const m=x.periodo_inicio.slice(0,7);
    if(x.periodo_inicio.endsWith('-01')) return x.periodo_fim===ultAc[m];
    return !ultAc[m] || x.periodo_fim>ultAc[m]; });
}
function trOpcoesPeriodo(ls, sel, todos, val, rot){
  const limpo=trPeriodosLimpos(ls), mostra=todos? ls : limpo;
  const ac=mostra.filter(x=>x.periodo_inicio.endsWith('-01')), pa=mostra.filter(x=>!x.periodo_inicio.endsWith('-01'));
  const op=x=>`<option value="${val(x)}" ${val(x)===sel?'selected':''}>${rot(x)}</option>`;
  return (ac.length?`<optgroup label="${todos?'Acumulados do mês (começam no dia 1)':'Acumulado do mês'}">${ac.map(op).join('')}</optgroup>`:'')
       + (pa.length?`<optgroup label="${todos?'Relatórios de poucos dias':'Ainda fora do acumulado'}">${pa.map(op).join('')}</optgroup>`:'');
}

/* 1) relatório igual a outro já salvo */
async function trocaRepetida(r, por){
  const assin=its=>its.map(i=>`${i.c}:${round2(+i.tc||0).toFixed(2)}:${round2(+i.q||0)}`).sort().join('|');
  const nova=assin(Object.values(por).flat());
  if(!nova) return null;
  const de=isoOf(new Date(new Date(r.periodo.ini+'T12:00:00').getTime()-20*864e5)), ate=isoOf(new Date(new Date(r.periodo.fim+'T12:00:00').getTime()+20*864e5));
  let ex=[]; try{ ex=await q(S.sb.from('analise_trocas').select('periodo_inicio,periodo_fim,custo,dados,arquivo_nome').gte('periodo_fim',de).lte('periodo_fim',ate).neq('arquivo_nome','acumulado do mês')); }catch(_){ return null; }
  const G=new Map(); for(const x of ex){ const k=x.periodo_inicio+'|'+x.periodo_fim; if(!G.has(k)) G.set(k,{ini:x.periodo_inicio, fim:x.periodo_fim, its:[], custo:0}); const g=G.get(k); g.its.push(...(x.dados?.itens||[])); g.custo=round2(g.custo+(+x.custo||0)); }
  const inicioMes=r.periodo.ini.endsWith('-01');
  for(const g of G.values()){
    if(assin(g.its)!==nova) continue;
    if(g.ini===r.periodo.ini && g.fim===r.periodo.fim) return {tipo:'mesmo', ...g};
    if(inicioMes && g.ini===r.periodo.ini) continue; // acumulado que não mudou = dia sem troca (normal)
    return {tipo:'outro', ...g, cruza: g.ini<=r.periodo.fim && r.periodo.ini<=g.fim };
  }
  return null;
}

/* ===== cards novos da aba Trocas do setor ===== */
async function cardTrocasExtras(box, sid, a){
  if(!box) return;
  const mes=a.periodo_fim.slice(0,7), ini=mes+'-01';
  let rows=[]; try{ rows=await q(S.sb.from('analise_trocas').select('periodo_inicio,periodo_fim,custo,dados').eq('setor_id',sid).gte('periodo_fim',ini).lte('periodo_fim',a.periodo_fim)); }catch(_){ return; }
  if(!box.isConnected) return;
  const { D }=trocaDias(rows, ini, a.periodo_fim), R=trocaRecorrentes(D);
  const VP=await trVendaProdutos(ini, a.periodo_fim, sid); if(!box.isConnected) return;
  const ls=R.ls.slice(0,40);
  box.innerHTML=`<div class="card" style="margin-top:12px"><div class="row" style="flex-wrap:wrap;gap:6px"><h2 style="margin:0">🔁 Produtos que voltam toda semana</h2><div class="sp"></div><span class="small muted">${mesLabel(mes)} até ${fD(a.periodo_fim)} · ${R.semanas} semana(s) com relatório</span></div>
    ${ls.length?`<p class="small muted" style="margin:4px 0 8px">Foram para troca em 2 semanas ou mais. Normalmente é pedido acima do que vende ou validade curta: vale rever o pedido ou cobrar o fornecedor.</p>
    <div class="tw" style="max-height:50vh"><table><thead><tr><th>Produto</th><th class="n">Semanas</th><th class="n m-hide">Vezes</th><th class="n m-hide">Qtd</th><th class="n">Custo</th><th class="n">% da venda</th></tr></thead><tbody>
    ${ls.map(p=>`<tr><td><span class="muted small">${esc(p.c)}</span> ${esc(cap1(p.d))}<div class="small muted">${[...new Set(p.dias)].sort().map(d=>fD(d).slice(0,5)).join(' · ')}</div></td><td class="n"><b>${p.sem.size}</b> de ${R.semanas}</td><td class="n m-hide">${p.dias.length}</td><td class="n m-hide">${qtBR(p.q)}</td><td class="n"><b>${brl(p.tc)}</b></td><td class="n">${trPctTag(trPctVenda(p,VP))}</td></tr>`).join('')}
    </tbody></table></div>${R.ls.length>ls.length?`<div class="small muted" style="margin-top:4px">mostrando ${ls.length} de ${R.ls.length}</div>`:''}`
    :`<p class="small muted" style="margin:6px 0 0">${R.semanas<2?'Ainda não dá para ver: precisa de relatórios de pelo menos 2 semanas do mês.':'Nenhum produto foi para troca em mais de uma semana neste mês ✔'}</p>`}
    <p class="small muted" style="margin:6px 0 0">% da venda = troca a preço de venda ÷ venda do produto no relatório de vendas${VP.ate?` (01 a ${fD(VP.ate)})`:''}.</p></div>`;
}

/* ===== tela Trocas da loja: produtos que voltam (todos os setores ou o setor filtrado) ===== */
async function cardTrocasRecLoja(box, fim, sid, VP){
  if(!box) return;
  const mes=fim.slice(0,7), ini=mes+'-01';
  let rows=[]; try{ let qq=S.sb.from('analise_trocas').select('setor_id,periodo_inicio,periodo_fim,custo,dados').gte('periodo_fim',ini).lte('periodo_fim',fim); if(sid) qq=qq.eq('setor_id',sid); rows=await q(qq); }catch(_){ return; }
  if(!box.isConnected) return;
  const por={}; for(const r of rows) (por[r.setor_id]=por[r.setor_id]||[]).push(r);
  let ls=[], semanas=0;
  for(const [s,rs] of Object.entries(por)){ const R=trocaRecorrentes(trocaDias(rs, ini, fim).D); semanas=Math.max(semanas,R.semanas); ls.push(...R.ls.map(p=>({...p, setor:s}))); }
  ls.sort((a,b)=>b.sem.size-a.sem.size || b.tc-a.tc);
  const tot=ls.reduce((a,p)=>a+p.tc,0), mostra=ls.slice(0,30);
  box.innerHTML=`<div class="card" style="margin-top:12px"><div class="row" style="flex-wrap:wrap;gap:6px"><h2 style="margin:0">🔁 Produtos que voltam toda semana</h2><div class="sp"></div><span class="small muted">${mesLabel(mes)} até ${fD(fim)} · ${semanas} semana(s) com relatório</span></div>
    ${ls.length?`<p class="small muted" style="margin:4px 0 8px"><b>${ls.length} produto(s)</b> foram para troca em 2 semanas ou mais, somando <b>${brl0(tot)}</b> a custo. Normalmente é pedido acima do que vende ou validade curta.</p>
    <div class="tw" style="max-height:50vh"><table><thead><tr><th>Produto</th><th class="m-hide">Setor</th><th class="n">Semanas</th><th class="n m-hide">Qtd</th><th class="n">Custo</th><th class="n">% da venda</th></tr></thead><tbody>
    ${mostra.map(p=>`<tr><td><span class="muted small">${esc(p.c)}</span> ${esc(cap1(p.d))}<div class="small muted">${[...new Set(p.dias)].sort().map(d=>fD(d).slice(0,5)).join(' · ')}<span class="m-only"> · ${esc(nomeSetor(p.setor))}</span></div></td><td class="small m-hide">${esc(nomeSetor(p.setor))}</td><td class="n"><b>${p.sem.size}</b> de ${semanas}</td><td class="n m-hide">${qtBR(p.q)}</td><td class="n"><b>${brl(p.tc)}</b></td><td class="n">${trPctTag(trPctVenda(p,VP))}</td></tr>`).join('')}
    </tbody></table></div>${ls.length>mostra.length?`<div class="small muted" style="margin-top:4px">mostrando os ${mostra.length} primeiros de ${ls.length}</div>`:''}`
    :`<p class="small muted" style="margin:6px 0 0">${semanas<2?'Ainda não dá para ver: precisa de relatórios de pelo menos 2 semanas do mês.':'Nenhum produto foi para troca em mais de uma semana neste mês ✔'}</p>`}</div>`;
}
