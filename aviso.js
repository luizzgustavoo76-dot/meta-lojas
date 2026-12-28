/* ===================== Aviso da meta do dia no celular =====================
   Botão 🔔 no topo. Quem liga recebe todo dia de manhã a meta do dia dos seus setores e quanto falta no mês.
   O aparelho fica guardado em push_inscricoes (só o próprio usuário vê e apaga o dele). Sem a chave pública
   (METAS_CONFIG.vapidPublic) o botão não aparece. No iPhone só funciona com o Metas instalado na tela de início. */
const AV_OK = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !!(window.METAS_CONFIG||{}).vapidPublic;
const avIphoneSemApp = () => /iPhone|iPad/.test(navigator.userAgent) && !(window.navigator.standalone || matchMedia('(display-mode: standalone)').matches);
function avChave(b64){ const p='='.repeat((4-b64.length%4)%4), s=atob((b64+p).replace(/-/g,'+').replace(/_/g,'/')); return Uint8Array.from([...s].map(c=>c.charCodeAt(0))); }
async function avInscricao(){ const r=await navigator.serviceWorker.ready; return r.pushManager.getSubscription(); }
async function avLigar(){
  if(avIphoneSemApp()) return toast('No iPhone, primeiro instale o Metas: Compartilhar → Adicionar à Tela de Início. Depois abra por lá e ligue o aviso.');
  const perm = await Notification.requestPermission();
  if(perm!=='granted') return toast('O celular não deixou mandar avisos. Libere as notificações do Metas nos ajustes do navegador.');
  const r=await navigator.serviceWorker.ready;
  const sub=await r.pushManager.subscribe({ userVisibleOnly:true, applicationServerKey:avChave(METAS_CONFIG.vapidPublic) });
  const j=sub.toJSON();
  const { error } = await S.sb.from('push_inscricoes').upsert({ user_id:S.user.id, endpoint:j.endpoint, p256dh:j.keys.p256dh, auth:j.keys.auth, aparelho:navigator.userAgent.slice(0,120) }, { onConflict:'endpoint' });
  if(error){ await sub.unsubscribe().catch(()=>{}); return toast('Não consegui ligar o aviso: '+error.message); }
  toast('Aviso ligado ✔ Todo dia de manhã chega a meta do dia dos seus setores.'); avBotao();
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
  b.title = ligado? 'Aviso da meta do dia ligado neste aparelho (toque para desligar)' : 'Receber a meta do dia no celular';
  b.onclick = () => (ligado? avDesligar() : avLigar()).catch(e=>toast('Não consegui: '+(e.message||e)));
}
