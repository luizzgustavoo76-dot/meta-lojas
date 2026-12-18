/* Resumo semanal de perdas por e-mail — card no Painel do administrador.
   O envio roda no Supabase (Edge Function "resumo-perdas", agendada toda segunda às 09:00).
   Quem recebe: os usuários com "Recebe o resumo semanal de perdas" marcado no cadastro. */

async function chamarResumo(body, tentou){
  const tk=await tokenValido(!!tentou);
  const { data, error } = await S.sb.functions.invoke('resumo-perdas',{ body, headers: tk?{ Authorization:'Bearer '+tk }:{} });
  if(error && !tentou && (error.context?.status===401)) return chamarResumo(body, true);
  if(error){ let msg=error.message; try{ const j=await error.context.json(); if(j?.erro) msg=j.erro; }catch(_){} throw new Error(msg); }
  if(data?.erro) throw new Error(data.erro); return data;
}

async function cardResumoPerdas(box, us){
  const c=document.createElement('div'); c.className='card'; c.style.marginTop='12px';
  c.innerHTML='<h2 style="margin:0">📧 Resumo semanal de perdas</h2><div class="small muted" style="margin-top:6px"><span class="spin"></span> Carregando…</div>';
  const at=box.querySelector('#aAtual')?.closest('.card'); if(at) at.before(c); else box.appendChild(c);
  let st=null, perfis=[];
  try{ st=await chamarResumo({acao:'status'}); }catch(e){ st={erro:e.message}; }
  try{ perfis=await q(S.sb.from('perfis').select('id,nome,email,papel,setores,recebe_resumo')); }catch(_){}
  if(!c.isConnected) return;
  const recebem=perfis.filter(p=>p.recebe_resumo && (p.papel==='gerente' || (p.setores||[]).length));
  const eu=perfis.find(p=>p.id===S.user.id);
  const quando=t=>new Date(t).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'});
  const sit = st?.erro ? `<span style="color:var(--bad)">Não consegui ver a situação do envio: ${esc(st.erro)}</span>`
    : !st.configurado ? `<span style="color:var(--bad)"><b>Envio ainda não ligado:</b> falta configurar a conta de e-mail (Brevo) no Supabase. Enquanto isso, nenhum e-mail sai.</span>`
    : `<span style="color:var(--good)"><b>Envio ligado.</b></span> ${st.ultimo?`Último envio: ${quando(st.ultimo.enviado_em)} para ${st.ultimo.destinatarios} pessoa(s).`:'Nenhum envio feito ainda.'}`;
  c.innerHTML=`<div class="row" style="flex-wrap:wrap;gap:8px;align-items:flex-start"><div style="flex:1;min-width:220px">
    <h2 style="margin:0">📧 Resumo semanal de perdas</h2>
    <p class="small muted" style="margin:4px 0 0">Toda segunda às 09:00 sai um e-mail com a perda da semana, o mês contra o teto, os produtos que mais perderam, ações vencidas e relatórios faltando. O encarregado recebe só os setores dele; o gerente recebe a loja inteira.</p>
    <p class="small" style="margin:8px 0 0">${sit}</p>
    <p class="small" style="margin:8px 0 0">Recebem hoje: <b>${recebem.length?esc(recebem.map(p=>(p.nome||p.email).split(' ')[0]).join(', ')):'ninguém'}</b>. Para incluir um encarregado, clique em Editar no usuário e marque "Recebe o resumo semanal de perdas".</p>
    <label class="small" style="display:flex;gap:8px;align-items:center;margin-top:8px"><input type="checkbox" id="rsEu" ${eu?.recebe_resumo?'checked':''}> Eu também recebo (loja inteira)</label>
    </div><button class="btn" id="rsTeste" ${st?.configurado?'':'disabled title="Ligue o envio primeiro"'}>✉️ Enviar teste para mim</button></div>`;
  $('#rsEu',c).onchange=async e=>{ const on=e.target.checked; try{ const {error}=await S.sb.rpc('definir_recebe_resumo',{p_id:S.user.id,p_on:on}); if(error) throw error; toast(on?'Você vai receber o resumo ✔':'Você não vai mais receber o resumo'); }catch(err){ e.target.checked=!on; toast(err.message||String(err),5000); } };
  $('#rsTeste',c).onclick=async()=>{ const b=$('#rsTeste',c); b.disabled=true; b.textContent='Enviando…';
    try{ const r=await chamarResumo({acao:'teste'}); toast(`Teste enviado para ${r.email} ✔`,5000); }catch(e){ toast(e.message,6000); }
    b.disabled=false; b.textContent='✉️ Enviar teste para mim'; };
}
