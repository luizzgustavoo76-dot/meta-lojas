// Aviso da meta do dia no celular (Metas da Loja).
// GET  ?chave=1  → devolve a chave pública dos avisos (o site usa para inscrever o aparelho).
// POST (agendamento das 8h30, com o segredo do cofre no cabeçalho x-agendamento) → manda a meta do dia
//      para cada aparelho em push_inscricoes. Mesma conta da tela "Metas do dia": meta da loja no dia × peso do setor;
//      falta = meta do mês − vendido até ontem. Traz também o resumo de ontem (vendido × meta de ontem). Ninguém recebe número de setor que não é dele; o gerente recebe a da loja.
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
const diaAntes = (d: string) => new Date(Date.parse(d + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
const pct = (v: number, m: number) => Math.round((100 * v) / m) + '%';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method === 'GET') return Response.json({ publica: (await chaves()).vapid_publica }, { headers: CORS });
  const { data: ok } = await sb.rpc('aviso_meta_cron_ok', { p: req.headers.get('x-agendamento') || '' });
  if (ok !== true) return new Response('não', { status: 401 });
  const k = await chaves();
  webpush.setVapidDetails('https://luizzgustavoo76-dot.github.io/meta-lojas/', k.vapid_publica, k.vapid_privada);
  const dia = hojeBR(), mes = dia.slice(0, 7), ontem = diaAntes(dia), ontemNoMes = ontem.slice(0, 7) === mes;
  const [{ data: m }, { data: d }, { data: ms }, { data: st }, { data: lc }, { data: pf }, { data: ins }] = await Promise.all([
    sb.from('meses').select('meta_loja').eq('mes', mes).maybeSingle(),
    sb.from('dias').select('data,meta').in('data', [dia, ontem]),
    sb.from('metas_setor').select('setor_id,meta').eq('mes', mes),
    sb.from('setores').select('id,nome'),
    sb.from('lancamentos').select('data,setor_id,venda').gte('data', mes + '-01').lt('data', dia).limit(10000),
    sb.from('perfis').select('id,nome,papel,setores'),
    sb.from('push_inscricoes').select('endpoint,user_id,p256dh,auth'),
  ]);
  const metaDe = (x: string) => +((d || []).find((r) => r.data === x)?.meta || 0);
  const metaDia = metaDe(dia), metaOntem = ontemNoMes ? metaDe(ontem) : 0, metaLoja = +(m?.meta_loja || 0);
  if (!metaDia || !metaLoja) return Response.json({ enviados: 0, aparelhos: (ins || []).length, motivo: 'loja sem meta hoje' });
  const nome = Object.fromEntries((st || []).map((s) => [s.id, s.nome]));
  const vend: Record<string, number> = {}, vOntem: Record<string, number> = {};
  (lc || []).forEach((l) => {
    vend[l.setor_id] = (vend[l.setor_id] || 0) + (+l.venda || 0);
    if (l.data === ontem) vOntem[l.setor_id] = (vOntem[l.setor_id] || 0) + (+l.venda || 0);
  });
  const lancouOntem = Object.keys(vOntem).length > 0; /* ontem fechado (meta 0) ou nada lançado: sem resumo de ontem */
  const setor = (id: string) => {
    const meta = +((ms || []).find((x) => x.setor_id === id)?.meta || 0), peso = meta / metaLoja;
    return { nome: nome[id] || id, dia: metaDia * peso, falta: meta - (vend[id] || 0), mOntem: metaOntem * peso, vOntem: vOntem[id] || 0 };
  };
  const linhaOntem = (v: number, m: number) => (!metaOntem ? '' : !lancouOntem ? 'Vendas de ontem ainda não lançadas. ' : 'Ontem: ' + brl(v) + ' de ' + brl(m) + ' (' + pct(v, m) + '). ');
  const quem = Object.fromEntries((pf || []).map((p) => [p.id, p]));
  let enviados = 0, removidos = 0, falhas = 0;
  for (const i of ins || []) {
    const p = quem[i.user_id]; if (!p) continue;
    let titulo: string, corpo: string;
    type Se = { nome: string; dia: number; falta: number; mOntem: number; vOntem: number };
    const falta = (f: number, curto = false) => (f > 0 ? 'Falta ' + (curto ? '' : 'no mês: ') + brl(f) + '.' : 'Meta do mês batida!');
    if (p.papel === 'gerente') {
      const vO = Object.values(vOntem).reduce((a, b) => a + b, 0);
      titulo = 'Meta da loja hoje: ' + brl(metaDia);
      corpo = linhaOntem(vO, metaOntem) + falta(metaLoja - Object.values(vend).reduce((a, b) => a + b, 0));
    } else {
      const ss: Se[] = (p.setores || []).map(setor).filter((s: Se) => s.dia > 0);
      if (!ss.length) continue;
      if (ss.length === 1) {
        titulo = ss[0].nome + ', meta de hoje: ' + brl(ss[0].dia);
        corpo = linhaOntem(ss[0].vOntem, ss[0].mOntem) + falta(ss[0].falta);
      } else if (ss.length <= 3) {
        titulo = 'Metas de hoje: ' + ss.map((s) => s.nome).join(ss.length === 2 ? ' e ' : ', ');
        corpo = ss.map((s) => s.nome + ': ' + brl(s.dia) + '. ' + (metaOntem && lancouOntem ? 'Ontem ' + pct(s.vOntem, s.mOntem) + '. ' : '') + falta(s.falta, true)).join('\n');
      } else {
        const tot = ss.reduce((a, s) => a + s.dia, 0), bat = ss.filter((s) => s.vOntem >= s.mOntem).length;
        titulo = 'Metas de hoje dos seus ' + ss.length + ' setores: ' + brl(tot);
        corpo = (metaOntem ? (lancouOntem ? 'Ontem: ' + bat + ' de ' + ss.length + ' setores bateram a meta. ' : 'Vendas de ontem ainda não lançadas. ') : '') + falta(ss.reduce((a, s) => a + Math.max(0, s.falta), 0));
      }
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
