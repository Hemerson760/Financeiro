/**
 * transactions.js — versão corrigida
 * Correções:
 * 1. Excluir movimentação agora estorna o saldo automaticamente
 * 2. Corrigido bug de duplicação de transações ao pagar parcelas
 * 3. Adicionado campo "Valor a Devolver" diferente do valor retirado
 * 4. Adicionada opção de editar movimentações
 */
const Transactions = (() => {
  function _fmt(v){return 'R$ '+Number(v||0).toLocaleString('pt-BR',{minimumFractionDigits:2});}
  function _fmtDate(d){if(!d)return '—';return new Date(d+'T00:00:00').toLocaleDateString('pt-BR');}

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
          <div class="form-group"><label>Valor Retirado/Entrada *</label><input id="tx-amount" type="number" class="input" step="0.01" placeholder="0,00" oninput="Transactions._previewInstallments()"></div>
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
            <input id="loan-return-amount" type="number" class="input" step="0.01" placeholder="Deixe em branco para usar o mesmo valor retirado" oninput="Transactions._previewInstallments()">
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
    const withdrawn=parseFloat(document.getElementById('tx-amount')?.value)||0;
    const returnOverride=parseFloat(document.getElementById('loan-return-amount')?.value)||0;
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
    const amount=parseFloat(document.getElementById('tx-amount').value);
    const who=document.getElementById('tx-who').value.trim();
    const reason=document.getElementById('tx-reason').value.trim();
    const obs=document.getElementById('tx-obs').value.trim();

    if(!accountId||!date||isNaN(amount)||amount<=0||!who||!reason)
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
      const returnOverride=parseFloat(document.getElementById('loan-return-amount').value)||0;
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
    await render();
    await Dashboard.render();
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

    if(data.length===0){container.innerHTML='<p class="empty-state">Nenhuma movimentação encontrada.</p>';return;}

    const typeMap={
      income: {label:'Entrada',         cls:'badge-success',icon:'↑'},
      expense:{label:'Saída',            cls:'badge-danger', icon:'↓'},
      loan:   {label:'Retirada c/ Dev.', cls:'badge-warning',icon:'⇄'},
    };

    container.innerHTML=`<table class="data-table">
      <thead><tr><th>Data</th><th>Conta</th><th>Tipo</th><th>Valor</th><th>Quem</th><th>Motivo</th><th>Ações</th></tr></thead>
      <tbody>${data.map(t=>{
        const acc=accounts.find(a=>a.id===t.accountId);
        const tm=typeMap[t.type]||{label:t.type,cls:'badge-muted',icon:'·'};
        const sign=t.type==='income'?'+':'-';
        const valCls=t.type==='income'?'text-success':'text-danger';
        return `<tr>
          <td>${_fmtDate(t.date)}</td>
          <td>${acc?acc.name:'?'}</td>
          <td><span class="badge ${tm.cls}">${tm.icon} ${tm.label}</span></td>
          <td class="${valCls} fw-bold">${sign}${_fmt(t.amount)}</td>
          <td>${t.who}</td>
          <td title="${t.obs||''}">${t.reason}</td>
          <td style="display:flex;gap:4px">
            <button class="btn btn-xs btn-ghost" onclick="Transactions.openEditModal('${t.id}')" title="Editar">✏️</button>
            <button class="btn btn-xs btn-danger-ghost" onclick="Transactions.confirmDelete('${t.id}')" title="Excluir">🗑️</button>
          </td>
        </tr>`;
      }).join('')}</tbody>
    </table>`;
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
          <div class="form-group"><label>Valor *</label><input id="edit-amount" type="number" class="input" step="0.01" value="${t.amount}"></div>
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
  }

  async function saveEdit(id, oldAmount, oldType, oldAccountId){
    const newAccountId=document.getElementById('edit-account').value;
    const newType=document.getElementById('edit-type').value;
    const newDate=document.getElementById('edit-date').value;
    const newAmount=parseFloat(document.getElementById('edit-amount').value);
    const newWho=document.getElementById('edit-who').value.trim();
    const newReason=document.getElementById('edit-reason').value.trim();
    const newObs=document.getElementById('edit-obs').value.trim();

    if(!newDate||isNaN(newAmount)||newAmount<=0||!newWho||!newReason)
      return App.toast('Preencha todos os campos obrigatórios.','error');

    // estorna o efeito antigo no saldo
    if(oldType==='income') await Storage.updateAccountBalance(oldAccountId,-oldAmount);
    if(oldType==='expense')await Storage.updateAccountBalance(oldAccountId, oldAmount);
    if(oldType==='loan')   await Storage.updateAccountBalance(oldAccountId, oldAmount);

    // aplica o novo efeito no saldo
    if(newType==='income') await Storage.updateAccountBalance(newAccountId, newAmount);
    if(newType==='expense')await Storage.updateAccountBalance(newAccountId,-newAmount);
    if(newType==='loan')   await Storage.updateAccountBalance(newAccountId,-newAmount);

    // salva transação atualizada
    await Storage.saveTransaction({id,accountId:newAccountId,type:newType,date:newDate,amount:newAmount,who:newWho,reason:newReason,obs:newObs});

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
    await Storage.deleteTransaction(id);
    App.closeModal();
    App.toast('Movimentação excluída e saldo estornado.','info');
    await render();
    await Dashboard.render();
  }

  // ── EMPRÉSTIMOS ──────────────────────────────────────────────────────────
  async function renderLoans(){
    const container=document.getElementById('loans-list'); if(!container)return;
    const loans=await Storage.getLoans();
    const accounts=await Storage.getAccounts(true);
    const today=new Date().toISOString().slice(0,10);
    const filterAcc=document.getElementById('filter-loan-account')?.value||'';
    const filterSt=document.getElementById('filter-loan-status')?.value||'';
    let data=[...loans];
    if(filterAcc)data=data.filter(l=>l.accountId===filterAcc);
    if(data.length===0){container.innerHTML='<p class="empty-state">Nenhum empréstimo registrado.</p>';return;}

    const rows=await Promise.all(data.map(async loan=>{
      const acc=accounts.find(a=>a.id===loan.accountId);
      const insts=await Storage.getInstallmentsByLoan(loan.id);
      const paid=insts.filter(i=>i.status==='paid').reduce((s,i)=>s+Number(i.paidAmount||i.amount),0);
      const pct=loan.totalAmount>0?Math.round((paid/loan.totalAmount)*100):0;
      const next=insts.filter(i=>i.status!=='paid').sort((a,b)=>a.dueDate.localeCompare(b.dueDate))[0];
      const overdue=insts.some(i=>i.status!=='paid'&&i.dueDate<today);
      const done=pct>=100;

      if(filterSt==='done'&&!done)return '';
      if(filterSt==='open'&&done)return '';
      if(filterSt==='overdue'&&!overdue)return '';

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
          <button class="btn btn-sm btn-danger-ghost" onclick="Transactions.confirmDeleteLoan('${loan.id}')">🗑️ Excluir</button>
        </div>
      </div>`;
    }));
    container.innerHTML=rows.join('');
  }

  // ── PARCELAS ─────────────────────────────────────────────────────────────
  async function openInstallments(loanId){
    const loan=await Storage.getLoanById(loanId);
    const insts=(await Storage.getInstallmentsByLoan(loanId)).sort((a,b)=>a.number-b.number);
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
            if(inst.status==='paid'){st='Pago ✅';stCls='badge-success';}
            else if(inst.dueDate<today){st='Atrasado ⚠️';stCls='badge-danger';}
            else{st='Pendente';stCls='badge-warning';}
            return `<tr>
              <td><strong>${inst.number}/${inst.total}</strong></td>
              <td>${_fmtDate(inst.dueDate)}</td>
              <td><strong>${_fmt(inst.amount)}</strong></td>
              <td><span class="badge ${stCls}">${st}</span></td>
              <td>${inst.paidAt?_fmtDate(inst.paidAt):'—'}</td>
              <td>
                ${inst.status!=='paid'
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
    const modal=document.getElementById('modal-overlay');
    modal.innerHTML=`<div class="modal modal-sm">
      <div class="modal-header"><h2>Registrar Pagamento</h2><button class="modal-close" onclick="Transactions.openInstallments('${loanId}')">✕</button></div>
      <div class="modal-body">
        <div class="form-group"><label>Data do Pagamento</label><input id="pay-date" type="date" class="input" value="${new Date().toISOString().slice(0,10)}"></div>
        <div class="form-group"><label>Valor Pago</label><input id="pay-amount" type="number" class="input" step="0.01" value="${inst.amount}"></div>
        <div class="form-group"><label>Observação</label><input id="pay-obs" type="text" class="input" placeholder="Opcional"></div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-ghost" onclick="Transactions.openInstallments('${loanId}')">Cancelar</button>
        <button class="btn btn-success" onclick="Transactions._confirmPayment('${instId}','${loanId}')">✔ Confirmar Pagamento</button>
      </div>
    </div>`;
  }

  async function _confirmPayment(instId,loanId){
    const date=document.getElementById('pay-date').value;
    const amount=parseFloat(document.getElementById('pay-amount').value);
    const obs=document.getElementById('pay-obs').value.trim();
    if(!date||isNaN(amount))return App.toast('Preencha data e valor.','error');

    // CORREÇÃO: verifica se já existe transação para esta parcela antes de criar
    const existingTxs=await Storage.getTransactions();
    const alreadyPaid=existingTxs.find(t=>t.instId===instId);
    if(alreadyPaid){
      return App.toast('Esta parcela já possui pagamento registrado.','error');
    }

    const insts=await Storage.getInstallments();
    const inst=insts.find(i=>i.id===instId);

    // marca parcela como paga
    await Storage.saveInstallment({...inst,status:'paid',paidAt:date,paidAmount:amount,note:obs});

    // cria UMA única transação de entrada
    const loan=await Storage.getLoanById(loanId);
    await Storage.saveTransaction({
      accountId:loan.accountId,
      type:'income',
      date,
      amount,
      who:loan.who,
      reason:`Parcela ${inst.number}/${inst.total} – ${loan.reason}`,
      obs,
      loanId,
      instId, // vincula à parcela para evitar duplicatas
    });

    // atualiza saldo
    await Storage.updateAccountBalance(loan.accountId,amount);

    App.toast('Pagamento registrado!','success');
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

    // remove transação vinculada
    const txs=await Storage.getTransactions();
    for(const t of txs.filter(t=>t.instId===instId))
      await Storage.deleteTransaction(t.id);

    // volta parcela para pendente
    await Storage.saveInstallment({...inst,status:'pending',paidAt:null,paidAmount:null,note:''});

    App.toast('Pagamento desfeito e saldo estornado.','info');
    await openInstallments(loanId);
    await Dashboard.render();
    await renderLoans();
  }

  function confirmDeleteLoan(id){
    const modal=document.getElementById('modal-overlay');
    modal.innerHTML=`<div class="modal modal-sm">
      <div class="modal-header"><h2>Excluir Empréstimo</h2><button class="modal-close" onclick="App.closeModal()">✕</button></div>
      <div class="modal-body"><p>Excluir este empréstimo e todas as suas parcelas? O saldo não será estornado.</p></div>
      <div class="modal-footer">
        <button class="btn btn-ghost" onclick="App.closeModal()">Cancelar</button>
        <button class="btn btn-danger" onclick="Transactions.removeLoan('${id}')">Excluir</button>
      </div>
    </div>`;
    modal.classList.remove('hidden');
  }

  async function removeLoan(id){
    await Storage.deleteLoan(id);
    App.closeModal();
    App.toast('Empréstimo excluído.','info');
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
    confirmDelete,remove,confirmDeleteLoan,removeLoan,
    _onTypeChange,_previewInstallments
  };
})();
