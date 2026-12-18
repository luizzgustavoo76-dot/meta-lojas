/* ===================== Escala semanal (PDF do "Gestão de Escalas") =====================
   O gerente lança o PDF da escala na página de ponto. O site lê, para cada pessoa,
   entrada, almoço, saída e o que é cada dia (pela cor da etiqueta do dia):
     vermelho = folga · amarelo = domingo trabalhado · lilás = férias/atestado
     verde = feriado com a loja fechada · branco = dia de trabalho (ou feriado comum)
   Com a escala, a conferência separa falta de folga e avisa quem não chegou. */

const ESC_ST = { trabalho:'trabalha', folga:'folga', domingo:'domingo trabalhado', ferias:'férias / atestado', feriado_fechado:'feriado · loja fechada', feriado:'feriado' };
const escNorm = s => String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z ]/g,' ').replace(/\s+/g,' ').trim();
const escMin = s => { const m=String(s||'').match(/(\d{1,2}):(\d{2})/); return m? +m[1]*60 + +m[2] : null; };

/* semelhança entre dois nomes (0 a 1): letras em comum na ordem, palavra por palavra */
function escSimil(a,b){
  a=escNorm(a); b=escNorm(b); if(!a||!b) return 0; if(a===b) return 1;
  const lev=(x,y)=>{ const d=Array.from({length:x.length+1},(_,i)=>[i]); for(let j=1;j<=y.length;j++) d[0][j]=j;
    for(let i=1;i<=x.length;i++) for(let j=1;j<=y.length;j++) d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(x[i-1]===y[j-1]?0:1)); return d[x.length][y.length]; };
  return 1 - lev(a,b)/Math.max(a.length,b.length);
}

/* cor da etiqueta do dia → situação */
function escClasse(px){
  const n={folga:0, domingo:0, ferias:0, feriado_fechado:0, outro:0};
  for(let i=0;i<px.length;i+=4){ const r=px[i], g=px[i+1], b=px[i+2];
    if(r>140 && g<90 && b<100) n.folga++;
    else if(g>100 && r<90 && b<130 && g-r>40) n.feriado_fechado++;
    else if(r>200 && g>150 && b<110) n.domingo++;
    else if(r>205 && b>230 && b-g>10 && r-g>3) n.ferias++;
    else n.outro++; }
  const tot=px.length/4; let best='trabalho', bv=0;
  for(const k of ['folga','domingo','ferias','feriado_fechado']) if(n[k]>bv){ bv=n[k]; best=k; }
  return bv/tot>=0.25? best : 'trabalho';
}

/* lê o PDF → { ini, fim, pessoas:[{nome,posto,setor,entrada,almIni,almFim,saida,dias:{iso:status}}] } */
async function lerEscalaPDF(file){
  if(!window.pdfjsLib) throw new Error('Leitor de PDF não carregou.');
  const pdf=await pdfjsLib.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;
  let ini=null, fim=null; const pessoas=[]; let setor=''; let col=null;
  const ESC=3; // resolução para ler as cores
  for(let pn=1; pn<=pdf.numPages; pn++){
    const pg=await pdf.getPage(pn); const vp=pg.getViewport({scale:ESC});
    const cv=document.createElement('canvas'); cv.width=Math.ceil(vp.width); cv.height=Math.ceil(vp.height);
    const ctx=cv.getContext('2d',{willReadFrequently:true}); ctx.fillStyle='#fff'; ctx.fillRect(0,0,cv.width,cv.height);
    await pg.render({canvasContext:ctx, viewport:vp}).promise;
    const its=(await pg.getTextContent()).items.filter(i=>i.str && i.str.trim()).map(i=>({s:i.str.trim(), x:i.transform[4], y:i.transform[5], w:i.width}));
    // período: "20/12/26 a 26/12/26"
    for(const i of its){ const m=i.s.match(/(\d\d)\/(\d\d)\/(\d\d)\s*a\s*(\d\d)\/(\d\d)\/(\d\d)/); if(m){ ini=`20${m[3]}-${m[2]}-${m[1]}`; fim=`20${m[6]}-${m[5]}-${m[4]}`; } }
    // colunas pelo cabeçalho (repete em cada página)
    const hx=t=>its.find(i=>escNorm(i.s).startsWith(t))?.x;
    const c={posto:hx('POSTO'), entrada:hx('ENTRADA'), almoco:hx('ALMOCO'), saida:hx('SAIDA'), folgas:hx('FOLGAS')};
    if(c.posto!=null && c.entrada!=null && c.folgas!=null) col=c;
    if(!col) continue;
    const yh=its.find(i=>escNorm(i.s).startsWith('POSTO'))?.y ?? 1e9;
    // linhas: agrupa pela altura (as etiquetas dos dias ficam ~1,5 pt acima do nome)
    const linhas=[]; for(const i of its.filter(i=>i.y<yh-1).sort((a,b)=>b.y-a.y||a.x-b.x)){
      const l=linhas.find(l=>Math.abs(l.y-i.y)<=3); if(l) l.its.push(i); else linhas.push({y:i.y, its:[i]}); }
    const cor=(x0,x1,y)=>{ // amostra a borda da etiqueta (fora das letras) → classe
      const pts=[]; const add=(xa,xb,ya,yb)=>{ const [X0,Y0]=vp.convertToViewportPoint(xa,yb), [X1,Y1]=vp.convertToViewportPoint(xb,ya);
        const w=Math.max(1,Math.round(X1-X0)), h=Math.max(1,Math.round(Y1-Y0)); const d=ctx.getImageData(Math.round(X0),Math.round(Y0),w,h).data; for(const v of d) pts.push(v); };
      add(x0-2.2, x0-0.9, y-3, y+7);        // faixa à esquerda do texto
      add(x1+0.9, x1+2.2, y-3, y+7);        // faixa à direita
      add(x0, x1, y-3.4, y-1.6);            // faixa embaixo do texto
      return escClasse(pts); };
    for(const l of linhas){
      const nomeIts=l.its.filter(i=>i.x<col.posto-2), get=(a,b)=>l.its.filter(i=>i.x>=a-2 && (b==null || i.x<b-2)).map(i=>i.s).join(' ').trim();
      const ent=get(col.entrada, col.almoco), sai=get(col.saida, col.folgas);
      if(!escMin(ent)){ // título do setor: "FRENTE DE CAIXA · 18 PESSOAS"
        const t=nomeIts.map(i=>i.s).join(' '); const m=t.match(/^(.+?)\s*·\s*\d+\s*PESSOA/i); if(m) setor=m[1].trim(); continue; }
      const alm=get(col.almoco, col.saida).split(/\s*[–—-]\s*/);
      const p={ nome:nomeIts.map(i=>i.s).join(' ').replace(/\s+/g,' ').trim(), posto:get(col.posto, col.entrada), setor,
        entrada:escMin(ent), almIni:escMin(alm[0]), almFim:escMin(alm[1]), saida:escMin(sai), dias:{} };
      for(const i of l.its.filter(i=>i.x>=col.folgas-6)){
        const m=i.s.match(/(\d\d)\/(\d\d)/); if(!m) continue;
        let ano=(ini||fim||new Date().toISOString()).slice(0,4); if(ini && fim && ini.slice(0,4)!==fim.slice(0,4) && m[2]==='01') ano=fim.slice(0,4);
        p.dias[`${ano}-${m[2]}-${m[1]}`]=cor(i.x, i.x+i.w, i.y); }
      if(p.nome && Object.keys(p.dias).length) pessoas.push(p);
    }
  }
  if(!pessoas.length) return null;
  return { ini, fim, pessoas, arquivo:file.name };
}

const ehEscalaPDF = f => /\.pdf$/i.test(f?.name||'') && /escala/i.test(f.name);

async function abrirEscalaPDF(f){
  busy('Lendo a escala…');
  let E, funcs, mapa;
  try{
    E=await lerEscalaPDF(f);
    if(!E){ closeModal(); toast('Não encontrei a escala nesse PDF. Use o PDF do "Gestão de Escalas" (escala semanal).', 7000); return false; }
    [funcs, mapa] = await Promise.all([ ptTodas(()=>S.sb.from('ponto_funcionarios').select('pis,nome').order('nome')), q(S.sb.from('ponto_nomes_escala').select('*')) ]);
  }catch(e){ closeModal(); toast('Não consegui ler a escala: '+(e.message||e), 7000); return false; }
  closeModal();
  const salvo=new Map((mapa||[]).map(x=>[x.nome_norm,x.pis])), porNome=new Map(funcs.map(x=>[escNorm(x.nome),x.pis]));
  const nomeF=pis=>ptNome((funcs.find(x=>x.pis===pis)||{}).nome||pis);
  for(const p of E.pessoas){ const k=escNorm(p.nome);
    if(salvo.has(k)){ p.pis=salvo.get(k); p.como='já ligado'; continue; }
    if(porNome.has(k)){ p.pis=porNome.get(k); p.como='mesmo nome'; continue; }
    let best=null, bv=0; for(const x of funcs){ const v=escSimil(p.nome,x.nome); if(v>bv){ bv=v; best=x; } }
    if(best && bv>=0.85){ p.pis=best.pis; p.como='parecido'; p.sug=true; } else { p.pis=''; p.como='sem par'; } }
  const dias=[...new Set(E.pessoas.flatMap(p=>Object.keys(p.dias)))].sort();
  const nd=d=>new Date(d+'T12:00:00Z').toLocaleDateString('pt-BR',{weekday:'short',day:'2-digit',month:'2-digit',timeZone:'UTC'}).replace('.','');
  const tot={}; E.pessoas.forEach(p=>Object.values(p.dias).forEach(s=>tot[s]=(tot[s]||0)+1));
  const ordem=[...E.pessoas.filter(p=>!p.pis||p.sug), ...E.pessoas.filter(p=>p.pis&&!p.sug)]; // pendentes no topo
  const opts=sel=>`<option value="">— escolha no relógio —</option><option value="-" ${sel==='-'?'selected':''}>não bate ponto (ignorar)</option>${funcs.map(x=>`<option value="${esc(x.pis)}" ${x.pis===sel?'selected':''}>${esc(ptNome(x.nome))}</option>`).join('')}`;
  const chip=s=>`<span class="pp-promo" style="${s==='folga'?'background:#b22025;color:#fff':s==='domingo'?'background:#f7c82c;color:#000':s==='ferias'?'background:#efe3ff;color:#000':s==='feriado_fechado'?'background:#1f8a4c;color:#fff':''}">${esc(ESC_ST[s]||s)}</span>`;
  const m=modal(`<h2>📅 Escala da semana</h2>
    <p class="sub" style="margin:-4px 0 8px">${E.ini?`${fD(E.ini)} a ${fD(E.fim)}`:''} · ${E.pessoas.length} pessoas · ${esc(f.name)}</p>
    <div class="small" style="margin-bottom:8px">${Object.entries(tot).map(([s,n])=>`${chip(s)} ${n}`).join(' &nbsp; ')}</div>
    <div class="note warn hide" id="esP" style="margin-bottom:8px"></div>
    <div class="fc-wrap" style="max-height:52vh;overflow:auto"><table class="fc-t"><thead><tr><th>Na escala</th><th>No relógio de ponto</th><th>Horário</th>${dias.map(d=>`<th class="n">${nd(d)}</th>`).join('')}</tr></thead><tbody>
      ${ordem.map(p=>{ const i=E.pessoas.indexOf(p); return `<tr><td><b>${esc(p.nome)}</b><div class="small muted">${esc(p.setor)} · ${esc(p.posto)}</div></td>
        <td><select data-esi="${i}" style="max-width:230px;${!p.pis?'border-color:var(--bad)':''}">${opts(p.pis)}</select>${p.sug?'<div class="small" style="color:var(--warn)">nome parecido — confira</div>':''}</td>
        <td class="small">${p.entrada!=null?ptHm(p.entrada):''}–${p.saida!=null?ptHm(p.saida):''}${p.almIni!=null?`<div class="muted">almoço ${ptHm(p.almIni)}–${ptHm(p.almFim)}</div>`:''}</td>
        ${dias.map(d=>`<td class="n">${p.dias[d] && p.dias[d]!=='trabalho'?chip(p.dias[d]):'<span class="small muted">trabalha</span>'}</td>`).join('')}</tr>`; }).join('')}
    </tbody></table></div>
    <p class="small muted" style="margin:8px 0 0">As cores do PDF viram a situação de cada dia. Se a escala desta semana já foi lançada, ela é trocada por esta.</p>
    <div class="note err hide" id="esErr" style="margin-top:8px"></div>
    <div class="row" style="justify-content:flex-end;gap:8px;margin-top:12px"><button class="btn" id="mN">Cancelar</button><button class="btn p" id="esOk">Salvar escala</button></div>`);
  const pend=()=>{ const n=E.pessoas.filter(p=>!p.pis).length; const e=$('#esP',m); e.textContent= n? `Falta ligar ${n} nome(s) da escala ao funcionário do relógio (ou marcar "não bate ponto").`:''; e.classList.toggle('hide',!n); $('#esOk',m).disabled=!!n; };
  m.querySelectorAll('[data-esi]').forEach(s=>s.onchange=()=>{ const p=E.pessoas[+s.dataset.esi]; p.pis=s.value; p.sug=false; s.style.borderColor=p.pis?'':'var(--bad)'; pend(); });
  pend();
  $('#mN',m).onclick=closeModal;
  $('#esOk',m).onclick=async()=>{
    const err=t=>{ const e=$('#esErr',m); e.textContent=t; e.classList.remove('hide'); };
    const usados=E.pessoas.filter(p=>p.pis && p.pis!=='-');
    const dup=usados.map(p=>p.pis).filter((x,i,a)=>a.indexOf(x)!==i); if(dup.length) return err(`O mesmo funcionário do relógio foi escolhido para mais de um nome: ${[...new Set(dup)].map(nomeF).join(', ')}.`);
    $('#esOk',m).disabled=true;
    try{
      const agoraIso=new Date().toISOString();
      await q(S.sb.from('ponto_nomes_escala').upsert(E.pessoas.filter(p=>p.pis).map(p=>({nome_norm:escNorm(p.nome), pis:p.pis, atualizado_em:agoraIso})),{onConflict:'nome_norm'}));
      if(dias.length) await q(S.sb.from('ponto_escala').delete().gte('dia',dias[0]).lte('dia',dias[dias.length-1]));
      const rows=[]; for(const p of usados) for(const d in p.dias) rows.push({pis:p.pis, dia:d, status:p.dias[d], entrada:p.entrada, alm_ini:p.almIni, alm_fim:p.almFim, saida:p.saida, posto:p.posto||null, setor:p.setor||null, nome_escala:p.nome, arquivo:f.name});
      for(let i=0;i<rows.length;i+=500) await q(S.sb.from('ponto_escala').upsert(rows.slice(i,i+500),{onConflict:'pis,dia'}));
      closeModal(); S._ptCache=null; toast(`Escala salva ✔ ${usados.length} pessoas · ${fD(dias[0])} a ${fD(dias[dias.length-1])}`);
      if(S.view!=='ponto') location.hash='#ponto'; else render();
    }catch(e){ $('#esOk',m).disabled=false; err('Não consegui salvar: '+(e.message||e)); }
  };
  return true;
}
