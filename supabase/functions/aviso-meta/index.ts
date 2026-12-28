// Aviso da meta do dia no celular (Metas da Loja).
// GET  ?chave=1  → devolve a chave pública dos avisos (o site usa para inscrever o aparelho).
// POST (agendamento das 7h30, com o segredo do cofre no cabeçalho x-agendamento) → manda a meta do dia
//      para cada aparelho em push_inscricoes. Mesma conta da tela "Metas do dia": meta da loja no dia × peso do setor;
//      falta = meta do mês − vendido até ontem. Ninguém recebe número de setor que não é dele; o gerente recebe a da loja.
// As chaves dos avisos são criadas aqui na primeira vez e ficam em config_privada (só o servidor lê).
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const b64u = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, x-agendamento', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };

async function chaves() {
  const { data } = await sb.from('config_privada').select('chave,valor').in('chave', ['vapid_publica', 'vapid_privada']);
  const m = Object.fromEntries((data || []).map((r) => [r.chave, r.valor]));
  if (m.vapid_publica && m.vapid_privada) return m as { vapid_publica: string; vapid_privada: string };
  const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pub = b64u(await crypto.subtle.exportKey('raw', k.publicKey));
  const jwk = await crypto.subtle.exportKey('jwk', k.privateKey);
  const novo = { vapid_publica: pub, vapid_privada: jwk.d! };
  await sb.from('config_privada').upsert([{ chave: 'vapid_publica', valor: novo.vapid_publica }, { chave: 'vapid_privada', valor: novo.vapid_privada }], { onConflict: 'chave' });
  return novo;
}
const brl = (v: number) => 'R$ ' + Math.round(v).toLocaleString('pt-BR');
const hojeBR = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method === 'GET') return Response.json({ publica: (await chaves()).vapid_publica }, { headers: CORS });
  const { data: ok } = await sb.rpc('aviso_meta_cron_ok', { p: req.headers.get('x-agendamento') || '' });
  if (ok !== true) return new Response('não', { status: 401 });
  const k = await chaves();
  webpush.setVapidDetails('https://luizzgustavoo76-dot.github.io/meta-lojas/', k.vapid_publica, k.vapid_privada);
  const dia = hojeBR(), mes = dia.slice(0, 7);
  const [{ data: m }, { data: d }, { data: ms }, { data: st }, { data: lc }, { data: pf }, { data: ins }] = await Promise.all([
    sb.from('meses').select('meta_loja').eq('mes', mes).maybeSingle(),
    sb.from('dias').select('meta').eq('data', dia).maybeSingle(),
    sb.from('metas_setor').select('setor_id,meta').eq('mes', mes),
    sb.from('setores').select('id,nome'),
    sb.from('lancamentos').select('setor_id,venda').gte('data', mes + '-01').lt('data', dia).limit(10000),
    sb.from('perfis').select('id,nome,papel,setores'),
    sb.from('push_inscricoes').select('endpoint,user_id,p256dh,auth'),
  ]);
  const metaDia = +(d?.meta || 0), metaLoja = +(m?.meta_loja || 0);
  if (!metaDia || !metaLoja) return Response.json({ enviados: 0, aparelhos: (ins || []).length, motivo: 'loja sem meta hoje' });
  const nome = Object.fromEntries((st || []).map((s) => [s.id, s.nome]));
  const vend: Record<string, number> = {};
  (lc || []).forEach((l) => (vend[l.setor_id] = (vend[l.setor_id] || 0) + (+l.venda || 0)));
  const setor = (id: string) => {
    const meta = +((ms || []).find((x) => x.setor_id === id)?.meta || 0);
    return { nome: nome[id] || id, dia: metaDia * (meta / metaLoja), falta: meta - (vend[id] || 0) };
  };
  const quem = Object.fromEntries((pf || []).map((p) => [p.id, p]));
  let enviados = 0, removidos = 0, falhas = 0;
  for (const i of ins || []) {
    const p = quem[i.user_id]; if (!p) continue;
    let titulo: string, corpo: string;
    if (p.papel === 'gerente') {
      const falta = metaLoja - Object.values(vend).reduce((a, b) => a + b, 0);
      titulo = 'Meta da loja hoje: ' + brl(metaDia);
      corpo = falta > 0 ? 'Falta ' + brl(falta) + ' no mês.' : 'Meta do mês batida!';
    } else {
      const ss = (p.setores || []).map(setor).filter((s: { dia: number }) => s.dia > 0);
      if (!ss.length) continue;
      titulo = ss.length === 1 ? 'Meta de hoje, ' + ss[0].nome + ': ' + brl(ss[0].dia) : 'Metas de hoje dos seus setores';
      corpo = ss.map((s: { nome: string; dia: number; falta: number }) => (ss.length > 1 ? s.nome + ': ' + brl(s.dia) + '. ' : '') + (s.falta > 0 ? 'Falta ' + brl(s.falta) + ' no mês.' : 'Meta do mês batida!')).join('\n');
    }
    try {
      await webpush.sendNotification({ endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } }, JSON.stringify({ titulo, corpo, url: './#hoje' }));
      enviados++;
      await sb.from('push_inscricoes').update({ ultimo_envio: new Date().toISOString() }).eq('endpoint', i.endpoint);
    } catch (e) {
      const c = (e as { statusCode?: number }).statusCode;
      if (c === 404 || c === 410) { await sb.from('push_inscricoes').delete().eq('endpoint', i.endpoint); removidos++; } else falhas++;
    }
  }
  return Response.json({ enviados, removidos, falhas, aparelhos: (ins || []).length });
});
