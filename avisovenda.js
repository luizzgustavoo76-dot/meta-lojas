/* Aviso de venda de ontem não lançada — faixa vermelha no topo do Painel do gerente.
   Aparece só depois das 9h (horário de Brasília), quando ontem ainda não tem venda lançada.
   Antes das 9h não cobra (a venda é lançada normalmente entre 7h e 8h15).
   Dia de loja fechada (fechado.js) não é cobrado.
   Com o Painel aberto, a faixa aparece sozinha às 9h e some quando a venda entra. */

const AVISO_VENDA_HORA = 9;

function horaBrasilia(){ return +new Date().toLocaleString('en-US',{hour:'numeric',hourCycle:'h23',timeZone:'America/Sao_Paulo'}) % 24; }

/* dias de loja aberta até ontem que deviam ter venda e não têm. null = não dá para saber agora.
   Dia de loja fechada (fechado.js) fica de fora. */
function diasSemVendaAteOntem(){
  const ate=ultimoDiaCobrado(), doc=S.months?.[ate.slice(0,7)];
  if(!doc) return null;
  const ds=diasDoMes(doc.mes).filter(k=>k<=ate);
  const ult=ds.filter(k=>temVenda(doc.dias?.[k])).pop();
  return ds.filter(k=>(!ult || k>ult) && !lojaFechada(k,doc));
}

function avisoVendaAtivo(){
  if(!S.gerente || horaBrasilia()<AVISO_VENDA_HORA) return false;
  const f=diasSemVendaAteOntem(); return !!(f && f.length);
}

function avisoVendaOntemHtml(){
  S._avisoVendaEstado=avisoVendaAtivo()?ontemIso():'';
  if(!S._avisoVendaEstado) return '';
  const f=diasSemVendaAteOntem(), alvo=f[f.length-1], outros=f.slice(0,-1), dia=fDateL;
  const doc=S.months[alvo.slice(0,7)], u=diasDoMes(doc.mes).filter(k=>k<=alvo && temVenda(doc.dias?.[k])).pop();
  return `<div class="note err av-venda" role="alert" style="margin-bottom:12px;display:flex;gap:10px;align-items:center;flex-wrap:wrap">
    <span style="flex:1;min-width:220px">⚠️ <b>A venda de ${alvo===ontemIso()?`ontem (${dia(alvo)})`:dia(alvo)} ainda não foi lançada.</b> Já passou das ${AVISO_VENDA_HORA}h.${outros.length?` Também falta${outros.length>1?'m':''} ${outros.map(dia).join(', ')}.`:''}
      <span class="small" style="display:block;margin-top:2px">Os números do Painel vão até ${u?dia(u):'o começo do mês'}.</span></span>
    ${botaoFechou(alvo)}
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
