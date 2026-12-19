/* ===================== Onde o mês vai fechar (projeção) =====================
   Quadro no Painel: mostra onde a loja e cada setor fecham o mês se continuarem no ritmo atual.
   Três jeitos de projetar, todos com o que já está lançado:
   • Ritmo do mês: venda até a data ÷ meta até a data, aplicado à meta dos dias que faltam
     (as metas diárias já trazem os dias fortes, como a véspera de Natal).
   • Últimos 7 dias: o mesmo, mas só com o ritmo dos últimos 7 dias lançados (pega se acelerou ou caiu).
   • Como no ano passado: venda até a data × (fechamento do ano passado ÷ venda do ano passado até o mesmo dia).
   A projeção principal é o ritmo do mês; os outros dois mostram a faixa provável. */

function projecaoMes(doc, cutoff){
  if(!doc || !cutoff) return null;
  const r=calc(doc, cutoff); if(!r.loja.diasRest || !r.loja.metaMes) return null;
  const temSet=new Set(r.loja.daily.filter(d=>d.temSetores).map(d=>d.k));
  // últimos 7 dias lançados até a data (para o setor, só dias com venda por setor)
  const ritmo7=(x, setor)=>{
    const ds=x.daily.filter(d=>d.ate && d.meta>0 && (setor? temSet.has(d.k) : d.real>0)).slice(-7);
    if(ds.length<3) return null; const m=sum(ds.map(d=>d.meta)); return m? sum(ds.map(d=>d.real))/m : null;
  };
  // ano passado: mesmo mês, mesmo dia
  const [y,mm]=doc.mes.split('-'), ma=`${+y-1}-${mm}`, ly=S.months[ma];
  let lyAte=null, lyMes=null;
  if(ly){ const ds=diasDoMes(ma); lyAte=calc(ly, mesmoDiaEm(ma, +cutoff.slice(8))); lyMes=calc(ly, ds[ds.length-1]); }
  const fatorLy=(sid)=>{
    if(!lyAte) return null;
    const a= sid? lyAte.setores.find(z=>z.id===sid) : lyAte.loja, b= sid? lyMes.setores.find(z=>z.id===sid) : lyMes.loja;
    return a && b && a.real>0 && b.real>=a.real ? b.real/a.real : null;
  };
  const linha=(x, meta, metaRest, sid)=>{
    const p7=ritmo7(x, !!sid), f=fatorLy(sid);
    const pRit= x.pAte!=null ? x.real + metaRest*x.pAte : null;
    const p7v = p7!=null ? x.real + metaRest*p7 : null;
    const pLy = f!=null && x.real>0 ? x.real*f : null;
    const vals=[pRit,p7v,pLy].filter(v=>v!=null);
    const bate=vals.filter(v=>v>=meta).length;
    return { id:sid||null, nome: sid? (x.nome||nomeSetor(sid)) : 'Loja', meta, real:x.real, pRit, p7v, pLy, r7:p7, rit:x.pAte,
      min: vals.length? Math.min(...vals) : null, max: vals.length? Math.max(...vals) : null,
      sit: !vals.length? 'none' : bate===vals.length? 'good' : bate? 'warn' : 'bad' };
  };
  const loja=linha(r.loja, r.loja.metaMes, r.loja.metaRest, null);
  const setores=r.setores.filter(s=>(+s.meta||0)>0).map(s=>linha(s, +s.meta, r.loja.metaRest*s.share, s.id));
  return { loja, setores, diasRest:r.loja.diasRest, cutoff, temLy:!!lyAte, ma };
}

function projecaoMesHtml(doc){
  let p; try{ p=projecaoMes(doc, S.cutoff); }catch(e){ console.error(e); return ''; }
  if(!p || p.loja.pRit==null) return '';
  const L=p.loja, dif=v=>v==null?'':`${v>=0?'+':'−'}${brl0(Math.abs(v))}`;
  const corV=(v,meta)=>v==null?'inherit':v>=meta?'var(--good)':'var(--bad)';
  const SIT={good:['vai bater','b-good','✔'], warn:['pode bater','b-warn','▲'], bad:['não bate','b-bad','▼'], none:['sem dados','b-none','·']};
  const chip=s=>`<span class="badge ${SIT[s][1]}">${SIT[s][2]} ${SIT[s][0]}</span>`;
  const val=(v,meta)=>v==null?'<span class="muted">—</span>':`<b style="color:${corV(v,meta)}">${brl0(v)}</b><div class="small muted">${pct(v/meta,0)} da meta</div>`;
  const tile=(t,v,d)=>`<div style="flex:1;min-width:140px"><div class="small muted" style="text-transform:uppercase;letter-spacing:.04em;font-size:11px">${t}</div>${v==null?'<div style="font-size:18px" class="muted">—</div>':`<div style="font-size:20px;font-weight:700;color:${corV(v,L.meta)}">${brl0(v)}</div><div class="small muted">${pct(v/L.meta,0)} da meta · ${dif(v-L.meta)}</div>`}${d?`<div class="small muted">${d}</div>`:''}</div>`;
  const fr = L.pRit>=L.meta ? `fecha <b style="color:var(--good)">${dif(L.pRit-L.meta)}</b> acima da meta` : `faltam <b style="color:var(--bad)">${brl0(L.meta-L.pRit)}</b> para a meta`;
  const ord=[...p.setores].sort((a,b)=>((a.pRit??0)-a.meta)-((b.pRit??0)-b.meta));
  const nB=p.setores.filter(s=>s.pRit!=null&&s.pRit>=s.meta).length;
  return `<div class="card m-dobra pj-card" data-dobra="projecao" data-aberto="1" style="margin-top:12px">
    <div class="row m-dobra-h" style="margin-bottom:8px"><h2 style="margin:0">🔮 Onde o mês vai fechar</h2><div class="sp"></div><span class="small muted d-only">com a venda até ${fDateL(p.cutoff)} · ${p.diasRest} dia(s) pela frente</span></div>
    <p style="margin:0 0 10px">No ritmo atual a loja fecha em <b>${brl0(L.pRit)}</b> (${pct(L.pRit/L.meta,1)} da meta de ${brl0(L.meta)}): ${fr}. ${nB} de ${p.setores.length} setores batem a meta nesse ritmo.</p>
    <div style="display:flex;gap:12px;flex-wrap:wrap;background:#faf8f4;border:1px solid var(--line);border-radius:12px;padding:10px 12px">
      ${tile('No ritmo do mês', L.pRit, `ritmo de ${pct(L.rit)} da meta até agora`)}
      ${tile('Ritmo dos últimos 7 dias', L.p7v, L.r7!=null?`${pct(L.r7)} da meta nesses dias`:'poucos dias lançados')}
      ${tile('Como no ano passado', L.pLy, p.temLy?`se o resto do mês crescer como em ${mesLabel(p.ma)}`:'sem dados do ano passado')}
    </div>
    <div class="tw" style="margin-top:10px;max-height:none"><table class="ord pj-tab"><thead><tr><th>Setor</th><th class="n m-hide">Meta do mês</th><th class="n">No ritmo do mês</th><th class="n m-hide">vs. meta</th><th class="n m-hide">Últimos 7 dias</th><th class="n m-hide">Como no ano passado</th><th class="m-hide">Situação</th></tr></thead><tbody>
    ${ord.map(s=>`<tr><td><a href="#setor" data-pmset="${s.id}" style="color:inherit"><b>${esc(s.nome)}</b></a><div class="small muted m-only">meta ${brl0(s.meta)}</div><div class="m-only" style="margin-top:3px">${chip(s.sit)}</div></td>
      <td class="n m-hide" data-v="${s.meta}">${brl0(s.meta)}</td>
      <td class="n" data-v="${s.pRit??''}">${val(s.pRit,s.meta)}${s.pRit==null?'':`<div class="small m-only" style="color:${corV(s.pRit,s.meta)};font-weight:700">${dif(s.pRit-s.meta)}</div>`}</td>
      <td class="n m-hide" data-v="${s.pRit!=null?s.pRit-s.meta:''}">${s.pRit==null?'—':`<b style="color:${corV(s.pRit,s.meta)}">${dif(s.pRit-s.meta)}</b>`}</td>
      <td class="n m-hide" data-v="${s.p7v??''}">${val(s.p7v,s.meta)}</td>
      <td class="n m-hide" data-v="${s.pLy??''}">${val(s.pLy,s.meta)}</td>
      <td class="m-hide" data-v="${({good:3,warn:2,bad:1,none:0})[s.sit]}">${chip(s.sit)}</td></tr>`).join('')}
    </tbody><tfoot><tr><td><b>Loja</b><div class="m-only" style="margin-top:3px">${chip(L.sit)}</div></td><td class="n m-hide"><b>${brl0(L.meta)}</b></td><td class="n">${val(L.pRit,L.meta)}<div class="small m-only" style="color:${corV(L.pRit,L.meta)};font-weight:700">${dif(L.pRit-L.meta)}</div></td><td class="n m-hide"><b style="color:${corV(L.pRit,L.meta)}">${dif(L.pRit-L.meta)}</b></td><td class="n m-hide">${val(L.p7v,L.meta)}</td><td class="n m-hide">${val(L.pLy,L.meta)}</td><td class="m-hide">${chip(L.sit)}</td></tr></tfoot></table></div>
    <p class="small muted" style="margin:6px 0 0">"No ritmo do mês" = mantém o mesmo % da meta que fez até agora nos dias que faltam (as metas diárias já trazem os dias fortes). "Últimos 7 dias" usa só o ritmo da última semana lançada. "Como no ano passado" = venda até agora × quanto o ano passado ainda vendeu do mesmo dia até o fim do mês. <b>Vai bater</b>: as três projeções passam da meta · <b>pode bater</b>: só alguma passa · <b>não bate</b>: nenhuma passa. Clique no título da coluna para ordenar.</p>
  </div>`;
}
