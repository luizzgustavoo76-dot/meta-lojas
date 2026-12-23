/* ===================== Metas do dia por setor, para imprimir =====================
   Botão "🎯 Metas do dia" no Painel (só gerente). Cada setor sai no seu próprio papel (4 por folha, para recortar,
   ou uma folha inteira), com a meta do dia e quanto falta no mês. Nenhum papel mostra número de outro setor nem da loja.
   Mesma conta do Painel: meta do dia = meta da loja no dia × peso do setor; falta = meta do mês − vendido. */

/* dia que abre escolhido: hoje, ou o próximo dia com meta (loja fechada tem meta zero) */
function diaMetasPadrao(doc){
  const ds=diasDoMes(doc.mes), hoje=todayIso(), com=ds.filter(k=>+doc.dias?.[k]?.meta>0);
  return com.find(k=>k>=hoje) || com[com.length-1] || ds[0];
}
/* só entram as vendas lançadas antes do dia da folha */
function dadosMetasDia(doc, dia){
  const ds=diasDoMes(doc.mes), antes=ds.filter(k=>k<dia);
  const ate=antes.filter(k=>Object.keys(doc.dias?.[k]?.vendas||{}).length).pop()||null;
  const semVenda=antes.filter(k=>(!ate||k>ate) && +doc.dias?.[k]?.meta>0);
  const metaDia=+doc.dias?.[dia]?.meta||0, abertos=ds.filter(k=>k>=dia && +doc.dias?.[k]?.meta>0).length;
  const {setores}=calc(doc, ate||'0000-00-00');
  return { dia, ate, semVenda, metaDia, abertos,
    setores:setores.map(s=>({ id:s.id, nome:s.nome, metaDia:metaDia*s.share, meta:+s.meta||0, real:s.real, falta:(+s.meta||0)-s.real, pMes:s.pMes })) };
}
/* textos de cada papel (os mesmos na impressão e no PDF) */
function papelMetaDia(D, s){
  const dow=DOW_NOME[pDate(D.dia).getDay()], bateu=s.meta>0 && s.falta<=0;
  return { nome:s.nome, data:`${dow[0].toUpperCase()+dow.slice(1)}, ${fD(D.dia)}`,
    meta: D.metaDia? brl0(s.metaDia) : 'Sem meta', faltaL: bateu? 'Meta do mês batida! Passou' : 'Falta no mês', falta:brl0(Math.abs(s.falta)), bateu,
    dias: D.abertos===1? 'só este dia para fechar o mês' : `${D.abertos} dias de loja aberta, contando este`,
    p: Math.max(0, Math.min(1, s.pMes||0)),
    linha1:`Vendido: ${brl0(s.real)} (${pctBR(s.pMes,0)})`, linha2:`Meta do mês: ${brl0(s.meta)}`,
    ate: D.ate? `Vendas lançadas até ${fDate(D.ate)}` : 'Nenhuma venda lançada no mês' };
}

function dialogoMetasDia(doc){
  if(!S.gerente || !doc) return;
  const ds=diasDoMes(doc.mes), fora=new Set();
  let dia=diaMetasPadrao(doc), modo=S.mdModo||'4', D;
  const m=modal(`<h2>🎯 Metas do dia por setor</h2>
    <p class="small muted" style="margin:0 0 10px">Um papel para cada setor, só com os números dele.</p>
    <div class="row" style="gap:8px;flex-wrap:wrap;align-items:flex-end">
      <label class="f">Dia<input type="date" id="mdiDia" min="${ds[0]}" max="${ds[ds.length-1]}" value="${dia}"></label>
      <label class="f">Tamanho<select id="mdiModo"><option value="4">4 por folha, para recortar</option><option value="1">Uma folha inteira por setor</option></select></label>
    </div>
    <div id="mdiCorpo" style="margin-top:10px"></div>
    <div class="row" style="margin-top:12px"><div class="small muted" id="mdiQt"></div><div class="sp"></div><button class="btn" id="mN">Cancelar</button><button class="btn p" id="mY">🖨️ Imprimir</button></div>`);
  const marcados=()=>D.setores.filter(s=>!fora.has(s.id));
  const contar=()=>{ const n=marcados().length, f=modo==='4'? Math.ceil(n/4) : n;
    $('#mdiQt',m).textContent = n? `${n} ${n===1?'setor':'setores'} · ${f} ${f===1?'folha':'folhas'}` : 'Marque pelo menos um setor'; $('#mY',m).disabled=!n; $('#mdiTodos',m).checked=n===D.setores.length; };
  const desenhar=()=>{ D=dadosMetasDia(doc, dia);
    $('#mdiCorpo',m).innerHTML=`${D.metaDia?'':'<div class="note warn" style="margin-bottom:8px">Este dia está sem meta no site.</div>'}
      ${D.semVenda.length?`<div class="note warn" style="margin-bottom:8px">⚠️ Falta lançar a venda de ${D.semVenda.map(fDate).join(', ')}. O “falta no mês” ainda não desconta ${D.semVenda.length===1?'esse dia':'esses dias'}.</div>`:''}
      <div class="fc-wrap"><table class="fc-t"><thead><tr><th><label><input type="checkbox" id="mdiTodos"> Setor</label></th><th class="n">Meta do dia</th><th class="n">Falta no mês</th></tr></thead><tbody>
      ${D.setores.map(s=>`<tr><td><label><input type="checkbox" data-mdi="${esc(s.id)}" ${fora.has(s.id)?'':'checked'}> <b>${esc(s.nome)}</b></label></td><td class="n">${brl0(s.metaDia)}</td><td class="n">${s.falta>0?brl0(s.falta):'batida ✔'}</td></tr>`).join('')}</tbody></table></div>`;
    m.querySelectorAll('[data-mdi]').forEach(i=>i.onchange=()=>{ i.checked? fora.delete(i.dataset.mdi) : fora.add(i.dataset.mdi); contar(); });
    $('#mdiTodos',m).onchange=e=>{ fora.clear(); if(!e.target.checked) D.setores.forEach(s=>fora.add(s.id)); desenhar(); };
    contar(); };
  $('#mdiModo',m).value=modo; desenhar();
  $('#mdiModo',m).onchange=e=>{ modo=S.mdModo=e.target.value; contar(); };
  $('#mdiDia',m).onchange=e=>{ const v=e.target.value; if(!v || v<ds[0] || v>ds[ds.length-1]){ e.target.value=dia; return; } dia=v; desenhar(); };
  $('#mN',m).onclick=closeModal;
  $('#mY',m).onclick=()=>{ const papeis=marcados().map(s=>papelMetaDia(D,s)); closeModal(); imprimirMetasDia(papeis, modo, dia); };
}

async function imprimirMetasDia(papeis, modo, dia){
  const titulo=`Metas do dia ${fDate(dia)}`;
  if(usarPdfFolha()){
    busy('Montando o PDF…'); let file;
    try{ await carregarPdfLib(); file=new File([await gerarPdfMetasDia(papeis, modo, titulo)], `metas-do-dia-${dia}.pdf`, {type:'application/pdf'}); }
    catch(e){ closeModal(); toast('Não consegui montar o PDF: '+(e.message||e), 6000); return; }
    closeModal(); mostrarPdfPronto(file, titulo); return;
  }
  const porFolha=modo==='4'?4:1, folhas=[]; for(let i=0;i<papeis.length;i+=porFolha) folhas.push(papeis.slice(i,i+porFolha));
  const papel=p=>`<div class="mdi-p"><div class="mdi-h"><div><div class="mdi-s">${esc(p.nome)}</div><div>${esc(p.data)}</div></div><img src="logo.png" alt=""></div>
    <div class="mdi-m"><span>Meta de hoje</span><b>${esc(p.meta)}</b></div>
    <div class="mdi-f"><span>${esc(p.faltaL)}</span><b>${esc(p.falta)}</b><small>${esc(p.dias)}</small></div>
    <div class="mdi-b"><i style="width:${(p.p*100).toFixed(1)}%"></i></div>
    <div class="mdi-r"><div>${esc(p.linha1)}</div><div>${esc(p.linha2)}</div><small>${esc(p.ate)}</small></div></div>`;
  let el=document.getElementById('folhaImp'); if(!el){ el=document.createElement('div'); el.id='folhaImp'; document.body.appendChild(el); }
  el.innerHTML=folhas.map(f=>`<div class="mdi mdi-${porFolha}">${f.map(papel).join('')}</div>`).join('');
  document.body.classList.add('imprimindo');
  const fim=()=>{ document.body.classList.remove('imprimindo'); window.removeEventListener('afterprint', fim); }; window.addEventListener('afterprint', fim);
  const img=el.querySelector('img'), vai=()=>setTimeout(()=>window.print(),50); if(img && !img.complete){ img.onload=vai; img.onerror=vai; } else vai();
}

/* a folha inteira é o mesmo papel com o dobro do tamanho (k=2) */
async function gerarPdfMetasDia(papeis, modo, titulo){
  const {PDFDocument, StandardFonts, rgb}=window.PDFLib;
  const pdf=await PDFDocument.create(), R=await pdf.embedFont(StandardFonts.Helvetica), B=await pdf.embedFont(StandardFonts.HelveticaBold);
  pdf.setTitle(titulo);
  const W=595.28, H=841.89, preto=rgb(.07,.07,.07), cinza=rgb(.33,.33,.33), claro=rgb(.6,.6,.6), verm=rgb(.84,.12,.15);
  let png=null; try{ png=await pdf.embedPng(await (await fetch('logo.png')).arrayBuffer()); }catch(_){ }
  const safe=t=>String(t).replace(/[\u00a0\u202f\u2009]/g,' ').replace(/[−–—]/g,'-');
  const papel=(pg,p,x0,topo,k)=>{
    const m=26*k, w=W/2*k-2*m, x=x0+m, c=x+w/2; let y=topo-m;
    const txt=(t,xx,yy,{f=R,z=10,cor=preto,max=w,meio=false}={})=>{ t=safe(t); z*=k; const tw=f.widthOfTextAtSize(t,z); if(tw>max) z*=max/tw; pg.drawText(t,{x:meio?xx-Math.min(tw,max)/2:xx, y:yy, size:z, font:f, color:cor}); };
    let lw=0; if(png){ const h=34*k; lw=png.width/png.height*h; pg.drawImage(png,{x:x+w-lw,y:y-h,width:lw,height:h}); }
    txt(p.nome,x,y-17*k,{f:B,z:19,max:w-lw-8*k}); txt(p.data,x,y-32*k,{z:11,cor:cinza,max:w-lw-8*k}); y-=42*k;
    pg.drawLine({start:{x,y},end:{x:x+w,y},thickness:2*k,color:verm}); y-=12*k;
    pg.drawRectangle({x,y:y-92*k,width:w,height:92*k,borderColor:preto,borderWidth:1.6*k});
    txt('Meta de hoje',c,y-22*k,{z:13,cor:cinza,meio:true}); txt(p.meta,c,y-68*k,{f:B,z:42,max:w-16*k,meio:true}); y-=112*k;
    txt(p.faltaL,c,y-6*k,{z:13,cor:cinza,meio:true}); txt(p.falta,c,y-38*k,{f:B,z:30,meio:true}); txt(p.dias,c,y-54*k,{z:10,cor:cinza,meio:true}); y-=74*k;
    pg.drawRectangle({x,y:y-10*k,width:w,height:10*k,borderColor:cinza,borderWidth:.8*k}); if(p.p>0) pg.drawRectangle({x,y:y-10*k,width:w*p.p,height:10*k,color:cinza}); y-=26*k;
    txt(p.linha1,x,y,{z:11}); txt(p.linha2,x,y-16*k,{z:11}); txt(p.ate,x,y-32*k,{z:9,cor:cinza});
  };
  if(modo==='4') for(let i=0;i<papeis.length;i+=4){ const pg=pdf.addPage([W,H]), f=papeis.slice(i,i+4), corte={thickness:.8,color:claro,dashArray:[5,4]};
    if(f.length>1) pg.drawLine({start:{x:W/2,y:H-14},end:{x:W/2,y:f.length>2?14:H/2},...corte}); pg.drawLine({start:{x:14,y:H/2},end:{x:W-14,y:H/2},...corte});
    f.forEach((p,j)=>papel(pg,p,(j%2)*W/2,j<2?H:H/2,1)); }
  else for(const p of papeis) papel(pdf.addPage([W,H]),p,0,H,2);
  return await pdf.save();
}
