/**
 * audit.js — Auditoria e Lixeira (Etapa 4)
 *
 * - Exibe o log de auditoria (quem fez o quê, antes/depois, data/hora)
 * - Exibe a Lixeira: movimentações com soft-delete, permitindo restaurar
 */
const Audit = (() => {
  function _fmt(v){return Utils.fmtMoney(v);}
  function _fmtDateTime(iso){
    if(!iso) return '—';
    const d=new Date(iso);
    return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
  }

  const actionLabels = {
    create:  {label:'Criação',   icon:'➕', cls:'badge-success'},
    update:  {label:'Edição',    icon:'✏️', cls:'badge-primary'},
    delete:  {label:'Exclusão',  icon:'🗑️', cls:'badge-danger'},
    payment: {label:'Pagamento', icon:'💰', cls:'badge-success'},
    convert: {label:'Conversão', icon:'🔄', cls:'badge-warning'},
  };

  const entityLabels = {
    account:     'Conta',
    transaction: 'Movimentação',
    loan:        'Empréstimo',
    installment: 'Parcela',
  };

  /**
   * Renderiza um pequeno bloco "antes/depois" comparando campos relevantes.
   * Mostra apenas campos monetários/relevantes para não poluir a tela.
   */
  function _renderBeforeAfter(entry){
    if(!entry.before && !entry.after) return '';
    const fieldsOfInterest=['amount','totalAmount','totalWithdrawn','count','status','reason','who','name','owner','balance','initialBalance'];
    const before=entry.before||{};
    const after=entry.after||{};
    const rows=[];
    for(const f of fieldsOfInterest){
      const bVal=before[f], aVal=after[f];
      if(bVal===undefined && aVal===undefined) continue;
      if(JSON.stringify(bVal)===JSON.stringify(aVal)) continue;
      const isMoney = ['amount','totalAmount','totalWithdrawn','balance','initialBalance'].includes(f);
      const fmt = v => v===undefined ? '—' : (isMoney ? _fmt(v) : String(v));
      rows.push(`<div class="audit-diff-row"><span class="audit-diff-field">${f}</span><span class="audit-diff-before">${fmt(bVal)}</span><span class="audit-diff-arrow">→</span><span class="audit-diff-after">${fmt(aVal)}</span></div>`);
    }
    if(rows.length===0) return '';
    return `<div class="audit-diff">${rows.join('')}</div>`;
  }

  async function render(){
    const container=document.getElementById('audit-log-list'); if(!container)return;
    const log=await Storage.getAuditLog(200);

    const filterAction=document.getElementById('filter-audit-action')?.value||'';
    const filterEntity=document.getElementById('filter-audit-entity')?.value||'';

    let data=log;
    if(filterAction) data=data.filter(e=>e.action===filterAction);
    if(filterEntity) data=data.filter(e=>e.entity===filterEntity);

    if(data.length===0){container.innerHTML='<p class="empty-state">Nenhum registro de auditoria encontrado.</p>';return;}

    container.innerHTML=data.map(entry=>{
      const am=actionLabels[entry.action]||{label:entry.action,icon:'•',cls:'badge-muted'};
      const entLabel=entityLabels[entry.entity]||entry.entity;
      return `<div class="audit-item">
        <div class="audit-item-header">
          <span class="badge ${am.cls}">${am.icon} ${am.label}</span>
          <span class="audit-entity">${entLabel}</span>
          <span class="audit-time">${_fmtDateTime(entry.timestamp)}</span>
        </div>
        <div class="audit-desc">${entry.description||''}</div>
        ${_renderBeforeAfter(entry)}
      </div>`;
    }).join('');
  }

  // ── LIXEIRA ──────────────────────────────────────────────────────────────
  async function renderTrash(){
    const container=document.getElementById('trash-list'); if(!container)return;
    const deleted=await Storage.getDeleted('transactions');
    const accounts=await Storage.getAccounts(true);

    if(deleted.length===0){container.innerHTML='<p class="empty-state">A lixeira está vazia.</p>';return;}

    const typeMap={
      income: {label:'Entrada',         cls:'badge-success',icon:'↑'},
      expense:{label:'Saída',            cls:'badge-danger', icon:'↓'},
      loan:   {label:'Retirada c/ Dev.', cls:'badge-warning',icon:'⇄'},
    };

    const sorted=[...deleted].sort((a,b)=>String(b.deletedAt).localeCompare(String(a.deletedAt)));

    container.innerHTML=`<table class="data-table">
      <thead><tr><th>Excluído em</th><th>Data</th><th>Conta</th><th>Tipo</th><th>Valor</th><th>Motivo</th><th>Ações</th></tr></thead>
      <tbody>${sorted.map(t=>{
        const acc=accounts.find(a=>a.id===t.accountId);
        const tm=typeMap[t.type]||{label:t.type,cls:'badge-muted',icon:'·'};
        return `<tr>
          <td>${_fmtDateTime(t.deletedAt)}</td>
          <td>${new Date(t.date+'T00:00:00').toLocaleDateString('pt-BR')}</td>
          <td>${acc?acc.name:'?'}</td>
          <td><span class="badge ${tm.cls}">${tm.icon} ${tm.label}</span></td>
          <td class="fw-bold">${_fmt(t.amount)}</td>
          <td>${t.reason}</td>
          <td><button class="btn btn-xs btn-success" onclick="Audit.restoreTransaction('${t.id}')">♻️ Restaurar</button></td>
        </tr>`;
      }).join('')}</tbody>
    </table>
    <p class="form-hint" style="margin-top:10px">⚠️ Restaurar uma movimentação <strong>não</strong> reaplica o efeito no saldo automaticamente. Após restaurar, registre o ajuste de saldo manualmente se necessário, ou verifique com o Recalculador (aba Ferramentas).</p>`;
  }

  async function restoreTransaction(id){
    await Storage.restoreDeleted('transactions', id);
    await Storage.logAudit({
      action:'update', entity:'transaction', entityId:id,
      before:{deletedAt:'(na lixeira)'}, after:{deletedAt:null},
      description:`Movimentação restaurada da Lixeira.`,
    });
    App.toast('Movimentação restaurada. Verifique o saldo da conta.','success');
    await renderTrash();
    await Dashboard.render();
  }

  return { render, renderTrash, restoreTransaction };
})();
