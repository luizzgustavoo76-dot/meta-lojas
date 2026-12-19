/* ===================== Setores vs. ano passado =====================
   Quadro no Painel: quanto cada setor está acima ou abaixo do mesmo período de 2025 (ano anterior).
   Três jeitos de olhar (abas):
   • No mês: dia 1 até a data × dia 1 até o mesmo dia do mês do ano passado (igual ao Comparativo).
   • Últimos 7 dias: os 7 dias até a data × os 7 dias do ano passado terminando no mesmo dia da semana
     (sexta com sexta), para ver se o setor acelerou ou caiu na última semana.
   • No ano: 1º de janeiro até a data × 1º de janeiro até o mesmo dia do ano passado (carrega os meses na hora).
   Só conta dias que têm venda por setor nos dois anos lançada (dias lançados só no total ficam de fora). */

function yoyIso(dt){ return `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}-${String(dt.getDate()).padStart(2,'0')}`; }
function yoyAdd(k, n){ const d=pDate(k); d.setDate(d.getDate()+n); return yoyIso(d); }
function yoyDias(ini, fim){ const out=[]; for(let k=ini; k<=fim; k=yoyAdd(k,1)) out.push(k); return out; }
function yoyMesmoDia(k){ // mesmo dia do mês no ano anterior (29/02 vira 28/02)
  const [y,m,d]=k.split('-').map(Number); return mesmoDiaEm(`${y-1}-${String(m).padStart(2,'0')}`, d);
}
/* soma da venda por setor num intervalo; devolve também os meses que faltam carregar */
function yoySoma(ini, fim){
  const tot={}, falta=new Set(); let loja=0, dias=0;
  for(const k of yoyDias(ini, fim)){
    const doc=S.months[k.slice(0,7)]; if(!doc){ if(S.mesList?.includes(k.slice(0,7))) falta.add(k.slice(0,7)); continue; }
    const d=doc.dias?.[k]; if(!d || !d.vendas || !Object.keys(d.vendas).length) continue;
    dias++; for(const [sid,v] of Object.entries(d.vendas)){ const n=+v||0; tot[sid]=(tot[sid]||0)+n; loja+=n; }
  }
  return { tot, loja, dias, falta:[...falta] };
}
function yoyPeriodos(modo, cut){
  if(modo==='7d'){ const fimA=mesmoDiaSemanaEm(`${+cut.slice(0,4)-1}-${cut.slice(5,7)}`, cut);
    return { a:[yoyAdd(cut,-6), cut], b:[yoyAdd(fimA,-6), fimA] }; }
  if(modo==='ano') return { a:[`${cut.slice(0,4)}-01-01`, cut], b:[`${+cut.slice(0,4)-1}-01-01`, yoyMesmoDia(cut)] };
  return { a:[`${cut.slice(0,7)}-01`, cut], b:[`${+cut.slice(0,4)-1}-${cut.slice(5,7)}-01`, yoyMesmoDia(cut)] };
}

function anoPassadoSetores(doc, cut, modo){
  const P=yoyPeriodos(modo, cut), A=yoySoma(...P.a), B=yoySoma(...P.b);
  const falta=[...new Set([...A.falta, ...B.falta])];
  const linhas=doc.setores.map(s=>{ const a=A.tot[s.id]||0, b=B.tot[s.id]||0;
    return { id:s.id, nome:s.nome||nomeSetor(s.id), a, b, dif:a-b, v: b>0? a/b-1 : null }; }).filter(x=>x.a>0||x.b>0);
  const a=linhas.reduce((t,x)=>t+x.a,0), b=linhas.reduce((t,x)=>t+x.b,0);
  return { P, linhas, a, b, dif:a-b, v: b>0? a/b-1 : null, falta, diasA:A.dias, diasB:B.dias };
}

function cardAnoPassadoSetores(doc){
  if(!S.cutoff || !doc || doc.setores.length<2) return '';
  const modo=S.yoyModo||'mes';
  let r; try{ r=anoPassadoSetores(doc, S.cutoff, modo); }catch(e){ console.error(e); return ''; }
  // meses que ainda não estão na memória: carrega e redesenha
  if(r.falta.length && !S._yoyCarregando && !S._yoyErro){ S._yoyCarregando=true;
    (modo==='ano' ? carregarTudo() : Promise.all(r.falta.map(m=>garantirMes(m))))
      .catch(e=>{ console.error(e); S._yoyErro=true; }).finally(()=>{ S._yoyCarregando=false; if(S.view==='painel') render(); }); }
  const tabs=`<div class="tabs2 yoy-tabs">${[['mes','No mês'],['7d','Últimos 7 dias'],['ano','No ano']].map(([k,t])=>`<button data-yoy="${k}" class="${modo===k?'on':''}">${t}</button>`).join('')}</div>`;
  const head=`<div class="row m-dobra-h" style="margin-bottom:8px;gap:8px;flex-wrap:wrap"><h2 style="margin:0">📅 Setores vs. ano passado</h2><div class="sp"></div>${tabs}</div>`;
  const per=`${fDate(r.P.a[0])} a ${fDate(r.P.a[1])} de ${r.P.a[1].slice(0,4)} × ${fDate(r.P.b[0])} a ${fDate(r.P.b[1])} de ${r.P.b[1].slice(0,4)}`;
  if(r.falta.length && !S._yoyErro) return `<div class="card m-dobra yoy-card" data-dobra="anopassado" data-aberto="1" style="margin-top:12px">${head}<div class="empty"><span class="spin"></span> Carregando ${modo==='ano'?'os meses do ano':'o período do ano passado'}…</div></div>`;
  if(r.falta.length) return `<div class="card m-dobra yoy-card" data-dobra="anopassado" data-aberto="1" style="margin-top:12px">${head}<p class="small" style="margin:0;color:var(--bad)">Não consegui carregar os meses desse período. Atualize a página e tente de novo.</p></div>`;
  if(!r.b) return `<div class="card m-dobra yoy-card" data-dobra="anopassado" data-aberto="1" style="margin-top:12px">${head}<p class="small muted" style="margin:0">Sem venda por setor lançada no ano passado para ${per}.</p></div>`;
  const sinal=v=>v>0?'+':v<0?'−':'';
  const pc=v=>v==null?'<span class="muted">novo</span>':`<b style="color:${v>=0?'var(--good)':'var(--bad)'}">${v>0?'▲ ':v<0?'▼ ':''}${sinal(v)}${pct(Math.abs(v))}</b>`;
  const rs=v=>`<span style="color:${v>=0?'var(--good)':'var(--bad)'}">${sinal(v)}${brl0(Math.abs(v))}</span>`;
  const ord=[...r.linhas].sort((x,y)=>(y.v??9)-(x.v??9));
  const maxAbs=Math.max(0.05, ...ord.filter(x=>x.v!=null).map(x=>Math.min(Math.abs(x.v),0.6)));
  const barra=v=>{ if(v==null) return ''; const w=Math.min(Math.abs(v),0.6)/maxAbs*50;
    return `<div class="yoy-bar"><i style="${v>=0?`left:50%;width:${w}%;background:var(--good)`:`right:50%;width:${w}%;background:var(--bad)`}"></i></div>`; };
  const acima=r.linhas.filter(x=>x.v!=null&&x.v>=0), abaixo=r.linhas.filter(x=>x.v!=null&&x.v<0);
  const top=ord.find(x=>x.v!=null), pior=[...ord].reverse().find(x=>x.v!=null&&x.v<0);
  const maiorR=[...r.linhas].sort((x,y)=>y.dif-x.dif)[0];
  const resumo=`A loja está ${r.v==null?'—':r.v>=0?`<b style="color:var(--good)">${pct(r.v)} acima</b>`:`<b style="color:var(--bad)">${pct(-r.v)} abaixo</b>`} do ano passado (${rs(r.dif)}). <b>${acima.length}</b> de ${acima.length+abaixo.length} setores estão acima${top?`; quem mais cresceu foi <b>${esc(top.nome)}</b> (${pc(top.v)})`:''}${maiorR&&maiorR.dif>0&&maiorR!==top?`, e quem mais somou em reais foi <b>${esc(maiorR.nome)}</b> (${rs(maiorR.dif)})`:''}.${pior?` ${abaixo.length===1?'Só':'O que mais caiu:'} <b>${esc(pior.nome)}</b> ${abaixo.length===1?'está abaixo':''} (${pc(pior.v)}, ${rs(pior.dif)}).`:''}`;
  const aviso = r.diasA!==r.diasB ? `<p class="small" style="margin:4px 0 0;color:#a46a00">⚠ ${r.diasA} dia(s) com venda por setor este ano e ${r.diasB} no ano passado nesse período: a comparação pode ficar desigual.</p>` : '';
  const datas=[...datasNoPeriodo(...r.P.a).map(d=>d.nome)], datasB=[...datasNoPeriodo(...r.P.b).map(d=>d.nome)];
  const soA=datas.filter(n=>!datasB.includes(n)), soB=datasB.filter(n=>!datas.includes(n));
  const avisoDt = (soA.length||soB.length) ? `<p class="small muted" style="margin:4px 0 0">📌 Datas diferentes nos dois períodos: ${soA.length?`só este ano ${esc(soA.join(', '))}`:''}${soA.length&&soB.length?' · ':''}${soB.length?`só no ano passado ${esc(soB.join(', '))}`:''}.</p>` : '';
  const anoA=r.P.a[1].slice(0,4), anoB=r.P.b[1].slice(0,4);
  return `<div class="card m-dobra yoy-card" data-dobra="anopassado" data-aberto="1" style="margin-top:12px">
    ${head}
    <p class="small muted" style="margin:0 0 6px">${per}${modo==='7d'?' (mesmo dia da semana)':''}</p>
    <p style="margin:0 0 8px">${resumo}</p>${aviso}${avisoDt}
    <div class="tw" style="margin-top:8px;max-height:none"><table class="ord yoy-tab"><thead><tr><th>Setor</th><th class="n m-hide">${anoA}</th><th class="n m-hide">${anoB}</th><th class="n">Diferença</th><th class="n">%</th><th class="m-hide" style="min-width:150px">abaixo ◂ ▸ acima</th></tr></thead><tbody>
    ${ord.map(x=>`<tr><td><a href="#setor" data-pmset="${x.id}" style="color:inherit"><b>${esc(x.nome)}</b></a><div class="small muted m-only">${brl0(x.a)} × ${brl0(x.b)}</div><div class="m-only" style="margin-top:4px">${barra(x.v)}</div></td>
      <td class="n m-hide" data-v="${x.a}">${brl0(x.a)}</td><td class="n m-hide" data-v="${x.b}">${brl0(x.b)}</td>
      <td class="n" data-v="${x.dif}"><b>${rs(x.dif)}</b></td><td class="n" data-v="${x.v??''}">${pc(x.v)}</td><td class="m-hide">${barra(x.v)}</td></tr>`).join('')}
    </tbody><tfoot><tr><td><b>Total dos setores</b><div class="small muted m-only">${brl0(r.a)} × ${brl0(r.b)}</div></td><td class="n m-hide"><b>${brl0(r.a)}</b></td><td class="n m-hide"><b>${brl0(r.b)}</b></td><td class="n"><b>${rs(r.dif)}</b></td><td class="n">${pc(r.v)}</td><td class="m-hide">${barra(r.v)}</td></tr></tfoot></table></div>
    <p class="small muted" style="margin:6px 0 0"><span class="m-only">Embaixo do setor: ${anoA} × ${anoB}. </span>Soma só os dias com venda por setor lançada. "Últimos 7 dias" compara com os 7 dias do ano passado que terminam no mesmo dia da semana. Toque no setor para abrir · clique no título da coluna para ordenar.</p>
  </div>`;
}
document.addEventListener('click',e=>{ const b=e.target.closest&&e.target.closest('[data-yoy]'); if(!b) return; e.preventDefault(); S.yoyModo=b.dataset.yoy; render(); });
