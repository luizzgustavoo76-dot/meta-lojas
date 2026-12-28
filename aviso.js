/* ===================== Aviso da meta do dia no celular =====================
   Botão 🔔 no topo. Quem liga recebe todo dia às 8h30 o resumo de ontem e a meta do dia dos seus setores e quanto falta no mês.
   O aparelho fica guardado em push_inscricoes (só o próprio usuário vê e apaga o dele). A chave pública vem da
   função aviso-meta do Supabase. No iPhone só funciona com o Metas instalado na tela de início. */
const AV_OK = () => 'serviceWorker' in navigator;
const avPush = () => 'PushManager' in window && 'Notification' in window;
let avPub = null;
async function avChavePublica(){ if(avPub) return avPub; const r=await fetch(METAS_CONFIG.url+'/functions/v1/aviso-meta?chave=1'); const j=await r.json(); if(!j.publica) throw new Error('sem chave'); return (avPub=j.publica); }
const avIphoneSemApp = () => /iPhone|iPad/.test(navigator.userAgent) && !(window.navigator.standalone || matchMedia('(display-mode: standalone)').matches);
function avChave(b64){ const p='='.repeat((4-b64.length%4)%4), s=atob((b64+p).replace(/-/g,'+').replace(/_/g,'/')); return Uint8Array.from([...s].map(c=>c.charCodeAt(0))); }
async function avInscricao(){ if(!avPush()) return null; const r=await navigator.serviceWorker.ready; return r.pushManager.getSubscription(); }
async function avLigar(){
  if(avIphoneSemApp()) return toast('No iPhone, primeiro instale o Metas: Compartilhar → Adicionar à Tela de Início. Depois abra por lá e ligue o aviso.');
  if(!avPush()) return toast('Este navegador não recebe avisos. Use o Chrome no Android ou o Metas instalado no iPhone.');
  const perm = await Notification.requestPermission();
  if(perm!=='granted') return toast('O celular não deixou mandar avisos. Libere as notificações do Metas nos ajustes do navegador.');
  const r=await navigator.serviceWorker.ready;
  const sub=await r.pushManager.subscribe({ userVisibleOnly:true, applicationServerKey:avChave(await avChavePublica()) });
  const j=sub.toJSON();
  const { error } = await S.sb.from('push_inscricoes').upsert({ user_id:S.user.id, endpoint:j.endpoint, p256dh:j.keys.p256dh, auth:j.keys.auth, aparelho:navigator.userAgent.slice(0,120) }, { onConflict:'endpoint' });
  if(error){ await sub.unsubscribe().catch(()=>{}); return toast('Não consegui ligar o aviso: '+error.message); }
  toast('Aviso ligado ✔ Todo dia às 8h30 chega o resumo de ontem e a meta do dia dos seus setores.'); avBotao();
}
async function avDesligar(){
  const sub=await avInscricao(); if(sub){ await S.sb.from('push_inscricoes').delete().eq('endpoint', sub.endpoint); await sub.unsubscribe().catch(()=>{}); }
  toast('Aviso desligado neste aparelho.'); avBotao();
}
async function avBotao(){
  const box=document.getElementById('userBox'); if(!box || !AV_OK() || !S.user) return;
  let b=document.getElementById('bAviso'); if(!b){ b=document.createElement('button'); b.id='bAviso'; box.prepend(b); }
  const ligado=!!(await avInscricao().catch(()=>null));
  b.textContent = ligado? '🔔' : '🔕';
  if(!ligado) avFaixa().catch(()=>{});
  b.title = ligado? 'Aviso da meta do dia ligado neste aparelho (toque para desligar)' : 'Receber a meta do dia no celular';
  b.onclick = () => (ligado? avDesligar() : avLigar()).catch(e=>toast('Não consegui: '+(e.message||e)));
}
/* faixa que pede para ligar o aviso: o celular só deixa mandar aviso depois que a própria pessoa permite.
   Aparece para quem ainda não ligou neste aparelho; "Agora não" esconde por 7 dias. */
async function avFaixa(){
  if(!AV_OK() || !S.user || document.getElementById('avFaixa')) return;
  if(await avInscricao().catch(()=>null)) return;
  if(+(localStorage.getItem('avFaixaAte')||0) > Date.now()) return;
  if(avPush() && Notification.permission==='denied') return;
  const f=document.createElement('div'); f.id='avFaixa'; f.className='note';
  f.style.cssText='display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:8px 12px';
  f.innerHTML='<span style="flex:1;min-width:180px">🔔 Receba todo dia às 8h30 o resumo de ontem e a meta de hoje dos seus setores.</span><button class="btn p" id="avSim">Ligar aviso</button><button class="btn" id="avNao">Agora não</button>';
  const mn=document.getElementById('app'); if(mn && mn.parentNode) mn.parentNode.insertBefore(f, mn); else document.body.prepend(f);
  f.querySelector('#avSim').onclick=()=>avLigar().then(()=>avInscricao()).then(x=>{ if(x) f.remove(); }).catch(e=>toast('Não consegui: '+(e.message||e)));
  f.querySelector('#avNao').onclick=()=>{ localStorage.setItem('avFaixaAte', String(Date.now()+7*864e5)); f.remove(); };
}
