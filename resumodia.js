/* Resumo de ontem — quadro no topo do Painel do gerente.
   Montado sozinho com o que já está lançado: venda de ontem contra a meta do dia,
   quanto falta para a meta do mês e os setores atrás do ritmo das metas diárias.
   Se a venda de ontem ainda não foi lançada, avisa e mostra o último dia lançado. */

function resumoOntemHtml(){
  if(!S.gerente) return '';
  const ontem=ultimoDiaCobrado(), fechados=fechadosRecentes(), mesO=ontem.slice(0,7);
  // só no mês de ontem, ou no mês de hoje quando hoje é dia 1º (ontem foi o mês anterior)
  if(S.mes!==mesO && S.mes!==todayIso().slice(0,7)) return '';
  const doc=S.months[mesO];
  if(!doc){ // dia 1º: carrega o mês anterior e desenha de novo
    if(S.mesList.includes(mesO) && !S._rsCarregando){ S._rsCarregando=true; garantirMes(mesO).then(()=>{ if(S.view==='painel') render(); }).catch(()=>{}).finally(()=>{ S._rsCarregando=false; }); }
    return '';
  }
  const ks=diasDoMes(mesO).filter(k=>k<=ontem && temVenda(doc.dias?.[k]));
  const ref=ks[ks.length-1];
  const lancar='<a class="btn p" href="#lancar">＋ Lançar vendas</a>';
  if(!ref) return `<div class="card rs-ontem"><h2 style="margin:0">☀️ Resumo de ontem</h2><p class="small" style="margin:8px 0">Ainda não tem venda lançada em ${mesLabel(mesO)}.</p>${lancar}</div>`;

  const {loja, setores}=calc(doc, ref);
  const d=doc.dias[ref], vDia=vendaDia(d), mDia=+d.meta||0;
  const sem=isoOf(new Date(pDate(ref).getTime()-7*864e5)), dSem=S.months[sem.slice(0,7)]?.dias?.[sem];
  const vSem=temVenda(dSem)?vendaDia(dSem):null;
  const sinal=v=>(v>=0?'+':'−')+brl0(Math.abs(v));
  const varP=(a,b)=>b?`${a>=b?'+':'−'}${pct(Math.abs(a/b-1))}`:'';
  const cor=ok=>`color:var(--${ok?'good':'bad'})`;
  const frente=loja.real-loja.metaAte, fechou=!loja.diasRest;

  const atras=setores.filter(s=>s.metaAte>0 && s.real<s.metaAte).map(s=>({...s, gap:s.metaAte-s.real})).sort((a,b)=>b.gap-a.gap);
  const naFrente=setores.length-atras.length;
  const linha=s=>{ const vs=+(d.vendas?.[s.id])||0, ms=mDia*s.share;
    return `<div class="rs-set" data-rs="${s.id}" role="button" tabindex="0"><div class="t"><b>${esc(s.nome)}</b>${badge(s.pAte)}</div>
      <div class="small">${fechou?`Faltaram <b>${brl0(s.falta)}</b> para a meta`:`Falta <b>${brl0(s.gap)}</b> para o ritmo · precisa ${brl0(s.necDia)}/dia`}</div>
      <div class="small muted">${ref===ontemIso()?'Ontem':'No dia'}: ${vs?brl0(vs):'—'}${ms&&vs?` <span style="${cor(vs>=ms)}">(${varP(vs,ms)} da meta do dia)</span>`:''}</div></div>`; };

  const aviso = (fechados.length? `<div class="note" style="margin:8px 0">${esc(textoFechados(fechados))}</div>` : '')
    + (ref!==ontem && !avisoVendaAtivo() ? `<div class="note" style="margin:8px 0">A venda de ${fechados.length?'':'ontem ('}${fDateL(ontem)}${fechados.length?'':')'} ainda não foi lançada. Abaixo está o último dia lançado.<div style="margin-top:8px">${botaoFechou(ontem)}</div></div>` : '');
  return `<div class="card rs-ontem"><details open><summary style="cursor:pointer"><h2 style="display:inline;margin:0">☀️ ${ref===ontemIso()?'Resumo de ontem':ref===ontem?'Resumo do último dia de venda':'Resumo do último dia lançado'}</h2> <span class="small muted">${fDateL(ref)}</span></summary>
    ${aviso}
    <div class="rs-g">
      <div><div class="l">Venda do dia</div><div class="v">${brl0(vDia)}</div>
        <div class="small">${mDia?`Meta ${brl0(mDia)} · <b style="${cor(vDia>=mDia)}">${varP(vDia,mDia)}</b>`:'Sem meta no dia'}</div>
        ${vSem!=null?`<div class="small muted">${DSEM[pDate(sem).getDay()]} passada (${fDate(sem)}): ${brl0(vSem)} · ${varP(vDia,vSem)}</div>`:''}</div>
      <div><div class="l">${mesLabel(mesO)}</div><div class="v">${pct(loja.pMes)} da meta</div>
        <div class="small">${brl0(loja.real)} de ${brl0(loja.metaMes)}</div>
        <div class="small" style="${cor(frente>=0)}">${sinal(frente)} ${frente>=0?'à frente':'atrás'} das metas diárias</div></div>
      <div><div class="l">${fechou?'Fechamento do mês':'Para bater o mês'}</div><div class="v">${loja.falta<=0?'Meta batida ✔':fechou?'Faltaram '+brl0(loja.falta):brl0(loja.falta)}</div>
        <div class="small">${loja.falta>0&&loja.diasRest?`em ${loja.diasRest} dia(s): <b>${brl0(loja.necDia)}/dia</b>`:''}</div>
        ${loja.fatorNec!=null&&loja.falta>0?`<div class="small muted">${pct(loja.fatorNec,0)} das metas diárias que faltam</div>`:''}</div>
    </div>
    <div class="small" style="margin:12px 0 6px"><b>${atras.length?`${atras.length} setor(es) ${fechou?'abaixo da meta':'atrás do ritmo'}`:'Todos os setores no ritmo da meta ✔'}</b>${atras.length&&naFrente?` · ${naFrente} no ritmo ou à frente`:''}</div>
    ${atras.length?`<div class="rs-lista">${atras.map(linha).join('')}</div>`:''}
    ${ref!==ontem?`<div style="margin-top:10px">${lancar}</div>`:''}
  </details></div>`;
}

function bindResumoOntem(app, doc){
  app.querySelectorAll('.rs-set[data-rs]').forEach(el=>{
    const abrir=()=>{ const sid=el.dataset.rs;
      const alvo=app.querySelector(`.dtable tr[data-s="${sid}"]`);
      const c = alvo && alvo.offsetParent ? alvo : app.querySelector(`.mcards [data-s="${sid}"]`);
      if(c){ c.scrollIntoView({block:'center'}); abrirSetorNoPainel(c, doc, true); } };
    el.onclick=abrir; el.onkeydown=e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); abrir(); } };
  });
}
