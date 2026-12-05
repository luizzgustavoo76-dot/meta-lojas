/* Notas para o CD — ligação com o Supabase do Metas Loja.
   Oferece a mesma interface de documentos (doc/collection/onSnapshot) que o app usava,
   guardando tudo na tabela notas_docs. Login e permissão vêm do Metas Loja:
   só entra quem é gerente ou tem a opção "Envio de notas" marcada em Usuários e acessos. */
(function () {
  const APP = 'envio_notas';
  const C = window.METAS_CONFIG;
  const sb = window.supabase.createClient(C.url, C.anonKey, {auth: {persistSession: true, autoRefreshToken: true, lock: async (_n, _e, fn) => await fn()}});
  const T = 'notas_docs';

  const erro = e => { const x = new Error((e && e.message) || 'erro'); x.code = (e && (e.code === '42501' || /row-level security|permission/i.test(e.message || ''))) ? 'invalid_argument' : (e && e.code === 'P0002' ? 'not_found' : ((e && e.code) || 'erro')); return x; };
  const caminho = p => {
    const s = p.split('/');
    if (s[0] === 'data' && s[1] === 'users') return {col: s[3], id: s[2]}; // data/users/UID/prefs
    return {col: s[0], id: s.slice(1).join('/')};
  };
  const snapDoc = (id, row) => ({id, exists: !!row, data: () => row ? row.dados : undefined});
  const snapCol = rows => ({docs: rows.map(r => ({id: r.id, exists: true, data: () => r.dados}))});

  /* tempo real: um canal só, avisa quem está ouvindo cada coleção */
  const ouvintes = {}; let canal = null;
  function liga() {
    if (canal) return;
    canal = sb.channel('notas-docs').on('postgres_changes', {event: '*', schema: 'public', table: T}, ev => {
      const col = (ev.new && ev.new.col) || (ev.old && ev.old.col);
      (ouvintes[col] || []).forEach(f => f());
    }).subscribe();
  }
  function ouvir(col, f) {
    liga();
    // várias leituras seguidas viram uma busca só, no fim
    let t = null; const deb = () => { clearTimeout(t); t = setTimeout(f, 700); };
    (ouvintes[col] = ouvintes[col] || []).push(deb);
    return () => { ouvintes[col] = (ouvintes[col] || []).filter(x => x !== deb); };
  }
  const avisa = col => (ouvintes[col] || []).forEach(f => f());
  // ao voltar para a aba, recarrega tudo (o celular pode ter dormido e perdido avisos)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) Object.keys(ouvintes).forEach(avisa); });
  setInterval(() => { if (!document.hidden) Object.keys(ouvintes).forEach(avisa); }, 120000);

  /* gravação otimista: a tela muda na hora e o banco é atualizado por trás */
  const ehObj = v => v && typeof v === 'object' && !Array.isArray(v);
  function mescla(a, b) { const r = ehObj(a) ? {...a} : {}; for (const k in b) r[k] = ehObj(b[k]) && ehObj(r[k]) ? mescla(r[k], b[k]) : b[k]; return r; }
  const vistos = {}, pendentes = {}; // por caminho: quem está olhando o documento e alterações ainda não confirmadas
  function aplicaPend(chave, dados, desde) {
    const ps = pendentes[chave] || []; let d = dados;
    ps.forEach(x => { if (d !== undefined && (!x.feito || x.feitoEm > desde)) d = mescla(d, x.p); });
    pendentes[chave] = ps.filter(x => !x.feito || x.feitoEm > desde);
    return d;
  }
  function doc(path) {
    const {col, id} = caminho(path), chave = col + '/' + id;
    const api = {
      id,
      async get() { const {data, error} = await sb.from(T).select('id,dados').eq('col', col).eq('id', id).maybeSingle(); if (error) throw erro(error); return snapDoc(id, data); },
      async set(dados) { const {error} = await sb.from(T).upsert({col, id, dados, atualizado_em: new Date().toISOString()}); if (error) throw erro(error); avisa(col); },
      async update(patch) {
        const x = {p: patch, feito: false, ok: true}; (pendentes[chave] = pendentes[chave] || []).push(x);
        (vistos[chave] || []).forEach(v => { if (v.dados !== undefined) { v.dados = mescla(v.dados, patch); v.ok(snapDoc(id, {dados: v.dados})); } });
        try { const {error} = await sb.rpc('notas_atualizar', {p_col: col, p_id: id, p_patch: patch}); if (error) { x.ok = false; throw erro(error); } }
        finally { x.feito = true; x.feitoEm = performance.now(); if (!x.ok) pendentes[chave] = (pendentes[chave] || []).filter(y => y !== x); avisa(col); }
      },
      async delete() { const {error} = await sb.from(T).delete().eq('col', col).eq('id', id); if (error) throw erro(error); avisa(col); },
      onSnapshot(ok, falha) {
        let vivo = true; const v = {ok: s => { if (vivo) ok(s); }, dados: undefined};
        (vistos[chave] = vistos[chave] || []).push(v);
        const busca = () => { const desde = performance.now(); api.get().then(s => { if (!vivo) return; const d = aplicaPend(chave, s.exists ? s.data() : undefined, desde); v.dados = d; ok(snapDoc(id, d === undefined ? null : {dados: d})); }, e => { if (vivo && falha) falha(e); }); };
        const sai = ouvir(col, busca); busca();
        return () => { vivo = false; sai(); vistos[chave] = (vistos[chave] || []).filter(y => y !== v); };
      }
    };
    return api;
  }
  function consulta(col, filtros) {
    const api = {
      doc: id => doc(col + '/' + id),
      where: (campo, op, v) => consulta(col, [...filtros, [campo, op, v]]),
      async get() {
        const linhas = []; const P = 1000;
        for (let de = 0; ; de += P) {
          let q = sb.from(T).select('id,dados').eq('col', col);
          for (const [campo, op, v] of filtros) {
            const k = 'dados->>' + campo, s = typeof v === 'boolean' ? String(v) : v;
            q = op === '>=' ? q.gte(k, s) : op === '<=' ? q.lte(k, s) : op === '>' ? q.gt(k, s) : op === '<' ? q.lt(k, s) : q.eq(k, s);
          }
          const {data, error} = await q.order('id').range(de, de + P - 1);
          if (error) throw erro(error);
          linhas.push(...data); if (data.length < P) break;
        }
        return snapCol(linhas);
      },
      onSnapshot(ok, falha) {
        let vivo = true, n = 0;
        const busca = () => { const meu = ++n; api.get().then(s => { if (vivo && meu === n) ok(s); }, e => { if (vivo && falha) falha(e); }); };
        const sai = ouvir(col, busca); busca();
        return () => { vivo = false; sai(); };
      }
    };
    return api;
  }
  const db = {doc, collection: col => consulta(col, [])};

  /* usuário */
  let eu = null; const nomes = {};
  const user = {
    id: async () => eu && eu.id,
    me: async () => ({name: eu && eu.nome}),
    can: async () => true,
    async profiles(ids) {
      const falta = ids.filter(i => i && /^[0-9a-f-]{36}$/i.test(i) && nomes[i] === undefined);
      if (falta.length) { const {data} = await sb.rpc('notas_nomes', {p_ids: falta}); falta.forEach(i => nomes[i] = ''); (data || []).forEach(r => nomes[r.id] = r.nome); }
      const r = {}; ids.forEach(i => r[i] = {name: nomes[i] || ''}); return r;
    }
  };
  /* baixar arquivo (PDF/Excel) direto no navegador */
  const downloads = {
    async save({filename, data}) {
      const blob = data instanceof Blob ? data : new Blob([data]);
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename;
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    }
  };

  /* tela de login (mesmas contas do Metas Loja) */
  const $ = s => document.querySelector(s);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  function telaLogin(msg) {
    $('#nav').hidden = true; $('#who').textContent = 'Entrar';
    $('#view').innerHTML = `<section class="card stackv" style="max-width:420px;margin:20px auto">
      <h2>Entrar</h2><p class="muted" style="margin:0">Use o mesmo e-mail e senha do Metas Loja.</p>
      ${msg ? `<div class="note err">${esc(msg)}</div>` : ''}
      <form id="lgForm" class="stackv"><div><label for="lgEmail">E-mail</label><input id="lgEmail" type="email" autocomplete="username" required></div>
      <div><label for="lgSenha">Senha</label><input id="lgSenha" type="password" autocomplete="current-password" required></div>
      <button class="btn pri big" id="lgBtn">Entrar</button></form>
      <p class="muted" style="margin:0">Esqueceu a senha ou não tem acesso? Fale com o gerente: o acesso é liberado em Metas Loja › Usuários e acessos › Envio de notas.</p></section>`;
    $('#lgForm').onsubmit = async e => {
      e.preventDefault(); const b = $('#lgBtn'); b.disabled = true; b.textContent = 'Entrando…';
      const {error} = await sb.auth.signInWithPassword({email: $('#lgEmail').value.trim(), password: $('#lgSenha').value});
      if (error) { telaLogin(/invalid/i.test(error.message) ? 'E-mail ou senha errados.' : 'Não foi possível entrar: ' + error.message); return; }
      location.reload();
    };
  }
  function semAcesso() {
    $('#nav').hidden = true; $('#who').textContent = (eu && eu.nome) || '';
    $('#view').innerHTML = `<section class="card stackv" style="max-width:460px;margin:20px auto"><h2>Sem acesso ao envio de notas</h2>
      <p>Sua conta entrou, mas não tem a opção <b>Envio de notas</b> marcada.</p><p class="muted" style="margin:0">Peça ao gerente para marcar em Metas Loja › Usuários e acessos.</p>
      <button class="btn" id="lgSair">Sair e entrar com outra conta</button></section>`;
    $('#lgSair').onclick = sair;
  }
  async function sair() { await sb.auth.signOut(); location.hash = ''; location.reload(); }

  window.NotasSB = {
    sb, sair, eGerente: false,
    async use(cap) { return cap === 'db' ? db : cap === 'user' ? user : cap === 'downloads' ? downloads : null; },
    async entrar() {
      const {data: {session}} = await sb.auth.getSession();
      if (!session) { telaLogin(); return false; }
      const uid = session.user.id;
      const [{data: p}, {data: ok, error}] = await Promise.all([
        sb.from('perfis').select('id,nome,email,papel').eq('id', uid).maybeSingle(),
        sb.rpc('tem_app', {p: APP})
      ]);
      eu = {id: uid, nome: (p && (p.nome || (p.email || '').split('@')[0])) || session.user.email};
      nomes[uid] = eu.nome; this.eGerente = !!(p && p.papel === 'gerente');
      if (error || !ok) { semAcesso(); return false; }
      $('#nav').hidden = false;
      sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT') location.reload(); });
      return true;
    }
  };
})();
