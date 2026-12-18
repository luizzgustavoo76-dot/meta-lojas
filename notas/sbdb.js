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
  const aplica = (d, x) => x.set ? x.p : d !== undefined ? mescla(d, x.p) : d;
  function aplicaPend(chave, dados, desde) {
    const ps = pendentes[chave] || []; let d = dados;
    ps.forEach(x => { if (!x.feito || x.feitoEm > desde) d = aplica(d, x); });
    pendentes[chave] = ps.filter(x => !x.feito || x.feitoEm > desde);
    return d;
  }
  // listas (tela inicial): também mostram o que ainda está guardado no aparelho
  const ultimos = {}; // último conteúdo visto de cada documento nas listas (para abrir um lote sem internet)
  const comFila = (col, row) => { const ps = (pendentes[col + '/' + row.id] || []).filter(x => x.fila); if (!ps.length) return row; let d = row.dados; ps.forEach(x => d = aplica(d, x)); return {...row, dados: d}; };

  /* sem internet: as alterações ficam guardadas no aparelho e são enviadas sozinhas quando a internet volta */
  const FILA = 'notas-fila-offline';
  const ehRede = e => !navigator.onLine || /fetch|network|load failed|timed? ?out|abort|socket|ERR_/i.test(String((e && (e.message || e.details)) || e || ''));
  // sinal fraco: se o banco não responde em 15 s, guarda no aparelho (mandar de novo a mesma alteração não duplica nada)
  const comPrazo = pr => Promise.race([pr, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 15000))]);
  let fila = []; try { fila = JSON.parse(localStorage.getItem(FILA) || '[]'); } catch (e) { fila = []; }
  const guardaFila = () => { try { localStorage.setItem(FILA, JSON.stringify(fila.map(({x, ...i}) => i))); } catch (e) {} mostraFila(); };
  // o que ficou guardado de outra vez continua aparecendo na tela até ser enviado
  fila.forEach(i => { i.x = {p: i.patch, set: i.op === 'set', feito: false, ok: true, fila: true}; (pendentes[i.col + '/' + i.id] = pendentes[i.col + '/' + i.id] || []).push(i.x); });
  function enfileira(op, col, id, patch, x) {
    x.fila = true; const i = {op, col, id, patch, uid: eu && eu.id, em: Date.now(), x};
    fila.push(i); guardaFila(); agendaEnvio(4000);
  }
  async function envia1(i) {
    if (i.op === 'set') { const {error} = await comPrazo(sb.from(T).upsert({col: i.col, id: i.id, dados: i.patch, atualizado_em: new Date().toISOString()})); return error; }
    const {error} = await comPrazo(sb.rpc('notas_atualizar', {p_col: i.col, p_id: i.id, p_patch: i.patch})); return error;
  }
  let enviando = false, tEnvio = null;
  function agendaEnvio(ms) { clearTimeout(tEnvio); if (fila.length) tEnvio = setTimeout(enviaFila, ms); }
  async function enviaFila() {
    if (enviando || !fila.length || !eu) return; enviando = true; const cols = new Set(); let perdidas = 0;
    try {
      while (fila.length) {
        const i = fila[0];
        if (i.uid && i.uid !== eu.id) { fila.shift(); perdidas++; continue; } // guardado por outra conta neste aparelho
        let error; try { error = await envia1(i); } catch (e) { error = e; }
        if (error && ehRede(error)) break; // ainda sem internet: tenta de novo daqui a pouco
        fila.shift(); cols.add(i.col);
        if (error) { perdidas++; console.warn('fila', error); (pendentes[i.col + '/' + i.id] || []).forEach(y => { if (y === i.x) y.ok = false; }); pendentes[i.col + '/' + i.id] = (pendentes[i.col + '/' + i.id] || []).filter(y => y !== i.x); }
        else { i.x.feito = true; i.x.feitoEm = performance.now(); i.x.fila = false; }
        guardaFila();
      }
    } finally { enviando = false; }
    cols.forEach(avisa);
    if (perdidas) window.dispatchEvent(new CustomEvent('notas-fila-erro', {detail: perdidas}));
    else if (!fila.length && cols.size) window.dispatchEvent(new CustomEvent('notas-fila-ok'));
    agendaEnvio(15000);
  }
  window.addEventListener('online', () => { mostraFila(); agendaEnvio(500); });
  window.addEventListener('offline', mostraFila);
  function mostraFila() {
    let b = document.getElementById('offBar');
    const n = fila.length, off = !navigator.onLine;
    if (!n && !off) { if (b) b.hidden = true; return; }
    if (!b) { b = document.createElement('div'); b.id = 'offBar'; b.setAttribute('role', 'status'); document.body.prepend(b); }
    b.hidden = false;
    b.textContent = (off ? 'Sem internet. ' : 'Enviando… ') + (n ? `${n} alteraç${n === 1 ? 'ão guardada' : 'ões guardadas'} neste aparelho. ${off ? 'Pode continuar lançando: vai' + (n === 1 ? '' : 'ão') + ' sozinha' + (n === 1 ? '' : 's') + ' quando a internet voltar.' : ''}` : 'Pode continuar lançando: o que fizer fica guardado e vai sozinho quando a internet voltar.');
  }

  function doc(path) {
    const {col, id} = caminho(path), chave = col + '/' + id;
    const mostra = x => (vistos[chave] || []).forEach(v => { const d = aplica(v.dados, x); if (d !== undefined) { v.dados = d; v.ok(snapDoc(id, {dados: d})); } });
    const api = {
      id,
      async get() { const {data, error} = await sb.from(T).select('id,dados').eq('col', col).eq('id', id).maybeSingle(); if (error) throw erro(error); return snapDoc(id, data); },
      async set(dados) {
        if (fila.length || !navigator.onLine) { const x = {p: dados, set: true, feito: false, ok: true}; (pendentes[chave] = pendentes[chave] || []).push(x); mostra(x); enfileira('set', col, id, dados, x); return; }
        let error; try { ({error} = await comPrazo(sb.from(T).upsert({col, id, dados, atualizado_em: new Date().toISOString()}))); } catch (e) { error = e; }
        if (error && ehRede(error)) { const x = {p: dados, set: true, feito: false, ok: true}; (pendentes[chave] = pendentes[chave] || []).push(x); mostra(x); enfileira('set', col, id, dados, x); return; }
        if (error) throw erro(error); avisa(col);
      },
      async update(patch) {
        const x = {p: patch, feito: false, ok: true}; (pendentes[chave] = pendentes[chave] || []).push(x);
        mostra(x);
        // já tem coisa esperando (ou está sem internet): entra no fim da fila para não trocar a ordem
        if (fila.length || !navigator.onLine) { enfileira('update', col, id, patch, x); return; }
        let falhaRede = false;
        try { const {error} = await comPrazo(sb.rpc('notas_atualizar', {p_col: col, p_id: id, p_patch: patch})); if (error) { if (ehRede(error)) { falhaRede = true; return; } x.ok = false; throw erro(error); } }
        catch (e) { if (!x.ok || !ehRede(e)) { x.ok = false; throw e; } falhaRede = true; }
        finally {
          if (falhaRede) enfileira('update', col, id, patch, x);
          else { x.feito = true; x.feitoEm = performance.now(); if (!x.ok) pendentes[chave] = (pendentes[chave] || []).filter(y => y !== x); avisa(col); }
        }
      },
      async delete() { const {error} = await sb.from(T).delete().eq('col', col).eq('id', id); if (error) throw erro(error); avisa(col); },
      onSnapshot(ok, falha) {
        let vivo = true; const v = {ok: s => { if (vivo) ok(s); }, dados: undefined};
        (vistos[chave] = vistos[chave] || []).push(v);
        const busca = () => { const desde = performance.now(); api.get().then(s => { if (!vivo) return; const d = aplicaPend(chave, s.exists ? s.data() : undefined, desde); v.dados = d; ok(snapDoc(id, d === undefined ? null : {dados: d})); }, e => {
          if (!vivo) return;
          // sem internet: continua mostrando o que já estava na tela (e o que está guardado no aparelho)
          if (ehRede(e)) { mostraFila(); const d = v.dados !== undefined ? v.dados : aplicaPend(chave, ultimos[chave], desde); if (d !== undefined) { v.dados = d; ok(snapDoc(id, {dados: d})); return; } }
          if (falha) falha(e);
        }); };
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
        linhas.forEach(r => ultimos[col + '/' + r.id] = r.dados);
        return snapCol(linhas.map(r => comFila(col, r)));
      },
      onSnapshot(ok, falha) {
        let vivo = true, n = 0, teve = false;
        const busca = () => { const meu = ++n; api.get().then(s => { if (vivo && meu === n) { teve = true; ok(s); } }, e => { if (!vivo) return; if (teve && ehRede(e)) { mostraFila(); return; } if (falha) falha(e); }); };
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
  async function sair() {
    if (fila.length && !window.confirm(`Ainda há ${fila.length} alteração(ões) guardada(s) neste aparelho esperando internet. Se sair agora, elas são perdidas. Sair mesmo assim?`)) return;
    if (fila.length) { fila = []; guardaFila(); }
    await sb.auth.signOut(); location.hash = ''; location.reload(); }

  window.NotasSB = {
    sb, sair, eGerente: false, filaPendente: () => fila.length,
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
      mostraFila(); agendaEnvio(1500);
      return true;
    }
  };
})();
