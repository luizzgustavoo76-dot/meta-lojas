/* ===================== Conferência de ponto (AFD do relógio) =====================
   O gerente abre o AFD (.txt) gerado no Gerenciador Inner Rep. O arquivo é lido aqui
   no navegador: nada vai para o banco. Fica só uma cópia resumida neste aparelho
   (últimos 35 dias) para não precisar abrir de novo a cada vez que entrar na aba. */

const PT = { jornada:440, jornada5x2:504, inicio5x2:'2026-12-16', almMax:120, almMin:110, cont:360, maxExtra:120, aviso:30, tol:10, fech:19*60+30, fechDom:12*60, jornAprendiz:240 };
const PT_APRENDIZES = ['KLEBERSON GOMES MOREIRA','JOAO GABRIEL FOGO MOREIRA','VINICIUS GABRIEL TEIXEIRA SANTOS'];
const PT_KEY = 'metas_afd_v1';
/* escala 5x2 a partir de 16/12/2026: 42h na semana = 8h24 por dia (antes, 6x1 de 7h20) */
const ptJornada = dia => dia>=PT.inicio5x2? PT.jornada5x2 : PT.jornada;
const ptEh5x2 = dia => dia>=PT.inicio5x2;

const ptHm = x => `${String(Math.floor(x/60)).padStart(2,'0')}:${String(x%60).padStart(2,'0')}`;
const ptH  = x => { const s=x<0?'−':''; x=Math.abs(x); return `${s}${Math.floor(x/60)}h${String(x%60).padStart(2,'0')}`; };
const ptNorm = s => String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toUpperCase().replace(/\s+/g,' ').trim();
const ptNome = s => String(s||'').toLowerCase().split(' ').map(w=>/^(da|de|do|das|dos|e)$/.test(w)? w : w.charAt(0).toUpperCase()+w.slice(1)).join(' ');
const ptAprendiz = n => { const k=ptNorm(n); return PT_APRENDIZES.some(a=>k===a || k.startsWith(a)); };
const ptIso = d => d.toISOString().slice(0,10);
const ptAddDia = (iso,k) => { const d=new Date(iso+'T12:00:00Z'); d.setUTCDate(d.getUTCDate()+k); return ptIso(d); };
function ptAgoraBR(){ const d=new Date(Date.now()-3*3600e3); return { dia:ptIso(d), min:d.getUTCHours()*60+d.getUTCMinutes() }; }

/* lê o AFD (Portaria 1510 ou 671) → { empresa, gerado:{dia,min}, nomes:{pis:nome}, bat:{pis:{dia:[min]}} } */
function lerAFD(txt){
  const nomes={}, bat={}; let empresa='', gerado=null, maxDia='';
  const regs=[];
  for(const l0 of txt.split(/\r?\n/)){
    const l=l0; if(l.length<10) continue;
    const t=l[9], novo = l.length>14 && l[14]==='-' && l.slice(10,12)==='20';
    if(t==='1' && !empresa){
      empresa=l.slice(37,187).trim();
      if(!novo){ const g=l.slice(220,232); if(/^\d{12}$/.test(g)) gerado={ dia:`${g.slice(4,8)}-${g.slice(2,4)}-${g.slice(0,2)}`, min:+g.slice(8,10)*60 + +g.slice(10,12) }; }
    } else if(t==='5'){
      if(novo) nomes[l.slice(35,47)]=l.slice(47,99).trim(); else nomes[l.slice(23,35)]=l.slice(35,87).trim();
    } else if(t==='3'){
      let dia, hr, pis;
      if(novo){ dia=`${l.slice(10,14)}-${l.slice(15,17)}-${l.slice(18,20)}`; hr=+l.slice(21,23)*60 + +l.slice(24,26); pis=l.slice(34,46); }
      else { dia=`${l.slice(14,18)}-${l.slice(12,14)}-${l.slice(10,12)}`; hr=+l.slice(18,20)*60 + +l.slice(20,22); pis=l.slice(22,34); }
      if(!/^\d{4}-\d\d-\d\d$/.test(dia) || !(hr>=0 && hr<1440)) continue;
      regs.push([pis,dia,hr]); if(dia>maxDia) maxDia=dia;
    }
  }
  if(!regs.length) return null;
  const desde=ptAddDia(maxDia,-62);
  for(const [pis,dia,hr] of regs){ if(dia<desde) continue; ((bat[pis]=bat[pis]||{})[dia]=bat[pis][dia]||[]).push(hr); }
  const usados={}; for(const p in bat) usados[p]=nomes[p]||'';
  return { empresa, gerado, nomes:usados, bat, maxDia };
}

/* ---------- código do relógio no lugar do PIS/CPF ----------
   O banco troca cada número por um código embaralhado (função codigos_ponto, com uma chave guardada no cofre do Supabase).
   O número de verdade não vai para o banco nem fica em lugar nenhum: as tabelas do ponto guardam só o código. */
async function ptCodigos(lista){
  if(!lista.length) return {};
  const {data,error}=await S.sb.rpc('codigos_ponto',{p_pis:lista});
  if(error) throw error;
  const o={}; for(const r of (data||[])) if(r && r.pis && /^c[0-9a-f]{15}$/.test(r.codigo||'')) o[r.pis]=r.codigo;
  if(lista.some(p=>!o[p])) throw new Error('o banco não devolveu o código de todas as pessoas');
  return o;
}
async function ptTrocaPis(A){
  const cod=await ptCodigos(Object.keys(A.nomes));
  const nomes={}, bat={};
  for(const p in A.nomes) nomes[cod[p]]=A.nomes[p]||`SEM NOME ${cod[p].slice(-4)}`;
  for(const p in A.bat) bat[cod[p]]=A.bat[p];
  return {...A, nomes, bat};
}

/* ---------- banco: o ponto fica salvo (só o gerente vê) ---------- */
async function ptTodas(mk){ const out=[]; for(let i=0;;i+=1000){ const pg=await q(mk().range(i,i+999)); out.push(...(pg||[])); if(!pg||pg.length<1000) break; } return out; }

async function abrirArquivoPonto(f){
  busy('Lendo o arquivo do ponto…');
  try{
    const buf=await f.arrayBuffer(); const txt=new TextDecoder('iso-8859-1').decode(buf);
    let A=lerAFD(txt);
    if(!A){ closeModal(); toast('Esse arquivo não parece um AFD do relógio de ponto.', 6000); return false; }
    busy('Protegendo os números do ponto…');
    try{ A=await ptTrocaPis(A); }
    catch(e){ closeModal(); toast('Não consegui proteger os números do ponto agora, então nada foi salvo. Confira a internet e tente de novo. ('+(e.message||e)+')', 8000); return false; }
    busy('Salvando as batidas…');
    const agoraIso=new Date().toISOString();
    const funcs=Object.entries(A.nomes).map(([pis,nome])=>({pis, nome, atualizado_em:agoraIso}));
    for(let i=0;i<funcs.length;i+=500) await q(S.sb.from('ponto_funcionarios').upsert(funcs.slice(i,i+500),{onConflict:'pis'}));
    const apr=funcs.filter(x=>ptAprendiz(x.nome)).map(x=>x.pis); if(apr.length) await q(S.sb.from('ponto_funcionarios').update({aprendiz:true}).in('pis',apr));
    const rows=[]; for(const pis in A.bat) for(const dia in A.bat[pis]) for(const h of new Set(A.bat[pis][dia])) rows.push({pis, dia, hora:h, origem:'afd'});
    for(let i=0;i<rows.length;i+=1000) await q(S.sb.from('ponto_batidas').upsert(rows.slice(i,i+1000),{onConflict:'pis,dia,hora,origem', ignoreDuplicates:true}));
    await q(S.sb.from('ponto_arquivos').insert({arquivo:f.name, empresa:A.empresa||null, gerado_dia:A.gerado?.dia||null, gerado_min:A.gerado?.min??null, ultimo_dia:A.maxDia, batidas:rows.length}));
    closeModal(); S._ptCache=null; S._ptDias=null; S.ptDia=null;
    toast(`Ponto salvo ✔ ${rows.length.toLocaleString('pt-BR')} batidas de ${funcs.length} pessoas`);
    if(S.view!=='ponto') location.hash='#ponto'; else render();
    return true;
  }catch(e){ closeModal(); toast('Não consegui salvar o ponto: '+(e.message||e), 7000); return false; }
}

// monta os dados do dia a partir do banco: batidas do relógio + lançadas à mão − removidas
async function carregarPonto(dia, ini0){
  const ini=ini0||ptAddDia(dia,-10);
  const [funcs, arq, bats, js] = await Promise.all([
    ptTodas(()=>S.sb.from('ponto_funcionarios').select('pis,nome,aprendiz').order('pis')),
    q(S.sb.from('ponto_arquivos').select('*').order('criado_em',{ascending:false}).limit(1)),
    ptTodas(()=>S.sb.from('ponto_batidas').select('id,pis,dia,hora,origem,motivo').gte('dia',ini).lte('dia',dia).order('id')),
    q(S.sb.from('ponto_justificativas').select('*').gte('dia',ini).lte('dia',dia)) ]);
  let escs=[]; try{ escs=await ptTodas(()=>S.sb.from('ponto_escala').select('pis,dia,status,entrada,alm_ini,alm_fim,saida,posto,setor,nome_escala').gte('dia',ini).lte('dia',dia)); }catch(_){ }
  const A={ nomes:{}, apr:{}, bat:{}, man:{}, rem:{}, just:{}, maxDia:'' };
  for(const x of funcs){ A.nomes[x.pis]=x.nome; A.apr[x.pis]=!!x.aprendiz; }
  const k=(o,p,d)=>((o[p]=o[p]||{})[d]=o[p][d]||{});
  for(const b of bats){ if(b.origem==='remover') k(A.rem,b.pis,b.dia)[b.hora]=b; }
  for(const b of bats){ if(b.origem==='remover') continue; if(A.rem[b.pis]?.[b.dia]?.[b.hora] && b.origem==='afd') continue;
    ((A.bat[b.pis]=A.bat[b.pis]||{})[b.dia]=A.bat[b.pis][b.dia]||[]).push(b.hora);
    if(b.origem==='manual') k(A.man,b.pis,b.dia)[b.hora]=b; if(b.dia>A.maxDia) A.maxDia=b.dia; }
  for(const j of (js||[])) k(A.just,j.pis,j.dia).j=j;
  A.esc={}; for(const e of escs) (A.esc[e.pis]=A.esc[e.pis]||{})[e.dia]=e;
  const a=arq?.[0]; if(a){ A.arquivo=a.arquivo; A.empresa=a.empresa; if(a.gerado_dia) A.gerado={dia:a.gerado_dia, min:a.gerado_min}; if(a.ultimo_dia>A.maxDia) A.maxDia=a.ultimo_dia; }
  return A;
}

/* corrigir o ponto de uma pessoa num dia: tirar batida errada, lançar batida que faltou, justificar o dia */
function corrigirPonto(pis, dia, A, depois){
  const nome=ptNome(A.nomes[pis]||pis);
  const afd=new Set(); const man=A.man[pis]?.[dia]||{}; const rem=A.rem[pis]?.[dia]||{};
  (A.bat[pis]?.[dia]||[]).forEach(h=>{ if(!man[h]) afd.add(h); });
  const todas=[...new Set([...(A.bat[pis]?.[dia]||[]), ...Object.keys(rem).map(Number)])].sort((a,b)=>a-b);
  const j=A.just[pis]?.[dia]?.j;
  const m=modal(`<h2>✏️ Corrigir ponto</h2><p class="sub" style="margin:-4px 0 10px"><b>${esc(nome)}</b> · ${fD(dia)}</p>
    <div class="pp-l">${todas.map(h=>{ const ehMan=!!man[h], ehRem=!!rem[h];
      return `<div class="pp-i"><div class="pp-p"><b style="${ehRem?'text-decoration:line-through;color:var(--muted)':''}">${ptHm(h)}</b> <span class="small muted">${ehMan?'lançada à mão'+(man[h].motivo?' · '+esc(man[h].motivo):''):ehRem?'removida'+(rem[h].motivo?' · '+esc(rem[h].motivo):''):'do relógio'}</span></div>
        <div class="pp-n">${ehRem?`<button class="btn" data-pv="${h}">desfazer</button>`:`<button class="btn" data-px="${h}">✕ tirar</button>`}</div></div>`; }).join('')||'<div class="small muted">sem batidas neste dia</div>'}</div>
    <h3 style="margin:14px 0 6px">Lançar batida que faltou</h3>
    <div class="row" style="gap:8px;flex-wrap:wrap;align-items:flex-end">
      <label class="f" style="margin:0">Horário<input type="time" id="pcH"></label>
      <label class="f" style="margin:0;flex:1;min-width:180px">Motivo<select id="pcM"><option>Esqueceu de bater</option><option>Relógio com problema</option><option>Trabalho externo</option><option>Ajuste combinado</option><option>Outro</option></select></label>
      <button class="btn p" id="pcAdd">＋ Lançar</button></div>
    <h3 style="margin:14px 0 6px">Justificar o dia</h3>
    <div class="row" style="gap:8px;flex-wrap:wrap;align-items:flex-end">
      <label class="f" style="margin:0"><select id="pcJ"><option value="">— sem justificativa —</option>${[['folga','Folga'],['atestado','Atestado'],['ferias','Férias'],['dispensa','Dispensa'],['falta','Falta'],['outro','Outro']].map(([v,t])=>`<option value="${v}" ${j?.tipo===v?'selected':''}>${t}</option>`).join('')}</select></label>
      <label class="f" style="margin:0;flex:1;min-width:180px"><input id="pcO" placeholder="observação (opcional)" value="${esc(j?.obs||'')}"></label>
      <button class="btn" id="pcJs">Salvar justificativa</button></div>
    <div class="note err hide" id="pcErr" style="margin-top:8px"></div>
    <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn" id="mN">Fechar</button></div>`);
  const err=t=>{ const e=$('#pcErr',m); e.textContent=t; e.classList.remove('hide'); };
  const fim=async()=>{ closeModal(); S._ptCache=null; S._ptDias=null; toast('Ponto corrigido ✔'); depois&&depois(); };
  $('#mN',m).onclick=closeModal;
  m.querySelectorAll('[data-px]').forEach(b=>b.onclick=async()=>{ const h=+b.dataset.px; try{
      if(man[h]) await q(S.sb.from('ponto_batidas').delete().eq('id',man[h].id));
      else await q(S.sb.from('ponto_batidas').upsert({pis, dia, hora:h, origem:'remover', motivo:'batida errada'},{onConflict:'pis,dia,hora,origem'}));
      await fim(); }catch(e){ err(e.message||String(e)); } });
  m.querySelectorAll('[data-pv]').forEach(b=>b.onclick=async()=>{ const h=+b.dataset.pv; try{ await q(S.sb.from('ponto_batidas').delete().eq('id',rem[h].id)); await fim(); }catch(e){ err(e.message||String(e)); } });
  $('#pcAdd',m).onclick=async()=>{ const v=$('#pcH',m).value; if(!v) return err('Informe o horário.'); const [hh,mm]=v.split(':').map(Number); const h=hh*60+mm;
    if((A.bat[pis]?.[dia]||[]).includes(h)) return err('Já existe batida nesse horário.');
    try{ await q(S.sb.from('ponto_batidas').upsert({pis, dia, hora:h, origem:'manual', motivo:$('#pcM',m).value},{onConflict:'pis,dia,hora,origem'})); await fim(); }catch(e){ err(e.message||String(e)); } };
  $('#pcJs',m).onclick=async()=>{ const t=$('#pcJ',m).value; try{
      if(!t) await q(S.sb.from('ponto_justificativas').delete().eq('pis',pis).eq('dia',dia));
      else await q(S.sb.from('ponto_justificativas').upsert({pis, dia, tipo:t, obs:$('#pcO',m).value||null},{onConflict:'pis,dia'}));
      await fim(); }catch(e){ err(e.message||String(e)); } };
}

const ehArquivoPonto = f => /^AFD.*\.txt$/i.test(f?.name||'');

/* analisa um dia: devolve pessoas, alertas, extras etc. */
/* quem ainda não almoçou vai almoçar? Com escala: sim, se entrou antes do horário de almoço dela.
   Sem escala: sim, se a jornada com almoço termina até 1h depois do fechamento. Domingo não tem almoço. */
function ptVaiAlmocar(ini, J, esc, dom, FECH){
  if(dom) return false;
  return esc?.alm_ini!=null ? ini<esc.alm_ini : ini+J+PT.almMin<=FECH+60;
}
function conferirDia(A, dia, NOW, passado){
  const dom = new Date(dia+'T12:00:00Z').getUTCDay()===0;
  const FECH = dom? PT.fechDom : PT.fech;
  let ultima=-1; for(const p in A.bat) for(const x of (A.bat[p][dia]||[])) ultima=Math.max(ultima,x);
  const CORTE = (A.gerado && A.gerado.dia===dia)? A.gerado.min : (ultima>=0? ultima : NOW);
  const REF = ultima>=0? Math.min(NOW, Math.max(ultima, CORTE)) : NOW;
  const al=[], pessoas=[], extras=[];
  const add=(k,n,d,extra={})=>al.push({k,n,d,...extra});
  for(const pis in A.bat){
    const v=[...new Set(A.bat[pis][dia]||[])].sort((a,b)=>a-b); if(!v.length) continue;
    const n=ptNome(A.nomes[pis]), apr=(A.apr&&A.apr[pis])||ptAprendiz(A.nomes[pis]), J = apr? PT.jornAprendiz : ptJornada(dia);
    const pares=[]; for(let i=0;i+1<v.length;i+=2) pares.push([v[i],v[i+1]]);
    const trab=pares.reduce((a,[x,y])=>a+y-x,0), intervalos=[]; for(let i=1;i+1<v.length;i+=2) intervalos.push(v[i+1]-v[i]);
    const aberto=v.length%2===1;
    const P={pis,n,apr,v,trab,J,intervalos, man:Object.keys(A.man?.[pis]?.[dia]||{}).length, just:A.just?.[pis]?.[dia]?.j||null};
    // escala da semana: bateu ponto na folga / entrou depois do horário da escala
    const esc=A.esc?.[pis]?.[dia]; P.esc=esc||null;
    if(esc && ['folga','ferias','feriado_fechado'].includes(esc.status)) add('TRABALHOU NA FOLGA',n,`pela escala era ${ESC_ST[esc.status]||esc.status}, mas bateu ponto às ${ptHm(v[0])}`,{tipo:'clt'});
    else if(esc && esc.entrada!=null && v[0]>esc.entrada+PT.tol) add('ATRASO NA ENTRADA',n,`entrou ${ptHm(v[0])} — pela escala era ${ptHm(esc.entrada)} (${ptH(v[0]-esc.entrada)} de atraso)`,{tipo:'perda'});
    // almoço
    if(intervalos.length && !apr){ const alm=Math.max(...intervalos); P.alm=alm;
      if(alm>PT.almMax) add('ALMOÇO > 2h',n,`almoço de ${ptH(alm)} (${alm-PT.almMax} min a mais)`,{tipo:'alm',leve:alm-PT.almMax<=2});
      if(alm<PT.almMin) add('ALMOÇO < 1h50',n,`almoço de ${ptH(alm)} (${PT.almMin-alm} min a menos)`,{tipo:'alm',leve:PT.almMin-alm<=2});
      intervalos.forEach(x=>{ if(x!==alm) add('PAUSA EXTRA',n,`pausa a mais de ${ptH(x)}`,{tipo:'alm'}); });
    }
    for(const [x,y] of pares) if(y-x>PT.cont && !apr) add('MAIS DE 6h SEM PAUSA',n,`${ptHm(x)}–${ptHm(y)} = ${ptH(y-x)} seguidas`);
    const tarde = v.length===2 && v[0]>=12*60 && trab>=3*60;      // turno só da tarde: 2 batidas = turno fechado
    if(!aberto){
      if(!apr && !tarde && v.length===2 && trab<J-60 && NOW-v[1]<4*60 && NOW<1440){
        const fora=NOW-v[1]; P.st='intervalo'; P.volta=v[1]+PT.almMax;
        P.txt=`no intervalo desde ${ptHm(v[1])} (${ptH(fora)})`;
        if(fora>PT.almMax) add('ATRASO NA VOLTA DO ALMOÇO',n,`saiu ${ptHm(v[1])}, já são ${ptH(fora)} fora (devia voltar até ${ptHm(v[1]+PT.almMax)})`);
        else if(fora>PT.almMax-15) add('PERTO DE 2h DE ALMOÇO',n,`saiu ${ptHm(v[1])}, precisa voltar até ${ptHm(v[1]+PT.almMax)}`);
        P.prev = v[1]+PT.almMax + (J-trab);
        if(REF-v[1]>3*60) add('PERDA: NÃO VOLTOU / BATIDA FALTANDO',n,`saiu ${ptHm(v[1])} e não bateu mais — foi embora ou esqueceu de bater?`,{tipo:'perda'});
      } else {
        const ex=trab-J; P.st='saiu'; P.saida=v[v.length-1]; P.saldo=ex;
        P.txt=`saiu ${ptHm(P.saida)} · trabalhou ${ptH(trab)} · saldo ${ex>=0?'+':''}${ptH(ex)}`;
        if(apr){ if(ex>0) add('APRENDIZ PASSOU DE 4h',n,`trabalhou ${ptH(trab)} — ${ex} min acima das 4h (aprendiz não pode fazer extra)`); }
        else {
          if(ex>0) extras.push({n,ex});
          if(ex>PT.maxExtra) add('MAIS DE 2h EXTRAS',n,`fez ${ptH(ex)} de extra`);
          if(trab>6*60 && !intervalos.length) add('SEM INTERVALO',n,`trabalhou ${ptH(trab)} sem intervalo`);
        }
        if(!dom && !apr && ex<-PT.tol && !(tarde && trab<=4*60+15)) add('PERDA: SAIU ANTES / HORAS A MENOS',n,`trabalhou ${ptH(trab)} — ${ptH(-ex)} abaixo da jornada (saída ${ptHm(P.saida)})`,{tipo:'perda'});
        if(apr && ex<-PT.tol && !dom) add('PERDA: SAIU ANTES / HORAS A MENOS',n,`aprendiz trabalhou ${ptH(trab)} — ${ptH(-ex)} abaixo das 4h`,{tipo:'perda'});
      }
    } else if(passado){
      // dia que já terminou: número ímpar de batidas = falta a batida de saída (não é hora extra)
      const ini=v[v.length-1]; P.st='aberto'; P.saida=ini; P.saldo=trab-J;
      P.txt=`sem a batida de saída · última batida ${ptHm(ini)} · ${ptH(trab)} contados`;
      add('PERDA: NÃO VOLTOU / BATIDA FALTANDO',n,`última batida ${ptHm(ini)} e não tem a saída: esqueceu de bater? Use ✏️ corrigir para lançar.`,{tipo:'perda'});
    } else {
      const ini=v[v.length-1], agoraTrab=trab+Math.max(0,NOW-ini), trecho=Math.max(0,NOW-ini);
      let prev=ini+(J-trab);
      /* ainda não teve intervalo e a jornada passaria de 6h seguidas:
         - domingo / turno que não cabe almoço → sai com 6h menos 10 min de folga (nunca passa das 6h)
         - dia normal → previsão já contando as 2h de almoço, e avisa até que horas precisa almoçar */
      if(!apr && !intervalos.length && prev-ini>PT.cont){
        const lim=ini+PT.cont-PT.tol;
        if(!ptVaiAlmocar(ini,J,esc,dom,FECH)){ prev=Math.min(prev, lim); P.prevObs=`sem almoço: 6h menos ${PT.tol} min`; }
        else { prev=ini+(J-trab)+PT.almMax; P.prevObs=`com 2h de almoço · almoçar até ${ptHm(lim)}`; }
      }
      P.st='trab'; P.prev=prev; P.agoraTrab=agoraTrab;
      /* se ficar até o fechamento: quem ainda não almoçou (e tem jornada com almoço) vai tirar as 2h de almoço no meio */
      const almPend = (!apr && !intervalos.length && ptVaiAlmocar(ini,J,esc,dom,FECH)) ? PT.almMax : 0;
      P.saldoFech = trab+(FECH-ini)-almPend-J;
      P.txt=`trabalhando · ${ptH(agoraTrab)} no dia · ${ptH(trecho)} seguidas${!intervalos.length && !apr && J>PT.cont && agoraTrab<J?' · ainda não almoçou':''}`;
      if(apr){
        const ex=agoraTrab-J;
        if(ex>0) add('APRENDIZ PASSOU DE 4h',n,`completou 4h às ${ptHm(prev)} e não bateu a saída — já está com +${ex} min (aprendiz não pode fazer extra)${prev>CORTE?' · pode ter saído depois da geração do arquivo':''}`);
        else if(NOW>=prev-PT.aviso) add('APRENDIZ PERTO DE 4h',n,`completa 4h às ${ptHm(prev)} — tem que bater a saída até lá`);
      } else {
        const lim6=ini+PT.cont;
        if(trecho>PT.cont) add('MAIS DE 6h SEM PAUSA',n,`desde ${ptHm(ini)}, já são ${ptH(trecho)} seguidas`);
        else if(NOW>=lim6-PT.aviso && prev>=lim6-PT.tol) add('PERTO DE 6h SEM PAUSA',n,`desde ${ptHm(ini)} — completa 6h às ${ptHm(lim6)}${P.prevObs&&!intervalos.length&&prev<lim6?` · sem almoço: bater a saída até ${ptHm(prev)}`:''}`);
        else if(!intervalos.length && trab===0 && FECH-ini<=PT.cont+15 && ini+240<=NOW+PT.aviso && prev>ini+240)
          add('PAUSA DE 15 MIN',n,`entrou ${ptHm(ini)} sem intervalo; completa 4h às ${ptHm(ini+240)} → precisa de 15 min de pausa`);
        const exAgora=agoraTrab-J, lim2=ini+(J+PT.maxExtra-trab);
        if(exAgora>PT.maxExtra) add('MAIS DE 2h EXTRAS',n,`já está com ${ptH(exAgora)} de extra (saída prevista era ${ptHm(prev)})`);
        else if(exAgora>0) add('PASSOU DA SAÍDA',n,`saída prevista ${ptHm(prev)} — se ainda estiver na loja já está com +${ptH(exAgora)}; passa de 2h extras às ${ptHm(lim2)}.${prev>CORTE?' A saída prevista é depois da geração do arquivo — pode já ter saído.':' Esqueceu de bater?'}`);
        else if(P.saldoFech>PT.maxExtra && prev>=FECH-90) add('RISCO DE +2h EXTRAS',n,`saída prevista ${ptHm(prev)}; se ficar até o fechamento (${ptHm(FECH)}) faz ${ptH(P.saldoFech)} de extra${almPend?' (já descontando as 2h de almoço)':''}`);
      }
      if(REF-prev>3*60) add('PERDA: NÃO VOLTOU / BATIDA FALTANDO',n,`última batida ${ptHm(ini)}, sem saída há mais de 3h do previsto`,{tipo:'perda'});
    }
    // CLT: interjornada e dias seguidos (7+ dias sem folga só conta de 16/12 em diante, a pedido do gerente: na 6x1 o rodízio do domingo emendava dias)
    const ontem=ptAddDia(dia,-1), bo=A.bat[pis][ontem];
    if(bo && bo.length){ const fim=Math.max(...bo), desc=(1440-fim)+v[0]; if(desc<11*60) add('INTERJORNADA < 11h',n,`saiu ontem ${ptHm(fim)} e entrou hoje ${ptHm(v[0])} — descanso de ${ptH(desc)}`,{tipo:'clt'}); }
    let seq=1, d=ontem; while(A.bat[pis][d]?.length){ seq++; d=ptAddDia(d,-1); }
    P.seq=seq; if(seq>=7 && dia>=PT.inicio5x2) add('7+ DIAS SEGUIDOS SEM FOLGA',n,`${seq}º dia seguido trabalhando`,{tipo:'clt'});
    if(ptEh5x2(dia)){ // 5x2: no máximo 5 dias seguidos e 2 folgas por semana (segunda a domingo); conta só a partir do início da 5x2
      let s5=1, d5=ontem; while(d5>=PT.inicio5x2 && A.bat[pis][d5]?.length){ s5++; d5=ptAddDia(d5,-1); }
      if(s5>=6 && seq<7) add('5x2: 6º DIA SEGUIDO',n,`${s5}º dia seguido trabalhando — na 5x2 o máximo é 5`,{tipo:'clt'});
      const dw=(new Date(dia+'T12:00:00Z').getUTCDay()+6)%7; let trabSem=0;
      for(let k=0;k<=dw;k++){ const dd=ptAddDia(dia,-k); if(dd>=PT.inicio5x2 && A.bat[pis][dd]?.length) trabSem++; }
      if(trabSem>=6) add('5x2: SEM 2 FOLGAS NA SEMANA',n,`${trabSem}º dia trabalhado nesta semana (seg a dom) — não vai ter as 2 folgas`,{tipo:'clt'});
    }
    if(P.just) for(let i=al.length-1;i>=0;i--) if(al[i].n===n && al[i].tipo==='perda') al.splice(i,1); // dia justificado (atestado, folga…)
    pessoas.push(P);
  }
  // quem trabalhou nos últimos 7 dias e não bateu neste dia
  // com a escala: folga não aparece como falta; dia de trabalho sem batida = FALTA (ou NÃO CHEGOU, hoje)
  const faltou=[], folgaEsc=[]; const temEsc=Object.values(A.esc||{}).some(x=>x[dia]);
  if(dia<=A.maxDia || dia===ptAgoraBR().dia){
    const cand=new Set([...Object.keys(A.bat), ...Object.keys(A.esc||{}).filter(p=>A.esc[p][dia])]);
    for(const pis of cand){ if(A.bat[pis]?.[dia]?.length) continue;
      const e=A.esc?.[pis]?.[dia], n=ptNome(A.nomes[pis]||e?.nome_escala||pis), just=A.just?.[pis]?.[dia]?.j||null, apr=(A.apr&&A.apr[pis])||ptAprendiz(A.nomes[pis]);
      let ult=null; for(let k=1;k<=7;k++){ const d=ptAddDia(dia,-k); if(A.bat[pis]?.[d]?.length){ ult=d; break; } }
      if(e){
        if(['folga','ferias','feriado_fechado'].includes(e.status)){ folgaEsc.push({pis,n,st:e.status}); continue; }
        const lim=(e.entrada??0)+30; let aguarda=false;
        if(!just){
          if(passado) add('FALTA',n,`pela escala trabalhava (${ptHm(e.entrada)}–${ptHm(e.saida)}) e não bateu ponto`,{tipo:'falta'});
          else if(Math.min(NOW,CORTE)>=lim) add('NÃO CHEGOU',n,`entrada pela escala ${ptHm(e.entrada)} — até ${ptHm(CORTE)} (último arquivo do relógio) não bateu ponto`,{tipo:'falta'});
          else aguarda=true; }
        faltou.push({pis,n,ult,apr,just,esc:e,falta:!just&&!aguarda,aguarda});
      } else if(ult) faltou.push({pis,n,ult,apr,just});
    }
  }
  faltou.sort((a,b)=>(b.falta?1:0)-(a.falta?1:0) || String(b.ult||'').localeCompare(String(a.ult||'')) || a.n.localeCompare(b.n));
  return { dia, dom, FECH, NOW, ultima, CORTE, pessoas, al, extras, faltou, folgaEsc, temEsc };
}

const PT_ORDEM = ['FALTA','NÃO CHEGOU','MAIS DE 6h SEM PAUSA','APRENDIZ PASSOU DE 4h','MAIS DE 2h EXTRAS','ATRASO NA VOLTA DO ALMOÇO','PASSOU DA SAÍDA','APRENDIZ PERTO DE 4h',
  'PERTO DE 6h SEM PAUSA','PAUSA DE 15 MIN','RISCO DE +2h EXTRAS','PERTO DE 2h DE ALMOÇO'];
const PT_COR = { 'FALTA':'bad','NÃO CHEGOU':'bad','MAIS DE 6h SEM PAUSA':'bad','APRENDIZ PASSOU DE 4h':'bad','MAIS DE 2h EXTRAS':'bad','ATRASO NA VOLTA DO ALMOÇO':'bad','PASSOU DA SAÍDA':'warn','APRENDIZ PERTO DE 4h':'warn','PERTO DE 6h SEM PAUSA':'warn','PAUSA DE 15 MIN':'warn','RISCO DE +2h EXTRAS':'warn','PERTO DE 2h DE ALMOÇO':'warn' };
const PT_ROT = { 'FALTA':'Falta (pela escala)','NÃO CHEGOU':'Não chegou','TRABALHOU NA FOLGA':'Bateu ponto na folga','ATRASO NA ENTRADA':'Atraso na entrada','MAIS DE 6h SEM PAUSA':'Mais de 6h sem pausa','APRENDIZ PASSOU DE 4h':'Aprendiz passou de 4h','MAIS DE 2h EXTRAS':'Mais de 2h extras','ATRASO NA VOLTA DO ALMOÇO':'Atrasou a volta do almoço','PASSOU DA SAÍDA':'Passou da saída','APRENDIZ PERTO DE 4h':'Aprendiz perto de 4h','PERTO DE 6h SEM PAUSA':'Perto de 6h sem pausa','PAUSA DE 15 MIN':'Pausa de 15 min','RISCO DE +2h EXTRAS':'Risco de +2h extras','PERTO DE 2h DE ALMOÇO':'Perto de 2h de almoço',
  'ALMOÇO > 2h':'Almoço acima de 2h','ALMOÇO < 1h50':'Almoço abaixo de 1h50','PAUSA EXTRA':'Pausa a mais','INTERJORNADA < 11h':'Interjornada menor que 11h','7+ DIAS SEGUIDOS SEM FOLGA':'7 ou mais dias sem folga','5x2: 6º DIA SEGUIDO':'5x2: 6º dia seguido','5x2: SEM 2 FOLGAS NA SEMANA':'5x2: sem as 2 folgas na semana',
  'PERDA: NÃO VOLTOU / BATIDA FALTANDO':'Não voltou / batida faltando','PERDA: SAIU ANTES / HORAS A MENOS':'Saiu antes / horas a menos','SEM INTERVALO':'Sem intervalo' };

async function renderPonto(app){
  if(!S.gerente){ app.innerHTML='<div class="card empty">Só o gerente vê a conferência de ponto.</div>'; return; }
  if(S.ptModo==='mes') return renderPontoMes(app);
  const agora0=ptAgoraBR();
  if(!S._ptDias){ app.innerHTML='<div class="empty"><span class="spin"></span> Carregando o ponto…</div>'; try{ S._ptDias=(await q(S.sb.rpc('ponto_dias')))||[]; }catch(e){ app.innerHTML=`<div class="note err">Erro ao carregar o ponto: ${esc(e.message||e)}</div>`; return; } }
  const diasDb=S._ptDias.map(x=>x.dia); if(diasDb.length && !diasDb.includes(agora0.dia) && agora0.dia>diasDb[0]) diasDb.unshift(agora0.dia); // virou o dia: abre no dia de hoje
  if(!S.ptDia || !diasDb.includes(S.ptDia)) S.ptDia = diasDb.includes(agora0.dia)? agora0.dia : diasDb[0];
  let A=null;
  if(S.ptDia){ if(!S._ptCache || S._ptCache.dia!==S.ptDia){ app.innerHTML='<div class="empty"><span class="spin"></span> Carregando o ponto…</div>';
      try{ S._ptCache={dia:S.ptDia, A:await carregarPonto(S.ptDia)}; }catch(e){ app.innerHTML=`<div class="note err">Erro ao carregar o ponto: ${esc(e.message||e)}</div>`; return; } }
    A=S._ptCache.A; }
  if(S.view!=='ponto') return;
  const topo=ptAbas()+`<div class="row" style="align-items:flex-end;margin-bottom:12px;gap:8px;flex-wrap:wrap"><div><h1>🕒 Conferência de ponto</h1><p class="sub" style="margin:0">Abra o arquivo AFD do relógio: o site confere todo mundo e diz quem sai a que horas, quem passou, almoço, extras e regras da CLT.</p></div><div class="sp"></div><button class="btn p" id="ptAbrir">📥 Abrir arquivo do ponto (AFD)</button><input type="file" id="ptArq" accept=".txt" class="hide"><button class="btn" id="ptEsc">📅 Lançar escala (PDF)</button><input type="file" id="ptEscArq" accept=".pdf,application/pdf" class="hide"></div>`;
  if(!A){
    app.innerHTML=topo+`<div class="card empty"><h2>Nenhum arquivo aberto ainda</h2><p>No Gerenciador Inner Rep, gere o <b>AFD</b> (arquivo <code>AFD…txt</code>, fica em Downloads) e abra aqui.<br>As batidas ficam salvas no site (só o gerente vê) e cada arquivo novo completa os dias.</p></div>`;
    ligarPonto(); return;
  }
  const agora=ptAgoraBR();
  const dias=diasDb;
  const hoje = S.ptDia===agora.dia;
  const NOW = S.ptAgora!=null && hoje? S.ptAgora : (hoje? agora.min : 1440);
  const R=conferirDia(A, S.ptDia, NOW, !hoje);
  const geradoTxt = A.gerado? `${fD(A.gerado.dia)} ${ptHm(A.gerado.min)}` : '—';
  const velho = hoje && (!A.gerado || A.gerado.dia!==agora.dia || agora.min-A.gerado.min>90);
  const nomeDia = d => new Date(d+'T12:00:00Z').toLocaleDateString('pt-BR',{weekday:'short',day:'2-digit',month:'2-digit',timeZone:'UTC'}).replace('.','');
  const seletor=`<div class="row" style="gap:8px;flex-wrap:wrap;align-items:flex-end;margin-bottom:10px">
      <label class="f" style="margin:0">Dia<select id="ptDia">${dias.slice(0,31).map(d=>`<option value="${d}" ${d===S.ptDia?'selected':''}>${nomeDia(d)}${d===agora.dia?' · hoje':''}</option>`).join('')}</select></label>
      ${hoje?`<label class="f" style="margin:0">Conferir como se fossem<input type="time" id="ptAgora" value="${ptHm(Math.min(NOW,1439))}"></label>${S.ptAgora!=null?'<button class="btn" id="ptAgoraJa">agora</button>':''}${campoEstouro()}`:''}
    </div>`;
  const buscaHtml=`<div class="row" style="gap:8px;align-items:center;margin:-2px 0 10px"><input id="ptBusca" type="search" placeholder="🔍 Pesquisar funcionário pelo nome…" value="${esc(S.ptBusca||'')}" style="flex:1;max-width:420px"><span class="small muted" id="ptBuscaN"></span></div>`;
  const aviso = velho? `<div class="note warn" style="margin-bottom:10px">⚠️ O arquivo foi gerado em <b>${geradoTxt}</b>${A.gerado&&A.gerado.dia===agora.dia?` (há ${ptH(agora.min-A.gerado.min)})`:''}. Batidas depois disso não aparecem: saídas e voltas do almoço podem estar faltando. Gere o AFD de novo no Gerenciador Inner Rep e abra aqui.</div>` : '';
  const P=R.pessoas;
  const naLoja=P.filter(p=>p.st==='trab'), inter=P.filter(p=>p.st==='intervalo'), sairam=P.filter(p=>p.st==='saiu');
  const totEx=R.extras.reduce((a,x)=>a+x.ex,0), totExTol=R.extras.filter(x=>x.ex>PT.tol).reduce((a,x)=>a+x.ex,0);
  const agoraAl=PT_ORDEM.flatMap(k=>R.al.filter(a=>a.k===k));
  const outros=(f)=>R.al.filter(f);
  const almoco=outros(a=>a.tipo==='alm'), perdas=outros(a=>a.tipo==='perda'), clt=outros(a=>a.tipo==='clt'), semInt=outros(a=>a.k==='SEM INTERVALO');
  const itAl=a=>`<div class="pp-i"><div class="pp-p"><b>${esc(a.n)}</b><div class="small">${esc(a.d)}</div></div><div class="pp-n"><span class="pp-v ${PT_COR[a.k]||(a.leve?'':'warn')}">${esc(PT_ROT[a.k]||a.k)}${a.leve?' · tolerância':''}</span></div></div>`;
  const lista=(arr,vazio)=>`<div class="pp-l">${arr.map(itAl).join('')||`<div class="small muted" style="padding:6px 0">${vazio||'nada por aqui ✔'}</div>`}</div>`;
  // parecer: quem sai a que horas
  const alDe=n=>R.al.filter(a=>a.n===n && PT_COR[a.k]);
  const situ=p=>{ const a=alDe(p.n);
    if(p.st==='aberto') return `<span class="pp-v bad">sem a batida de saída</span>`;
    if(p.st==='saiu') return `<span class="pp-v good">✔ saiu ${ptHm(p.saida)}</span>`;
    if(p.st==='intervalo') return `<span class="pp-v ${a.length?PT_COR[a[0].k]:'warn'}">🍽 almoço · volta até ${ptHm(p.volta)}</span>`;
    if(a.length) return `<span class="pp-v ${PT_COR[a[0].k]}">${esc(PT_ROT[a[0].k])}</span>`;
    return `<span class="pp-v good">no horário</span>`; };
  const ordem=[...P.filter(p=>p.st==='aberto'), ...naLoja.sort((a,b)=>a.prev-b.prev), ...inter.sort((a,b)=>a.prev-b.prev), ...sairam.sort((a,b)=>a.saida-b.saida)];
  const JT={folga:'folga',atestado:'atestado',ferias:'férias',dispensa:'dispensa',falta:'falta',outro:'justificado'};
  const itF=f=>`<div class="pp-i"><div class="pp-p"><b>${esc(f.n)}</b>${f.apr?' <span class="pp-promo">aprendiz</span>':''}${f.just?` <span class="pp-promo">${JT[f.just.tipo]||f.just.tipo}</span>`:''}${f.falta?' <span class="pp-v bad">falta</span>':''}${f.esc?`<div class="small muted">escala: ${f.esc.entrada!=null?ptHm(f.esc.entrada):''}–${f.esc.saida!=null?ptHm(f.esc.saida):''}${f.esc.setor?' · '+esc(f.esc.setor):''}${f.aguarda?' · ainda não deu o horário':''}</div>`:''}</div><div class="pp-n">${f.ult?`<span class="small muted">último dia: ${fD(f.ult)}</span>`:''}${btCor(f.pis)}</div></div>`;
  const btCor=pis=>`<button class="btn" data-ptcor="${esc(pis)}" title="Corrigir o ponto" style="padding:3px 8px;font-size:12.5px;margin-top:4px">✏️ corrigir</button>`;
  const itP=p=>`<div class="pp-i"><div class="pp-p"><b>${esc(p.n)}</b>${p.apr?' <span class="pp-promo">aprendiz 4h</span>':''}${p.man?' <span class="pp-promo">corrigido</span>':''}${p.just?` <span class="pp-promo">${JT[p.just.tipo]||p.just.tipo}</span>`:''}<div class="small muted">batidas: ${p.v.map(ptHm).join(' · ')}</div><div class="small">${esc(p.txt)}</div>${situ(p)}</div>
      <div class="pp-n">${p.st==='aberto'?`<b style="color:var(--bad)">—</b><span class="small muted">sem saída</span>`:p.st==='saiu'?`<b>${ptHm(p.saida)}</b><span class="small muted">saiu</span>`:`<b style="font-size:18px">${ptHm(p.prev)}</b><span class="small muted">${p.st==='intervalo'?'sai (se voltar no limite)':'deve sair'}</span>${p.st==="trab"&&!p.apr&&p.saldoFech>0&&p.prev<R.FECH&&p.prev>=R.FECH-90?`<span class="small muted">se ficar até ${ptHm(R.FECH)}: +${ptH(p.saldoFech)}</span>`:''}`}${btCor(p.pis)}</div></div>`;
  // turno da noite
  const noite=naLoja.filter(p=>!p.apr && p.prev>=R.FECH-60).sort((a,b)=>a.prev-b.prev);
  const itN=p=>{ const d=p.prev-R.FECH; return `<div class="pp-i"><div class="pp-p"><b>${esc(p.n)}</b><div class="small">entrou ${ptHm(p.v[0])} · saída prevista ${ptHm(p.prev)}</div></div><div class="pp-n">${d>0?`<span class="pp-v warn">fecha ${ptH(d)} abaixo da jornada</span><span class="small muted">se sair no fechamento</span>`:d<0?`<span class="pp-v good">sai ${ptH(-d)} antes do fechamento</span>`:'<span class="pp-v good">sai no fechamento</span>'}</div></div>`; };
  /* parecer em tabela: uma coluna por batida, todas as colunas ordenáveis (clique no título) */
  const tabelaParecer=arr=>{
    const hm=m=>m==null?'':ptHm(m), sal=m=>m==null?'':`${m>=0?'+':''}${ptH(m)}`;
    const quatro=p=>{ const v=p.v, n=v.length;
      if(n>=4) return [v[0],v[1],v[2],v[n-1]];
      if(n===3) return [v[0],v[1],v[2],null];
      if(n===2) return p.st==='intervalo'? [v[0],v[1],null,null] : [v[0],null,null,v[1]];
      return [v[0],null,null,null]; };
    const linha=p=>{ const [e,sa,va,sf]=quatro(p);
      const saida = sf!=null ? `<b>${hm(sf)}</b>` : p.st==='aberto' ? `<span style="color:var(--bad)">sem saída</span>` : p.prev!=null ? `<span class="muted">${hm(p.prev)}</span><div class="small muted">${p.st==='intervalo'?'prevista se voltar':'deve sair'}${p.prevObs?` · ${esc(p.prevObs)}`:''}</div>` : '';
      const trab = p.st==='trab'? p.agoraTrab : p.trab;
      const saldo = p.saldo!=null? p.saldo : null;
      const tags=`${p.apr?' <span class="pp-promo">aprendiz 4h</span>':''}${p.man?' <span class="pp-promo">corrigido</span>':''}${p.just?` <span class="pp-promo">${JT[p.just.tipo]||p.just.tipo}</span>`:''}`;
      const extra = p.v.length>4? `<div class="small muted">batidas: ${p.v.map(ptHm).join(' · ')}</div>` : '';
      return `<tr data-ptnome="${esc(p.n)}"><td><b>${esc(p.n)}</b>${tags}${extra}</td><td class="n" data-v="${e??''}">${hm(e)}</td><td class="n" data-v="${sa??''}">${hm(sa)}</td><td class="n" data-v="${va??''}">${hm(va)}</td><td class="n" data-v="${sf??p.prev??''}">${saida}</td>
        <td class="n" data-v="${p.alm||''}">${p.alm?`<span style="color:${p.alm>PT.almMax||p.alm<PT.almMin?'var(--bad)':'inherit'}">${ptH(p.alm)}</span>`:''}</td><td class="n" data-v="${trab||''}">${trab?ptH(trab):''}</td>
        <td class="n" data-v="${saldo??''}">${saldo==null?'':`<b style="color:${saldo<-PT.tol?'var(--bad)':saldo>PT.tol?'var(--warn,#b7791f)':'inherit'}">${sal(saldo)}</b>`}</td><td>${situ(p)}</td><td>${btCor(p.pis).replace('margin-top:4px','margin:0')}</td></tr>`; };
    return `<div class="fc-wrap" style="margin-top:8px;max-height:640px;overflow:auto"><table class="fc-t ord pt-tab"><thead><tr><th>Funcionário</th><th class="n" data-num>Entrada</th><th class="n" data-num>Saída almoço</th><th class="n" data-num>Volta almoço</th><th class="n" data-num>Saída</th><th class="n" data-num>Almoço</th><th class="n" data-num>Trabalhou</th><th class="n" data-num>Saldo</th><th>Situação</th><th></th></tr></thead><tbody>${arr.map(linha).join('')||'<tr><td colspan="10" class="small muted">ninguém bateu ponto neste dia</td></tr>'}</tbody></table></div>`; };
  const mais=(arr,n,fn,id)=>`<div class="pp-l" id="${id}">${arr.slice(0,n).map(fn).join('')}</div>${arr.length>n?`<button class="btn" data-ptmais="${id}" style="margin-top:8px">Ver todos (${arr.length})</button>`:''}`;
  app.innerHTML = topo + seletor + (hoje? cartaoEstouro(A, S.ptDia) : '') + buscaHtml + aviso + `
    <div class="small muted" style="margin:-2px 0 10px">${esc(A.empresa||'')} · arquivo gerado ${geradoTxt} · última batida do dia ${R.ultima>=0?ptHm(R.ultima):'—'}${hoje?` · conferindo às ${ptHm(Math.min(NOW,1439))}`:''} · jornada ${ptH(ptJornada(R.dia))}${ptEh5x2(R.dia)?' (5x2)':''} · fechamento ${ptHm(R.FECH)}${R.dom?' (domingo)':''}</div>
    <div class="grid kpis">
      <div class="kpi hero"><div class="l">🚨 Alertas agora</div><div class="v" style="color:${agoraAl.length?'#ff8a8a':'#9be7b0'}">${agoraAl.length}</div><div class="d">${agoraAl.length?'veja abaixo quem precisa de atenção':'tudo em ordem neste momento'}</div></div>
      <div class="kpi"><div class="l">Na loja</div><div class="v">${naLoja.length}</div><div class="d">${inter.length} no intervalo · ${sairam.length} já saíram · ${P.length} bateram ponto</div></div>
      <div class="kpi"><div class="l">Horas extras de quem já saiu</div><div class="v">${ptH(totEx)}</div><div class="d">${ptH(totExTol)} tirando a tolerância de ${PT.tol} min · ${R.extras.length} pessoas</div></div>
      <div class="kpi"><div class="l">Perdas de horas</div><div class="v" style="color:${perdas.length?'var(--bad)':'var(--good)'}">${perdas.length}</div><div class="d">saíram antes ou estão com batida faltando</div></div>
    </div>
    <div class="card" style="margin-top:12px"><h2>🚨 Alertas agora</h2>${lista(agoraAl,'nenhum alerta neste momento ✔')}</div>
    <div class="card" style="margin-top:12px"><h2>🕒 Parecer: quem sai a que horas</h2><p class="small muted" style="margin-top:-4px">Pela jornada de ${ptH(ptJornada(R.dia))}${ptEh5x2(R.dia)?' da escala 5x2':''} (aprendiz 4h), com as batidas do dia. Quem está trabalhando aparece primeiro, na ordem em que deve sair. Clique no título de uma coluna para ordenar (nome, entrada, almoço, saída…).</p>${tabelaParecer(ordem)}</div>
    <div class="grid two pp-2" style="gap:12px;margin-top:12px">
      <div class="card"><h2>🍽 Almoço</h2><p class="small muted" style="margin-top:-4px">Permitido entre 1h50 e 2h. "Tolerância" = só 1 ou 2 minutos.</p>${lista(almoco)}${semInt.length?lista(semInt):''}</div>
      <div class="card"><h2>⏱ Horas extras de hoje</h2><p class="small muted" style="margin-top:-4px">De quem já saiu · total ${ptH(totEx)} (${ptH(totExTol)} tirando a tolerância). Aprendizes não entram.</p><div class="pp-l">${R.extras.sort((a,b)=>b.ex-a.ex).map(x=>`<div class="pp-i"><div class="pp-p"><b>${esc(x.n)}</b></div><div class="pp-n"><b style="color:${x.ex>PT.tol?'var(--bad)':'var(--ink)'}">+${ptH(x.ex)}</b></div></div>`).join('')||'<div class="small muted" style="padding:6px 0">ninguém fez extra ainda</div>'}</div></div>
    </div>
    <div class="grid two pp-2" style="gap:12px;margin-top:12px">
      <div class="card"><h2>📉 Perdas de horas</h2><p class="small muted" style="margin-top:-4px">Teve atestado, dispensa ou precisa lançar batida?${R.dom?' Domingo tem jornada menor: saldo negativo não conta como falta.':''}</p>${lista(perdas)}</div>
      <div class="card"><h2>⚖️ CLT e escala</h2><p class="small muted" style="margin-top:-4px">Descanso mínimo de 11h entre um dia e outro, e folga dentro de 7 dias.${ptEh5x2(R.dia)?' Na 5x2: no máximo 5 dias seguidos e 2 folgas por semana (seg a dom).':''}</p>${lista(clt)}</div>
    </div>
    <div class="grid two pp-2" style="gap:12px;margin-top:12px">
      <div class="card"><h2>🌙 Turno da noite</h2><p class="small muted" style="margin-top:-4px">Quem sai perto do fechamento (${ptHm(R.FECH)}).</p><div class="pp-l">${noite.map(itN).join('')||'<div class="small muted" style="padding:6px 0">ninguém no fechamento</div>'}</div></div>
      <div class="card"><h2>❔ Não bateram ponto ${hoje?'hoje':'neste dia'}</h2><p class="small muted" style="margin-top:-4px">${R.temEsc?'Pela escala da semana: <b>falta</b> = era dia de trabalho e não bateu.':'Trabalharam nos últimos 7 dias. Folga ou falta? <b>Lance a escala da semana (PDF)</b> para o site separar folga de falta.'}</p>${mais(R.faltou,10,itF,'ptFl')||''}${R.faltou.length?'':'<div class="small muted" style="padding:6px 0">todo mundo bateu ✔</div>'}${R.folgaEsc.length?`<details style="margin-top:8px"><summary class="small muted">De folga pela escala: ${R.folgaEsc.length}</summary><div class="small" style="margin-top:4px">${R.folgaEsc.map(f=>`${esc(f.n)} <span class="muted">(${esc(ESC_ST[f.st]||f.st)})</span>`).join(' · ')}</div></details>`:''}</div>
    </div>
    <p class="small muted" style="margin-top:12px">Último arquivo: ${esc(A.arquivo||'')} · as batidas ficam salvas no site (só o gerente vê). ✏️ corrige batida que faltou ou está errada e justifica o dia.</p>`;
  ligarPonto();
  const dados={ordem,R};
  $('#ptDia')?.addEventListener('change',e=>{ S.ptDia=e.target.value; S.ptAgora=null; renderPonto(app); });
  $('#ptAgora')?.addEventListener('change',e=>{ const [h,m]=(e.target.value||'').split(':').map(Number); if(isFinite(h)&&isFinite(m)){ S.ptAgora=h*60+m; renderPonto(app); } });
  ligarEstouro(app, A, S.ptDia);
  $('#ptAgoraJa')?.addEventListener('click',()=>{ S.ptAgora=null; renderPonto(app); });
  // pesquisa por nome: abre as listas inteiras e esconde quem não bate com o nome digitado
  const normB=t=>String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const aplicaBusca=()=>{ const t=normB(S.ptBusca).trim(); let n=0;
    if(t) app.querySelectorAll('[data-ptmais]').forEach(b=>b.click());
    app.querySelectorAll('tr[data-ptnome]').forEach(tr=>{ const ok=!t || t.split(/\s+/).every(p=>normB(tr.dataset.ptnome).includes(p)); tr.style.display=ok?'':'none'; if(ok&&t) n++; });
    app.querySelectorAll('.pp-l .pp-i').forEach(el=>{ const nome=normB(el.querySelector('.pp-p b')?.textContent); const ok=!t || t.split(/\s+/).every(p=>nome.includes(p)); el.style.display=ok?'':'none'; if(ok&&t) n++; });
    const lab=$('#ptBuscaN'); if(lab) lab.textContent = t ? (n? `${n} resultado(s)` : 'ninguém com esse nome neste dia') : ''; };
  $('#ptBusca')?.addEventListener('input',e=>{ S.ptBusca=e.target.value; aplicaBusca(); });
  setTimeout(aplicaBusca,0);
  const ligarCor=()=>app.querySelectorAll('[data-ptcor]').forEach(b=>b.onclick=()=>corrigirPonto(b.dataset.ptcor, S.ptDia, A, ()=>renderPonto(app))); ligarCor();
  app.querySelectorAll('[data-ptmais]').forEach(b=>b.onclick=()=>{ const id=b.dataset.ptmais, arr= id==='ptLs'? dados.ordem : dados.R.faltou;
    $('#'+id).innerHTML = id==='ptLs'? arr.map(itP).join('') : arr.map(itF).join(''); b.remove(); ligarCor(); });
}
function ligarPonto(){
  const b=$('#ptAbrir'), i=$('#ptArq'); if(!b||!i) return;
  b.onclick=()=>i.click(); i.onchange=()=>{ const f=i.files[0]; i.value=''; if(f) abrirArquivoPonto(f); };
  const be=$('#ptEsc'), ie=$('#ptEscArq'); if(be&&ie){ be.onclick=()=>ie.click(); ie.onchange=()=>{ const f=ie.files[0]; ie.value=''; if(f) abrirEscalaPDF(f); }; }
}


/* ===================== Resumo do mês (dia 1 ao fim do mês) =====================
   Roda a mesma conferência de cada dia e soma por funcionário: horas, extras, horas a menos,
   faltas pela escala, folgas/justificativas, atrasos, batidas faltando e regras da CLT. */
function ptAbas(){
  const m=S.ptModo==='mes';
  return `<div class="tl-chips" style="display:flex;gap:6px;margin-bottom:10px"><button class="chip ${m?'':'on'}" data-ptmodo="dia">🕒 Dia a dia</button><button class="chip ${m?'on':''}" data-ptmodo="mes">📆 Resumo do mês</button></div>`;
}
document.addEventListener('click',e=>{ const b=e.target.closest&&e.target.closest('[data-ptmodo]'); if(!b) return; S.ptModo=b.dataset.ptmodo; render(); });

const PT_CLT_K = ['MAIS DE 6h SEM PAUSA','SEM INTERVALO','INTERJORNADA < 11h','7+ DIAS SEGUIDOS SEM FOLGA','5x2: 6º DIA SEGUIDO','5x2: SEM 2 FOLGAS NA SEMANA','MAIS DE 2h EXTRAS','APRENDIZ PASSOU DE 4h','TRABALHOU NA FOLGA','PAUSA EXTRA'];
async function renderPontoMes(app){
  const hojeBR=ptAgoraBR().dia;
  if(!S._ptDias){ app.innerHTML='<div class="empty"><span class="spin"></span> Carregando o ponto…</div>'; try{ S._ptDias=(await q(S.sb.rpc('ponto_dias')))||[]; }catch(e){ app.innerHTML=`<div class="note err">${esc(e.message||e)}</div>`; return; } }
  const banco=S.ptPer==='banco';
  const meses=[...new Set([hojeBR.slice(0,7), ...S._ptDias.map(x=>x.dia.slice(0,7))])].sort().reverse();
  /* banco de horas fecha do dia 20 ao dia 19: o período "de dez/2026" vai de 20/11 a 19/12 */
  const mesBanco = hojeBR.slice(8)>='20'? ptAddDia(fimDoMes(hojeBR.slice(0,7)),1).slice(0,7) : hojeBR.slice(0,7);
  const opcoes = banco? [...new Set([mesBanco, ...meses])].sort().reverse() : meses;
  if(!S.ptMes || !opcoes.includes(S.ptMes)) S.ptMes=opcoes[0];
  const mes=S.ptMes, ontem=ptAddDia(hojeBR,-1);
  const perDe = m => banco? { ini: ptAddDia(m+'-01',-1).slice(0,7)+'-20', fim: m+'-19' } : { ini: m+'-01', fim: fimDoMes(m) };
  const ini=perDe(mes).ini, fimMes=perDe(mes).fim;
  const fim = fimMes<ontem? fimMes : ontem;   // o dia de hoje ainda está acontecendo: entra só até ontem
  const rotPer = m => { const p=perDe(m); return banco? `${fD(p.ini).slice(0,5)} a ${fD(p.fim).slice(0,5)}` : new Date(m+'-15T12:00:00Z').toLocaleDateString('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}); };
  const cab=ptAbas()+`<div class="row" style="align-items:flex-end;margin-bottom:12px;gap:8px;flex-wrap:wrap"><div><h1>${banco?'🏦 Banco de horas':'📆 Ponto do mês'}</h1><p class="sub" style="margin:0">${banco?'Fecha do dia 20 ao dia 19. ':''}De ${fD(ini)} a ${fD(fim<ini?ini:fim)}: horas, extras, horas a menos, faltas pela escala e regras da CLT, por funcionário.</p></div><div class="sp"></div>
    <div class="tl-chips" style="display:flex;gap:6px;align-items:center"><button class="chip ${banco?'':'on'}" data-ptper="mes">Mês (1 ao fim)</button><button class="chip ${banco?'on':''}" data-ptper="banco">Banco de horas (20 a 19)</button></div>
    <label class="f" style="margin:0">${banco?'Período':'Mês'}<select id="ptMesSel">${opcoes.map(m=>`<option value="${m}" ${m===mes?'selected':''}>${esc(rotPer(m))}</option>`).join('')}</select></label>
    <button class="btn p" id="pmPdf" title="Resumo e ocorrências de cada funcionário, para o RH">📄 PDF para o RH</button></div>`;
  if(fim<ini){ app.innerHTML=cab+`<div class="card empty">O mês começou hoje: o resumo aparece a partir de amanhã.</div>`; ligarMes(); return; }
  const chave=ini+'|'+fim;
  if(!S._ptMesCache || S._ptMesCache.k!==chave){
    app.innerHTML=cab+'<div class="empty"><span class="spin"></span> Conferindo o mês inteiro…</div>'; ligarMes();
    try{ S._ptMesCache={k:chave, A:await carregarPonto(fim, ptAddDia(ini,-10))}; }catch(e){ app.innerHTML=cab+`<div class="note err">Erro ao carregar: ${esc(e.message||e)}</div>`; ligarMes(); return; }
  }
  if(!S._ptSetor){ try{ const es=await ptTodas(()=>S.sb.from('ponto_escala').select('pis,dia,setor,posto').order('dia',{ascending:false}));
      S._ptSetor={}; for(const e of es) if(e.setor && !S._ptSetor[e.pis]) S._ptSetor[e.pis]={setor:e.setor, posto:e.posto}; }catch(_){ S._ptSetor={}; } }
  if(S.view!=='ponto' || S.ptModo!=='mes') return;
  const A=S._ptMesCache.A;
  const setorDe=pis=>{ const x=S._ptSetor[pis]; return x? x.setor.charAt(0)+x.setor.slice(1).toLowerCase() : 'Sem setor na escala'; };
  const dias=[]; for(let d=ini; d<=fim; d=ptAddDia(d,1)) dias.push(d);
  const G={}; // por pis
  const g=(pis,n)=> G[pis]=G[pis]||{pis,n,setor:setorDe(pis),posto:S._ptSetor[pis]?.posto||'',apr:!!A.apr[pis],dias:0,trab:0,ext:0,menos:0,faltas:[],folgas:0,just:{},atrasos:0,batFalt:0,clt:{},alm:0,det:[]};
  const JT={folga:'folga',atestado:'atestado',ferias:'férias',dispensa:'dispensa',falta:'falta',outro:'justificado'};
  for(const dia of dias){
    const R=conferirDia(A, dia, 1440, true);
    const alDe=n=>R.al.filter(a=>a.n===n);
    for(const P of R.pessoas){
      const x=g(P.pis,P.n), als=alDe(P.n); x.dias++;
      const okSaldo = P.st==='saiu';
      if(okSaldo) x.trab+=P.trab; else x.trab+=P.trab;
      let ex=0, menos=0;
      if(okSaldo && !P.apr && P.saldo>PT.tol) ex=P.saldo;   // CLT art. 58 §1º: até 10 min no dia não conta
      if(als.some(a=>a.k==='PERDA: SAIU ANTES / HORAS A MENOS') && !P.just) menos=-P.saldo;
      x.ext+=ex; x.menos+=menos;
      if(als.some(a=>a.k==='PERDA: NÃO VOLTOU / BATIDA FALTANDO')) x.batFalt++;
      if(als.some(a=>a.k==='ATRASO NA ENTRADA')) x.atrasos++;
      if(als.some(a=>(a.k==='ALMOÇO > 2h'||a.k==='ALMOÇO < 1h50') && !a.leve)) x.alm++;
      als.filter(a=>PT_CLT_K.includes(a.k)).forEach(a=>x.clt[a.k]=(x.clt[a.k]||0)+1);
      if(P.just){ const t=JT[P.just.tipo]||P.just.tipo; x.just[t]=(x.just[t]||0)+1; }
      x.det.push({dia, v:P.v, trab:P.trab, saldo:okSaldo?P.saldo:null, st:P.st, ex, menos, oc:als.filter(a=>!/^PERTO|RISCO|PASSOU DA SA/.test(a.k)).map(a=>PT_ROT[a.k]||a.k)});
    }
    for(const f of R.faltou){ if(!f.esc) continue; const x=g(f.pis,f.n);
      if(f.just){ const t=JT[f.just.tipo]||f.just.tipo; x.just[t]=(x.just[t]||0)+1; x.det.push({dia,v:[],oc:[`justificado: ${t}`]}); }
      else if(f.falta){ x.faltas.push(dia); x.det.push({dia,v:[],oc:['FALTA (trabalhava pela escala)']}); } }
    for(const f of (R.folgaEsc||[])){ const x=g(f.pis,f.n); x.folgas++; }
  }
  const L=Object.values(G).filter(x=>x.dias||x.faltas.length).map(x=>({...x, saldo:x.ext-x.menos, nclt:Object.values(x.clt).reduce((a,b)=>a+b,0)+x.alm}))
    .sort((a,b)=>(b.faltas.length-a.faltas.length)||((b.menos+b.batFalt*60)-(a.menos+a.batFalt*60))||a.n.localeCompare(b.n));
  const tot=k=>L.reduce((a,x)=>a+(typeof k==='function'?k(x):x[k]),0);
  const temEsc=Object.values(A.esc||{}).some(o=>Object.keys(o).some(d=>d>=ini&&d<=fim));
  /* filtro pelos quadros: clicar mostra só quem tem aquele problema */
  const FV={ext:x=>x.ext, menos:x=>x.menos, faltas:x=>x.faltas.length, batFalt:x=>x.batFalt, nclt:x=>x.nclt};
  const FN={ext:'com horas extras', menos:'com horas a menos', faltas:'com faltas', batFalt:'com batidas faltando', nclt:'com ocorrências da CLT'};
  const F=FV[S.ptMesF]? S.ptMesF : null;
  const SF=S.ptMesSet&&L.some(x=>x.setor===S.ptMesSet)? S.ptMesSet : null;
  const Lv = (F? L.filter(x=>FV[F](x)>0).sort((a,b)=>FV[F](b)-FV[F](a)) : L).filter(x=>!SF||x.setor===SF);
  /* ranking por setor */
  const SET={}; for(const x of L){ const t=SET[x.setor]=SET[x.setor]||{setor:x.setor,n:0,ext:0,menos:0,saldo:0,faltas:0,batFalt:0,nclt:0,atrasos:0}; t.n++; t.ext+=x.ext; t.menos+=x.menos; t.saldo+=x.saldo; t.faltas+=x.faltas.length; t.batFalt+=x.batFalt; t.nclt+=x.nclt; t.atrasos+=x.atrasos; }
  const setores=Object.values(SET).sort((a,b)=>(b.menos/b.n)-(a.menos/a.n));
  const cardSet=`<div class="card" style="margin-bottom:12px"><h2 style="margin:0 0 4px">🏷️ Por setor</h2><p class="small muted" style="margin:0 0 8px">Setor de cada pessoa pela última escala lançada. Ordenado pelas horas a menos por pessoa. Clique no setor para ver só as pessoas dele.</p>
    <div class="fc-wrap" style="overflow:auto"><table class="fc-t ord"><thead><tr><th>Setor</th><th class="n" data-num>Pessoas</th><th class="n" data-num>Horas a menos</th><th class="n" data-num>A menos / pessoa</th><th class="n" data-num>Extras</th><th class="n" data-num>${banco?'Banco':'Saldo'}</th><th class="n" data-num>Faltas</th><th class="n" data-num>Atrasos</th><th class="n" data-num>Bat. faltando</th><th class="n" data-num>CLT</th></tr></thead><tbody>
    ${setores.map(t=>`<tr data-pmset="${esc(t.setor)}" style="cursor:pointer;${SF===t.setor?'background:#fff4e5':''}"><td><b>${esc(t.setor)}</b></td><td class="n" data-v="${t.n}">${t.n}</td><td class="n" data-v="${t.menos}">${t.menos?`<b style="color:var(--bad)">${ptH(t.menos)}</b>`:'—'}</td><td class="n" data-v="${t.menos/t.n}">${t.menos?ptH(Math.round(t.menos/t.n)):'—'}</td><td class="n" data-v="${t.ext}">${t.ext?'+'+ptH(t.ext):'—'}</td><td class="n" data-v="${t.saldo}"><b style="color:${t.saldo<0?'var(--bad)':'inherit'}">${t.saldo>=0?'+':''}${ptH(t.saldo)}</b></td><td class="n" data-v="${t.faltas}">${t.faltas||'—'}</td><td class="n" data-v="${t.atrasos}">${t.atrasos||'—'}</td><td class="n" data-v="${t.batFalt}">${t.batFalt||'—'}</td><td class="n" data-v="${t.nclt}">${t.nclt||'—'}</td></tr>`).join('')}</tbody></table></div></div>`;
  let kpN=0; const kfs=['ext','menos','faltas','batFalt','nclt'];
  const kp=(l,v,d,cor)=>{ const f=kfs[kpN++]; return `<div class="kpi" data-pmf="${f}" title="Clique para ver quem são" style="cursor:pointer;${F===f?'outline:2px solid var(--accent,#d71920);':''}"><div class="l">${l} ›</div><div class="v"${cor?` style="color:${cor}"`:''}>${v}</div><div class="d">${d}</div></div>`; };
  /* o que de fato compõe o total da CLT (antes era um texto fixo que citava regras sem nenhuma ocorrência) */
  const CT={}; for(const x of L){ for(const [k,v] of Object.entries(x.clt)) CT[k]=(CT[k]||0)+v; if(x.alm) CT['ALMOÇO FORA']=(CT['ALMOÇO FORA']||0)+x.alm; }
  const CT_R={'ALMOÇO FORA':'almoço fora','7+ DIAS SEGUIDOS SEM FOLGA':'7+ dias sem folga','MAIS DE 6h SEM PAUSA':'6h sem pausa','INTERJORNADA < 11h':'interjornada','5x2: 6º DIA SEGUIDO':'6º dia seguido','5x2: SEM 2 FOLGAS NA SEMANA':'sem 2 folgas','APRENDIZ PASSOU DE 4h':'aprendiz +4h','MAIS DE 2h EXTRAS':'+2h extras','TRABALHOU NA FOLGA':'ponto na folga','PAUSA EXTRA':'pausa a mais','SEM INTERVALO':'sem intervalo'};
  const cltResumo=Object.entries(CT).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`${CT_R[k]||k} ${v}`).join(' · ');
  const kpis=`<div class="grid kpis" style="margin-bottom:12px">${kp('Horas extras',ptH(tot('ext')),`${L.filter(x=>x.ext>0).length} pessoas · só dias acima de ${PT.tol} min`)}${kp('Horas a menos',ptH(tot('menos')),`saiu antes / chegou depois · ${L.filter(x=>x.menos>0).length} pessoas`,'var(--bad)')}${kp('Faltas',String(tot(x=>x.faltas.length)),temEsc?`${L.filter(x=>x.faltas.length).length} pessoas · pela escala lançada`:'lance a escala para o site saber quem faltou','var(--bad)')}${kp('Batidas faltando',String(tot('batFalt')),'dias com ponto incompleto')}${kp('Regras da CLT',String(tot('nclt')),cltResumo||'nenhuma ocorrência')}</div>`;
  const tdN=(v,dv,txt)=>`<td class="n" data-v="${dv}">${txt}</td>`;
  const linha=(x,i)=>{ const js=Object.entries(x.just).map(([t,n])=>`${n} ${t}`).join(', ');
    const cl=[...Object.entries(x.clt).map(([k,n])=>`${n}× ${PT_ROT[k]||k}`), x.alm?`${x.alm}× almoço fora da regra`:''].filter(Boolean).join(' · ');
    return `<tr class="pm-l" data-pmi="${i}" data-ptnome="${esc(x.n)}" style="cursor:pointer"><td><b>${esc(x.n)}</b>${x.apr?' <span class="pp-promo">aprendiz</span>':''}<div class="small muted" style="font-size:11.5px">${esc(x.setor)}${x.posto?' · '+esc(x.posto):''}</div><div class="small muted pm-ab">▸ ver dia a dia</div></td>
      ${tdN(x.dias,x.dias,x.dias)}${tdN(x.trab,x.trab,ptH(x.trab))}${tdN(x.ext,x.ext,x.ext?`<b>+${ptH(x.ext)}</b>`:'—')}${tdN(x.menos,x.menos,x.menos?`<b style="color:var(--bad)">${ptH(x.menos)}</b>`:'—')}${tdN(x.saldo,x.saldo,`<b style="color:${x.saldo<-PT.tol?'var(--bad)':x.saldo>PT.tol?'var(--good)':'inherit'}">${x.saldo>=0?'+':''}${ptH(x.saldo)}</b>`)}
      ${tdN(x.faltas.length,x.faltas.length,x.faltas.length?`<b style="color:var(--bad)">${x.faltas.length}</b><div class="small muted">${x.faltas.map(d=>d.slice(8)).join(', ')}</div>`:'—')}
      <td class="small" data-v="${x.folgas}">${x.folgas?`${x.folgas} folga(s)`:''}${js?`${x.folgas?'<br>':''}${esc(js)}`:''}${!x.folgas&&!js?'—':''}</td>
      ${tdN(x.atrasos,x.atrasos,x.atrasos||'—')}${tdN(x.batFalt,x.batFalt,x.batFalt?`<b style="color:var(--bad)">${x.batFalt}</b>`:'—')}<td class="small" data-v="${x.nclt}">${cl?esc(cl):'—'}</td></tr>
      <tr class="pm-d ord-filho hide" data-pmd="${i}"><td colspan="11" style="background:#faf8f4">${detalhe(x)}</td></tr>`; };
  const detalhe=x=>`<div style="max-height:360px;overflow:auto"><table class="fc-t" style="font-size:13px"><thead><tr><th>Dia</th><th>Batidas</th><th class="n">Trabalhou</th><th class="n">Saldo</th><th>Ocorrências</th></tr></thead><tbody>${x.det.sort((a,b)=>a.dia.localeCompare(b.dia)).map(d=>`<tr><td>${esc(new Date(d.dia+'T12:00:00Z').toLocaleDateString('pt-BR',{weekday:'short',day:'2-digit',month:'2-digit',timeZone:'UTC'}))}</td><td>${d.v.length?d.v.map(ptHm).join(' · '):'<span class="muted">sem batida</span>'}</td><td class="n">${d.trab?ptH(d.trab):''}</td><td class="n">${d.saldo==null?'':`<span style="color:${d.saldo<-PT.tol?'var(--bad)':d.saldo>PT.tol?'var(--good)':'inherit'}">${d.saldo>=0?'+':''}${ptH(d.saldo)}</span>`}</td><td class="small">${d.oc.length?d.oc.map(o=>`<span style="color:${/FALTA|menos|faltando|6h|Interjornada|dias|Mais de 2h/i.test(o)?'var(--bad)':'inherit'}">${esc(o)}</span>`).join(' · '):'<span class="muted">ok</span>'}</td></tr>`).join('')}</tbody></table></div>`;
  app.innerHTML=cab+kpis+cardSet+`<div class="card"><div class="row" style="gap:8px;align-items:center;margin-bottom:8px;flex-wrap:wrap"><h2 style="margin:0" id="pmTab">Por funcionário${SF?` <span class="pp-promo">${esc(SF)}</span>`:''}${F||SF?` <span class="small muted" style="font-weight:400">· só ${Lv.length}${F?' '+FN[F]:''}</span> <button class="btn" id="pmTodos" style="font-size:12.5px;padding:4px 10px">✕ ver todos</button>`:''}</h2><div class="sp"></div><input id="ptBuscaM" type="search" placeholder="🔍 Pesquisar funcionário…" value="${esc(S.ptBusca||'')}" style="max-width:300px"></div>
    <p class="small muted" style="margin:-2px 0 8px">Clique no título de uma coluna para ordenar e na pessoa para ver o dia a dia. ${banco?'Banco':'Saldo'} = extras − horas a menos; dias com até ${PT.tol} min para mais ou para menos não contam (CLT). Dia com batida faltando fica fora da conta até ser corrigido. O dia de hoje entra amanhã.${temEsc?'':' <b>Sem escala lançada neste mês:</b> faltas não são contadas.'}</p>
    <div class="fc-wrap" style="overflow:auto"><table class="fc-t ord pt-tab"><thead><tr><th>Funcionário</th><th class="n" data-num>Dias</th><th class="n" data-num>Horas trab.</th><th class="n" data-num>Extras</th><th class="n" data-num>Horas a menos</th><th class="n" data-num>${banco?'Banco':'Saldo'}</th><th class="n" data-num>Faltas</th><th data-num>Folgas / justif.</th><th class="n" data-num>Atrasos</th><th class="n" data-num>Batidas faltando</th><th data-num>CLT</th></tr></thead><tbody>${Lv.map(linha).join('')||'<tr><td colspan="11" class="small muted">ninguém</td></tr>'}</tbody></table></div></div>`;
  ligarMes();
  app.querySelectorAll('[data-pmf]').forEach(k=>k.onclick=()=>{ S.ptMesF = S.ptMesF===k.dataset.pmf? null : k.dataset.pmf; renderPontoMes(app).then(()=>$('#pmTab')?.scrollIntoView({behavior:'smooth',block:'start'})); });
  $('#pmTodos')?.addEventListener('click',()=>{ S.ptMesF=null; S.ptMesSet=null; renderPontoMes(app); });
  app.querySelectorAll('[data-pmset]').forEach(tr=>tr.onclick=()=>{ S.ptMesSet = S.ptMesSet===tr.dataset.pmset? null : tr.dataset.pmset; renderPontoMes(app).then(()=>$('#pmTab')?.scrollIntoView({behavior:'smooth',block:'start'})); });
  $('#pmPdf')?.addEventListener('click',()=>{
    const per=`${fD(ini)} a ${fD(fim)}`, sal=x=>`${x>=0?'+':''}${ptH(x)}`;
    const quem = Lv;
    const secoes=[{ titulo:`Resumo por funcionário${SF?` · ${SF}`:''}${F?` (só ${FN[F]})`:''} — ${quem.length}`, cols:[['Funcionário',150,'l'],['Dias',26,'r'],['Horas trab.',46,'r'],['Extras',40,'r'],['A menos',42,'r'],[banco?'Banco':'Saldo',44,'r'],['Faltas',32,'r'],['Atrasos',34,'r'],['Bat. falt.',36,'r'],['CLT',0,'r']],
      rows:quem.map(x=>[x.n+(x.apr?' (aprendiz)':''), x.dias, ptH(x.trab), x.ext?'+'+ptH(x.ext):'-', x.menos?ptH(x.menos):'-', sal(x.saldo), x.faltas.length||'-', x.atrasos||'-', x.batFalt||'-', x.nclt||'-']) }];
    if(!SF) secoes.splice(0,0,{ titulo:'Por setor', cols:[['Setor',150,'l'],['Pessoas',40,'r'],['A menos',50,'r'],['Por pessoa',50,'r'],['Extras',50,'r'],[banco?'Banco':'Saldo',50,'r'],['Faltas',36,'r'],['Bat. falt.',40,'r'],['CLT',0,'r']],
      rows:setores.map(t=>[t.setor,t.n,t.menos?ptH(t.menos):'-',t.menos?ptH(Math.round(t.menos/t.n)):'-',t.ext?'+'+ptH(t.ext):'-',sal(t.saldo),t.faltas||'-',t.batFalt||'-',t.nclt||'-']) });
    for(const x of quem){ const ds=x.det.filter(d=>d.oc.length).sort((a,b)=>a.dia.localeCompare(b.dia)); if(!ds.length) continue;
      secoes.push({ titulo:`${x.n} — ${[x.faltas.length?`${x.faltas.length} falta(s)`:'', x.menos?`${ptH(x.menos)} a menos`:'', x.ext?`+${ptH(x.ext)} extras`:'', `${banco?'banco':'saldo'} ${sal(x.saldo)}`].filter(Boolean).join(' · ')}`,
        cols:[['Dia',62,'l'],['Batidas',140,'l'],['Trabalhou',48,'r'],['Saldo',44,'r'],['Ocorrências',0,'l']],
        rows:ds.map(d=>[new Date(d.dia+'T12:00:00Z').toLocaleDateString('pt-BR',{weekday:'short',day:'2-digit',month:'2-digit',timeZone:'UTC'}).replace('.',''), d.v.length?d.v.map(ptHm).join(' '):'sem batida', d.trab?ptH(d.trab):'', d.saldo==null?'':sal(d.saldo), d.oc.join('; ')]) }); }
    pdfRelatorio({ arquivo:`ponto-${banco?'banco':'mes'}-${ini}-a-${fim}`, titulo:`${banco?'Banco de horas':'Ponto do mês'} — ${per}`, sub:`Gerado em ${fD(ptAgoraBR().dia)} · até ${PT.tol} min no dia não conta (CLT)`,
      kpis:[['Horas extras',ptH(tot('ext')),`${L.filter(x=>x.ext>0).length} pessoas`],['Horas a menos',ptH(tot('menos')),`${L.filter(x=>x.menos>0).length} pessoas`],['Faltas',String(tot(x=>x.faltas.length)),'pela escala'],['Batidas faltando',String(tot('batFalt')),'dias incompletos']],
      secoes });
  });
  app.querySelectorAll('tr.pm-l').forEach(tr=>tr.onclick=()=>{ const d=app.querySelector(`[data-pmd="${tr.dataset.pmi}"]`); d.classList.toggle('hide'); tr.querySelector('.pm-ab').textContent=d.classList.contains('hide')?'▸ ver dia a dia':'▾ fechar'; });
  const busca=()=>{ const t=ptNorm(S.ptBusca||''); app.querySelectorAll('tr.pm-l').forEach(tr=>{ const ok=!t||t.split(' ').every(w=>ptNorm(tr.dataset.ptnome).includes(w)); tr.style.display=ok?'':'none'; if(!ok) app.querySelector(`[data-pmd="${tr.dataset.pmi}"]`).classList.add('hide'); }); };
  $('#ptBuscaM')?.addEventListener('input',e=>{ S.ptBusca=e.target.value; busca(); }); busca();
}
function ligarMes(){ $('#ptMesSel')?.addEventListener('change',e=>{ S.ptMes=e.target.value; render(); });
  document.querySelectorAll('[data-ptper]').forEach(b=>b.onclick=()=>{ if(S.ptPer===b.dataset.ptper) return; S.ptPer=b.dataset.ptper; S.ptMes=null; render(); }); }
