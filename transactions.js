/**
 * transactions.js — versão corrigida
 * Correções:
 * 1. Excluir movimentação agora estorna o saldo automaticamente
 * 2. Corrigido bug de duplicação de transações ao pagar parcelas
 * 3. Adicionado campo "Valor a Devolver" diferente do valor retirado
 * 4. Adicionada opção de editar movimentações
 */
const Transactions = (() => {
  function _fmt(v){return Utils.fmtMoney(v);}
  function _fmtDate(d){if(!d)return '—';return new Date(d+'T00:00:00').toLocaleDateString('pt-BR');}

  // ── seleção em massa (item 8/9) ──────────────────────────────────────────
  // Conjunto de IDs de movimentações selecionadas na aba "Movimentações".
  const _selected = new Set();

  function _generateInstallments(loanId,totalReturn,count,firstDate,freq,accountId){
    const insts=[]; let current=new Date(firstDate+'T00:00:00');
    const each=Math.floor((totalReturn/count)*100)/100;
    const last=Math.round((totalReturn-each*(count-1))*100)/100;
    for(let i=1;i<=count;i++){
      insts.push({loanId,accountId,number:i,total:count,amount:i===count?last:each,dueDate:current.toISOString().slice(0,10),status:'pending',paidAt:null,paidAmount:null,note:''});
      const d=new Date(current);
      if(freq==='monthly')d.setMonth(d.getMonth()+1);
      else if(freq==='biweekly')d.setDate(d.getDate()+15);
      else if(freq==='weekly')d.setDate(d.getDate()+7);
      else d.setMonth(d.getMonth()+1);
      current=d;
    }
    return insts;
  }

  // ── NOVA MOVIMENTAÇÃO ────────────────────────────────────────────────────
  async function openModal() {
    const accounts=await Storage.getAccounts();
    if(accounts.length===0)return App.toast('Cadastre ao menos uma conta antes.','error');
    const modal=document.getElementById('modal-overlay');
    modal.innerHTML=`<div class="modal modal-lg">
      <div class="modal-header"><h2>Nova Movimentação</h2><button class="modal-close" onclick="App.closeModal()">✕</button></div>
      <div class="modal-body">
        <div class="form-row">
          <div class="form-group"><label>Conta *</label>
            <select id="tx-account" class="input">
              <option value="">Selecione...</option>
              ${accounts.map(a=>`<option value="${a.id}">${a.name} (${_fmt(a.balance)})</option>`).join('')}
            </select>
          </div>
          <div class="form-group"><label>Tipo *</label>
            <select id="tx-type" class="input" onchange="Transactions._onTypeChange()">
              <option value="income">💰 Entrada</option>
              <option value="expense">💸 Saída Definitiva</option>
              <option value="loan">🔄 Retirada com Devolução</option>
            </select>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>Data *</label><input id="tx-date" type="date" class="input" value="${new Date().toISOString().slice(0,10)}"></div>
          <div class="form-group"><label>Valor Retirado/Entrada *</label><input id="tx-amount" type="text" inputmode="decimal" class="input money-input" placeholder="0,00" oninput="Transactions._previewInstallments()"></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>Quem realizou *</label><input id="tx-who" type="text" class="input" placeholder="Nome de quem retirou/depositou"></div>
          <div class="form-group"><label>Motivo *</label><input id="tx-reason" type="text" class="input" placeholder="Ex: Compra de notebook"></div>
        </div>
        <div class="form-group"><label>Observações</label><textarea id="tx-obs" class="input" rows="2" placeholder="Opcional"></textarea></div>

        <!-- seção de parcelamento -->
        <div id="loan-section" class="hidden loan-section">
          <div class="section-divider">Configuração da Devolução</div>

          <!-- NOVO: valor a devolver pode ser diferente do retirado -->
          <div class="form-group" style="background:var(--surface-2);border:1px solid var(--border);border-radius:var(--radius-sm);padding:12px;margin-bottom:8px">
            <label>💡 Valor Total a Devolver</label>
            <input id="loan-return-amount" type="text" inputmode="decimal" class="input money-input" placeholder="Deixe em branco para usar o mesmo valor retirado" oninput="Transactions._previewInstallments()">
            <small class="form-hint">Se houver acréscimo ou juros, informe o valor total a devolver. Caso contrário, deixe em branco.</small>
          </div>

          <div class="form-row">
            <div class="form-group"><label>Quantidade de Parcelas *</label><input id="loan-count" type="number" class="input" min="1" value="1" oninput="Transactions._previewInstallments()"></div>
            <div class="form-group"><label>Data da 1ª Parcela *</label><input id="loan-first" type="date" class="input" value="${new Date().toISOString().slice(0,10)}"></div>
          </div>
          <div class="form-group"><label>Periodicidade</label>
            <select id="loan-freq" class="input">
              <option value="monthly">Mensal</option>
              <option value="biweekly">Quinzenal</option>
              <option value="weekly">Semanal</option>
            </select>
          </div>
          <div id="installments-preview" class="installments-preview"></div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-ghost" onclick="App.closeModal()">Cancelar</button>
        <button class="btn btn-primary" onclick="Transactions.save()">Registrar</button>
      </div>
    </div>`;
    modal.classList.remove('hidden');
    Utils.initMoneyInputs(modal);
    _onTypeChange();
  }

  function _onTypeChange(){
    const type=document.getElementById('tx-type')?.value;
    const sec=document.getElementById('loan-section');
    if(!sec)return;
    if(type==='loan'){sec.classList.remove('hidden');_previewInstallments();}
    else sec.classList.add('hidden');
  }

  function _previewInstallments(){
    const withdrawn=Utils.getMoneyValue(document.getElementById('tx-amount'));
    const returnOverride=Utils.getMoneyValue(document.getElementById('loan-return-amount'));
    const amount=returnOverride>0?returnOverride:withdrawn;
    const count=parseInt(document.getElementById('loan-count')?.value)||1;
    const box=document.getElementById('installments-preview');
    if(!box||!amount||amount<=0)return;
    const each=Math.floor((amount/count)*100)/100;
    const last=Math.round((amount-each*(count-1))*100)/100;
    const diff=returnOverride>0&&returnOverride!==withdrawn?` (acréscimo de ${_fmt(returnOverride-withdrawn)})`:'';
    let html=`<div class="preview-header">Prévia das ${count} parcelas · Total a devolver: ${_fmt(amount)}${diff}</div><div class="preview-grid">`;
    for(let i=1;i<=Math.min(count,12);i++)html+=`<div class="preview-chip">P${i}: ${_fmt(i===count?last:each)}</div>`;
    if(count>12)html+=`<div class="preview-chip muted">+${count-12} mais...</div>`;
    html+='</div>'; box.innerHTML=html;
  }

  async function save(){
    const accountId=document.getElementById('tx-account').value;
    const type=document.getElementById('tx-type').value;
    const date=document.getElementById('tx-date').value;
    const amount=Utils.getMoneyValue(document.getElementById('tx-amount'));
    const who=document.getElementById('tx-who').value.trim();
    const reason=document.getElementById('tx-reason').value.trim();
    const obs=document.getElementById('tx-obs').value.trim();

    if(!accountId||!date||amount<=0||!who||!reason)
      return App.toast('Preencha todos os campos obrigatórios.','error');

    const acc=await Storage.getAccountById(accountId);
    if((type==='expense'||type==='loan')&&amount>acc.balance){
      if(!confirm(`⚠️ O valor ${_fmt(amount)} é maior que o saldo atual (${_fmt(acc.balance)}).\n\nDeseja continuar mesmo assim?`))return;
    }

    App.toast('Salvando...','info');

    // salva transação principal
    const tx=await Storage.saveTransaction({accountId,type,date,amount,who,reason,obs});

    // atualiza saldo
    if(type==='income') await Storage.updateAccountBalance(accountId, amount);
    if(type==='expense')await Storage.updateAccountBalance(accountId,-amount);
    if(type==='loan'){
      await Storage.updateAccountBalance(accountId,-amount);

      const count=parseInt(document.getElementById('loan-count').value)||1;
      const firstDate=document.getElementById('loan-first').value;
      const freq=document.getElementById('loan-freq').value;
      const returnOverride=Utils.getMoneyValue(document.getElementById('loan-return-amount'));
      const totalReturn=returnOverride>0?returnOverride:amount;

      if(!firstDate)return App.toast('Informe a data da primeira parcela.','error');

      const loan=await Storage.saveLoan({
        accountId,transactionId:tx.id,reason,who,obs,date,
        totalWithdrawn:amount,   // valor retirado
        totalAmount:totalReturn, // valor a devolver (pode ser maior)
        paidAmount:0,count,freq,firstDate,status:'open'
      });
      const insts=_generateInstallments(loan.id,totalReturn,count,firstDate,freq,accountId);
      await Storage.saveInstallments(insts);
    }

    App.closeModal();
    App.toast('Movimentação registrada!','success');

    // ── auditoria: registro de criação ──
    await Storage.logAudit({
      action:'create', entity:'transaction', entityId:tx.id,
      before:null, after:tx,
      description:`Nova movimentação: ${typeMapLabel(type)} de ${_fmt(amount)} (${reason})`,
    });

    await render();
    await Dashboard.render();
  }

  /** Helper para descrição legível do tipo de movimentação na auditoria. */
  function typeMapLabel(type){
    return {income:'Entrada', expense:'Saída', loan:'Retirada c/ Dev.'}[type] || type;
  }

  // ── LISTAR MOVIMENTAÇÕES ─────────────────────────────────────────────────
  async function render(){
    const container=document.getElementById('transactions-list'); if(!container)return;
    const txs=await Storage.getTransactions();
    const accounts=await Storage.getAccounts(true);
    const filterAcc=document.getElementById('filter-tx-account')?.value||'';
    const filterType=document.getElementById('filter-tx-type')?.value||'';
    const filterFrom=document.getElementById('filter-tx-from')?.value||'';
    const filterTo=document.getElementById('filter-tx-to')?.value||'';
    const search=document.getElementById('filter-tx-search')?.value?.toLowerCase()||'';

    let data=[...txs].sort((a,b)=>b.date.localeCompare(a.date));
    if(filterAcc) data=data.filter(t=>t.accountId===filterAcc);
    if(filterType)data=data.filter(t=>t.type===filterType);
    if(filterFrom)data=data.filter(t=>t.date>=filterFrom);
    if(filterTo)  data=data.filter(t=>t.date<=filterTo);
    if(search)    data=data.filter(t=>t.reason.toLowerCase().includes(search)||t.who.toLowerCase().includes(search));

    // remove da seleção quaisquer IDs que não estejam mais na lista filtrada
    // (evita "selecionados fantasmas" ao trocar filtros)
    const visibleIds = new Set(data.map(t=>t.id));
    for(const id of [..._selected]) if(!visibleIds.has(id)) _selected.delete(id);

    // ── resumo financeiro das movimentações (item 6.4) ──
    const summaryBox=document.getElementById('transactions-summary');
    if(summaryBox){
      const totalIn=data.filter(t=>t.type==='income').reduce((s,t)=>s+Number(t.amount||0),0);
      const totalOut=data.filter(t=>t.type==='expense'||t.type==='loan').reduce((s,t)=>s+Number(t.amount||0),0);
      const net=totalIn-totalOut;

      let selectionHtml='';
      if(_selected.size>0){
        const selData=data.filter(t=>_selected.has(t.id));
        const selTotal=selData.reduce((s,t)=>s+Number(t.amount||0)*(t.type==='income'?1:-1),0);
        selectionHtml=`
          <div class="kpi-card"><div class="kpi-label">Selecionadas</div><div class="kpi-value text-primary">${_selected.size}</div></div>
          <div class="kpi-card"><div class="kpi-label">Valor Total Selecionado</div><div class="kpi-value ${selTotal>=0?'text-success':'text-danger'}">${_fmt(selTotal)}</div></div>`;
      }

      summaryBox.innerHTML=`<div class="card" style="margin-bottom:16px">
        <div class="kpi-grid" style="margin-bottom:0">
          <div class="kpi-card"><div class="kpi-label">Movimentações</div><div class="kpi-value">${data.length}</div></div>
          <div class="kpi-card"><div class="kpi-label">Total de Entradas</div><div class="kpi-value text-success">${_fmt(totalIn)}</div></div>
          <div class="kpi-card"><div class="kpi-label">Total de Saídas</div><div class="kpi-value text-danger">${_fmt(totalOut)}</div></div>
          <div class="kpi-card"><div class="kpi-label">Saldo Líquido</div><div class="kpi-value ${net>=0?'text-success':'text-danger'}">${_fmt(net)}</div></div>
          ${selectionHtml}
        </div>
        ${_selected.size>0?`<div style="margin-top:12px"><button class="btn btn-sm btn-danger" onclick="Transactions.confirmBulkDelete()">🗑️ Excluir ${_selected.size} selecionada(s)</button> <button class="btn btn-sm btn-ghost" onclick="Transactions.clearSelection()">Limpar seleção</button></div>`:''}
      </div>`;
    }

    if(data.length===0){container.innerHTML='<p class="empty-state">Nenhuma movimentação encontrada com os filtros selecionados.</p>';return;}

    const typeMap={
      income: {label:'Entrada',         cls:'badge-success',icon:'↑'},
      expense:{label:'Saída',            cls:'badge-danger', icon:'↓'},
      loan:   {label:'Retirada c/ Dev.', cls:'badge-warning',icon:'⇄'},
    };

    const allSelected = data.length>0 && data.every(t=>_selected.has(t.id));

    const renderHeader = () => `<tr>
        <th style="width:32px"><input type="checkbox" id="tx-select-all" ${allSelected?'checked':''} onchange="Transactions.toggleSelectAll(this.checked)"></th>
        <th>Data</th><th>Conta</th><th>Tipo</th><th>Valor</th><th>Quem</th><th>Motivo</th><th>Ações</th>
      </tr>`;

    const renderRow = (t) => {
      const acc=accounts.find(a=>a.id===t.accountId);
      const tm=typeMap[t.type]||{label:t.type,cls:'badge-muted',icon:'·'};
      const sign=t.type==='income'?'+':'-';
      const valCls=t.type==='income'?'text-success':'text-danger';
      const checked=_selected.has(t.id)?'checked':'';
      return `<tr>
          <td><input type="checkbox" class="tx-row-select" data-id="${t.id}" ${checked} onchange="Transactions.toggleSelect('${t.id}',this.checked)"></td>
          <td>${_fmtDate(t.date)}</td>
          <td>${acc?acc.name:'?'}</td>
          <td><span class="badge ${tm.cls}">${tm.icon} ${tm.label}</span></td>
          <td class="${valCls} fw-bold">${sign}${_fmt(t.amount)}</td>
          <td>${t.who}</td>
          <td title="${t.obs||''}">${t.reason}</td>
          <td style="display:flex;gap:4px">
            <button class="btn btn-xs btn-ghost" onclick="Transactions.openEditModal('${t.id}')" title="Editar">✏️</button>
            ${(t.type==='expense'&&!t.loanId)?`<button class="btn btn-xs btn-ghost" onclick="Transactions.openConvertToLoan('${t.id}')" title="Transformar em Empréstimo">🔄</button>`:''}
            <button class="btn btn-xs btn-danger-ghost" onclick="Transactions.confirmDelete('${t.id}')" title="Excluir">🗑️</button>
          </td>
        </tr>`;
    };

    // Virtualização ativa apenas com mais de 100 registros visíveis (item 16)
    Virtualize.renderTable({ container, items: data, rowHeight: 45, renderHeader, renderRow, threshold: 100 });
  }

  // ── funções de seleção em massa ──────────────────────────────────────────
  function toggleSelect(id, checked){
    if(checked) _selected.add(id); else _selected.delete(id);
    render();
  }

  function toggleSelectAll(checked){
    // seleciona/desseleciona todas as linhas atualmente visíveis (filtradas)
    document.querySelectorAll('.tx-row-select').forEach(cb=>{
      const id=cb.dataset.id;
      if(checked) _selected.add(id); else _selected.delete(id);
    });
    render();
  }

  function clearSelection(){
    _selected.clear();
    render();
  }

  async function confirmBulkDelete(){
    const txs=await Storage.getTransactions();
    const selData=txs.filter(t=>_selected.has(t.id));
    if(selData.length===0)return;
    const total=selData.reduce((s,t)=>s+Number(t.amount||0)*(t.type==='income'?1:-1),0);

    const modal=document.getElementById('modal-overlay');
    modal.innerHTML=`<div class="modal modal-sm">
      <div class="modal-header"><h2>Excluir Movimentações</h2><button class="modal-close" onclick="App.closeModal()">✕</button></div>
      <div class="modal-body">
        <p>Excluir <strong>${selData.length}</strong> movimentação(ões) selecionada(s)?</p>
        <div style="margin-top:8px;padding:10px;background:var(--surface-2);border-radius:6px;font-size:13px">
          <div>Quantidade: <strong>${selData.length}</strong></div>
          <div>Valor líquido afetado: <strong class="${total>=0?'text-success':'text-danger'}">${_fmt(total)}</strong></div>
        </div>
        <p class="text-success" style="margin-top:8px;font-size:13px">✅ O saldo de cada conta afetada será estornado automaticamente.</p>
        <p class="text-danger" style="margin-top:4px;font-size:13px">⚠️ Movimentações vinculadas a parcelas de empréstimo (pagamentos) também serão removidas, e a parcela voltará para "Pendente".</p>
      </div>
      <div class="modal-footer">
        <button class="btn btn-ghost" onclick="App.closeModal()">Cancelar</button>
        <button class="btn btn-danger" onclick="Transactions.executeBulkDelete()">Excluir Todas</button>
      </div>
    </div>`;
    modal.classList.remove('hidden');
  }

  async function executeBulkDelete(){
    const ids=[..._selected];
    const txs=await Storage.getTransactions();

    for(const id of ids){
      const t=txs.find(tx=>tx.id===id);
      if(!t)continue;

      // estorna saldo
      if(t.type==='income') await Storage.updateAccountBalance(t.accountId,-t.amount);
      if(t.type==='expense')await Storage.updateAccountBalance(t.accountId, t.amount);
      if(t.type==='loan')   await Storage.updateAccountBalance(t.accountId, t.amount);

      // se for pagamento de parcela, devolve a parcela para "pendente"
      if(t.instId){
        const insts=await Storage.getInstallments();
        const inst=insts.find(i=>i.id===t.instId);
        if(inst && inst.status==='paid'){
          await Storage.saveInstallment({...inst,status:'pending',paidAt:null,paidAmount:null,note:''});
        }
      }

      // soft delete: vai para a Lixeira
      const before=await Storage.softDelete('transactions', id);
      await Storage.logAudit({
        action:'delete', entity:'transaction', entityId:id,
        before, after:null,
        description:`Exclusão em massa: ${before?_fmt(before.amount):''} - ${before?before.reason:''}`,
      });
    }

    _selected.clear();
    App.closeModal();
    App.toast(`${ids.length} movimentação(ões) excluída(s) e saldo estornado. Disponíveis na Lixeira.`,'info');
    await render();
    await Dashboard.render();
  }

  // ── EDITAR MOVIMENTAÇÃO ──────────────────────────────────────────────────
  async function openEditModal(id){
    const txs=await Storage.getTransactions();
    const t=txs.find(tx=>tx.id===id); if(!t)return;
    const accounts=await Storage.getAccounts();
    const modal=document.getElementById('modal-overlay');
    modal.innerHTML=`<div class="modal modal-lg">
      <div class="modal-header"><h2>Editar Movimentação</h2><button class="modal-close" onclick="App.closeModal()">✕</button></div>
      <div class="modal-body">
        <div class="form-group" style="background:#FEF3C7;border:1px solid #F59E0B;border-radius:6px;padding:10px;margin-bottom:4px">
          <p style="font-size:13px;color:#92400E;">⚠️ Ao salvar, o saldo será recalculado automaticamente com base na diferença de valores.</p>
        </div>
        <div class="form-row">
          <div class="form-group"><label>Conta</label>
            <select id="edit-account" class="input">
              ${accounts.map(a=>`<option value="${a.id}" ${a.id===t.accountId?'selected':''}>${a.name}</option>`).join('')}
            </select>
          </div>
          <div class="form-group"><label>Tipo</label>
            <select id="edit-type" class="input">
              <option value="income"  ${t.type==='income' ?'selected':''}>💰 Entrada</option>
              <option value="expense" ${t.type==='expense'?'selected':''}>💸 Saída Definitiva</option>
              <option value="loan"    ${t.type==='loan'   ?'selected':''}>🔄 Retirada com Devolução</option>
            </select>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>Data *</label><input id="edit-date" type="date" class="input" value="${t.date}"></div>
          <div class="form-group"><label>Valor *</label><input id="edit-amount" type="text" inputmode="decimal" class="input money-input" value="${Number(t.amount).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})}"></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>Quem realizou</label><input id="edit-who" type="text" class="input" value="${t.who}"></div>
          <div class="form-group"><label>Motivo</label><input id="edit-reason" type="text" class="input" value="${t.reason}"></div>
        </div>
        <div class="form-group"><label>Observações</label><textarea id="edit-obs" class="input" rows="2">${t.obs||''}</textarea></div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-ghost" onclick="App.closeModal()">Cancelar</button>
        <button class="btn btn-primary" onclick="Transactions.saveEdit('${id}',${t.amount},'${t.type}','${t.accountId}')">Salvar Alterações</button>
      </div>
    </div>`;
    modal.classList.remove('hidden');
    Utils.initMoneyInputs(modal);
  }

  async function saveEdit(id, oldAmount, oldType, oldAccountId){
    const newAccountId=document.getElementById('edit-account').value;
    const newType=document.getElementById('edit-type').value;
    const newDate=document.getElementById('edit-date').value;
    const newAmount=Utils.getMoneyValue(document.getElementById('edit-amount'));
    const newWho=document.getElementById('edit-who').value.trim();
    const newReason=document.getElementById('edit-reason').value.trim();
    const newObs=document.getElementById('edit-obs').value.trim();

    if(!newDate||newAmount<=0||!newWho||!newReason)
      return App.toast('Preencha todos os campos obrigatórios.','error');

    // captura estado anterior completo para auditoria
    const txsBefore=await Storage.getTransactions();
    const before=txsBefore.find(t=>t.id===id);

    // estorna o efeito antigo no saldo
    if(oldType==='income') await Storage.updateAccountBalance(oldAccountId,-oldAmount);
    if(oldType==='expense')await Storage.updateAccountBalance(oldAccountId, oldAmount);
    if(oldType==='loan')   await Storage.updateAccountBalance(oldAccountId, oldAmount);

    // aplica o novo efeito no saldo
    if(newType==='income') await Storage.updateAccountBalance(newAccountId, newAmount);
    if(newType==='expense')await Storage.updateAccountBalance(newAccountId,-newAmount);
    if(newType==='loan')   await Storage.updateAccountBalance(newAccountId,-newAmount);

    // salva transação atualizada
    const after={id,accountId:newAccountId,type:newType,date:newDate,amount:newAmount,who:newWho,reason:newReason,obs:newObs};
    await Storage.saveTransaction(after);

    // ── auditoria: registro de edição (antes/depois) ──
    await Storage.logAudit({
      action:'update', entity:'transaction', entityId:id,
      before, after,
      description:`Movimentação editada: valor ${_fmt(oldAmount)} → ${_fmt(newAmount)}`,
    });

    App.closeModal();
    App.toast('Movimentação atualizada!','success');
    await render();
    await Dashboard.render();
  }

  // ── EXCLUIR — agora estorna o saldo ─────────────────────────────────────
  async function confirmDelete(id){
    const txs=await Storage.getTransactions();
    const t=txs.find(tx=>tx.id===id); if(!t)return;
    const modal=document.getElementById('modal-overlay');
    modal.innerHTML=`<div class="modal modal-sm">
      <div class="modal-header"><h2>Excluir Movimentação</h2><button class="modal-close" onclick="App.closeModal()">✕</button></div>
      <div class="modal-body">
        <p>Deseja excluir esta movimentação?</p>
        <p style="margin-top:8px;padding:10px;background:var(--surface-2);border-radius:6px;font-size:13px">
          <strong>${t.reason}</strong> · ${_fmt(t.amount)} · ${_fmtDate(t.date)}
        </p>
        <p class="text-success" style="margin-top:8px;font-size:13px">✅ O saldo será estornado automaticamente.</p>
      </div>
      <div class="modal-footer">
        <button class="btn btn-ghost" onclick="App.closeModal()">Cancelar</button>
        <button class="btn btn-danger" onclick="Transactions.remove('${id}')">Excluir e Estornar</button>
      </div>
    </div>`;
    modal.classList.remove('hidden');
  }

  async function remove(id){
    const txs=await Storage.getTransactions();
    const t=txs.find(tx=>tx.id===id);
    if(t){
      // estorna o saldo automaticamente
      if(t.type==='income') await Storage.updateAccountBalance(t.accountId,-t.amount);
      if(t.type==='expense')await Storage.updateAccountBalance(t.accountId, t.amount);
      if(t.type==='loan')   await Storage.updateAccountBalance(t.accountId, t.amount);
    }
    // soft delete: o registro vai para a Lixeira e pode ser restaurado
    const before=await Storage.softDelete('transactions', id);
    await Storage.logAudit({
      action:'delete', entity:'transaction', entityId:id,
      before, after:null,
      description:`Movimentação excluída (movida para a lixeira): ${before?_fmt(before.amount):''} - ${before?before.reason:''}`,
    });
    App.closeModal();
    App.toast('Movimentação excluída e saldo estornado. Disponível na Lixeira.','info');
    await render();
    await Dashboard.render();
  }

  // ── EMPRÉSTIMOS ──────────────────────────────────────────────────────────
  async function renderLoans(){
    const container=document.getElementById('loans-list'); if(!container)return;
    const loans=await Storage.getLoans();
    const accounts=await Storage.getAccounts(true);
    const installmentsAll=await Storage.getInstallments();
    const today=new Date().toISOString().slice(0,10);
    const filterAcc=document.getElementById('filter-loan-account')?.value||'';
    const filterSt=document.getElementById('filter-loan-status')?.value||'';
    const filterWho=document.getElementById('filter-loan-who')?.value||'';

    // pré-calcula dados de cada empréstimo (paid, pct, overdue, done, next)
    const enriched = loans.map(loan=>{
      const insts=installmentsAll.filter(i=>i.loanId===loan.id);
      const paid=insts.filter(i=>i.status==='paid').reduce((s,i)=>s+Number(i.paidAmount||i.amount),0);
      const pct=loan.totalAmount>0?Math.round((paid/loan.totalAmount)*100):0;
      const next=insts.filter(i=>i.status!=='paid').sort((a,b)=>a.dueDate.localeCompare(b.dueDate))[0];
      const overdue=insts.some(i=>i.status!=='paid'&&i.dueDate<today);
      const done=pct>=100;
      return {loan,insts,paid,pct,next,overdue,done};
    });

    // aplica filtros em conjunto
    let data=enriched;
    if(filterAcc) data=data.filter(e=>e.loan.accountId===filterAcc);
    if(filterWho) data=data.filter(e=>e.loan.who===filterWho);
    if(filterSt==='done')    data=data.filter(e=>e.done);
    if(filterSt==='open')    data=data.filter(e=>!e.done);
    if(filterSt==='overdue') data=data.filter(e=>e.overdue && !e.done);

    if(data.length===0){container.innerHTML='<p class="empty-state">Nenhum empréstimo encontrado com os filtros selecionados.</p>';return;}

    const rows=data.map(({loan,paid,pct,next,overdue,done})=>{
      const acc=accounts.find(a=>a.id===loan.accountId);

      let stBadge=`<span class="badge badge-warning">Em aberto</span>`;
      if(done)stBadge=`<span class="badge badge-success">Quitado</span>`;
      else if(overdue)stBadge=`<span class="badge badge-danger">Atrasado</span>`;

      // mostra valor retirado vs valor a devolver se forem diferentes
      const hasAccrual = loan.totalWithdrawn && loan.totalWithdrawn !== loan.totalAmount;

      return `<div class="loan-card">
        <div class="loan-header">
          <div>
            <h3>${loan.reason}</h3>
            <p class="text-muted">${acc?acc.name:'?'} · ${loan.who} · ${_fmtDate(loan.date)}</p>
          </div>
          <div>${stBadge}</div>
        </div>
        <div class="loan-stats">
          ${hasAccrual?`<div class="stat"><span class="stat-label">Valor Retirado</span><span class="stat-value">${_fmt(loan.totalWithdrawn)}</span></div>`:''}
          <div class="stat"><span class="stat-label">${hasAccrual?'Valor a Devolver':'Valor Total'}</span><span class="stat-value">${_fmt(loan.totalAmount)}</span></div>
          <div class="stat"><span class="stat-label">Pago</span><span class="stat-value text-success">${_fmt(paid)}</span></div>
          <div class="stat"><span class="stat-label">Restante</span><span class="stat-value text-danger">${_fmt(loan.totalAmount-paid)}</span></div>
          <div class="stat"><span class="stat-label">Quitado</span><span class="stat-value">${pct}%</span></div>
          ${next?`<div class="stat"><span class="stat-label">Próx. Venc.</span><span class="stat-value">${_fmtDate(next.dueDate)}</span></div>`:''}
        </div>
        <div class="progress-bar-wrap"><div class="progress-bar-fill" style="width:${pct}%"></div></div>
        <div class="loan-actions">
          <button class="btn btn-sm btn-primary" onclick="Transactions.openInstallments('${loan.id}')">📋 Ver Parcelas e Pagar</button>
          <button class="btn btn-sm btn-ghost" onclick="Transactions.openEditLoan('${loan.id}')">✏️ Editar</button>
          <button class="btn btn-sm btn-danger-ghost" onclick="Transactions.confirmDeleteLoan('${loan.id}')">🗑️ Excluir</button>
        </div>
      </div>`;
    });

    // ── resumo financeiro acima da lista (item 6.2) ──
    const summaryHtml = _buildLoanSummary(data, installmentsAll, today);
    container.innerHTML = summaryHtml + rows.join('');
  }

  /**
   * Constrói o bloco de resumo financeiro acima da lista de empréstimos.
   * Os valores respeitam os filtros já aplicados (recebe `data` já filtrado).
   */
  function _buildLoanSummary(data, installmentsAll, today){
    const count = data.length;
    const totalLent = data.reduce((s,{loan})=>s+Number((loan.totalWithdrawn!=null?loan.totalWithdrawn:loan.totalAmount)||0),0);
    const totalRecovered = data.reduce((s,{paid})=>s+paid,0);
    const totalToReceive = data.reduce((s,{loan})=>s+Number(loan.totalAmount||0),0);
    const totalPending = totalToReceive - totalRecovered;

    // parcelas relacionadas apenas aos empréstimos filtrados
    const loanIds = new Set(data.map(e=>e.loan.id));
    const relevantInsts = installmentsAll.filter(i=>loanIds.has(i.loanId));

    const overdueInsts = relevantInsts.filter(i=>i.status!=='paid'&&i.dueDate<today);
    const totalOverdue = overdueInsts.reduce((s,i)=>s+Number(i.amount||0),0);

    const futureInsts = relevantInsts.filter(i=>i.status!=='paid'&&i.dueDate>=today).sort((a,b)=>a.dueDate.localeCompare(b.dueDate));
    const nextDue = futureInsts[0];
    const totalUpcoming = futureInsts.reduce((s,i)=>s+Number(i.amount||0),0);

    return `<div class="card" style="margin-bottom:16px">
      <div class="kpi-grid" style="margin-bottom:0">
        <div class="kpi-card"><div class="kpi-label">Empréstimos</div><div class="kpi-value">${count}</div></div>
        <div class="kpi-card"><div class="kpi-label">Valor Emprestado</div><div class="kpi-value text-warning">${_fmt(totalLent)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Recuperado</div><div class="kpi-value text-success">${_fmt(totalRecovered)}</div></div>
        <div class="kpi-card clickable-kpi" onclick="Transactions._filterByIndicator('pending')"><div class="kpi-label">Pendente</div><div class="kpi-value text-primary">${_fmt(totalPending)}</div></div>
        <div class="kpi-card clickable-kpi" onclick="Transactions._filterByIndicator('overdue')"><div class="kpi-label">Atrasado</div><div class="kpi-value text-danger">${_fmt(totalOverdue)}</div></div>
        <div class="kpi-card clickable-kpi" onclick="Transactions._filterByIndicator('next')"><div class="kpi-label">Próximo Vencimento</div><div class="kpi-value">${nextDue?_fmt(nextDue.amount):'—'}</div></div>
        <div class="kpi-card"><div class="kpi-label">A Vencer</div><div class="kpi-value">${_fmt(totalUpcoming)}</div></div>
      </div>
    </div>`;
  }

  /**
   * Indicadores clicáveis (item 6.3).
   * "pending" -> mostra apenas empréstimos em aberto
   * "overdue" -> filtra status para "Atrasado"
   * "next"    -> também filtra para próximos vencimentos (usa status "open" como aproximação,
   *              já que parcelas individuais não têm filtro próprio na lista de empréstimos)
   */
  async function _filterByIndicator(kind){
    const statusSel=document.getElementById('filter-loan-status');
    if(!statusSel)return;
    if(kind==='pending') statusSel.value='open';
    if(kind==='overdue') statusSel.value='overdue';
    if(kind==='next')    statusSel.value='open';
    await renderLoans();
    App.toast(
      kind==='overdue' ? 'Mostrando empréstimos com parcelas atrasadas.' :
      kind==='next'    ? 'Mostrando empréstimos em aberto (verifique parcelas para o próximo vencimento).' :
                         'Mostrando empréstimos pendentes.',
      'info'
    );
  }

  // ── PARCELAS ─────────────────────────────────────────────────────────────
  async function openInstallments(loanId){
    const loan=await Storage.getLoanById(loanId);
    const insts=(await Storage.getInstallmentsByLoan(loanId)).sort((a,b)=>{
      // ordena por número principal, e sub-parcelas (.1, .2...) logo após a parcela-mãe
      const an=a.number, bn=b.number;
      if(an!==bn) return an-bn;
      return (a.subNumber||0)-(b.subNumber||0);
    });
    const today=new Date().toISOString().slice(0,10);
    const modal=document.getElementById('modal-overlay');
    modal.innerHTML=`<div class="modal modal-lg">
      <div class="modal-header">
        <h2>📋 Parcelas – ${loan.reason}</h2>
        <button class="modal-close" onclick="App.closeModal()">✕</button>
      </div>
      <div class="modal-body">
        <div style="background:var(--surface-2);border-radius:6px;padding:10px;margin-bottom:12px;font-size:13px;display:flex;gap:16px;flex-wrap:wrap">
          <span>💰 Retirado: <strong>${_fmt(loan.totalWithdrawn||loan.totalAmount)}</strong></span>
          <span>🔄 A devolver: <strong>${_fmt(loan.totalAmount)}</strong></span>
        </div>
        <table class="data-table">
          <thead><tr><th>#</th><th>Vencimento</th><th>Valor</th><th>Status</th><th>Pago em</th><th>Ações</th></tr></thead>
          <tbody>
          ${insts.map(inst=>{
            let st,stCls;
            const label = inst.subNumber ? `${inst.number}.${inst.subNumber}/${inst.total}` : `${inst.number}/${inst.total}`;
            if(inst.status==='paid'){st='Pago ✅';stCls='badge-success';}
            else if(inst.status==='partial'){st='Parcial ⚡';stCls='badge-warning';}
            else if(inst.dueDate<today){st='Atrasado ⚠️';stCls='badge-danger';}
            else{st='Pendente';stCls='badge-warning';}

            const valueCell = inst.status==='partial'
              ? `<strong>${_fmt(inst.amount)}</strong><br><span class="text-success" style="font-size:11px">Pago: ${_fmt(inst.paidAmount||0)} · Restante: ${_fmt((Number(inst.amount)||0)-(Number(inst.paidAmount)||0))}</span>`
              : `<strong>${_fmt(inst.amount)}</strong>`;

            return `<tr>
              <td><strong>${label}</strong>${inst.subNumber?` <span class="badge badge-muted" style="font-size:10px">restante</span>`:''}</td>
              <td>${_fmtDate(inst.dueDate)}</td>
              <td>${valueCell}</td>
              <td><span class="badge ${stCls}">${st}</span></td>
              <td>${inst.paidAt?_fmtDate(inst.paidAt):'—'}</td>
              <td>
                ${(inst.status==='pending'||inst.status==='overdue'||inst.status==='partial')
                  ?`<button class="btn btn-xs btn-success" onclick="Transactions.registerPayment('${inst.id}','${loanId}')">✔ Pagar</button>`
                  :`<button class="btn btn-xs btn-ghost" onclick="Transactions.undoPayment('${inst.id}','${loanId}')">↩ Desfazer</button>`}
              </td>
            </tr>`;
          }).join('')}
          </tbody>
        </table>
      </div>
      <div class="modal-footer"><button class="btn btn-ghost" onclick="App.closeModal()">Fechar</button></div>
    </div>`;
    modal.classList.remove('hidden');
  }

  async function registerPayment(instId,loanId){
    const insts=await Storage.getInstallments();
    const inst=insts.find(i=>i.id===instId); if(!inst)return;

    // valor ainda devido nesta parcela (considera pagamentos parciais anteriores)
    const alreadyPaid=Number(inst.paidAmount)||0;
    const remaining=Math.round((Number(inst.amount)-alreadyPaid)*100)/100;
    const label = inst.subNumber ? `${inst.number}.${inst.subNumber}/${inst.total}` : `${inst.number}/${inst.total}`;

    const modal=document.getElementById('modal-overlay');
    modal.innerHTML=`<div class="modal modal-sm">
      <div class="modal-header"><h2>Registrar Pagamento — Parcela ${label}</h2><button class="modal-close" onclick="Transactions.openInstallments('${loanId}')">✕</button></div>
      <div class="modal-body">
        <div style="background:var(--surface-2);border-radius:6px;padding:10px;font-size:13px">
          Valor devido nesta parcela: <strong>${_fmt(remaining)}</strong>
          ${alreadyPaid>0?`<br>Já pago anteriormente: <strong class="text-success">${_fmt(alreadyPaid)}</strong>`:''}
        </div>
        <div class="form-group"><label>Data do Pagamento</label><input id="pay-date" type="date" class="input" value="${new Date().toISOString().slice(0,10)}"></div>
        <div class="form-group"><label>Valor Pago Agora</label><input id="pay-amount" type="text" inputmode="decimal" class="input money-input" value="${remaining.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})}" oninput="Transactions._onPayAmountChange('${instId}','${loanId}')"></div>
        <div id="pay-partial-section" class="hidden form-group" style="background:#FFFBEB;border:1px solid #F59E0B;border-radius:6px;padding:10px">
          <p style="font-size:13px;color:#92400E;margin-bottom:8px">⚡ Pagamento parcial: o restante (<strong id="pay-remaining-display"></strong>) ficará pendente em uma nova data.</p>
          <label>Data prevista para o restante *</label>
          <input id="pay-remaining-date" type="date" class="input" value="${new Date().toISOString().slice(0,10)}">
        </div>
        <div class="form-group"><label>Observação</label><input id="pay-obs" type="text" class="input" placeholder="Opcional"></div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-ghost" onclick="Transactions.openInstallments('${loanId}')">Cancelar</button>
        <button class="btn btn-success" onclick="Transactions._confirmPayment('${instId}','${loanId}')">✔ Confirmar Pagamento</button>
      </div>
    </div>`;
    Utils.initMoneyInputs(modal);
    // armazena o valor "remaining" no dataset para comparação posterior
    document.getElementById('pay-amount').dataset.remaining=remaining;
    _onPayAmountChange(instId,loanId);
  }

  /**
   * Mostra/esconde a seção de "data prevista para o restante" conforme
   * o valor digitado for menor que o valor devido (pagamento parcial).
   */
  function _onPayAmountChange(instId,loanId){
    const amountEl=document.getElementById('pay-amount');
    const section=document.getElementById('pay-partial-section');
    if(!amountEl||!section)return;
    const remaining=Number(amountEl.dataset.remaining)||0;
    const paid=Utils.getMoneyValue(amountEl);
    const diff=Math.round((remaining-paid)*100)/100;
    if(diff>0.009){
      section.classList.remove('hidden');
      const disp=document.getElementById('pay-remaining-display');
      if(disp) disp.textContent=Utils.fmtMoney(diff);
    } else {
      section.classList.add('hidden');
    }
  }

  async function _confirmPayment(instId,loanId){
    const date=document.getElementById('pay-date').value;
    const amount=Utils.getMoneyValue(document.getElementById('pay-amount'));
    const obs=document.getElementById('pay-obs').value.trim();
    if(!date||amount<=0)return App.toast('Preencha data e valor.','error');

    const insts=await Storage.getInstallments();
    const inst=insts.find(i=>i.id===instId);
    if(!inst)return;

    const alreadyPaid=Number(inst.paidAmount)||0;
    const remaining=Math.round((Number(inst.amount)-alreadyPaid)*100)/100;

    if(amount>remaining+0.009){
      return App.toast(`Valor pago (${_fmt(amount)}) não pode ser maior que o valor devido (${_fmt(remaining)}).`,'error');
    }

    const isPartial = amount < remaining - 0.009;
    let remainingDate=null;
    if(isPartial){
      remainingDate=document.getElementById('pay-remaining-date')?.value;
      if(!remainingDate)return App.toast('Informe a data prevista para o restante.','error');
    }

    const loan=await Storage.getLoanById(loanId);
    const totalPaidNow = alreadyPaid + amount;
    const label = inst.subNumber ? `${inst.number}.${inst.subNumber}/${inst.total}` : `${inst.number}/${inst.total}`;

    // ── cria a transação de entrada para o valor pago AGORA ──
    const tx=await Storage.saveTransaction({
      accountId:loan.accountId,
      type:'income',
      date,
      amount,
      who:loan.who,
      reason:`Parcela ${label} – ${loan.reason}${isPartial?' (pagamento parcial)':''}`,
      obs,
      loanId,
      instId, // vincula à parcela paga (a transação de pagamento PARCIAL referencia a parcela original)
    });
    await Storage.updateAccountBalance(loan.accountId,amount);

    if(!isPartial){
      // ── pagamento total: marca a parcela como paga ──
      const after={...inst,status:'paid',paidAt:date,paidAmount:totalPaidNow,note:obs};
      await Storage.saveInstallment(after);

      await Storage.logAudit({
        action:'payment', entity:'installment', entityId:instId,
        before:{...inst}, after,
        description:`Parcela ${label} de "${loan.reason}" paga integralmente: ${_fmt(amount)}${alreadyPaid>0?` (mais ${_fmt(alreadyPaid)} pagos anteriormente)`:''}.`,
      });

      App.toast('Pagamento registrado!','success');
    } else {
      // ── pagamento parcial: marca a parcela atual como "partial" e
      //    cria uma nova "sub-parcela" com o restante ──
      const afterCurrent={...inst,status:'partial',paidAt:date,paidAmount:totalPaidNow,note:obs};
      await Storage.saveInstallment(afterCurrent);

      // determina o próximo número de sub-parcela (ex: 2.1, 2.2...)
      const siblingSubs=insts.filter(i=>i.loanId===loanId && i.number===inst.number);
      const nextSub=Math.max(0, ...siblingSubs.map(i=>i.subNumber||0)) + 1;

      const remainingAmount=Math.round((remaining-amount)*100)/100;
      const newInst={
        loanId, accountId:inst.accountId,
        number:inst.number, subNumber:nextSub, total:inst.total,
        amount:remainingAmount,
        dueDate:remainingDate,
        status:'pending', paidAt:null, paidAmount:null, note:'',
        parentInstallmentId:instId,
      };
      const savedSub=await Storage.saveInstallment(newInst);

      await Storage.logAudit({
        action:'payment', entity:'installment', entityId:instId,
        before:{...inst}, after:afterCurrent,
        description:`Parcela ${label} de "${loan.reason}" — pagamento parcial de ${_fmt(amount)}. Restante de ${_fmt(remainingAmount)} reagendado para ${_fmtDate(remainingDate)} (parcela ${inst.number}.${nextSub}/${inst.total}).`,
      });
      await Storage.logAudit({
        action:'create', entity:'installment', entityId:savedSub.id,
        before:null, after:savedSub,
        description:`Nova parcela ${inst.number}.${nextSub}/${inst.total} criada (restante de pagamento parcial), vencimento ${_fmtDate(remainingDate)}, valor ${_fmt(remainingAmount)}.`,
      });

      App.toast(`Pagamento parcial registrado! Restante de ${_fmt(remainingAmount)} agendado para ${_fmtDate(remainingDate)}.`,'success');
    }

    await openInstallments(loanId);
    await Dashboard.render();
    await renderLoans();
  }


  async function undoPayment(instId,loanId){
    const insts=await Storage.getInstallments();
    const inst=insts.find(i=>i.id===instId);
    if(!inst||inst.status!=='paid')return;

    const loan=await Storage.getLoanById(loanId);

    // estorna saldo
    await Storage.updateAccountBalance(loan.accountId,-(inst.paidAmount||inst.amount));

    // soft delete da transação vinculada
    const txs=await Storage.getTransactions();
    for(const t of txs.filter(t=>t.instId===instId)){
      const before=await Storage.softDelete('transactions', t.id);
      await Storage.logAudit({
        action:'delete', entity:'transaction', entityId:t.id,
        before, after:null,
        description:`Pagamento desfeito (movido para Lixeira): parcela ${inst.number}/${inst.total} de "${loan.reason}"`,
      });
    }

    // volta parcela para pendente
    const instBefore={...inst};
    await Storage.saveInstallment({...inst,status:'pending',paidAt:null,paidAmount:null,note:''});

    // ── auditoria: desfazer pagamento ──
    await Storage.logAudit({
      action:'update', entity:'installment', entityId:instId,
      before:instBefore, after:{...inst,status:'pending',paidAt:null,paidAmount:null,note:''},
      description:`Pagamento da parcela ${inst.number}/${inst.total} de "${loan.reason}" desfeito`,
    });

    App.toast('Pagamento desfeito e saldo estornado.','info');
    await openInstallments(loanId);
    await Dashboard.render();
    await renderLoans();
  }

  async function confirmDeleteLoan(id){
    const loan=await Storage.getLoanById(id); if(!loan)return;
    const insts=await Storage.getInstallmentsByLoan(id);
    const paidCount=insts.filter(i=>i.status==='paid').length;
    const txs=await Storage.getTransactions();
    const linkedTxs=txs.filter(t=>t.loanId===id || t.id===loan.transactionId);

    const modal=document.getElementById('modal-overlay');
    modal.innerHTML=`<div class="modal modal-sm">
      <div class="modal-header"><h2>Excluir Empréstimo</h2><button class="modal-close" onclick="App.closeModal()">✕</button></div>
      <div class="modal-body">
        <p>Excluir o empréstimo <strong>${loan.reason}</strong>?</p>
        <div style="margin-top:8px;padding:10px;background:var(--surface-2);border-radius:6px;font-size:13px;line-height:1.6">
          <div>📋 Parcelas a excluir: <strong>${insts.length}</strong> (${paidCount} pagas)</div>
          <div>💸 Movimentações vinculadas a excluir: <strong>${linkedTxs.length}</strong></div>
        </div>
        <p class="text-success" style="margin-top:8px;font-size:13px">✅ O saldo da conta será estornado automaticamente (retirada original + parcelas pagas serão revertidas).</p>
      </div>
      <div class="modal-footer">
        <button class="btn btn-ghost" onclick="App.closeModal()">Cancelar</button>
        <button class="btn btn-danger" onclick="Transactions.removeLoan('${id}')">Excluir e Estornar</button>
      </div>
    </div>`;
    modal.classList.remove('hidden');
  }

  async function removeLoan(id){
    const loan=await Storage.getLoanById(id); if(!loan){App.closeModal();return;}
    const insts=await Storage.getInstallmentsByLoan(id);
    const txs=await Storage.getTransactions();
    const loanBefore={...loan};

    // 1. Estorna a retirada original (a saída de R$ totalWithdrawn que reduziu o saldo)
    const withdrawnAmount = Number(loan.totalWithdrawn!=null?loan.totalWithdrawn:loan.totalAmount)||0;
    await Storage.updateAccountBalance(loan.accountId, withdrawnAmount);

    // 2. Para cada parcela paga, estorna a entrada
    for(const inst of insts){
      if(inst.status==='paid'){
        const paidVal=Number(inst.paidAmount||inst.amount)||0;
        await Storage.updateAccountBalance(loan.accountId, -paidVal);
      }
    }

    // 3. Move para a Lixeira TODAS as transações vinculadas a este empréstimo
    //    (a transação original de retirada + as transações de pagamento de parcelas)
    const linkedTxs=txs.filter(t=>t.loanId===id || t.id===loan.transactionId);
    for(const t of linkedTxs){
      await Storage.softDelete('transactions', t.id);
    }

    // 4. Remove o empréstimo e suas parcelas (hard delete - registros derivados,
    //    podem ser totalmente reconstruídos a partir da transação original se necessário)
    await Storage.deleteLoan(id);

    // ── auditoria: exclusão de empréstimo ──
    await Storage.logAudit({
      action:'delete', entity:'loan', entityId:id,
      before:{loan:loanBefore, installmentsCount:insts.length, linkedTransactionsCount:linkedTxs.length},
      after:null,
      description:`Empréstimo "${loan.reason}" excluído. ${insts.length} parcela(s) e ${linkedTxs.length} movimentação(ões) vinculada(s) movidas para a Lixeira/removidas. Saldo estornado em ${_fmt(withdrawnAmount)}.`,
    });

    App.closeModal();
    App.toast('Empréstimo excluído e saldo estornado.','info');
    await renderLoans();
    await Dashboard.render();
  }

  // ── CONVERTER MOVIMENTAÇÃO EM EMPRÉSTIMO ────────────────────────────────
  /**
   * Permite transformar uma movimentação de SAÍDA já existente em um
   * empréstimo (retirada com devolução), gerando parcelas futuras —
   * sem precisar excluir e recriar o registro original.
   */
  async function openConvertToLoan(txId){
    const txs=await Storage.getTransactions();
    const t=txs.find(tx=>tx.id===txId); if(!t)return;
    if(t.type!=='expense') return App.toast('Apenas movimentações de saída podem ser convertidas.','error');
    if(t.loanId) return App.toast('Esta movimentação já está vinculada a um empréstimo.','error');

    const modal=document.getElementById('modal-overlay');
    modal.innerHTML=`<div class="modal modal-lg">
      <div class="modal-header"><h2>🔄 Transformar em Empréstimo</h2><button class="modal-close" onclick="App.closeModal()">✕</button></div>
      <div class="modal-body">
        <div style="background:var(--surface-2);border-radius:6px;padding:10px;margin-bottom:4px;font-size:13px">
          <strong>${t.reason}</strong> · ${_fmt(t.amount)} · ${_fmtDate(t.date)} · ${t.who}
        </div>
        <div class="form-group" style="background:#DBEAFE;border:1px solid #2563EB;border-radius:6px;padding:10px">
          <p style="font-size:13px;color:#1E40AF;">ℹ️ O valor retirado (${_fmt(t.amount)}) será mantido. O saldo da conta <strong>não muda</strong> — esta saída já foi contabilizada. Apenas as parcelas de devolução serão criadas.</p>
        </div>

        <div class="form-group" style="margin-top:8px">
          <label>💡 Valor Total a Devolver</label>
          <input id="conv-return-amount" type="text" inputmode="decimal" class="input money-input" value="${Number(t.amount).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})}" oninput="Transactions._previewConvert('${txId}')">
          <small class="form-hint">Se houver juros/acréscimo, informe o valor total a devolver. Caso contrário, deixe igual ao valor retirado.</small>
        </div>
        <div class="form-row">
          <div class="form-group"><label>Quantidade de Parcelas *</label><input id="conv-count" type="number" class="input" min="1" value="1" oninput="Transactions._previewConvert('${txId}')"></div>
          <div class="form-group"><label>Data da 1ª Parcela *</label><input id="conv-first" type="date" class="input" value="${new Date().toISOString().slice(0,10)}"></div>
        </div>
        <div class="form-group"><label>Periodicidade</label>
          <select id="conv-freq" class="input">
            <option value="monthly">Mensal</option>
            <option value="biweekly">Quinzenal</option>
            <option value="weekly">Semanal</option>
          </select>
        </div>
        <div id="conv-preview" class="installments-preview"></div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-ghost" onclick="App.closeModal()">Cancelar</button>
        <button class="btn btn-primary" onclick="Transactions.saveConvertToLoan('${txId}')">Converter em Empréstimo</button>
      </div>
    </div>`;
    modal.classList.remove('hidden');
    Utils.initMoneyInputs(modal);
    _previewConvert(txId);
  }

  function _previewConvert(txId){
    const returnAmount=Utils.getMoneyValue(document.getElementById('conv-return-amount'));
    const count=parseInt(document.getElementById('conv-count')?.value)||1;
    const box=document.getElementById('conv-preview');
    if(!box||returnAmount<=0)return;
    const each=Math.floor((returnAmount/count)*100)/100, last=Math.round((returnAmount-each*(count-1))*100)/100;
    let html=`<div class="preview-header">Prévia das ${count} parcelas · Total a devolver: ${_fmt(returnAmount)}</div><div class="preview-grid">`;
    for(let i=1;i<=Math.min(count,12);i++)html+=`<div class="preview-chip">P${i}: ${_fmt(i===count?last:each)}</div>`;
    if(count>12)html+=`<div class="preview-chip muted">+${count-12} mais...</div>`;
    html+='</div>'; box.innerHTML=html;
  }

  async function saveConvertToLoan(txId){
    const txs=await Storage.getTransactions();
    const t=txs.find(tx=>tx.id===txId); if(!t)return;

    const returnAmount=Utils.getMoneyValue(document.getElementById('conv-return-amount'));
    const count=parseInt(document.getElementById('conv-count').value)||1;
    const firstDate=document.getElementById('conv-first').value;
    const freq=document.getElementById('conv-freq').value;

    if(returnAmount<=0||count<1||!firstDate)
      return App.toast('Preencha todos os campos corretamente.','error');

    const txBefore={...t};

    // 1. Atualiza a transação original: tipo passa a ser "loan"
    //    (o saldo já foi debitado quando a saída original foi registrada,
    //    então NÃO alteramos o saldo aqui — só a classificação do registro)
    await Storage.saveTransaction({...t, type:'loan'});

    // 2. Cria o registro de empréstimo vinculado à transação original
    const loan=await Storage.saveLoan({
      accountId:t.accountId, transactionId:t.id, reason:t.reason, who:t.who, obs:t.obs, date:t.date,
      totalWithdrawn:Number(t.amount), totalAmount:returnAmount, paidAmount:0,
      count, freq, firstDate, status:'open',
    });

    // 3. Gera as parcelas de devolução
    const insts=_generateInstallments(loan.id,returnAmount,count,firstDate,freq,t.accountId);
    await Storage.saveInstallments(insts);

    // ── auditoria: conversão de movimentação em empréstimo ──
    await Storage.logAudit({
      action:'convert', entity:'transaction', entityId:txId,
      before:txBefore, after:{...t, type:'loan', loanId:loan.id},
      description:`Movimentação "${t.reason}" (${_fmt(t.amount)}) convertida em empréstimo. Valor a devolver: ${_fmt(returnAmount)} em ${count} parcela(s).`,
    });

    App.closeModal();
    App.toast('Movimentação convertida em empréstimo!','success');
    await render();
    await renderLoans();
    await Dashboard.render();
  }

  // ── EDITAR EMPRÉSTIMO ────────────────────────────────────────────────────
  async function openEditLoan(loanId){
    const loan=await Storage.getLoanById(loanId);
    const insts=(await Storage.getInstallmentsByLoan(loanId)).sort((a,b)=>a.number-b.number);
    const hasPaid=insts.some(i=>i.status==='paid');
    const accounts=await Storage.getAccounts();

    const withdrawn = Number(loan.totalWithdrawn!=null?loan.totalWithdrawn:loan.totalAmount)||0;
    const toReceive = Number(loan.totalAmount)||0;

    const lockedNote = hasPaid
      ? `<div class="form-group" style="background:#FEF3C7;border:1px solid #F59E0B;border-radius:6px;padding:10px;margin-bottom:4px">
           <p style="font-size:13px;color:#92400E;">🔒 Este empréstimo já possui parcelas pagas. Valor retirado, valor a devolver, quantidade de parcelas e datas já utilizadas não podem ser alterados para preservar o histórico financeiro. Você pode editar apenas o motivo, quem realizou e observações.</p>
         </div>`
      : `<div class="form-group" style="background:#DBEAFE;border:1px solid #2563EB;border-radius:6px;padding:10px;margin-bottom:4px">
           <p style="font-size:13px;color:#1E40AF;">ℹ️ Nenhuma parcela paga ainda. Você pode editar todos os dados — as parcelas e o saldo serão recalculados automaticamente.</p>
         </div>`;

    const modal=document.getElementById('modal-overlay');
    modal.innerHTML=`<div class="modal modal-lg">
      <div class="modal-header"><h2>Editar Empréstimo</h2><button class="modal-close" onclick="App.closeModal()">✕</button></div>
      <div class="modal-body">
        ${lockedNote}
        <div class="form-row">
          <div class="form-group"><label>Conta</label>
            <select id="loanedit-account" class="input" ${hasPaid?'disabled':''}>
              ${accounts.map(a=>`<option value="${a.id}" ${a.id===loan.accountId?'selected':''}>${a.name}</option>`).join('')}
            </select>
          </div>
          <div class="form-group"><label>Quem realizou *</label><input id="loanedit-who" type="text" class="input" value="${loan.who}"></div>
        </div>
        <div class="form-group"><label>Motivo *</label><input id="loanedit-reason" type="text" class="input" value="${loan.reason}"></div>
        <div class="form-group"><label>Observações</label><textarea id="loanedit-obs" class="input" rows="2">${loan.obs||''}</textarea></div>

        <div class="section-divider">Valores e Parcelamento</div>
        <div class="form-row">
          <div class="form-group"><label>Valor Retirado *</label>
            <input id="loanedit-withdrawn" type="text" inputmode="decimal" class="input money-input" value="${withdrawn.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})}" ${hasPaid?'readonly':''}>
          </div>
          <div class="form-group"><label>Valor Total a Devolver *</label>
            <input id="loanedit-toreceive" type="text" inputmode="decimal" class="input money-input" value="${toReceive.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})}" ${hasPaid?'readonly':''}>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>Quantidade de Parcelas *</label><input id="loanedit-count" type="number" class="input" min="1" value="${loan.count}" ${hasPaid?'readonly':''}></div>
          <div class="form-group"><label>Data da 1ª Parcela *</label><input id="loanedit-first" type="date" class="input" value="${loan.firstDate}" ${hasPaid?'readonly':''}></div>
        </div>
        <div class="form-group"><label>Periodicidade</label>
          <select id="loanedit-freq" class="input" ${hasPaid?'disabled':''}>
            <option value="monthly"  ${loan.freq==='monthly' ?'selected':''}>Mensal</option>
            <option value="biweekly" ${loan.freq==='biweekly'?'selected':''}>Quinzenal</option>
            <option value="weekly"   ${loan.freq==='weekly'  ?'selected':''}>Semanal</option>
          </select>
        </div>
        ${hasPaid?'':'<div id="loanedit-preview" class="installments-preview"></div>'}
      </div>
      <div class="modal-footer">
        <button class="btn btn-ghost" onclick="App.closeModal()">Cancelar</button>
        <button class="btn btn-primary" onclick="Transactions.saveLoanEdit('${loanId}',${hasPaid})">Salvar Alterações</button>
      </div>
    </div>`;
    modal.classList.remove('hidden');
    Utils.initMoneyInputs(modal);

    if(!hasPaid){
      const preview=()=>{
        const w=Utils.getMoneyValue(document.getElementById('loanedit-withdrawn'));
        const r=Utils.getMoneyValue(document.getElementById('loanedit-toreceive'));
        const c=parseInt(document.getElementById('loanedit-count').value)||1;
        const box=document.getElementById('loanedit-preview');
        if(!box||r<=0)return;
        const each=Math.floor((r/c)*100)/100, last=Math.round((r-each*(c-1))*100)/100;
        const diff=r!==w?` (acréscimo de ${_fmt(r-w)})`:'';
        let html=`<div class="preview-header">Prévia das ${c} parcelas · Total a devolver: ${_fmt(r)}${diff}</div><div class="preview-grid">`;
        for(let i=1;i<=Math.min(c,12);i++)html+=`<div class="preview-chip">P${i}: ${_fmt(i===c?last:each)}</div>`;
        if(c>12)html+=`<div class="preview-chip muted">+${c-12} mais...</div>`;
        html+='</div>'; box.innerHTML=html;
      };
      ['loanedit-withdrawn','loanedit-toreceive','loanedit-count'].forEach(id=>{
        document.getElementById(id).addEventListener('input',preview);
      });
      preview();
    }
  }

  async function saveLoanEdit(loanId, hasPaid){
    const loan=await Storage.getLoanById(loanId);
    const newAccountId = hasPaid ? loan.accountId : document.getElementById('loanedit-account').value;
    const newWho   =document.getElementById('loanedit-who').value.trim();
    const newReason=document.getElementById('loanedit-reason').value.trim();
    const newObs   =document.getElementById('loanedit-obs').value.trim();

    if(!newWho||!newReason)return App.toast('Preencha quem realizou e o motivo.','error');

    if(hasPaid===true || hasPaid==='true'){
      // ── apenas campos administrativos (não afetam saldo/parcelas) ──
      const before={...loan};
      await Storage.saveLoan({...loan, who:newWho, reason:newReason, obs:newObs});

      // atualiza a transação original vinculada também (mesma descrição)
      if(loan.transactionId){
        const txs=await Storage.getTransactions();
        const origTx=txs.find(t=>t.id===loan.transactionId);
        if(origTx) await Storage.saveTransaction({...origTx, who:newWho, reason:newReason, obs:newObs});
      }

      await Storage.logAudit({
        action:'update', entity:'loan', entityId:loanId,
        before, after:{...loan, who:newWho, reason:newReason, obs:newObs},
        description:`Empréstimo "${before.reason}" - dados administrativos atualizados (motivo/responsável/obs).`,
      });

      App.closeModal();
      App.toast('Dados administrativos atualizados!','success');
      await renderLoans();
      await Dashboard.render();
      return;
    }

    // ── edição completa (nenhuma parcela paga) ──
    const newWithdrawn=Utils.getMoneyValue(document.getElementById('loanedit-withdrawn'));
    const newToReceive=Utils.getMoneyValue(document.getElementById('loanedit-toreceive'));
    const newCount=parseInt(document.getElementById('loanedit-count').value)||1;
    const newFirst=document.getElementById('loanedit-first').value;
    const newFreq=document.getElementById('loanedit-freq').value;

    if(newWithdrawn<=0||newToReceive<=0||newCount<1||!newFirst)
      return App.toast('Preencha todos os valores corretamente.','error');

    const oldAccountId=loan.accountId;
    const oldWithdrawn=Number(loan.totalWithdrawn!=null?loan.totalWithdrawn:loan.totalAmount)||0;
    const loanBefore={...loan};

    // 1. estorna o efeito da retirada antiga na conta antiga
    await Storage.updateAccountBalance(oldAccountId, oldWithdrawn);
    // 2. aplica a nova retirada na (possivelmente nova) conta
    await Storage.updateAccountBalance(newAccountId, -newWithdrawn);

    // 3. atualiza a transação original vinculada
    if(loan.transactionId){
      const txs=await Storage.getTransactions();
      const origTx=txs.find(t=>t.id===loan.transactionId);
      if(origTx) await Storage.saveTransaction({...origTx, accountId:newAccountId, amount:newWithdrawn, who:newWho, reason:newReason, obs:newObs});
    }

    // 4. remove parcelas antigas (nenhuma estava paga) e gera novas
    const oldInsts=await Storage.getInstallmentsByLoan(loanId);
    const oldInstsCount=oldInsts.length;
    for(const i of oldInsts){
      await Storage.deleteInstallment(i.id);
    }

    const newInsts=_generateInstallments(loanId,newToReceive,newCount,newFirst,newFreq,newAccountId);
    await Storage.saveInstallments(newInsts);

    // 5. atualiza o registro do empréstimo
    const loanAfter={
      ...loan,
      accountId:newAccountId,
      who:newWho, reason:newReason, obs:newObs,
      totalWithdrawn:newWithdrawn,
      totalAmount:newToReceive,
      count:newCount, freq:newFreq, firstDate:newFirst,
      paidAmount:0, status:'open',
    };
    await Storage.saveLoan(loanAfter);

    // ── auditoria: edição completa do empréstimo ──
    await Storage.logAudit({
      action:'update', entity:'loan', entityId:loanId,
      before:loanBefore, after:loanAfter,
      description:`Empréstimo "${loanBefore.reason}" editado. Valor retirado ${_fmt(oldWithdrawn)} → ${_fmt(newWithdrawn)}. Parcelas ${oldInstsCount} → ${newCount}.`,
    });

    App.closeModal();
    App.toast('Empréstimo atualizado e parcelas recalculadas!','success');
    await renderLoans();
    await Dashboard.render();
  }


  // ── LINHA DO TEMPO ────────────────────────────────────────────────────────
  async function renderTimeline(){
    const container=document.getElementById('timeline-list'); if(!container)return;
    const txs=await Storage.getTransactions();
    const accounts=await Storage.getAccounts(true);
    const filterAcc=document.getElementById('filter-tl-account')?.value||'';
    const filterFrom=document.getElementById('filter-tl-from')?.value||'';
    const filterTo=document.getElementById('filter-tl-to')?.value||'';
    const search=document.getElementById('filter-tl-search')?.value?.toLowerCase()||'';

    let data=[...txs].sort((a,b)=>b.date.localeCompare(a.date));
    if(filterAcc) data=data.filter(t=>t.accountId===filterAcc);
    if(filterFrom)data=data.filter(t=>t.date>=filterFrom);
    if(filterTo)  data=data.filter(t=>t.date<=filterTo);
    if(search)    data=data.filter(t=>t.reason.toLowerCase().includes(search)||t.who.toLowerCase().includes(search));

    if(data.length===0){container.innerHTML='<p class="empty-state">Nenhuma movimentação encontrada.</p>';return;}

    const typeConfig={
      income: {icon:'💰',cls:'tl-income', label:'Entrada'},
      expense:{icon:'💸',cls:'tl-expense',label:'Saída'},
      loan:   {icon:'🔄',cls:'tl-loan',   label:'Retirada c/ Dev.'},
    };

    let lastDate='';
    container.innerHTML=data.map(t=>{
      const acc=accounts.find(a=>a.id===t.accountId);
      const tc=typeConfig[t.type]||{icon:'·',cls:'',label:t.type};
      let dateHeader='';
      if(t.date!==lastDate){lastDate=t.date;dateHeader=`<div class="tl-date-separator">${_fmtDate(t.date)}</div>`;}
      return `${dateHeader}
        <div class="tl-item ${tc.cls}">
          <div class="tl-icon">${tc.icon}</div>
          <div class="tl-content">
            <div class="tl-top">
              <span class="tl-label">${tc.label}</span>
              <span class="tl-amount">${t.type==='income'?'+':'-'}${_fmt(t.amount)}</span>
            </div>
            <div class="tl-reason">${t.reason}</div>
            <div class="tl-meta">${acc?acc.name:'?'} · ${t.who}${t.obs?' · '+t.obs:''}</div>
          </div>
        </div>`;
    }).join('');
  }

  return {
    openModal,save,render,renderLoans,renderTimeline,
    openInstallments,registerPayment,_confirmPayment,undoPayment,
    openEditModal,saveEdit,
    openConvertToLoan,saveConvertToLoan,_previewConvert,
    openEditLoan,saveLoanEdit,_filterByIndicator,
    confirmDelete,remove,confirmDeleteLoan,removeLoan,
    toggleSelect,toggleSelectAll,clearSelection,confirmBulkDelete,executeBulkDelete,
    _onTypeChange,_previewInstallments
  };
})();
