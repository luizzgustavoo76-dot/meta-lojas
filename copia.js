/* Cópia de segurança (só o gerente): baixa todas as tabelas do banco numa planilha Excel.
   O plano grátis do Supabase não guarda cópia para restaurar, então esta planilha é a garantia.
   Nada passa pelo GitHub: os dados vão do banco direto para o aparelho de quem clicou. */

// tabela -> colunas da chave (ordem estável na paginação)
const COPIA_TABELAS = [
  ['setores','id'], ['perfis','id'], ['meses','mes'], ['metas_setor','mes,setor_id'], ['dias','data'],
  ['lancamentos','data,setor_id'], ['diarias','id'], ['datas_especiais','data'], ['fechamentos','mes'],
  ['metas_departamento','mes,dep_codigo'], ['departamentos','codigo,nome'], ['segmentos','codigo'],
  ['grupos_produto','id'], ['produtos_setor','codigo'], ['configuracoes','chave'],
  ['balancos','id'], ['balanco_comentarios','id'], ['acoes_perda','id'],
  ['relatorios_venda','id'], ['importacoes','hash'],
  ['analise_vendas','id'], ['analise_perdas','id'], ['analise_trocas','id'], ['analise_bandeja','id'], ['analise_acertos','id'],
  ['pesquisas_preco','id'],
  ['ponto_funcionarios','pis'], ['ponto_batidas','id'], ['ponto_escala','pis,dia'], ['ponto_nomes_escala','nome_norm'],
  ['ponto_justificativas','pis,dia'], ['ponto_arquivos','id'],
  ['notas_docs','col,id'], ['peso_conferencias','id'], ['peso_fornecedores','nome']
];
const COPIA_CEL = 32000;   // o Excel aceita até 32.767 caracteres por célula

async function copiaLerTabela(nome, chave, aviso){
  const out=[]; const pag = /^(analise_|notas_docs|pesquisas_preco|balancos|fechamentos)/.test(nome) ? 100 : 1000;
  for(let i=0;;i+=pag){
    let b=S.sb.from(nome).select('*'); for(const c of chave.split(',')) b=b.order(c,{ascending:true});
    const d=await q(b.range(i,i+pag-1)); out.push(...d); aviso(out.length);
    if(d.length<pag) break;
  }
  return out;
}

// transforma as linhas em células: objetos e listas viram texto JSON; texto longo continua nas colunas "(parte 2)", "(parte 3)"…
function copiaPlanilha(linhas){
  if(!linhas.length) return XLSX.utils.aoa_to_sheet([['(sem linhas)']]);
  const cols=[...new Set(linhas.flatMap(r=>Object.keys(r)))];
  const txt=linhas.map(r=>cols.map(c=>{ const v=r[c]; if(v==null) return null; if(typeof v==='object') return JSON.stringify(v); return v; }));
  const partes=cols.map((_,j)=>Math.max(1,...txt.map(l=>typeof l[j]==='string'?Math.ceil(l[j].length/COPIA_CEL):1)));
  const cab=cols.flatMap((c,j)=>Array.from({length:partes[j]},(_,k)=>k?`${c} (parte ${k+1})`:c));
  const corpo=txt.map(l=>l.flatMap((v,j)=>{ if(partes[j]===1) return [v]; const s=typeof v==='string'?v:(v==null?'':String(v)); return Array.from({length:partes[j]},(_,k)=>s.slice(k*COPIA_CEL,(k+1)*COPIA_CEL)||null); }));
  return XLSX.utils.aoa_to_sheet([cab,...corpo]);
}

async function baixarCopiaSeguranca(){
  if(!S.gerenteReal){ toast('Só o gerente pode baixar a cópia.'); return; }
  const m=modal(`<h2><span class="spin"></span> Preparando a cópia de segurança…</h2><p class="small muted" id="cpTxt">Começando…</p><div class="bar" style="margin-top:8px"><i id="cpBar" style="width:0%;background:var(--good)"></i></div><p class="small muted" style="margin-top:10px">Não feche esta tela. No computador é mais rápido.</p>`);
  const txt=$('#cpTxt',m), bar=$('#cpBar',m);
  const wb=XLSX.utils.book_new(); const resumo=[['Tabela','Linhas','Situação']]; let total=0, falhas=0;
  for(let i=0;i<COPIA_TABELAS.length;i++){
    const [nome,chave]=COPIA_TABELAS[i];
    if(bar) bar.style.width=Math.round(i/COPIA_TABELAS.length*100)+'%';
    try{
      const linhas=await copiaLerTabela(nome, chave, n=>{ if(txt) txt.textContent=`${nome} · ${n.toLocaleString('pt-BR')} linhas (${i+1} de ${COPIA_TABELAS.length})`; });
      XLSX.utils.book_append_sheet(wb, copiaPlanilha(linhas), nome.slice(0,31));
      resumo.push([nome, linhas.length, 'ok']); total+=linhas.length;
    }catch(e){ falhas++; resumo.push([nome, 0, 'não foi possível ler: '+(e?.message||e)]); }
  }
  const agora=new Date();
  const info=[['Cópia de segurança — Metas da Loja (Bom Dia São Luiz Araruna)'],['Feita em', agora.toLocaleString('pt-BR')],['Por', S.perfil?.nome||S.user?.email||''],['Total de linhas', total],[],
    ['Cada aba é uma tabela do banco. Textos longos continuam nas colunas "(parte 2)", "(parte 3)"…'],['Os PDFs e relatórios originais anexados não entram nesta planilha.'],[],...resumo];
  const ws=XLSX.utils.aoa_to_sheet(info); ws['!cols']=[{wch:26},{wch:22},{wch:40}];
  wb.SheetNames.unshift('Resumo'); wb.Sheets['Resumo']=ws;
  try{
    if(txt) txt.textContent='Montando a planilha…'; if(bar) bar.style.width='100%';
    await new Promise(r=>setTimeout(r,30));
    const p=n=>String(n).padStart(2,'0');
    XLSX.writeFile(wb, `copia-metas-loja-${agora.getFullYear()}-${p(agora.getMonth()+1)}-${p(agora.getDate())}.xlsx`, {compression:true});
    closeModal();
    try{ await q(S.sb.from('configuracoes').upsert({chave:'ultima_copia', valor:{em:agora.toISOString(), linhas:total, falhas}})); }catch(_){}
    toast(falhas?`Cópia baixada, mas ${falhas} tabela(s) não foram lidas. Veja a aba Resumo.`:`Cópia baixada ✔ (${total.toLocaleString('pt-BR')} linhas)`, 6000);
    if(S.view==='conta') renderConta($('#app'));
  }catch(e){ closeModal(); toast('Não consegui montar a planilha: '+(e?.message||e), 6000); }
}

// card no Painel do administrador
async function cardCopiaSeguranca(box){
  const c=document.createElement('div'); c.className='card'; c.style.marginTop='12px';
  let ult=null; try{ const r=await q(S.sb.from('configuracoes').select('valor').eq('chave','ultima_copia')); ult=r[0]?.valor||null; }catch(_){}
  const dias = ult? Math.floor((Date.now()-new Date(ult.em).getTime())/864e5) : null;
  const atrasada = dias==null || dias>=7;
  c.innerHTML=`<div class="row" style="flex-wrap:wrap;gap:8px;align-items:center"><div style="flex:1;min-width:220px"><h2 style="margin:0">💾 Cópia de segurança</h2>
    <p class="small muted" style="margin:4px 0 0">Baixa todas as tabelas do banco numa planilha Excel. Guarde no computador ou no Google Drive. Sugestão: uma vez por semana.</p>
    <p class="small" style="margin:6px 0 0;color:${atrasada?'var(--bad)':'var(--good)'}">${ult?`Última cópia: ${new Date(ult.em).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'})} (${dias===0?'hoje':dias===1?'ontem':dias+' dias atrás'})`:'Nenhuma cópia feita ainda.'}</p></div>
    <button class="btn p" id="cpBaixar">💾 Baixar cópia</button></div>`;
  const at=box.querySelector('#aAtual')?.closest('.card'); if(at) at.before(c); else box.appendChild(c);
  $('#cpBaixar',c).onclick=()=>baixarCopiaSeguranca();
}
