/* Dias de loja fechada — nesses dias o site não pede venda, perda, troca nem ponto.
   Um dia sem venda conta como fechado quando:
   1) o gerente marcou "A loja fechou" (configuracoes, chave dias_fechados);
   2) é feriado em que a loja nunca abre (1º de janeiro, Páscoa, 1º de maio e Natal);
   3) a meta do dia é zero, num mês que tem metas diárias.
   Se entrar venda no dia, ele volta a ser um dia normal. Dia aberto que só não foi lançado continua sendo cobrado. */

const FERIADOS_FECHADOS = ['01-01','05-01','12-25'];

function feriadoFechado(k){ return FERIADOS_FECHADOS.includes(k.slice(5)) || S.datas?.get(k)?.nome==='Páscoa'; }
function lojaFechada(k, doc){
  doc = doc || S.months?.[k.slice(0,7)];
  const d = doc?.dias?.[k];
  if(temVenda(d)) return false;
  if(S.diasFechados?.has(k) || feriadoFechado(k)) return true;
  return !!d && !(+d.meta>0) && Object.values(doc.dias).some(x=>+x.meta>0);
}
/* k, ou o dia aberto mais próximo antes / depois dele */
function abertoAte(k){ for(let n=0; n<15 && lojaFechada(k); n++) k=diaAnt(k); return k; }
function abertoDesde(k, max){ for(let n=0; n<15 && lojaFechada(k) && (!max || k<max); n++) k=diaSeg(k); return k; }
/* último dia que já devia ter venda: ontem, ou o último dia aberto antes dele */
function ultimoDiaCobrado(){ return abertoAte(ontemIso()); }
/* véspera de k para os acumulados do mês: pula dias fechados enquanto tem(dia) for falso */
function vesperaCom(k, tem){ const a=diaAnt(k); let x=a; while(!tem(x) && lojaFechada(x) && x.slice(0,7)===k.slice(0,7)) x=diaAnt(x); return tem(x)?x:a; }
/* mesma coisa olhando o banco. Devolve null quando a loja ainda não tinha aberto no mês (ex.: 2 de janeiro) */
async function vesperaAcumulado(tabela, k){
  const ini=k.slice(0,8)+'01', a=diaAnt(k);
  await garantirMes(k.slice(0,7));
  if(k<=ini || !lojaFechada(a)) return a;
  const cand=[]; let x=a; while(x>=ini){ cand.push(x); if(!lojaFechada(x)) break; x=diaAnt(x); }
  const r=await q(S.sb.from(tabela).select('periodo_fim').eq('periodo_inicio',ini).in('periodo_fim',cand).order('periodo_fim',{ascending:false}).limit(1));
  if(r.length) return r[0].periodo_fim;
  return cand.every(d=>lojaFechada(d)) ? null : a;
}

const nomeFechado = k => { const n=S.datas?.get(k)?.nome; return `${fDateL(k)}${n?', '+n:''}`; };
/* dias fechados logo antes de hoje (depois do último dia aberto) */
function fechadosRecentes(){ const u=ultimoDiaCobrado(), out=[]; for(let k=diaSeg(u); k<=ontemIso(); k=diaSeg(k)) out.push(k); return out; }
function textoFechados(ks){ return `🔒 Loja fechada em ${ks.map(nomeFechado).join(' e ')}. ${ks.length>1?'Esses dias não precisam':'Esse dia não precisa'} de venda, perda nem relatório.`; }

async function carregarFechados(){
  try{ const r=await q(S.sb.from('configuracoes').select('valor').eq('chave','dias_fechados').limit(1)); S.diasFechados=new Set(r[0]?.valor?.dias||[]); }
  catch(e){ S.diasFechados=S.diasFechados||new Set(); }
}
async function marcarFechado(k, fechado){
  if(S.preview) return toast('Modo visualização: nada é salvo.',4000);
  try{
    // lê de novo antes de gravar, para não apagar um dia marcado em outro aparelho
    const r=await q(S.sb.from('configuracoes').select('valor').eq('chave','dias_fechados').limit(1));
    const dias=new Set(r[0]?.valor?.dias||[]); if(fechado) dias.add(k); else dias.delete(k);
    await q(S.sb.from('configuracoes').upsert({chave:'dias_fechados', valor:{dias:[...dias].sort()}, atualizado_em:new Date().toISOString()}));
    S.diasFechados=dias; S._alertas=null; if(fechado && S.lancData===k) S.lancData=null;
    toast(fechado?`${fDate(k)} marcado como loja fechada ✔`:`${fDate(k)} voltou a ser dia aberto ✔`); render();
  }catch(e){ toast('Não foi possível salvar: '+(e.message||e),6000); }
}
const botaoFechou = (k, texto) => `<button type="button" class="btn" data-fechou="${k}">🔒 ${texto||`A loja fechou em ${fDate(k)}`}</button>`;
document.addEventListener('click', e=>{
  const b=e.target.closest && e.target.closest('[data-fechou],[data-abriu]'); if(!b || !S.gerente) return;
  if(b.dataset.abriu) return marcarFechado(b.dataset.abriu, false);
  const k=b.dataset.fechou;
  confirmBox(`A loja ficou fechada em ${fDateL(k)}? O site para de pedir venda, perda e relatório desse dia. Dá para desfazer em Lançar vendas.`, ()=>marcarFechado(k, true));
});
/* faixa do dia escolhido em Lançar vendas */
function faixaFechado(k, doc){
  if(!S.gerente || temVenda(doc.dias?.[k])) return '';
  if(lojaFechada(k, doc)) return `<div class="note small" style="margin-bottom:10px;display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span style="flex:1;min-width:200px">🔒 <b>Loja fechada.</b> Esse dia não precisa de venda nem de perda. Se a loja abriu, é só lançar a venda.</span>${S.diasFechados?.has(k)?`<button type="button" class="btn" data-abriu="${k}">Desfazer</button>`:''}</div>`;
  return k<todayIso() ? `<div style="margin-bottom:10px">${botaoFechou(k,'A loja fechou nesse dia')}</div>` : '';
}
