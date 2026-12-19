/* ===================== Melhores e piores dias da semana =====================
   Em que dia da semana a loja e cada setor vendem mais e menos, para ajudar na escala e nas ofertas.
   • Período: últimos 3, 6 ou 12 meses até o dia escolhido em "Dados até".
   • Média de venda de cada dia da semana (só dias com venda lançada no setor).
   • Datas especiais (feriados, vésperas, Black Friday…) ficam de fora para não distorcer.
   • "Dia médio" = média dos 7 dias da semana; cada dia aparece como % acima/abaixo dele.
   • O "pior dia" é escolhido de segunda a sábado: o domingo é meio período (fecha 12h) e seria
     sempre o pior; ele continua aparecendo na tabela. */

const DS_ORD = [1,2,3,4,5,6,0]; // seg..dom
const DS_NOME = ['domingo','segunda','terça','quarta','quinta','sexta','sábado'];
const DS_CURTO = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];

function dsAddMeses(iso, n){ const d=pDate(iso); const dia=d.getDate(); d.setDate(1); d.setMonth(d.getMonth()+n); const fim=new Date(d.getFullYear(), d.getMonth()+1, 0).getDate(); d.setDate(Math.min(dia, fim)); return isoOf(d); }

async function dsDados(fim, meses){
  const ini=isoOf(new Date(pDate(dsAddMeses(fim, -meses)).getTime()+864e5));
  const chave=`${ini}|${fim}|${S.preview?S.preview.setores.join(','):''}`;
  if(S._ds && S._ds.chave===chave && Date.now()-S._ds.t<5*60e3) return S._ds.r;
  const rows=await todasLinhas(()=>S.sb.from('lancamentos').select('data,setor_id,venda').gte('data',ini).lte('data',fim).gt('venda',0).order('data').order('setor_id'));
  const r={ini, fim, rows: S.preview? rows.filter(x=>S.preview.setores.includes(x.setor_id)) : rows};
  S._ds={chave, t:Date.now(), r}; return r;
}

/* calcula as médias por dia da semana; setores = lista de ids */
function dsCalc(dados, setores){
  const esp=S.datas||new Map();
  const porDia={}; let fora=new Set();
  for(const x of dados.rows){
    if(esp.has(x.data)){ fora.add(x.data); continue; }
    (porDia[x.data]=porDia[x.data]||{})[x.setor_id]=+x.venda;
  }
  const linha=(fn)=>{ // fn(diaObj) -> valor ou null
    const s=Array(7).fill(0), n=Array(7).fill(0);
    for(const [k,o] of Object.entries(porDia)){ const v=fn(o); if(!(v>0)) continue; const w=pDate(k).getDay(); s[w]+=v; n[w]++; }
    const med=s.map((v,i)=>n[i]?v/n[i]:null), ok=med.filter(v=>v!=null);
    if(ok.length<7) return null;
    const base=sum(ok)/ok.length; const ix=med.map(v=>v/base-1);
    const util=[1,2,3,4,5,6];
    const melhor=DS_ORD.reduce((a,b)=>med[b]>med[a]?b:a, 1);
    const pior=util.reduce((a,b)=>med[b]<med[a]?b:a, 1);
    return {med, n, ix, base, melhor, pior};
  };
  const out=[];
  for(const id of setores){ const l=linha(o=>o[id]); if(l) out.push({id, nome:nomeSetor(id), ...l}); }
  const loja = S.gerente && !S.preview ? linha(o=>sum(Object.values(o))) : null;
  const nDias=Object.keys(porDia).length;
  return {setores:out, loja, nDias, fora:fora.size};
}

const dsCor=p=>{ if(p==null) return ''; const a=Math.min(Math.abs(p)/0.6,1); return p>=0? `rgba(31,138,76,${(0.08+a*0.32).toFixed(2)})` : `rgba(198,40,40,${(0.06+a*0.26).toFixed(2)})`; };
const dsPc=p=>p==null?'—':`${p>=0?'+':'−'}${Math.round(Math.abs(p)*100)}%`;
const dsMil=v=>v==null?'—':v>=1000? `${(v/1000).toLocaleString('pt-BR',{maximumFractionDigits:v>=10000?0:1})} mil` : brl0(v);

function dsBarras(l, alto){
  const mx=Math.max(...l.med.filter(v=>v!=null));
  return `<div class="ds-bars" style="height:${alto}px">${DS_ORD.map(w=>{ const v=l.med[w], h=v? Math.max(4, v/mx*(alto-30)) : 0;
    const c= w===l.melhor? 'var(--good)' : w===l.pior? 'var(--bad)' : w===0? '#c9c2b5' : '#8fa7c4';
    return `<div class="ds-b" title="${DS_NOME[w]}: ${brl0(v)} em média (${dsPc(l.ix[w])} do dia médio, ${l.n[w]} dias)"><span class="ds-bv">${dsPc(l.ix[w])}</span><i style="height:${h}px;background:${c}"></i><span class="ds-bl">${DS_CURTO[w]}</span></div>`; }).join('')}</div>`;
}

function dsCabecalho(titulo, d){
  const per=S.dsMeses||3;
  return `<div class="row m-dobra-h" style="margin-bottom:8px"><h2 style="margin:0">${titulo}</h2><div class="sp"></div>
    <div class="tabs2 ds-per">${[3,6,12].map(m=>`<button data-dsm="${m}" class="${per===m?'on':''}">${m} meses</button>`).join('')}</div></div>`;
}
function dsRodape(c, d){
  return `<p class="small muted" style="margin:8px 0 0">Média de venda de cada dia da semana de ${fDate(d.ini)}/${d.ini.slice(2,4)} a ${fDate(d.fim)}/${d.fim.slice(2,4)} (${c.nDias} dias com venda${c.fora?`; ${c.fora} data(s) especial(is) como feriados e vésperas ficaram de fora`:''}). O % compara com o dia médio da semana do próprio setor. <b style="color:var(--good)">▲</b> dia mais forte · <b style="color:var(--bad)">▼</b> dia mais fraco de segunda a sábado (o domingo é meio período e fica de fora do "mais fraco").</p>`;
}

async function dsMontar(box, doc, sid){
  const fim=S.cutoff, meses=S.dsMeses||3;
  let d; try{ d=await dsDados(fim, meses); }catch(e){ box.innerHTML=`<h2>📅 Melhores e piores dias da semana</h2><div class="note err">Erro: ${esc(e.message)}</div>`; return; }
  if(!box.isConnected) return;
  const ids= sid? [sid] : doc.setores.map(s=>s.id);
  const c=dsCalc(d, ids);
  if(sid) box.innerHTML=dsHtmlSetor(c, d); else box.innerHTML=dsHtmlLoja(c, d);
  box.querySelectorAll('[data-dsm]').forEach(b=>b.onclick=e=>{ e.stopPropagation(); S.dsMeses=+b.dataset.dsm; box.innerHTML='<span class="spin"></span> Calculando…'; dsMontar(box, doc, sid); });
  box.querySelectorAll('[data-dsv]').forEach(b=>b.onclick=e=>{ e.stopPropagation(); S.dsVer=b.dataset.dsv; dsMontar(box, doc, sid); });
  box.querySelectorAll('[data-dsset]').forEach(a=>a.onclick=e=>{ e.preventDefault(); S.setorSel=a.dataset.dsset; S.setorAba='dia'; S.voltarPainel=true; location.hash='#setor'; window.scrollTo(0,0); });
  dsDobra(box);
}

function dsHtmlLoja(c, d){
  const head=dsCabecalho('📅 Melhores e piores dias da semana', d);
  if(!c.setores.length) return head+`<p class="muted">Ainda não há venda lançada suficiente nesse período (precisa de pelo menos um dia de cada dia da semana).</p>`;
  const L=c.loja, ver=S.dsVer||'pct';
  const dif=c.setores.filter(s=>L && s.melhor!==L.melhor);
  const fracos={}; c.setores.forEach(s=>(fracos[s.pior]=fracos[s.pior]||[]).push(s));
  const resumo = L? `<p style="margin:0 0 6px">A loja vende mais no <b style="color:var(--good)">${DS_NOME[L.melhor]}</b> (${brl0(L.med[L.melhor])} em média, ${dsPc(L.ix[L.melhor])} do dia médio). De segunda a sábado, o dia mais fraco é <b style="color:var(--bad)">${DS_NOME[L.pior]}</b> (${brl0(L.med[L.pior])}, ${dsPc(L.ix[L.pior])}). Domingo, meio período, fica em ${brl0(L.med[0])}.</p>
    ${dif.length?`<p style="margin:0 0 10px">Com dia forte diferente da loja: ${dif.map(s=>`<a href="#setor" data-dsset="${s.id}" style="color:inherit"><b>${esc(s.nome)}</b></a> (${DS_NOME[s.melhor]}, ${dsPc(s.ix[s.melhor])})`).join(', ')}.</p>`:`<p style="margin:0 0 10px">Todos os setores têm o ${DS_NOME[L.melhor]} como dia mais forte.</p>`}` : '';
  const cel=(l,w)=>{ const v=l.med[w]; const mk= w===l.melhor? '<b style="color:var(--good)">▲</b> ' : w===l.pior? '<b style="color:var(--bad)">▼</b> ' : '';
    const txt= ver==='rs'? dsMil(v) : dsPc(l.ix[w]);
    return `<td class="n" style="background:${dsCor(l.ix[w])};${w===l.melhor||w===l.pior?'font-weight:700':''}" data-v="${ver==='rs'?v:l.ix[w]}" title="${DS_NOME[w]}: ${brl0(v)} em média · ${dsPc(l.ix[w])} do dia médio · ${l.n[w]} dias">${mk}${txt}</td>`; };
  const tab=`<div class="d-only"><div class="row" style="margin-bottom:6px"><div class="tabs2"><button data-dsv="pct" class="${ver==='pct'?'on':''}">% vs. dia médio</button><button data-dsv="rs" class="${ver==='rs'?'on':''}">Média em R$</button></div></div>
    <div class="tw" style="max-height:none"><table class="ord ds-tab"><thead><tr><th>Setor</th>${DS_ORD.map(w=>`<th class="n">${DS_CURTO[w]}</th>`).join('')}<th class="n">Dia médio</th></tr></thead><tbody>
    ${c.setores.map(s=>`<tr><td><a href="#setor" data-dsset="${s.id}" style="color:inherit"><b>${esc(s.nome)}</b></a></td>${DS_ORD.map(w=>cel(s,w)).join('')}<td class="n" data-v="${s.base}">${brl0(s.base)}</td></tr>`).join('')}
    </tbody>${L?`<tfoot><tr><td><b>Loja</b></td>${DS_ORD.map(w=>cel(L,w)).join('')}<td class="n"><b>${brl0(L.base)}</b></td></tr></tfoot>`:''}</table></div></div>`;
  const lst=`<div class="m-only">${L?`<div class="ds-m"><div class="row"><b>Loja</b><div class="sp"></div><span class="small"><b style="color:var(--good)">▲ ${DS_CURTO[L.melhor]} ${dsPc(L.ix[L.melhor])}</b> · <b style="color:var(--bad)">▼ ${DS_CURTO[L.pior]} ${dsPc(L.ix[L.pior])}</b></span></div>${dsBarras(L,92)}</div>`:''}
    ${c.setores.map(s=>`<div class="ds-m"><div class="row"><a href="#setor" data-dsset="${s.id}" style="color:inherit"><b>${esc(s.nome)}</b></a><div class="sp"></div><span class="small"><b style="color:var(--good)">▲ ${DS_CURTO[s.melhor]} ${dsPc(s.ix[s.melhor])}</b> · <b style="color:var(--bad)">▼ ${DS_CURTO[s.pior]} ${dsPc(s.ix[s.pior])}</b></span></div>${dsBarras(s,92)}</div>`).join('')}</div>`;
  return head+resumo+tab+lst+dsRodape(c,d);
}

function dsHtmlSetor(c, d){
  const head=dsCabecalho('📅 Melhores e piores dias da semana', d);
  const s=c.setores[0];
  if(!s) return head+`<p class="muted">Ainda não há venda lançada suficiente nesse período para este setor.</p>`;
  const txt=`<p style="margin:0 0 8px">${S.gerente?'O setor':'Seu setor'} vende mais no <b style="color:var(--good)">${DS_NOME[s.melhor]}</b> (${brl0(s.med[s.melhor])} em média, ${dsPc(s.ix[s.melhor])} do dia médio). De segunda a sábado, o dia mais fraco é <b style="color:var(--bad)">${DS_NOME[s.pior]}</b> (${brl0(s.med[s.pior])}, ${dsPc(s.ix[s.pior])}).</p>`;
  const tabela=`<div class="small muted" style="margin-top:6px">Venda média por dia:</div><div class="ds-vals">${DS_ORD.map(w=>`<div><b>${dsMil(s.med[w])}</b></div>`).join('')}</div>`;
  return head+txt+dsBarras(s,150)+tabela+dsRodape(c,d);
}

function dsDobra(box){ S.dobras=S.dobras||{}; const k=box.dataset.dobra; box.classList.toggle('m-aberto', k in S.dobras ? S.dobras[k] : box.dataset.aberto==='1'); }
function cardDiasSemana(app, doc, sid, antes){
  if(!doc || !S.cutoff) return;
  if(!sid && !S.gerente) return;
  const box=document.createElement('div'); box.className='card m-dobra ds-card'; box.dataset.dobra= sid? 'ds-setor' : 'ds-loja'; box.style.marginTop='12px'; if(sid) box.dataset.aberto='1';
  box.innerHTML='<div class="m-dobra-h"><span class="spin"></span> Calculando os melhores dias da semana…</div>';
  if(antes && antes.parentElement===app) app.insertBefore(box, antes); else app.appendChild(box);
  dsMontar(box, doc, sid);
}
