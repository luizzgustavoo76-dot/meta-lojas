/* Perda e troca fora do normal por setor.
   "Normal" = média do próprio setor nos meses anteriores (perda e troca em % da venda),
   porque cada setor tem um nível próprio (hortifrúti perde muito mais que mercearia).
   Perda: % da venda no mês até o dia escolhido (lançamentos). Troca: sempre o acumulado do mês (01 até o último relatório). */

const FN_MESES = 6;      // quantos meses com dado entram na média
const FN_JANELA = 12;    // até quantos meses para trás procurar esses meses

async function calcularForaNormal(doc, forcar){
  const chave=doc.mes+'|'+(S.cutoff||'');
  if(!forcar && S._foraNormal && S._foraNormal.chave===chave && Date.now()-S._foraNormal.t<5*60e3) return S._foraNormal.r;
  const L=await carregarLimites();
  const ini=doc.mes+'-01', fim=fimDoMes(doc.mes), refIni=mesAnterior(doc.mes,FN_JANELA)+'-01', refFim=diaAnt(ini);
  const [lanc, trc] = await Promise.all([
    todasLinhas(()=>S.sb.from('lancamentos').select('data,setor_id,venda,perda').gte('data',refIni).lte('data',refFim).order('data').order('setor_id')),
    todasLinhas(()=>S.sb.from('analise_trocas').select('setor_id,periodo_inicio,periodo_fim,custo').gte('periodo_fim',refIni).lte('periodo_fim',fim).order('id')) ]);

  // venda e perda por setor e mês (meses anteriores) e venda por dia (para os períodos das trocas)
  const pm={}, vDia={};
  for(const r of lanc){ const m=r.data.slice(0,7), k=r.setor_id+'|'+m; const x=pm[k]||(pm[k]={v:0,p:0}); x.v+=+r.venda||0; x.p+=+r.perda||0; (vDia[r.setor_id]||(vDia[r.setor_id]={}))[r.data]=+r.venda||0; }
  const vendaRef=(sid,a,b)=>{ let s=0; for(const [d,v] of Object.entries(vDia[sid]||{})) if(d>=a&&d<=b) s+=v; return s; };
  const vendaAtual=(sid,a,b)=>{ let s=0; for(const k of diasDoMes(doc.mes)){ if(k<a||k>b) continue; s+=+(doc.dias?.[k]?.vendas?.[sid]||0); } return s; };

  // último acumulado do mês (começa no dia 1) de cada setor, por mês
  const acum={};
  for(const r of trc){ if(r.periodo_inicio.slice(8)!=='01' || r.periodo_inicio.slice(0,7)!==r.periodo_fim.slice(0,7)) continue;
    const k=r.setor_id+'|'+r.periodo_fim.slice(0,7), a=acum[k]; if(!a || r.periodo_fim>a.periodo_fim) acum[k]=r; }

  const mesesRef=[]; for(let i=1;i<=FN_JANELA;i++) mesesRef.push(mesAnterior(doc.mes,i));
  const {p:pA, v:vA}=perdaVendaMes(doc, S.cutoff);
  const nivel=(atual,media,excesso,min)=>{ if(media==null||!(media>0)||atual==null) return null; const r=atual/media-1;
    if(r*100<L.foraNormal || excesso<min) return null; return r*100>=L.foraNormalAlto?'alto':'medio'; };

  const linhas=doc.setores.map(s=>{
    // perda: meses anteriores com perda lançada
    const refP=mesesRef.map(m=>pm[s.id+'|'+m]).filter(x=>x && x.v>0 && x.p>0).slice(0,FN_MESES);
    const mediaP=refP.length>=2 ? refP.reduce((a,x)=>a+x.p,0)/refP.reduce((a,x)=>a+x.v,0)*100 : null;
    const vendaP=vA[s.id]||0, perda=pA[s.id]||0, pcP=vendaP? perda/vendaP*100 : null;
    const excP=mediaP==null||pcP==null? 0 : (pcP-mediaP)/100*vendaP;
    // troca: acumulado do mês
    const at=acum[s.id+'|'+doc.mes]; let pcT=null, troca=0, vendaT=0, ateT=null;
    if(at){ troca=+at.custo||0; ateT=at.periodo_fim; vendaT=vendaAtual(s.id,at.periodo_inicio,at.periodo_fim); pcT=vendaT? troca/vendaT*100 : null; }
    const refT=mesesRef.map(m=>acum[s.id+'|'+m]).filter(Boolean).map(r=>({c:+r.custo||0, v:vendaRef(s.id,r.periodo_inicio,r.periodo_fim)})).filter(x=>x.v>0).slice(0,FN_MESES);
    const mediaT=refT.length ? refT.reduce((a,x)=>a+x.c,0)/refT.reduce((a,x)=>a+x.v,0)*100 : null;
    const excT=mediaT==null||pcT==null? 0 : (pcT-mediaT)/100*vendaT;
    return { s, perda, pcP, mediaP, nP:refP.length, excP, nivP:nivel(pcP,mediaP,excP,L.foraNormalMin),
             troca, pcT, mediaT, nT:refT.length, excT, ateT, nivT:at? nivel(pcT,mediaT,excT,L.foraNormalTrocaMin) : null };
  }).filter(x=>x.perda || x.troca || x.mediaP!=null || x.mediaT!=null);
  const peso=n=>n==='alto'?2:n==='medio'?1:0;
  linhas.sort((a,b)=>(peso(b.nivP)+peso(b.nivT))-(peso(a.nivP)+peso(a.nivT)) || (b.excP+b.excT)-(a.excP+a.excT));
  const r={linhas, L};
  S._foraNormal={chave, t:Date.now(), r};
  return r;
}

const fnPc=v=>v==null?'—':v.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%';
const fnVezes=(a,m)=>(a==null||!(m>0))?'':` · ${a>=m?'+':''}${Math.round((a/m-1)*100)}%`;
const fnCor=n=>n==='alto'?'var(--bad)':n==='medio'?'var(--warn)':'inherit';
const fnIco=n=>n==='alto'?'🔴':n==='medio'?'🟡':'';

async function cardForaNormalPainel(app, doc){
  if(!S.gerente) return;
  const box=document.createElement('div'); box.className='card fn-card'; box.style.marginTop='12px';
  box.innerHTML='<span class="spin"></span> Conferindo perda e troca fora do normal…'; app.appendChild(box);
  let r; try{ r=await calcularForaNormal(doc); }catch(e){ box.innerHTML=`<h2>📈 Perda e troca fora do normal</h2><div class="note err">Erro: ${esc(e.message)}</div>`; return; }
  if(!box.isConnected) return;
  const {linhas, L}=r; const fora=linhas.filter(x=>x.nivP||x.nivT), alto=fora.filter(x=>x.nivP==='alto'||x.nivT==='alto').length;
  const qual=x=>[x.nivP?'perda':'', x.nivT?'troca':''].filter(Boolean).join(' e ');
  const resumo=fora.length? `<span style="color:${alto?'var(--bad)':'var(--warn)'}">${alto?'🔴':'🟡'} ${fora.length} setor(es) acima do normal:</span> ${fora.map(x=>`${esc(x.s.nome)} (${qual(x)})`).join(', ')}` : '<span style="color:var(--good)">🟢 nenhum setor acima do normal</span>';
  const celP=x=>x.pcP==null||!x.perda?'—':`<b style="color:${fnCor(x.nivP)}">${fnIco(x.nivP)} ${fnPc(x.pcP)}</b>`;
  const celT=x=>x.pcT==null?'—':`<b style="color:${fnCor(x.nivT)}">${fnIco(x.nivT)} ${fnPc(x.pcT)}</b>`;
  const normal=(m,n)=>m==null?'<span class="muted">sem histórico</span>':`${fnPc(m)} <span class="muted">(${n} ${n===1?'mês':'meses'})</span>`;
  const bg=x=>(x.nivP==='alto'||x.nivT==='alto')?'var(--bad-bg)':(x.nivP||x.nivT)?'var(--warn-bg)':'';
  const ir=(x,aba)=>`href="#setor" data-ir="${x.s.id}|${aba}"`;
  const lst=`<div class="m-only">${linhas.map(x=>`<div style="padding:8px 6px;border-bottom:1px solid var(--line);border-radius:6px;background:${bg(x)}">
      <a ${ir(x,x.nivT&&!x.nivP?'trc':'per')} style="color:inherit"><b>${esc(x.s.nome)}</b></a>
      ${x.perda||x.mediaP!=null?`<div class="small" style="display:flex;justify-content:space-between;gap:8px;margin-top:2px"><span>🗑️ Perda ${celP(x)}${x.nivP?fnVezes(x.pcP,x.mediaP):''}</span><span class="muted">normal ${x.mediaP==null?'—':fnPc(x.mediaP)}</span></div>`:''}
      ${x.pcT!=null||x.mediaT!=null?`<div class="small" style="display:flex;justify-content:space-between;gap:8px"><span>🔄 Troca ${celT(x)}${x.nivT?fnVezes(x.pcT,x.mediaT):''}</span><span class="muted">normal ${x.mediaT==null?'—':fnPc(x.mediaT)}</span></div>`:''}</div>`).join('')}</div>`;
  const tab=`<div class="tw d-only"><table><thead><tr><th>Setor</th><th class="n">Perda no mês</th><th class="n">% da venda</th><th class="n">Normal do setor</th><th class="n">Troca no mês</th><th class="n">% da venda</th><th class="n">Normal do setor</th></tr></thead><tbody>
    ${linhas.map(x=>`<tr style="background:${bg(x)}"><td><a ${ir(x,x.nivT&&!x.nivP?'trc':'per')} style="color:inherit"><b>${esc(x.s.nome)}</b></a></td>
      <td class="n">${x.perda?brl0(x.perda):'—'}</td><td class="n">${celP(x)}<span class="small muted">${x.nivP?fnVezes(x.pcP,x.mediaP):''}</span></td><td class="n small">${normal(x.mediaP,x.nP)}</td>
      <td class="n">${x.pcT!=null?brl0(x.troca):'—'}</td><td class="n">${celT(x)}<span class="small muted">${x.nivT?fnVezes(x.pcT,x.mediaT):''}</span></td><td class="n small">${x.pcT!=null||x.mediaT!=null?normal(x.mediaT,x.nT):'—'}</td></tr>`).join('')}
  </tbody></table></div>`;
  const ateT=linhas.map(x=>x.ateT).filter(Boolean).sort().pop();
  box.innerHTML=`<details ${fora.length?'open':''}><summary style="cursor:pointer"><h2 style="display:inline;margin:0">📈 Perda e troca fora do normal</h2> <span class="small">${resumo}</span></summary>
    <div style="margin-top:10px">${linhas.length?lst+tab:'<div class="empty">Sem perda ou troca lançada neste mês.</div>'}</div>
    <p class="small muted" style="margin:6px 0 0">Compara cada setor com ele mesmo: “normal” é a média do setor nos últimos meses com dado (até ${FN_MESES}). Perda: lançada no mês até ${fD(S.cutoff)} ÷ venda. Troca: acumulado do mês${ateT?` (01 a ${fD(ateT)})`:''} a preço de custo ÷ venda do mesmo período. 🟡 ${L.foraNormal.toLocaleString('pt-BR')}% acima do normal · 🔴 ${L.foraNormalAlto.toLocaleString('pt-BR')}% acima (e pelo menos ${brl0(L.foraNormalMin)} a mais na perda ou ${brl0(L.foraNormalTrocaMin)} na troca). Limites em <a href="#perdas">Perdas → Limites dos alertas</a>.</p></details>`;
  ligarAlertas(box);
}

/* entra também na lista de alertas (aba Perdas/Trocas do setor e tela Perdas da loja) */
async function alertasForaNormal(doc){
  let r; try{ r=await calcularForaNormal(doc); }catch(_){ return []; }
  const out=[];
  for(const x of r.linhas){
    if(x.nivP) out.push({nivel:x.nivP, tipo:'perda', setor:x.s.id, titulo:`${x.s.nome}: perda fora do normal`, detalhe:`${fnPc(x.pcP)} da venda no mês · normal do setor ${fnPc(x.mediaP)} (média de ${x.nP} meses) · ${brl0(x.excP)} acima do normal`, aba:'per', itens:[]});
    if(x.nivT) out.push({nivel:x.nivT, tipo:'troca', setor:x.s.id, titulo:`${x.s.nome}: troca fora do normal no mês`, detalhe:`${fnPc(x.pcT)} da venda (01 a ${fD(x.ateT)}) · normal do setor ${fnPc(x.mediaT)} (média de ${x.nT} ${x.nT===1?'mês':'meses'}) · ${brl0(x.excT)} acima do normal`, aba:'trc', itens:[]});
  }
  return out;
}
