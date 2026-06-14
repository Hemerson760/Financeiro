/**
 * accounts.js — versão async para Firebase (corrigido)
 */
const Accounts = (() => {
  function _fmt(v){return Utils.fmtMoney(v);}

  async function render() {
    const container=document.getElementById('accounts-list'); if(!container)return;
    const accounts=await Storage.getAccounts(true);
    if(accounts.length===0){container.innerHTML='<p class="empty-state">Nenhuma conta cadastrada. Clique em "Nova Conta" para começar.</p>';return;}
    const rows=await Promise.all(accounts.map(async acc=>{
      const loans=await Storage.getLoansByAccount(acc.id);
      const insts=(await Promise.all(loans.map(l=>Storage.getInstallmentsByLoan(l.id)))).flat();
      // Valor Emprestado = valor efetivamente RETIRADO (totalWithdrawn),
      // não o valor total a receber (totalAmount), que pode incluir juros/acréscimo.
      const totalLent=loans.reduce((s,l)=>s+Number((l.totalWithdrawn!=null?l.totalWithdrawn:l.totalAmount)||0),0);
      const recovered=insts.filter(i=>i.status==='paid').reduce((s,i)=>s+Number(i.paidAmount||i.amount||0),0);
      return `<div class="account-card ${!acc.active?'archived':''}">
        <div class="account-card-header">
          <div class="account-avatar">${acc.name.charAt(0).toUpperCase()}</div>
          <div class="account-info">
            <h3 class="account-name">${acc.name}</h3>
            <p class="account-owner">Responsável: ${acc.owner}</p>
            ${acc.description?`<p class="account-desc">${acc.description}</p>`:''}
          </div>
          ${!acc.active?'<span class="badge badge-muted">Arquivada</span>':''}
        </div>
        <div class="account-stats">
          <div class="stat"><span class="stat-label">Saldo Atual</span><span class="stat-value text-success">${_fmt(acc.balance)}</span></div>
          <div class="stat"><span class="stat-label">Saldo Inicial</span><span class="stat-value">${_fmt(acc.initialBalance)}</span></div>
          <div class="stat"><span class="stat-label">Total Emprestado</span><span class="stat-value text-warning">${_fmt(totalLent)}</span></div>
          <div class="stat"><span class="stat-label">Recuperado</span><span class="stat-value text-primary">${_fmt(recovered)}</span></div>
        </div>
        <div class="account-actions">
          <button class="btn btn-sm btn-ghost" onclick="Accounts.openModal('${acc.id}')">✏️ Editar</button>
          ${acc.active
            ?`<button class="btn btn-sm btn-ghost" onclick="Accounts.archive('${acc.id}')">📦 Arquivar</button>`
            :`<button class="btn btn-sm btn-ghost" onclick="Accounts.restore('${acc.id}')">♻️ Restaurar</button>`}
          <button class="btn btn-sm btn-danger-ghost" onclick="Accounts.confirmDelete('${acc.id}')">🗑️ Excluir</button>
        </div>
      </div>`;
    }));
    container.innerHTML=rows.join('');
  }

  // ── CORREÇÃO: openModal agora usa getElementById corretamente ─────────────
  async function openModal(id) {
    const acc = (id && id !== 'null' && id !== '') ? await Storage.getAccountById(id) : null;
    const modal=document.getElementById('modal-overlay');
    modal.innerHTML=`<div class="modal">
      <div class="modal-header">
        <h2>${acc?'Editar Conta':'Nova Conta'}</h2>
        <button class="modal-close" onclick="App.closeModal()">✕</button>
      </div>
      <div class="modal-body">
        <div class="form-group">
          <label>Nome da Conta *</label>
          <input id="acc-name" type="text" class="input" value="${acc?acc.name:''}" placeholder="Ex: Hemerson">
        </div>
        <div class="form-group">
          <label>Responsável *</label>
          <input id="acc-owner" type="text" class="input" value="${acc?acc.owner:''}" placeholder="Nome do responsável">
        </div>
        <div class="form-group">
          <label>Descrição</label>
          <input id="acc-desc" type="text" class="input" value="${acc?(acc.description||''):''}" placeholder="Opcional">
        </div>
        <div class="form-group">
          <label>Saldo Inicial</label>
          <input id="acc-balance" type="text" inputmode="decimal" class="input money-input"
            value="${acc?Number(acc.initialBalance).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2}):''}" placeholder="0,00" ${acc?'readonly':''}>
          ${acc?'<small class="form-hint">Para ajustar o saldo, registre uma movimentação de entrada ou saída.</small>':''}
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-ghost" onclick="App.closeModal()">Cancelar</button>
        <button class="btn btn-primary" onclick="Accounts.save('${acc?acc.id:''}')">Salvar</button>
      </div>
    </div>`;
    modal.classList.remove('hidden');
    Utils.initMoneyInputs(modal);
  }

  async function save(id) {
    const name=document.getElementById('acc-name').value.trim();
    const owner=document.getElementById('acc-owner').value.trim();
    const desc=document.getElementById('acc-desc').value.trim();
    const balanceEl=document.getElementById('acc-balance');
    const balance=Utils.getMoneyValue(balanceEl);
    if(!name||!owner)return App.toast('Preencha nome e responsável.','error');
    if((!id||id==='')&&balance<=0&&balanceEl.value.trim()==='')return App.toast('Informe o saldo inicial.','error');
    if(id&&id!==''){
      const before=await Storage.getAccountById(id);
      const after=await Storage.saveAccount({id,name,owner,description:desc});
      await Storage.logAudit({
        action:'update', entity:'account', entityId:id,
        before, after:{...before, name, owner, description:desc},
        description:`Conta "${before?before.name:id}" editada.`,
      });
    } else {
      const after=await Storage.saveAccount({name,owner,description:desc,initialBalance:balance});
      await Storage.logAudit({
        action:'create', entity:'account', entityId:after.id,
        before:null, after,
        description:`Nova conta "${name}" criada com saldo inicial ${Utils.fmtMoney(balance)}.`,
      });
    }
    App.closeModal();
    App.toast('Conta salva com sucesso!','success');
    await render();
    await Dashboard.render();
  }

  async function archive(id){
    const before=await Storage.getAccountById(id);
    await Storage.archiveAccount(id);
    await Storage.logAudit({
      action:'update', entity:'account', entityId:id,
      before, after:{...before, active:false},
      description:`Conta "${before?before.name:id}" arquivada.`,
    });
    App.toast('Conta arquivada.','info');await render();await Dashboard.render();
  }
  async function restore(id){
    const before=await Storage.getAccountById(id);
    await Storage.saveAccount({id,active:true});
    await Storage.logAudit({
      action:'update', entity:'account', entityId:id,
      before, after:{...before, active:true},
      description:`Conta "${before?before.name:id}" restaurada.`,
    });
    App.toast('Conta restaurada.','success');await render();await Dashboard.render();
  }

  async function confirmDelete(id) {
    const acc=await Storage.getAccountById(id); if(!acc)return;
    const txs=await Storage.getTransactionsByAccount(id);
    const loans=await Storage.getLoansByAccount(id);
    const modal=document.getElementById('modal-overlay');
    modal.innerHTML=`<div class="modal modal-sm">
      <div class="modal-header"><h2>Excluir Conta</h2><button class="modal-close" onclick="App.closeModal()">✕</button></div>
      <div class="modal-body">
        <p>Tem certeza que deseja excluir a conta <strong>${acc.name}</strong>?</p>
        <div style="margin-top:8px;padding:10px;background:var(--surface-2);border-radius:6px;font-size:13px">
          <div>Movimentações vinculadas: <strong>${txs.length}</strong></div>
          <div>Empréstimos vinculados: <strong>${loans.length}</strong></div>
        </div>
        <p class="text-danger" style="margin-top:8px">Esta ação removerá também todas as transações e empréstimos associados.</p>
      </div>
      <div class="modal-footer">
        <button class="btn btn-ghost" onclick="App.closeModal()">Cancelar</button>
        <button class="btn btn-danger" onclick="Accounts.remove('${id}')">Excluir</button>
      </div>
    </div>`;
    modal.classList.remove('hidden');
  }

  async function remove(id) {
    const before=await Storage.getAccountById(id);
    const txs=await Storage.getTransactionsByAccount(id);
    const loans=await Storage.getLoansByAccount(id);

    await Storage.deleteAccount(id);
    for(const t of txs) await Storage.deleteTransaction(t.id);
    for(const l of loans) await Storage.deleteLoan(l.id);

    await Storage.logAudit({
      action:'delete', entity:'account', entityId:id,
      before:{account:before, transactionsCount:txs.length, loansCount:loans.length}, after:null,
      description:`Conta "${before?before.name:id}" excluída, junto com ${txs.length} movimentação(ões) e ${loans.length} empréstimo(s).`,
    });

    App.closeModal(); App.toast('Conta excluída.','info'); await render(); await Dashboard.render();
  }


  return {render,openModal,save,archive,restore,confirmDelete,remove};
})();
