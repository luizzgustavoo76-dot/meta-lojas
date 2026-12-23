/* ===================== Quem estoura o ponto até tal hora =====================
   Na conferência de ponto (dia de hoje) o gerente escolhe um horário e o site lista quem está trabalhando
   e estoura até lá se não bater a saída. Regras combinadas com o gerente (23/12/2026):
   - estourar = passar da jornada do dia (sem os 10 min de tolerância) ou de 6h seguidas sem pausa;
     aprendiz: 4h. Quem passa de 2h extras vem primeiro, separado;
   - quem está no almoço vai numa parte só dele, contando a volta com 2h de almoço;
   - "perto" = estouraria nos 30 minutos seguintes. Quem já encerrou o dia fica fora. */

const PT_EST_PERTO = 30;

/* H = horário escolhido e agora = hora real, em minutos. Só vale o que o arquivo do relógio já mostra (R.CORTE). */
function preverEstouro(A, dia, H, agora){
  const corte = A.gerado && A.gerado.dia===dia ? A.gerado.min : null;
  const R = conferirDia(A, dia, corte!=null? Math.min(agora, corte) : agora, false);
  const ref = Math.min(agora, R.CORTE);
  const out = { H, R, ref, extra2h:[], estoura:[], almoco:[], perto:[], semBatida:R.faltou.filter(f=>f.esc && !f.just) };
  for(const p of R.pessoas){
    if(p.st!=='trab' && p.st!=='intervalo') continue;
    const ult=p.v[p.v.length-1], x={ n:p.n, apr:p.apr, setor:p.esc?.setor||'', v:p.v };
    let tJ, t6=null;                       // hora em que completa a jornada / as 6h seguidas
    if(p.st==='intervalo'){
      x.volta=Math.max(ult+PT.almMax, ref); x.atrasado=ref>ult+PT.almMax;
      tJ=x.volta+(p.J-p.trab); t6=x.volta+PT.cont;
    } else if(p.apr){ tJ=ult+(p.J-p.trab);
    } else if(p.intervalos.length){ tJ=ult+(p.J-p.trab); t6=ult+PT.cont;
    } else {
      /* ainda sem almoço no arquivo: se ele ainda vai acontecer, conta 2h; se já devia ter saído, vale o limite de 6h */
      const temAlm = !R.dom && (p.esc?.alm_ini!=null || p.v[0]<12*60);
      const devia = p.esc?.alm_ini ?? ult+PT.cont-PT.aviso;
      x.semAlmoco=temAlm;
      tJ=ult+(p.J-p.trab)+(temAlm?PT.almMax:0);
      if(!temAlm || ref>=devia+PT.tol) t6=ult+PT.cont;
    }
    const passaJ=H>tJ, passa6=t6!=null && H>t6;
    x.t = t6!=null? Math.min(tJ,t6) : tJ; x.passa=H-x.t; x.extra=Math.max(0,H-tJ);
    const jor = p.apr? 'aprendiz: 4h' : `jornada${x.semAlmoco?' (se almoçar 2h)':''}`;
    const so6 = `6h sem pausa${x.semAlmoco?', sem almoço':''}`;
    x.motivo = passaJ&&passa6 ? '6h sem pausa e jornada' : passaJ ? jor : passa6 ? so6 : (t6!=null&&t6<tJ? so6 : jor);
    if(x.passa>0){
      if(p.st==='intervalo') out.almoco.push(x);
      else if(!p.apr && x.extra>PT.maxExtra) out.extra2h.push(x);
      else out.estoura.push(x);
    } else if(-x.passa<=PT_EST_PERTO){ if(p.st==='intervalo') x.motivo+=' (no almoço)'; out.perto.push(x); }
  }
  for(const k of ['extra2h','estoura','almoco','perto']) out[k].sort((a,b)=>a.t-b.t || a.n.localeCompare(b.n));
  return out;
}

/* as mesmas partes servem para a tela e para a folha */
function secoesEstouro(E){
  const h=ptHm(E.H), junto=t=>t.replace(/ /g,'\u00a0'); // não quebra a linha: a folha cabe em uma página
  const setor=x=>junto(ptNome(x.setor)), bat=x=>junto(x.v.map(ptHm).join(' '));
  const cols=ult=>[['Funcionário',150,'l'],['Sair até',44,'r'],[ult,36,'r'],['Motivo',106,'l'],['Setor',82,'l'],['Batidas',0,'l']];
  const linha=x=>[x.n, ptHm(x.t), ptH(Math.abs(x.passa)), junto(x.motivo), setor(x), bat(x)];
  const s=[];
  if(E.extra2h.length) s.push({ titulo:`ATENÇÃO: passa de 2h extras até ${h} — ${E.extra2h.length}`, cols:cols('Passa'), rows:E.extra2h.map(linha) });
  s.push({ titulo:`Estoura até ${h} — ${E.estoura.length}`, cols:cols('Passa'), rows:E.estoura.map(linha), vazio:E.extra2h.length?'Mais ninguém.':'Ninguém que está trabalhando estoura até esse horário.' });
  s.push({ titulo:`No almoço: estoura até ${h} depois de voltar — ${E.almoco.length}`,
    cols:[['Funcionário',150,'l'],['Sair até',44,'r'],['Passa',36,'r'],['Saiu',36,'r'],['Volta',36,'r'],['Setor',82,'l'],['Obs.',0,'l']],
    rows:E.almoco.map(x=>[x.n, ptHm(x.t), ptH(x.passa), ptHm(x.v[x.v.length-1]), ptHm(x.volta), setor(x), x.atrasado?'não voltou ainda':'volta com 2h']), vazio:'Ninguém.' });
  s.push({ titulo:`Perto: estouraria até ${ptHm(E.H+PT_EST_PERTO)} — ${E.perto.length}`, cols:cols('Faltam'), rows:E.perto.map(linha), vazio:'Ninguém.' });
  return s;
}
function velhoEstouro(A, agora){ return !A.gerado || A.gerado.dia!==agora.dia || agora.min-A.gerado.min>30; }
/* folha para entregar: uma por setor, com "Sair até" em letra grande, quadradinho de avisado e espaço para visto */
function partesEstouro(E){
  const h=ptHm(E.H), G=['extra2h','estoura','almoco','perto'], sem='Sem setor na escala';
  const nomes=[...new Set(G.flatMap(k=>E[k].map(x=>x.setor||'')))].sort((a,b)=>(!a)-(!b) || a.localeCompare(b)); // sem setor vai por último
  const cols=ult=>[['Sair até',52,'l','g'],['Funcionário',158,'l'],[ult,36,'r'],['Motivo',128,'l'],['Avisado',40,'l','cx'],['Visto',0,'l','lin']];
  const linha=x=>[ptHm(x.t), x.n, ptH(Math.abs(x.passa)), x.motivo, '', ''];
  const alm=x=>[ptHm(x.t), x.n, ptH(x.passa), x.atrasado?`saiu ${ptHm(x.v[x.v.length-1])}, não voltou ainda`:`almoço: volta até ${ptHm(x.volta)}`, '', ''];
  return nomes.map(st=>{ const d=k=>E[k].filter(x=>(x.setor||'')===st), s=[];
    const pos=(k,titulo,ult,fn)=>{ const l=d(k); if(l.length) s.push({ titulo:`${titulo} — ${l.length}`, alta:true, cols:cols(ult), rows:l.map(fn) }); };
    pos('extra2h',`ATENÇÃO: passa de 2h extras até ${h}`,'Passa',linha);
    pos('estoura',`Estoura até ${h}`,'Passa',linha);
    pos('almoco',`No almoço: estoura até ${h} depois de voltar`,'Passa',alm);
    pos('perto',`Perto: estouraria até ${ptHm(E.H+PT_EST_PERTO)}`,'Faltam',linha);
    return { setor:st?ptNome(st):sem, secoes:s }; });
}
function relEstouro(A, E, agora){
  const h=ptHm(E.H), ger=A.gerado?.dia===agora.dia? ptHm(A.gerado.min) : 'outro dia', velho=velhoEstouro(A, agora);
  const titulo=`Quem estoura o ponto até ${h}`;
  const sub=`${fD(agora.dia)} · impresso às ${ptHm(agora.min)} · batidas até ${ger}${velho?' — ARQUIVO VELHO, abra um novo':''}`;
  const partes=partesEstouro(E).map(p=>({ titulo:`${p.setor}: sair até que horas`, sub:`Até ${h} · ${sub}`, secoes:p.secoes }));
  if(!partes.length) partes.push({ titulo, sub, secoes:[{ titulo:'Ninguém', cols:[], rows:[], vazio:'Ninguém que está trabalhando estoura até esse horário, nem nos 30 minutos seguintes.' }] });
  return { arquivo:`estoura-ponto-${agora.dia}-${h.replace(':','h')}`, titulo, partes };
}

function campoEstouro(){
  const min=S.ptEst??18*60;
  return `<label class="f" style="margin:0">Quem estoura até<input type="time" id="ptEst" value="${ptHm(min)}"></label><button class="btn" id="ptEstVer">${S.ptEstAberto?'Fechar lista':'Ver lista'}</button><button class="btn p" id="ptEstImp">🖨️ Imprimir</button>`;
}
function cartaoEstouro(A, dia){
  if(!S.ptEstAberto) return '';
  const agora=ptAgoraBR(), E=preverEstouro(A, dia, S.ptEst??18*60, agora.min);
  const tab=s=>`<h3 style="margin:14px 0 4px;font-size:15px">${esc(s.titulo)}</h3>${s.rows.length?`<div class="fc-wrap"><table class="fc-t"><thead><tr>${s.cols.map(c=>`<th class="${c[2]==='r'?'n':''}">${esc(c[0])}</th>`).join('')}</tr></thead><tbody>${s.rows.map(r=>`<tr>${r.map((v,i)=>`<td class="${s.cols[i][2]==='r'?'n':''}"${i===0?' style="white-space:normal;min-width:120px"':''}>${i===0||s.cols[i][0]==='Sair até'?`<b>${esc(v)}</b>`:esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:`<div class="small muted">${esc(s.vazio||'')}</div>`}`;
  return `<div class="card" id="ptEstCard" style="margin-bottom:12px"><h2>⏰ Quem estoura o ponto até ${ptHm(E.H)}</h2>
    <p class="small muted" style="margin-top:-4px">Se não bater a saída antes. Conta a jornada do dia sem tolerância e 6h seguidas sem pausa. ${A.gerado?.dia===agora.dia?`Batidas até o arquivo das <b>${ptHm(A.gerado.min)}</b>.`:'Nenhum arquivo do relógio de hoje.'}</p>
    ${velhoEstouro(A, agora)?'<div class="note warn">⚠️ O arquivo do relógio não é recente. Abra um novo antes de imprimir: quem já saiu ou voltou do almoço depois dele aparece errado.</div>':''}
    ${secoesEstouro(E).map(tab).join('')}
    ${E.semBatida.length?`<details style="margin-top:12px"><summary class="small muted">Pela escala trabalham hoje e ainda não têm batida no arquivo: ${E.semBatida.length} (fora da lista)</summary><div class="small" style="margin-top:4px">${E.semBatida.map(f=>esc(f.n)).join(' · ')}</div></details>`:''}</div>`;
}
function ligarEstouro(app, A, dia){
  const i=$('#ptEst'); if(!i) return;
  i.onchange=()=>{ const [h,m]=(i.value||'').split(':').map(Number); if(i.value && isFinite(h) && isFinite(m)){ S.ptEst=h*60+m; if(S.ptEstAberto) renderPonto(app); } };
  $('#ptEstVer').onclick=()=>{ S.ptEstAberto=!S.ptEstAberto; renderPonto(app); };
  $('#ptEstImp').onclick=()=>{ const ag=ptAgoraBR(); imprimirRelatorio(relEstouro(A, preverEstouro(A, dia, S.ptEst??18*60, ag.min), ag)); };
}
