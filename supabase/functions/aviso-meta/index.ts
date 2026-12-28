// Aviso da meta do dia (prévia: ainda NÃO publicada no Supabase).
// Chamada pelo agendamento das 7h30. Para cada aparelho em push_inscricoes, monta a meta do dia dos setores
// da pessoa (mesma conta da tela "Metas do dia": meta da loja no dia × peso do setor; falta = meta do mês − vendido)
// e manda o aviso. Nenhum aviso mostra número de setor que não é da pessoa; o gerente recebe a da loja.
// Segredos: VAPID_PUBLIC, VAPID_PRIVATE, VAPID_CONTATO e AVISO_CRON (o mesmo valor guardado no cofre do agendamento).
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';

const brl = (v: number) => 'R$ ' + Math.round(v).toLocaleString('pt-BR');
const hojeBR = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);

Deno.serve(async (req) => {
  if (req.headers.get('x-agendamento') !== Deno.env.get('AVISO_CRON')) return new Response('não', { status: 401 });
  webpush.setVapidDetails(Deno.env.get('VAPID_CONTATO')!, Deno.env.get('VAPID_PUBLIC')!, Deno.env.get('VAPID_PRIVATE')!);
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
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
  if (!metaDia || !metaLoja) return Response.json({ enviados: 0, motivo: 'loja sem meta hoje' }); // loja fechada: sem aviso
  const nome = Object.fromEntries((st || []).map((s) => [s.id, s.nome]));
  const vend: Record<string, number> = {};
  (lc || []).forEach((l) => (vend[l.setor_id] = (vend[l.setor_id] || 0) + (+l.venda || 0)));
  const setor = (id: string) => {
    const meta = +((ms || []).find((x) => x.setor_id === id)?.meta || 0);
    return { nome: nome[id] || id, dia: metaDia * (meta / metaLoja), falta: meta - (vend[id] || 0) };
  };
  const quem = Object.fromEntries((pf || []).map((p) => [p.id, p]));
  let enviados = 0, removidos = 0;
  for (const i of ins || []) {
    const p = quem[i.user_id]; if (!p) continue;
    let titulo: string, corpo: string;
    if (p.papel === 'gerente') {
      const falta = metaLoja - Object.values(vend).reduce((a, b) => a + b, 0);
      titulo = 'Meta da loja hoje: ' + brl(metaDia);
      corpo = falta > 0 ? 'Falta ' + brl(falta) + ' no mês.' : 'Meta do mês batida!';
    } else {
      const ss = (p.setores || []).map(setor).filter((s) => s.dia > 0);
      if (!ss.length) continue;
      titulo = ss.length === 1 ? 'Meta de hoje, ' + ss[0].nome + ': ' + brl(ss[0].dia) : 'Metas de hoje dos seus setores';
      corpo = ss.map((s) => (ss.length > 1 ? s.nome + ': ' + brl(s.dia) + '. ' : '') + (s.falta > 0 ? 'Falta ' + brl(s.falta) + ' no mês.' : 'Meta do mês batida!')).join('\n');
    }
    try {
      await webpush.sendNotification({ endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } }, JSON.stringify({ titulo, corpo, url: './#hoje' }));
      enviados++;
      await sb.from('push_inscricoes').update({ ultimo_envio: new Date().toISOString() }).eq('endpoint', i.endpoint);
    } catch (e) {
      const c = (e as { statusCode?: number }).statusCode;
      if (c === 404 || c === 410) { await sb.from('push_inscricoes').delete().eq('endpoint', i.endpoint); removidos++; } // aparelho desligou o aviso
    }
  }
  return Response.json({ enviados, removidos });
});
