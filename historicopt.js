/* Histórico de perda e troca mês a mês, por setor: o setor está melhorando ou piorando?
   Perda: lançada no mês (lancamentos) ÷ venda do mês. Troca: último acumulado do mês (começa no dia 1), a custo, ÷ venda do mesmo período.
   Tendência: últimos 3 meses fechados × os 3 anteriores; sem histórico para isso, o último mês × o mesmo mês do ano passado. */

const HPT_JANELA = 25;   // meses carregados (12 mostrados + 12 para trás para o ano passado + o atual)
const HPT_FAIXA = 10;    // variação (%) abaixo disso = estável

async function carregarHistPT(sid){
  const chave=(sid||'*')+'|'+todayIso();
  if(S._histPT && S._histPT.chave===chave && Date.now()-S._histPT.t<5*60e3) return S._histPT.r;
  const mAtual=todayIso().slice(0,7), ini=mesAnterior(mAtual,HPT_JANELA-1)+'-01';
  const [lanc, trc] = await Promise.all([
    todasLinhas(()=>{ let b=S.sb.from('lancamentos').select('data,setor_id,venda,perda').gte('data',ini).lte('data',todayIso()).order('data').order('setor_id'); return sid? b.eq('setor_id',sid) : b; }),
    todasLinhas(()=>{ let b=S.sb.from('analise_trocas').select('id,setor_id,periodo_inicio,periodo_fim,custo').gte('periodo_inicio',ini).order('id'); return sid? b.eq('setor_id',sid) : b; }) ]);
  const pm={}, vDia={}; let ultDia=ini;
  for(const r of lanc){ const k=r.setor_id+'|'+r.data.slice(0,7); const x=pm[k]||(pm[k]={v:0,p:0}); x.v+=+r.venda||0; x.p+=+r.perda||0;
    (vDia[r.setor_id]||(vDia[r.setor_id]={}))[r.data]=+r.venda||0; if((+r.venda||0) && r.data>ultDia) ultDia=r.data; }
  const vendaPer=(s,a,b)=>{ let t=0; for(const [d,v] of Object.entries(vDia[s]||{})) if(d>=a&&d<=b) t+=v; return t; };
  const tm={};
  for(const r of trc){ if(!r.setor_id || r.periodo_inicio.slice(8)!=='01' || r.periodo_inicio.slice(0,7)!==r.periodo_fim.slice(0,7)) continue;
    const k=r.setor_id+'|'+r.periodo_fim.slice(0,7), a=tm[k]; if(!a || r.periodo_fim>a.fim) tm[k]={c:+r.custo||0, ini:r.periodo_inicio, fim:r.periodo_fim}; }
  for(const [k,x] of Object.entries(tm)) x.v=vendaPer(k.split('|')[0], x.ini, x.fim);
  const meses=[]; for(let i=HPT_JANELA-1;i>=0;i--) meses.push(mesAnterior(mAtual,i));
  const r={pm, tm, meses, mAtual, ultDia};
  S._histPT={chave, t:Date.now(), r};
  return r;
}

/* valor de um setor (ou da loja, sid='') num mês: {val, base, pc, ate} ou null */
function hptValor(H, modo, sid, m){
  const ids = sid ? [sid] : [...new Set(Object.keys(modo==='troca'?H.tm:H.pm).map(k=>k.split('|')[0]))];
  let val=0, base=0, tem=false, ate=null;
  for(const id of ids){
    if(modo==='troca'){ const x=H.tm[id+'|'+m]; if(!x) continue; tem=true; val+=x.c; base+=x.v; if(!ate||x.fim>ate) ate=x.fim; }
    else { const x=H.pm[id+'|'+m]; if(!x||!x.p) continue; tem=true; val+=x.p; base+=x.v; }
  }
  if(!tem || !(base>0)) return null;
  if(modo!=='troca' && m===H.mAtual) ate=H.ultDia;
  return {val, base, pc:val/base*100, ate};
}
function hptSoma(H, modo, sid, ms){ let v=0,b=0,n=0; for(const m of ms){ const x=hptValor(H,modo,sid,m); if(x){ v+=x.val; b+=x.base; n++; } } return n? {pc:v/b*100, n} : null; }

/* veredito: melhorando / piorando / estável */
function hptTendencia(H, modo, sid){
  const fech=H.meses.filter(m=>m<H.mAtual);
  const u3=fech.slice(-3), a3=fech.slice(-6,-3);
  const A=hptSoma(H,modo,sid,u3), B=hptSoma(H,modo,sid,a3);
  const ly3=hptSoma(H,modo,sid,u3.map(m=>mesAnterior(m,12)));
  let base=null;
  if(A && B && A.n>=2 && B.n>=2) base={atual:A.pc, ref:B.pc, txt:`${mesCurto(u3[0])}–${mesCurto(u3[2])} × ${mesCurto(a3[0])}–${mesCurto(a3[2])}`, tipo:'3x3'};
  else { // pouco histórico: último mês com dado × o mesmo mês do ano passado (o mês atual entra, comparando o mesmo trecho)
    for(const m of [...H.meses].reverse()){ const x=hptValor(H,modo,sid,m); if(!x) continue; const y=hptValor(H,modo,sid,mesAnterior(m,12)); if(y) base={atual:x.pc, ref:y.pc, txt:`${mesCurto(m)}${x.ate&&x.ate<fimDoMes(m)?' até '+fD(x.ate).slice(0,5):''} × ${mesCurto(mesAnterior(m,12))}`, tipo:'ly'}; break; }
  }
  const ly = (A && ly3 && A.n>=2 && ly3.n>=2) ? {atual:A.pc, ref:ly3.pc, r:A.pc/ly3.pc-1} : null;
  if(!base || !(base.ref>0)) return {st:'sem', ly};
  const r=base.atual/base.ref-1;
  const st = Math.abs(r*100)<HPT_FAIXA ? 'estavel' : r<0 ? 'melhor' : 'pior';
  // o último mês fechado já vai no sentido contrário? (ex.: piorou 3 meses mas o último já voltou)
  let virada=null; const mu=fech[fech.length-1], xu=mu&&hptValor(H,modo,sid,mu);
  if(base.tipo==='3x3' && xu){ if(st==='pior' && xu.pc<=base.atual*(1-HPT_FAIXA/100)) virada={tipo:'volta', m:mu, pc:xu.pc}; else if(st==='melhor' && xu.pc>=base.atual*(1+HPT_FAIXA/100)) virada={tipo:'sobe', m:mu, pc:xu.pc}; }
  return {st, r, ...base, ly, virada};
}
const mesCurto = m => { const [y,mm]=m.split('-').map(Number); return MESES[mm-1].slice(0,3)+'/'+String(y).slice(2); };
const hptPc = v => v==null ? '—' : v.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%';
function hptSelo(t){
  if(t.st==='melhor') return `<span class="hpt-selo b-good">▼ melhorando ${Math.round(Math.abs(t.r)*100)}%</span>`;
  if(t.st==='pior') return `<span class="hpt-selo b-bad">▲ piorando ${Math.round(t.r*100)}%</span>`;
  if(t.st==='estavel') return `<span class="hpt-selo b-none">➖ estável</span>`;
  return `<span class="small muted">pouco histórico</span>`;
}
function hptVirada(t){ const v=t.virada; if(!v) return '';
  return v.tipo==='volta' ? `<div class="small" style="color:var(--good)">↘ mas ${mesCurto(v.m)} já caiu para ${hptPc(v.pc)}</div>` : `<div class="small" style="color:var(--bad)">↗ atenção: ${mesCurto(v.m)} subiu para ${hptPc(v.pc)}</div>`; }
function hptSparkline(H, modo, sid, ms){
  const pts=ms.map(m=>hptValor(H,modo,sid,m)?.pc ?? null); const vals=pts.filter(v=>v!=null); if(vals.length<2) return '';
  const W=96, Hh=26, mx=Math.max(...vals), mn=Math.min(...vals), sp=(mx-mn)||1;
  const xy=pts.map((v,i)=>v==null?null:[(i/(pts.length-1))*(W-4)+2, Hh-3-((v-mn)/sp)*(Hh-6)]);
  let d='', pen=false; for(const p of xy){ if(!p){ pen=false; continue; } d+=(pen?'L':'M')+p[0].toFixed(1)+' '+p[1].toFixed(1); pen=true; }
  const last=xy.filter(Boolean).pop();
  return `<svg width="${W}" height="${Hh}" viewBox="0 0 ${W} ${Hh}" aria-hidden="true" style="flex:none"><path d="${d}" fill="none" stroke="${COR_SERIE}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${last[0]}" cy="${last[1]}" r="2.5" fill="${COR_SERIE}"/></svg>`;
}

/* card: sidFixo = setor (aba do setor) ou null (telas Perdas/Trocas da loja); modo inicial 'perda' ou 'troca' */
async function cardHistoricoPT(box, sidFixo, modoIni){
  const el=document.createElement('div'); el.className='card hpt'; el.style.marginTop='12px';
  el.innerHTML='<span class="spin"></span> Carregando o histórico mês a mês…'; box.appendChild(el);
  let H; try{ H=await carregarHistPT(sidFixo); }catch(e){ el.innerHTML=`<h2>📅 Perda e troca mês a mês</h2><div class="note err">Erro: ${esc(e.message)}</div>`; return; }
  if(!el.isConnected) return;
  let modo = S.hptModo?.[sidFixo||'*'] || modoIni || 'perda';
  let sel = sidFixo || S.hptSel || '';
  const nMes = ()=> ehCelular()? 6 : 12;
  const desenhar=()=>{
    (S.hptModo||(S.hptModo={}))[sidFixo||'*']=modo; if(!sidFixo) S.hptSel=sel;
    const ms=H.meses.slice(-12), msV=ms.slice(-nMes());
    const nome= modo==='troca'?'troca':'perda';
    const seg=`<div class="hpt-seg" role="group" aria-label="Ver perda ou troca"><button type="button" data-m="perda" class="${modo==='perda'?'on':''}">🗑️ Perda</button><button type="button" data-m="troca" class="${modo==='troca'?'on':''}">🔄 Troca</button></div>`;
    let corpo='';
    if(!sidFixo){
      const ids=S.setoresAll.map(s=>s.id).filter(id=>ms.some(m=>hptValor(H,modo,id,m)));
      const linhas=ids.map(id=>({id, t:hptTendencia(H,modo,id), med:hptSoma(H,modo,id,ms.filter(m=>m<H.mAtual))}));
      const ordem={pior:0, estavel:1, melhor:2, sem:3}; linhas.sort((a,b)=>ordem[a.t.st]-ordem[b.t.st] || (b.t.r||0)-(a.t.r||0));
      const piores=linhas.filter(x=>x.t.st==='pior'), melhores=linhas.filter(x=>x.t.st==='melhor');
      const resumo=`<p class="small" style="margin:6px 0 8px">${piores.length?`<span style="color:var(--bad)">▲ Piorando: <b>${piores.map(x=>esc(nomeSetor(x.id))).join(', ')}</b></span>`:'<span style="color:var(--good)">Nenhum setor piorando.</span>'}${melhores.length?` &nbsp;·&nbsp; <span style="color:var(--good)">▼ Melhorando: <b>${melhores.map(x=>esc(nomeSetor(x.id))).join(', ')}</b></span>`:''}</p>`;
      const cel=(id,m,med)=>{ const x=hptValor(H,modo,id,m); if(!x) return '<td class="n muted">—</td>';
        const r=med&&med.n>=3&&med.pc>0? x.pc/med.pc-1 : 0, bg=r>=0.2?'var(--bad-bg)':r<=-0.2?'var(--good-bg)':'';
        return `<td class="n" style="background:${bg}" title="${esc(nomeSetor(id))} · ${mesLabel(m)}${x.ate&&x.ate<fimDoMes(m)?' até '+fD(x.ate):''}: ${brl0(x.val)} de ${brl0(x.base)} de venda">${x.pc.toLocaleString('pt-BR',{maximumFractionDigits:2})}%</td>`; };
      const parcial=m=>{ const x=hptValor(H,modo,'',m); return x&&x.ate&&x.ate<fimDoMes(m)? `<div class="small muted" style="font-weight:400">até ${fD(x.ate).slice(0,5)}</div>`:''; };
      const tab=`<div class="tw d-only"><table class="hpt-tab"><thead><tr><th>Setor</th>${ms.map(m=>`<th class="n">${mesCurto(m)}${parcial(m)}</th>`).join('')}<th class="n">Média</th><th>Tendência</th></tr></thead><tbody>
        ${linhas.map(x=>`<tr data-hsel="${x.id}" class="${sel===x.id?'hpt-on':''}" style="cursor:pointer"><td><b>${esc(nomeSetor(x.id))}</b></td>${ms.map(m=>cel(x.id,m,x.med)).join('')}<td class="n small">${x.med?hptPc(x.med.pc):'—'}</td><td>${hptSelo(x.t)}${hptVirada(x.t)}${x.t.ly?`<div class="small muted">ano pass. ${x.t.ly.r>0?'+':''}${Math.round(x.t.ly.r*100)}%</div>`:''}</td></tr>`).join('')}
        <tr data-hsel="" class="${sel===''?'hpt-on':''}" style="cursor:pointer;border-top:2px solid var(--line)"><td><b>Loja inteira</b></td>${ms.map(m=>{ const x=hptValor(H,modo,'',m); return `<td class="n small">${x?x.pc.toLocaleString('pt-BR',{maximumFractionDigits:2})+'%':'—'}</td>`; }).join('')}<td></td><td>${hptSelo(hptTendencia(H,modo,''))}</td></tr>
      </tbody></table></div>`;
      const lst=`<div class="m-only">${linhas.map(x=>{ const ult=[...msV].reverse().map(m=>({m,x:hptValor(H,modo,x.id,m)})).find(o=>o.x);
        return `<div data-hsel="${x.id}" class="hpt-li ${sel===x.id?'hpt-on':''}"><div style="flex:1;min-width:0"><b>${esc(nomeSetor(x.id))}</b><div class="small muted">${ult?`${mesCurto(ult.m)}: ${hptPc(ult.x.pc)}`:''}${x.med?` · média ${hptPc(x.med.pc)}`:''}</div><div style="margin-top:2px">${hptSelo(x.t)}${hptVirada(x.t)}</div></div>${hptSparkline(H,modo,x.id,msV)}</div>`; }).join('')}
        <div data-hsel="" class="hpt-li ${sel===''?'hpt-on':''}"><div style="flex:1"><b>Loja inteira</b><div style="margin-top:2px">${hptSelo(hptTendencia(H,modo,''))}</div></div>${hptSparkline(H,modo,'',msV)}</div></div>`;
      corpo = linhas.length ? resumo+lst+tab : `<div class="empty">Ainda não há ${nome} lançada nos últimos 12 meses.</div>`;
    } else {
      const t=hptTendencia(H,modo,sidFixo);
      const linhasM=[...ms].reverse().map(m=>({m, x:hptValor(H,modo,sidFixo,m), y:hptValor(H,modo,sidFixo,mesAnterior(m,12))})).filter(o=>o.x||o.y);
      const exp = t.st==='sem' ? `Ainda não dá para dizer: precisa de pelo menos 2 meses de ${nome} em cada lado da comparação ou do mesmo mês do ano passado.`
        : `${t.tipo==='3x3'?'Últimos 3 meses × os 3 anteriores':'Último mês × o mesmo mês do ano passado'} (${t.txt}): ${hptPc(t.atual)} contra ${hptPc(t.ref)} da venda.${t.ly&&t.tipo==='3x3'?` Contra os mesmos meses do ano passado: ${hptPc(t.ly.ref)} (${t.ly.r>0?'+':''}${Math.round(t.ly.r*100)}%).`:''}`;
      corpo = linhasM.length ? `<div style="margin:8px 0">${hptSelo(t)} <span class="small">${exp}</span>${hptVirada(t)}</div>
        <details class="hpt-tabdet"><summary class="small" style="cursor:pointer">Ver mês a mês em tabela</summary><div class="tw" style="max-height:300px;margin-top:6px"><table><thead><tr><th>Mês</th><th class="n">${modo==='troca'?'Troca':'Perda'}</th><th class="n">% da venda</th><th class="n">Ano passado</th></tr></thead><tbody>
          ${linhasM.map(o=>`<tr><td>${mesLabel(o.m)}${o.x&&o.x.ate&&o.x.ate<fimDoMes(o.m)?` <span class="small muted">até ${fD(o.x.ate).slice(0,5)}</span>`:''}</td><td class="n">${o.x?brl0(o.x.val):'—'}</td><td class="n"><b>${o.x?hptPc(o.x.pc):'—'}</b></td><td class="n">${o.y?hptPc(o.y.pc):'—'}</td></tr>`).join('')}</tbody></table></div></details>`
        : `<div class="empty">Ainda não há ${nome} deste setor nos últimos 12 meses.</div>`;
    }
    const temGraf = sidFixo ? ms.some(m=>hptValor(H,modo,sidFixo,m)) : true;
    el.innerHTML=`<div class="row" style="gap:8px;flex-wrap:wrap"><h2 style="margin:0">📅 ${modo==='troca'?'Troca':'Perda'} mês a mês</h2><div class="sp"></div>${seg}</div>
      <p class="small muted" style="margin:4px 0 0">${modo==='troca'?'Troca do mês (acumulado a partir do dia 1) a preço de custo ÷ venda do mesmo período.':'Perda lançada no mês (dia a dia + balanços) ÷ venda do mês.'} ${sidFixo?'':'Verde = mês bem abaixo da média do próprio setor; vermelho = bem acima. '}Tendência: últimos 3 meses fechados contra os 3 anteriores (sem histórico, o último mês contra o mesmo mês do ano passado); até ${HPT_FAIXA}% de diferença é estável.</p>
      ${corpo}
      ${temGraf?`<div style="margin-top:10px"><div class="small" style="margin-bottom:4px"><b id="hptGT"></b></div><div style="position:relative;height:240px"><canvas aria-label="${modo} em % da venda por mês"></canvas></div></div>`:''}`;
    el.querySelectorAll('.hpt-seg [data-m]').forEach(b=>b.onclick=()=>{ modo=b.dataset.m; desenhar(); });
    el.querySelectorAll('[data-hsel]').forEach(r=>r.onclick=()=>{ sel=r.dataset.hsel; desenhar(); });
    if(temGraf) grafico(ms);
  };
  const grafico=(ms)=>{
    const cv=el.querySelector('canvas'); if(!cv || !window.Chart) return;
    const sid=sidFixo||sel; const lab=ms.map(mesCurto);
    const at=ms.map(m=>hptValor(H,modo,sid,m)), ly=ms.map(m=>hptValor(H,modo,sid,mesAnterior(m,12)));
    $('#hptGT',el).textContent=`${sidFixo?'':(sid?nomeSetor(sid):'Loja inteira')+' — '}${modo==='troca'?'troca':'perda'} em % da venda`;
    if(el._ch){ try{ el._ch.destroy(); }catch(_){} }
    const ds=[{label:'Últimos 12 meses', data:at.map(x=>x?+x.pc.toFixed(2):null), borderColor:COR_SERIE, backgroundColor:COR_SERIE, borderWidth:2, pointRadius:4, pointHoverRadius:6, tension:0.25, spanGaps:true}];
    if(ly.some(Boolean)) ds.push({label:'Ano anterior', data:ly.map(x=>x?+x.pc.toFixed(2):null), borderColor:'#8a8984', backgroundColor:'#8a8984', borderDash:[6,5], borderWidth:2, pointRadius:3, pointHoverRadius:5, tension:0.25, spanGaps:true});
    el._ch=new Chart(cv,{type:'line',data:{labels:lab,datasets:ds},options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
      plugins:{legend:{display:ds.length>1,labels:{boxWidth:14,color:'#52514e'}},tooltip:{callbacks:{title:it=>mesLabel(ms[it[0].dataIndex]),label:c=>{ const o=(c.datasetIndex===0?at:ly)[c.dataIndex]; return o?` ${c.datasetIndex===0?'':'ano anterior: '}${o.pc.toLocaleString('pt-BR',{maximumFractionDigits:2})}% · ${brl0(o.val)} de ${brl0(o.base)}${o.ate&&o.ate<fimDoMes(o.ate.slice(0,7))?' (até '+fD(o.ate).slice(0,5)+')':''}`:''; }}}},
      scales:{y:{beginAtZero:true,ticks:{callback:v=>v+'%',color:'#52514e'},grid:{color:'#eeece6'}},x:{ticks:{color:'#52514e',maxRotation:0,autoSkip:true,maxTicksLimit:ehCelular()?6:12},grid:{display:false}}}}});
    (S.charts||(S.charts=[])).push(el._ch);
  };
  desenhar();
}
