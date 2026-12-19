/* ===================== Relatório do mês em PDF (para a diretoria) =====================
   Botão "📄 Relatório do mês" no Painel e no Fechamento (só gerente). Gera um PDF A4 direto,
   no celular e no computador, com o fechamento da loja e de cada setor:
   • números da loja (venda, % da meta, ano passado, mês passado, perda, trocas, projeção);
   • resumo em frases; gráfico da venda dia a dia × meta;
   • tabela de todos os setores; destaques (acima/abaixo da meta, cresceram/caíram) e perda × teto.
   Usa os mesmos cálculos do Painel e do Fechamento (calc e montarFechamento). */

async function relatorioMesPdf(doc){
  if(!S.gerente || !doc) return;
  busy('Montando o relatório do mês…'); let file, titulo;
  try{
    await carregarPdfLib();
    const F=await montarFechamento(doc), r=calc(doc, F.ate);
    const [y,m]=doc.mes.split('-'), ma=`${+y-1}-${m}`, lyDoc=S.months[ma];
    const lyMes= lyDoc? calc(lyDoc, fimDoMes(ma)).loja.real : null;
    titulo=`Relatório de ${mesLabel(doc.mes)}`;
    const bytes=await gerarRelatorioMes({F, r, lyMes, anoPass:+y-1, titulo});
    file=new File([bytes], `relatorio-${doc.mes}${F.completo?'':'-ate-'+F.ate.slice(8)}.pdf`, {type:'application/pdf'});
  }catch(e){ closeModal(); toast('Não consegui montar o relatório: '+(e.message||e), 6000); return; }
  closeModal(); mostrarPdfPronto(file, titulo);
}

async function gerarRelatorioMes({F, r, lyMes, anoPass, titulo}){
  const {PDFDocument, StandardFonts, rgb}=window.PDFLib;
  const pdf=await PDFDocument.create(), R0=await pdf.embedFont(StandardFonts.Helvetica), B=await pdf.embedFont(StandardFonts.HelveticaBold);
  pdf.setTitle(titulo); pdf.setAuthor('Bom Dia São Luiz · Araruna');
  const W=595.28, H=841.89, M=34, CW=W-2*M;
  const C={ preto:rgb(.08,.08,.08), cinza:rgb(.38,.38,.38), claro:rgb(.62,.62,.62), linha:rgb(.82,.82,.82), fundo:rgb(.96,.96,.95),
    verm:rgb(.84,.1,.15), good:rgb(.1,.52,.26), warn:rgb(.8,.55,0), bad:rgb(.8,.13,.13), barra:rgb(.27,.27,.27), barraF:rgb(.87,.87,.87), meta:rgb(.84,.1,.15) };
  const corSt=p=>({good:C.good, warn:C.warn, bad:C.bad})[status(p)]||C.preto;
  let png=null; try{ png=await pdf.embedPng(await (await fetch('logo.png')).arrayBuffer()); }catch(_){ }
  const L=F.loja, ate=F.ate, dAte=fDate(ate), nDias=r.dias.length, diaN=+ate.slice(8);
  const v=(a,b)=> b? `${a>=b?'+':''}${pctBR(a/b-1,1)}` : '—';
  const cV=(a,b)=> !b? C.cinza : a>=b? C.good : C.bad;
  const sub= F.completo ? `Mês completo · ${nDias} dias` : `Parcial: vendas lançadas até ${dAte} (${diaN} de ${nDias} dias)`;

  /* ---- texto ---- */
  const safe=(t,f)=>{ let o=''; for(const ch of String(t??'').replace(/[−–—]/g,'-').replace(/≈/g,'~').replace(/→/g,'->').replace(/[\u00a0\u202f\u2009]/g,' ')){ try{ f.widthOfTextAtSize(ch,10); o+=ch; }catch(_){ } } return o; };
  const fit=(t,f,z,w)=>{ t=safe(t,f); if(f.widthOfTextAtSize(t,z)<=w) return t; while(t.length>1 && f.widthOfTextAtSize(t+'…',z)>w) t=t.slice(0,-1); return t+'…'; };
  let pg, y;
  const txt=(t,x,yy,{f=R0,z=10,c=C.preto,w=null,dir='l'}={})=>{ const s=w? fit(t,f,z,w) : safe(t,f); const tw=f.widthOfTextAtSize(s,z); pg.drawText(s,{x:dir==='r'?x-tw:dir==='c'?x-tw/2:x, y:yy, size:z, font:f, color:c}); return tw; };
  const hl=(yy,x1=M,x2=W-M,t=.6,c=C.linha)=>pg.drawLine({start:{x:x1,y:yy},end:{x:x2,y:yy},thickness:t,color:c});
  const quebra=(t,f,z,w)=>{ const out=[]; let l=''; for(const p of safe(t,f).split(' ')){ const n=l?l+' '+p:p; if(f.widthOfTextAtSize(n,z)>w && l){ out.push(l); l=p; } else l=n; } if(l) out.push(l); return out; };
  const novaPag=(primeira)=>{ pg=pdf.addPage([W,H]); y=H-M;
    if(primeira){
      if(png){ const h=48, w=png.width/png.height*h; pg.drawImage(png,{x:W-M-w,y:y-h,width:w,height:h}); }
      txt('Bom Dia São Luiz · Araruna', M, y-9, {z:9,c:C.cinza}); txt(titulo, M, y-31, {f:B,z:20}); txt(sub+` · gerado em ${fD(todayIso())}`, M, y-46, {z:9,c:C.cinza});
      y-=56; hl(y,M,W-M,2.5,C.verm); y-=14;
    } else { txt(titulo, M, y-8, {f:B,z:10,c:C.cinza}); txt(sub, W-M, y-8, {z:8,c:C.claro,dir:'r'}); y-=16; hl(y,M,W-M,.8,C.verm); y-=16; } };
  const garante=(h)=>{ if(y-h<M+24) novaPag(false); };
  const titSec=(t)=>{ garante(40); txt(t, M, y, {f:B,z:12.5}); y-=16; };

  novaPag(true);

  /* ---- números da loja: 2 linhas de 4 caixas ---- */
  const proj=r.loja.proj;
  const caixas=[
    ['Venda do mês', brl0(L.real), `${pctBR(L.pMes,1)} da meta de ${brl0(L.meta)}`, null],
    ['% da meta até '+dAte, pctBR(L.pAte,1), `meta até a data: ${brl0(L.metaAte)}`, corSt(L.pAte)],
    ['vs. ano passado', v(L.real,L.realPa), L.realPa? `${brl0(L.realPa)} em ${anoPass}` : 'sem dados', cV(L.real,L.realPa)],
    ['vs. mês passado', v(L.real,L.realPm), L.realPm? `${brl0(L.realPm)} no mesmo período` : 'sem dados', cV(L.real,L.realPm)],
    F.completo
      ? ['Resultado do mês', L.real>=L.meta?'Bateu a meta':'Não bateu', `${L.real>=L.meta?'sobraram':'faltaram'} ${brl0(Math.abs(L.real-L.meta))}`, L.real>=L.meta?C.good:C.bad]
      : ['Projeção do mês', brl0(proj), proj!=null&&L.meta? `${pctBR(proj/L.meta,1)} da meta, no ritmo atual` : '', proj!=null&&L.meta? corSt(proj/L.meta) : null],
    F.completo
      ? ['Média por dia', brl0(L.real/nDias), lyMes? `${anoPass} fechou em ${brl0(lyMes)} (${v(L.real,lyMes)})` : '', null]
      : ['Precisa vender por dia', brl0(r.loja.necDia), `${F.diasRest} dia(s) restante(s) · falta ${brl0(r.loja.falta)}`, null],
    ['Perda', brl0(L.perda), `${pctBR(L.pPerda,2)} da venda${L.pPerdaPm!=null?` · mês pass. ${pctBR(L.pPerdaPm,2)}`:''}`, null],
    ['Trocas (a custo)', L.trocas!=null?brl0(L.trocas):'—', L.trocas!=null&&L.real? `${pctBR(L.trocas/L.real,2)} da venda` : 'sem relatório de trocas', null] ];
  const kw=(CW-3*8)/4, kh=50;
  caixas.forEach((k,i)=>{ const col=i%4, lin=Math.floor(i/4), x=M+col*(kw+8), yy=y-lin*(kh+8);
    pg.drawRectangle({x, y:yy-kh, width:kw, height:kh, color: i===0? C.fundo : undefined, borderColor:rgb(.75,.75,.75), borderWidth:.7});
    txt(k[0], x+7, yy-12, {z:7.5,c:C.cinza,w:kw-14}); txt(k[1], x+7, yy-30, {f:B,z:14.5,c:k[3]||C.preto,w:kw-14}); txt(k[2], x+7, yy-42, {z:7,c:C.cinza,w:kw-14}); });
  y-=2*kh+8+18;

  /* ---- resumo em frases ---- */
  const ss=F.setores.filter(s=>s.meta>0 && s.pAte!=null), ord=[...ss].sort((a,b)=>b.pAte-a.pAte);
  const naMeta=ss.filter(s=>s.pAte>=1), cres=F.setores.filter(s=>s.realPa>0 && s.real>0).map(s=>({...s, g:s.real/s.realPa-1})).sort((a,b)=>b.g-a.g);
  const acimaTeto=F.setores.filter(s=>s.sit==='acima');
  const lst=a=>a.map(s=>`${s.nome} (${pctBR(s.pAte,0)})`).join(', ');
  const frases=[];
  frases.push(F.completo
    ? `O mês fechou com ${brl0(L.real)} de venda, ${pctBR(L.pMes,1)} da meta de ${brl0(L.meta)} (${L.real>=L.meta?'sobraram':'faltaram'} ${brl0(Math.abs(L.real-L.meta))}).`
    : `Até ${dAte} a loja vendeu ${brl0(L.real)}, ${pctBR(L.pAte,1)} da meta até a data (${L.real>=L.metaAte?'+':'-'}${brl0(Math.abs(L.real-L.metaAte))}) e ${pctBR(L.pMes,1)} da meta do mês.`);
  if(!F.completo && proj!=null) frases.push(`Mantendo o ritmo, o mês fecha em ${brl0(proj)} (${pctBR(proj/L.meta,1)} da meta). ${r.loja.falta>0? `Para bater a meta faltam ${brl0(r.loja.falta)}: ${brl0(r.loja.necDia)} por dia nos ${F.diasRest} dia(s) que restam.` : 'A meta do mês já foi batida.'}`);
  if(L.realPa || L.realPm) frases.push([L.realPa? `Contra o mesmo período de ${anoPass}, a venda ${L.real>=L.realPa?'cresceu':'caiu'} ${pctBR(Math.abs(L.real/L.realPa-1),1)}` : '', L.realPm? `contra o mês passado, ${L.real>=L.realPm?'subiu':'caiu'} ${pctBR(Math.abs(L.real/L.realPm-1),1)}` : ''].filter(Boolean).join('; ')+'.');
  const abaixo=ord.filter(s=>s.pAte<1);
  if(ss.length) frases.push(`${naMeta.length} de ${ss.length} setores estão na meta até a data. Melhores: ${lst(ord.slice(0,3))}. ${abaixo.length? `Abaixo da meta: ${lst(abaixo.slice(-4).reverse())}.` : 'Todos os setores estão na meta.'}`);
  frases.push(`Perda de ${brl0(L.perda)}, ${pctBR(L.pPerda,2)} da venda${L.pPerdaPm!=null?` (mês passado: ${pctBR(L.pPerdaPm,2)})`:''}.${acimaTeto.length? ` Acima do teto de perda: ${acimaTeto.map(s=>s.nome).join(', ')}.` : ' Nenhum setor acima do teto de perda.'}`);
  if(L.trocas!=null) frases.push(`Trocas de ${brl0(L.trocas)} a custo (${pctBR(L.real?L.trocas/L.real:null,2)} da venda).`);
  titSec('Resumo');
  for(const f of frases){ const ls=quebra(f, R0, 9.5, CW-14); garante(ls.length*13+4);
    pg.drawCircle({x:M+3, y:y+3, size:1.8, color:C.verm}); ls.forEach((l,i)=>txt(l, M+12, y-i*13, {z:9.5})); y-=ls.length*13+4; }
  y-=10;

  /* ---- gráfico: venda dia a dia × meta ---- */
  const gh=150; garante(gh+60); titSec('Venda dia a dia × meta do dia');
  const ds=r.loja.daily, maxV=Math.max(1, ...ds.map(d=>Math.max(d.meta, d.ate?d.real:0)))*1.08;
  const passo= maxV>400000? 100000 : maxV>200000? 50000 : maxV>80000? 20000 : 10000;
  const gx=M+38, gw=CW-38, g0=y-gh, sx=gw/ds.length, py=val=>g0+val/maxV*gh;
  for(let t=0; t<=maxV; t+=passo){ const yy=py(t); hl(yy, gx, gx+gw, .4, C.linha); txt(t? `${Math.round(t/1000)} mil` : '0', gx-4, yy-2.5, {z:6.5,c:C.claro,dir:'r'}); }
  ds.forEach((d,i)=>{ const x=gx+i*sx, bw=Math.max(2, sx*.62), bx=x+(sx-bw)/2;
    if(d.ate && d.real>0){ const ok=d.meta? d.real>=d.meta : true; pg.drawRectangle({x:bx, y:g0, width:bw, height:Math.max(.5,py(d.real)-g0), color: ok? C.barra : rgb(.86,.5,.5)}); }
    else if(d.meta>0) pg.drawRectangle({x:bx, y:g0, width:bw, height:py(d.meta)-g0, color:C.barraF});
    if(d.meta>0) pg.drawLine({start:{x:bx-1.2,y:py(d.meta)}, end:{x:bx+bw+1.2,y:py(d.meta)}, thickness:1.6, color:C.meta});
    const dom=new Date(d.k+'T12:00:00').getDay()===0;
    txt(String(+d.k.slice(8)), x+sx/2, g0-9, {z:6, c: dom? C.verm : C.cinza, f: dom? B : R0, dir:'c'}); });
  hl(g0, gx, gx+gw, .8, C.cinza); y=g0-22;
  // legenda
  let lx=M+38; const leg=(desenha, t)=>{ desenha(lx, y); lx+=14; lx+=txt(t, lx, y, {z:7.5,c:C.cinza})+16; };
  leg((x,yy)=>pg.drawRectangle({x, y:yy-1, width:9, height:7, color:C.barra}), 'Vendido (bateu a meta do dia)');
  leg((x,yy)=>pg.drawRectangle({x, y:yy-1, width:9, height:7, color:rgb(.86,.5,.5)}), 'Vendido (abaixo da meta)');
  leg((x,yy)=>pg.drawLine({start:{x,y:yy+2.5}, end:{x:x+10,y:yy+2.5}, thickness:1.6, color:C.meta}), 'Meta do dia');
  if(!F.completo) leg((x,yy)=>pg.drawRectangle({x, y:yy-1, width:9, height:7, color:C.barraF}), 'Dias que faltam');
  txt('domingos em vermelho', W-M, y, {z:7,c:C.claro,dir:'r'});
  y-=26;

  /* ---- tabela dos setores ---- */
  const cols=[['Setor',92,'l'],['Meta do mês',54,'r'],['Vendido',54,'r'],['% mês',30,'r'],['% até data',40,'r'],[F.completo?'Sobra/falta':'Projeção',54,'r'],[`${anoPass} (per.)`,54,'r'],['Var.',34,'r'],['Perda',46,'r'],['% perda',0,'r']];
  const xs=[]; { let cx=M; cols.forEach(c=>{ xs.push(cx); cx+=c[1]+4; }); }
  const ultW=W-M-xs[xs.length-1];
  const cel=(i,t,yy,o={})=>{ const c=cols[i], w=c[1]||ultW; txt(t, c[2]==='r'? xs[i]+w : xs[i], yy, {...o, w, dir:c[2]}); };
  const cab=()=>{ pg.drawRectangle({x:M, y:y-5, width:CW, height:16, color:C.fundo}); cols.forEach((c,i)=>cel(i,c[0],y,{f:B,z:7.5,c:C.cinza})); y-=7; hl(y,M,W-M,1,C.barra); y-=11; };
  const linhaTab=(s, neg)=>{ const o={z:8.5, f:neg?B:R0};
    cel(0,s.nome,y,o); cel(1,brl0(s.meta),y,o); cel(2,brl0(s.real),y,o);
    cel(3,pctBR(s.pMes,0),y,o); cel(4,pctBR(s.pAte,0),y,{...o,f:B,c:corSt(s.pAte)});
    if(F.completo){ const d=s.real-s.meta; cel(5, s.meta? `${d>=0?'+':'-'}${brl0(Math.abs(d))}` : '—', y, {...o, c: s.meta? (d>=0?C.good:C.bad) : C.cinza}); }
    else cel(5, s.proj!=null? brl0(s.proj) : '—', y, {...o, c: s.proj!=null&&s.meta? corSt(s.proj/s.meta) : C.cinza});
    cel(6, s.realPa? brl0(s.realPa) : '—', y, o); cel(7, v(s.real,s.realPa), y, {...o, c:cV(s.real,s.realPa)});
    cel(8, brl0(s.perda), y, o); cel(9, s.pPerda!=null? pctBR(s.pPerda,2) : '—', y, {...o, c: s.sit==='acima'? C.bad : s.sit==='perto'? C.warn : C.preto}); };
  garante(F.setores.length*15.5+90); titSec('Setores');
  cab();
  const projS=Object.fromEntries(r.setores.map(s=>[s.id, s.proj]));
  const linhas=[...F.setores].sort((a,b)=>(b.meta||0)-(a.meta||0));
  linhas.forEach((s,i)=>{ if(y<M+40){ novaPag(false); cab(); }
    if(i%2) pg.drawRectangle({x:M, y:y-4.5, width:CW, height:15, color:rgb(.985,.985,.98)});
    linhaTab({...s, proj:projS[s.id]}); y-=5; hl(y); y-=10.5; });
  if(y<M+40){ novaPag(false); cab(); }
  y-=1; hl(y+11.5,M,W-M,1,C.barra);
  linhaTab({nome:'Loja (total)', meta:L.meta, real:L.real, pMes:L.pMes, pAte:L.pAte, proj:r.loja.proj, realPa:L.realPa, perda:L.perda, pPerda:L.pPerda, sit:''}, true);
  y-=14;
  const nota=quebra(`% até data = vendido ÷ meta dos dias até ${dAte}. ${F.completo?'Sobra/falta = vendido - meta do mês. ':'Projeção = vendido + meta dos dias que faltam × % até a data. '}${anoPass} (per.) = venda do mesmo período do ano passado. % perda em vermelho = acima do teto do setor, amarelo = perto do teto.`, R0, 6.8, CW);
  nota.forEach((l,i)=>txt(l, M, y-i*9, {z:6.8,c:C.claro})); y-=nota.length*9+16;

  /* ---- destaques ---- */
  const quatro=[
    ['Mais acima da meta (até a data)', ord.filter(s=>s.pAte>=1).slice(0,4).map(s=>[s.nome, pctBR(s.pAte,0), corSt(s.pAte)])],
    ['Abaixo da meta (até a data)', ord.filter(s=>s.pAte<1).slice(-4).reverse().map(s=>[s.nome, pctBR(s.pAte,0), corSt(s.pAte)])],
    [`Mais cresceram vs. ${anoPass}`, cres.filter(s=>s.g>0).slice(0,4).map(s=>[s.nome, '+'+pctBR(s.g,1), C.good])],
    [`Mais caíram vs. ${anoPass}`, cres.filter(s=>s.g<0).slice(-4).reverse().map(s=>[s.nome, pctBR(s.g,1), C.bad])] ];
  const bw=(CW-10)/2, bh=20+4*13;
  garante(2*bh+40); titSec('Destaques');
  quatro.forEach((q,i)=>{ const x=M+(i%2)*(bw+10), yy=y-Math.floor(i/2)*(bh+8);
    pg.drawRectangle({x, y:yy-bh, width:bw, height:bh, borderColor:C.linha, borderWidth:.7});
    txt(q[0], x+8, yy-13, {f:B,z:8.5,c:C.cinza});
    if(!q[1].length) txt('nenhum', x+8, yy-28, {z:8.5,c:C.claro});
    q[1].forEach((l,j)=>{ txt(l[0], x+8, yy-28-j*13, {z:8.5,w:bw-70}); txt(l[1], x+bw-8, yy-28-j*13, {f:B,z:8.5,c:l[2],dir:'r'}); }); });
  y-=2*bh+8+22;

  /* ---- perda × teto ---- */
  const per=F.setores.filter(s=>s.perda>0).sort((a,b)=>(b.pPerda??0)-(a.pPerda??0));
  if(per.length){
    titSec('Perda por setor × teto');
    const pc=[['Setor',150,'l'],['Perda',80,'r'],['% da venda',70,'r'],['Teto',60,'r'],['Mês passado',80,'r'],['Situação',0,'l']];
    const px=[]; { let cx=M; pc.forEach(c=>{ px.push(cx); cx+=c[1]+6; }); }
    const pw=i=>pc[i][1]||W-M-px[i];
    const pcel=(i,t,yy,o={})=>txt(t, pc[i][2]==='r'? px[i]+pw(i) : px[i], yy, {...o, w:pw(i), dir:pc[i][2]});
    const pcab=()=>{ pc.forEach((c,i)=>pcel(i,c[0],y,{f:B,z:7.5,c:C.cinza})); y-=5; hl(y,M,W-M,1,C.barra); y-=11; };
    garante(60); pcab();
    const sitT={acima:'acima do teto', perto:'perto do teto', dentro:'dentro do teto', 'sem teto':'sem teto'};
    for(const s of per){ if(y<M+30){ novaPag(false); pcab(); }
      const cs= s.sit==='acima'? C.bad : s.sit==='perto'? C.warn : s.sit==='dentro'? C.good : C.cinza;
      pcel(0,s.nome,y,{z:8.5}); pcel(1,brl0(s.perda),y,{z:8.5}); pcel(2,pctBR(s.pPerda,2),y,{z:8.5,f:B,c:cs});
      pcel(3,s.teto!=null? s.teto.toLocaleString('pt-BR')+'%' : '—',y,{z:8.5}); pcel(4,s.pPerdaPm!=null? pctBR(s.pPerdaPm,2) : '—',y,{z:8.5,c:C.cinza});
      pcel(5,sitT[s.sit]||'',y,{z:8.5,c:cs}); y-=5; hl(y); y-=10.5; }
  }

  /* ---- rodapé com número da página ---- */
  const pags=pdf.getPages();
  pags.forEach((p,i)=>{ pg=p; hl(M-2, M, W-M, .5, C.linha);
    txt(`Metas da Loja · Bom Dia São Luiz Araruna · ${titulo}`, M, M-12, {z:7,c:C.claro});
    txt(`página ${i+1} de ${pags.length}`, W-M, M-12, {z:7,c:C.claro,dir:'r'}); });
  return await pdf.save();
}
