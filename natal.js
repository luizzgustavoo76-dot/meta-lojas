/* Ritmo até o Natal — quanto um setor precisa vender por dia até 25/12 para chegar na meta acumulada até o Natal.
   Meta até o Natal = soma das metas diárias do setor de 01/12 a 25/12 (25/12 normalmente tem meta 0, loja fechada).
   O que falta é dividido pelos dias que ainda têm meta, na mesma proporção das metas diárias
   (o 23 e o 24 pesam mais, como no planejamento da loja). Usa só o que já está lançado (até a data escolhida no Painel).
   No Painel do gerente abre no setor mais atrás e dá para trocar de setor; na aba Dia a dia do setor mostra o próprio setor. */

function natalDia(mes){ return /-12$/.test(mes||'') ? mes+'-25' : null; }

function ritmoNatalCalc(s, cutoff, natal){
  const ate=s.daily.filter(d=>d.k<=natal);
  const metaNatal=ate.reduce((a,d)=>a+d.meta,0);
  const rest=ate.filter(d=>(!cutoff||d.k>cutoff) && d.meta>0);
  const metaRest=rest.reduce((a,d)=>a+d.meta,0);
  const falta=metaNatal-s.real;
  const fator=metaRest? Math.max(0,falta)/metaRest : null;
  const ritmo=s.pAte;                       // % da meta até a data
  const chega=ritmo!=null? s.real+metaRest*ritmo : null;
  return { metaNatal, metaRest, falta, fator, ritmo, chega, n:rest.length, media:rest.length? Math.max(0,falta)/rest.length : 0,
           dias:rest.map(d=>({k:d.k, meta:d.meta, prec:fator!=null? d.meta*fator : 0})) };
}

function setorMaisAtras(setores){
  return [...setores].filter(s=>s.metaAte>0 && s.pAte!=null).sort((a,b)=>a.pAte-b.pAte)[0] || null;
}

/* sid: setor escolhido; escolher=true mostra o seletor de setor (Painel do gerente) */
function ritmoNatalHtml(doc, setores, sid, escolher){
  const natal=natalDia(doc.mes), cut=S.cutoff;
  if(!natal || (cut && cut>=natal)) return '';
  const maisAtras=setorMaisAtras(setores);
  const s=setores.find(x=>x.id===sid) || maisAtras;
  if(!s || !(s.meta>0)) return '';
  const r=ritmoNatalCalc(s, cut, natal);
  if(!r.metaNatal) return '';
  const dowL=k=>DSEM[pDate(k).getDay()];
  const hoje=todayIso();
  const seletor = escolher ? `<label class="f nt-sel">Setor<select data-ntsel>${[...setores].sort((a,b)=>(a.pAte??9)-(b.pAte??9)).map(x=>`<option value="${x.id}" ${x.id===s.id?'selected':''}>${esc(x.nome)} · ${pct(x.pAte,0)}${maisAtras&&x.id===maisAtras.id?' (mais atrás)':''}</option>`).join('')}</select></label>` : '';
  const ok=r.falta<=0;
  const corFat=r.fator==null? '' : r.fator<=1? 'var(--good)' : r.fator<=1.15? 'var(--warn)' : 'var(--bad)';
  const ate=cut? `lançado até ${fDate(cut)}` : '';
  let corpo;
  if(ok) corpo=`<p style="margin:10px 0 0"><b style="color:var(--good)">Já bateu a meta até o Natal ✔</b> · ${brl0(s.real)} de ${brl0(r.metaNatal)} (${brl0(-r.falta)} acima).</p>`;
  else if(!r.n) corpo=`<p style="margin:10px 0 0">Não tem mais dia com meta até o Natal. Faltaram <b>${brl0(r.falta)}</b>.</p>`;
  else corpo=`
    <div class="rs-g">
      <div><div class="l">Falta até o Natal</div><div class="v">${brl0(r.falta)}</div>
        <div class="small">${brl0(s.real)} de ${brl0(r.metaNatal)} (${pct(s.real/r.metaNatal,0)})</div></div>
      <div><div class="l">Precisa por dia</div><div class="v">${brl0(r.media)}</div>
        <div class="small">em ${r.n} dia(s) · <b style="color:${corFat}">${pct(r.fator,0)}</b> das metas diárias</div></div>
      <div><div class="l">No ritmo de agora</div><div class="v">${brl0(r.chega)}</div>
        <div class="small">${r.chega>=r.metaNatal?`<span style="color:var(--good)">chega na meta ✔</span>`:`<span style="color:var(--bad)">faltariam ${brl0(r.metaNatal-r.chega)}</span>`} · vendendo ${pct(r.ritmo,0)} da meta</div></div>
    </div>
    <div class="small" style="margin:12px 0 6px"><b>Quanto vender em cada dia</b> <span class="muted">(meta do dia × ${pct(r.fator,0)}${r.fator>1?', para recuperar o atraso':', porque já está à frente'})</span></div>
    <div class="nt-dias">${r.dias.map(d=>`<div class="nt-d${d.k===hoje?' hoje':''}"><div class="small muted">${d.k===hoje?'hoje, ':''}${dowL(d.k)} ${fDate(d.k).slice(0,5)}${typeof marcaData==='function'?marcaData(d.k):''}</div><div class="nt-v">${brl0(d.prec)}</div><div class="small muted">meta ${brl0(d.meta)}</div></div>`).join('')}</div>`;
  return `<div class="card nt-card" data-ntcard><details open><summary style="cursor:pointer"><h2 style="display:inline;margin:0">🎄 Ritmo até o Natal</h2> <span class="small muted">${esc(s.nome)} · ${ate}</span></summary>
    ${seletor}
    ${corpo}
  </details></div>`;
}

function bindRitmoNatal(app, doc, setores){
  const box=app.querySelector('[data-ntcard]'); if(!box) return;
  const sel=box.querySelector('[data-ntsel]'); if(!sel) return;
  sel.onchange=()=>{ S.natalSel=sel.value;
    const tmp=document.createElement('div'); tmp.innerHTML=ritmoNatalHtml(doc, setores, S.natalSel, true);
    const novo=tmp.firstElementChild; if(novo){ box.replaceWith(novo); bindRitmoNatal(app, doc, setores); } };
}
