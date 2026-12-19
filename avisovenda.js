/* Aviso de venda de ontem não lançada — faixa vermelha no topo do Painel do gerente.
   Aparece só depois das 9h (horário de Brasília), quando ontem ainda não tem venda lançada.
   Antes das 9h não cobra (a venda é lançada normalmente entre 7h e 8h15).
   Dia com meta zero (loja fechada, ex.: Natal) não é cobrado.
   Com o Painel aberto, a faixa aparece sozinha às 9h e some quando a venda entra. */

const AVISO_VENDA_HORA = 9;

function horaBrasilia(){ return +new Date().toLocaleString('en-US',{hour:'numeric',hourCycle:'h23',timeZone:'America/Sao_Paulo'}) % 24; }

/* dias até ontem (no mês de ontem) que deviam ter venda e não têm. null = não dá para saber agora. */
function diasSemVendaAteOntem(){
  const ontem=ontemIso(), doc=S.months?.[ontem.slice(0,7)];
  if(!doc) return null;
  const ds=diasDoMes(doc.mes).filter(k=>k<=ontem);
  const temMeta=ds.some(k=>+doc.dias?.[k]?.meta>0);
  const aberto=k=>!temMeta || +doc.dias?.[k]?.meta>0; // sem metas no mês, cobra todo dia
  if(temVenda(doc.dias?.[ontem]) || !aberto(ontem)) return [];
  const ult=ds.filter(k=>temVenda(doc.dias?.[k])).pop();
  return ds.filter(k=>(!ult || k>ult) && aberto(k));
}

function avisoVendaAtivo(){
  if(!S.gerente || horaBrasilia()<AVISO_VENDA_HORA) return false;
  const f=diasSemVendaAteOntem(); return !!(f && f.length);
}

function avisoVendaOntemHtml(){
  S._avisoVendaEstado=avisoVendaAtivo()?ontemIso():'';
  if(!S._avisoVendaEstado) return '';
  const ontem=ontemIso(), f=diasSemVendaAteOntem();
  const dia=fDateL;
  const outros=f.filter(k=>k!==ontem);
  return `<div class="note err av-venda" role="alert" style="margin-bottom:12px;display:flex;gap:10px;align-items:center;flex-wrap:wrap">
    <span style="flex:1;min-width:220px">⚠️ <b>A venda de ontem (${dia(ontem)}) ainda não foi lançada.</b> Já passou das ${AVISO_VENDA_HORA}h.${outros.length?` Também falta${outros.length>1?'m':''} ${outros.map(dia).join(', ')}.`:''}
      <span class="small" style="display:block;margin-top:2px">Os números do Painel vão até ${(()=>{ const doc=S.months[ontem.slice(0,7)]; const u=diasDoMes(doc.mes).filter(k=>k<=ontem && temVenda(doc.dias?.[k])).pop(); return u?fDateL(u):'o começo do mês'; })()}.</span></span>
    <a class="btn p" href="#lancar">＋ Lançar vendas</a></div>`;
}

/* confere a cada minuto: às 9h (ou quando vira o dia) a faixa aparece sem precisar recarregar.
   Não redesenha se o gerente estiver digitando ou com uma janela aberta. */
setInterval(()=>{
  if(!S.loaded || !S.gerente || S.view!=='painel' || document.hidden) return;
  if((avisoVendaAtivo()?ontemIso():'')===(S._avisoVendaEstado||'')) return;
  if($('#modalRoot')?.innerHTML.trim()) return;
  const ae=document.activeElement; if(ae && /INPUT|TEXTAREA|SELECT/.test(ae.tagName)) return;
  render();
}, 60*1000);
