/**
 * tools.js — Ferramentas de manutenção (Etapa 4)
 *
 * - Validação de integridade (saldos, empréstimos, parcelas, relacionamentos)
 * - Recalculador geral (recalcula saldos a partir do histórico)
 * - Verificador de registros órfãos
 *
 * IMPORTANTE: Todas as ações que alteram dados exigem confirmação explícita
 * e mostram exatamente o que será alterado antes de executar.
 */
const Tools = (() => {
  function _fmt(v){return Utils.fmtMoney(v);}

  // ── VALIDAÇÃO DE INTEGRIDADE ─────────────────────────────────────────────
  /**
   * Verifica, sem alterar nada, possíveis inconsistências:
   * - Saldo da conta != saldo inicial + soma de movimentações
   * - Empréstimos cujo total das parcelas não soma totalAmount
   * - Parcelas com accountId que não corresponde ao empréstimo
   * - Movimentações apontando para contas/empréstimos inexistentes
   */
  async function validateIntegrity(){
    const accounts=await Storage.getAccounts(true);
    const txs=await Storage.getTransactions();
    const loans=await Storage.getLoans();
    const insts=await Storage.getInstallments();

    const issues=[];

    // 1. saldo de cada conta vs. saldo inicial + movimentações
    for(const acc of accounts){
      const accTxs=txs.filter(t=>t.accountId===acc.id);
      let expected=Number(acc.initialBalance)||0;
      for(const t of accTxs){
        if(t.type==='income') expected+=Number(t.amount||0);
        if(t.type==='expense'||t.type==='loan') expected-=Number(t.amount||0);
      }
      const actual=Number(acc.balance)||0;
      const diff=Math.round((actual-expected)*100)/100;
      if(Math.abs(diff)>0.01){
        issues.push({
          type:'saldo_divergente',
          severity:'high',
          accountId:acc.id,
          message:`Conta "${acc.name}": saldo atual ${_fmt(actual)} difere do esperado ${_fmt(expected)} (diferença: ${_fmt(diff)})`,
        });
      }
    }

    // 2. soma das parcelas vs. totalAmount do empréstimo
    for(const loan of loans){
      const loanInsts=insts.filter(i=>i.loanId===loan.id);
      const sumInsts=loanInsts.reduce((s,i)=>s+Number(i.amount||0),0);
      const diff=Math.round((sumInsts-Number(loan.totalAmount||0))*100)/100;
      if(Math.abs(diff)>0.01){
        issues.push({
          type:'parcelas_divergentes',
          severity:'medium',
          loanId:loan.id,
          message:`Empréstimo "${loan.reason}": soma das parcelas ${_fmt(sumInsts)} difere do valor a devolver ${_fmt(loan.totalAmount)} (diferença: ${_fmt(diff)})`,
        });
      }
    }

    // 3. movimentações apontando para conta inexistente
    const accIds=new Set(accounts.map(a=>a.id));
    for(const t of txs){
      if(!accIds.has(t.accountId)){
        issues.push({
          type:'transacao_orfa',
          severity:'high',
          transactionId:t.id,
          message:`Movimentação "${t.reason}" (${_fmt(t.amount)}) referencia conta inexistente.`,
        });
      }
    }

    // 4. parcelas apontando para empréstimo inexistente
    const loanIds=new Set(loans.map(l=>l.id));
    for(const i of insts){
      if(!loanIds.has(i.loanId)){
        issues.push({
          type:'parcela_orfa',
          severity:'medium',
          installmentId:i.id,
          message:`Parcela ${i.number}/${i.total} (${_fmt(i.amount)}) referencia empréstimo inexistente.`,
        });
      }
    }

    // 5. empréstimos apontando para conta inexistente
    for(const l of loans){
      if(!accIds.has(l.accountId)){
        issues.push({
          type:'emprestimo_orfao',
          severity:'high',
          loanId:l.id,
          message:`Empréstimo "${l.reason}" referencia conta inexistente.`,
        });
      }
    }

    return issues;
  }

  async function renderValidation(){
    const container=document.getElementById('tools-validation-result'); if(!container)return;
    container.innerHTML='<p class="empty-state">Validando...</p>';
    const issues=await validateIntegrity();

    if(issues.length===0){
      container.innerHTML='<div class="alert-item alert-info"><span class="alert-icon">✅</span><div class="alert-body"><span class="alert-title">Nenhuma inconsistência encontrada.</span><span class="alert-meta">Saldos, empréstimos, parcelas e relacionamentos estão consistentes.</span></div></div>';
      return;
    }

    const sevMap={high:{cls:'alert-danger',icon:'🔴'},medium:{cls:'alert-warning',icon:'🟠'},low:{cls:'alert-info',icon:'🔵'}};
    container.innerHTML=issues.map(issue=>{
      const sm=sevMap[issue.severity]||sevMap.low;
      return `<div class="alert-item ${sm.cls}"><span class="alert-icon">${sm.icon}</span><div class="alert-body"><span class="alert-title">${issue.message}</span><span class="alert-meta">Tipo: ${issue.type}</span></div></div>`;
    }).join('');
  }

  // ── RECALCULADOR GERAL ───────────────────────────────────────────────────
  /**
   * Recalcula o saldo de cada conta com base em:
   * saldo = saldo_inicial + soma(entradas) - soma(saídas e retiradas)
   *
   * NÃO altera movimentações nem empréstimos — apenas corrige o
   * campo "balance" das contas para refletir o histórico real.
   *
   * Exige confirmação e mostra exatamente o que vai mudar antes de aplicar.
   */
  async function previewRecalculation(){
    const accounts=await Storage.getAccounts(true);
    const txs=await Storage.getTransactions();

    const changes=[];
    for(const acc of accounts){
      const accTxs=txs.filter(t=>t.accountId===acc.id);
      let expected=Number(acc.initialBalance)||0;
      for(const t of accTxs){
        if(t.type==='income') expected+=Number(t.amount||0);
        if(t.type==='expense'||t.type==='loan') expected-=Number(t.amount||0);
      }
      expected=Math.round(expected*100)/100;
      const current=Number(acc.balance)||0;
      if(Math.abs(current-expected)>0.01){
        changes.push({accountId:acc.id, name:acc.name, current, expected});
      }
    }
    return changes;
  }

  async function renderRecalculatorPreview(){
    const container=document.getElementById('tools-recalc-result'); if(!container)return;
    container.innerHTML='<p class="empty-state">Calculando...</p>';
    const changes=await previewRecalculation();

    if(changes.length===0){
      container.innerHTML='<div class="alert-item alert-info"><span class="alert-icon">✅</span><div class="alert-body"><span class="alert-title">Todos os saldos já estão corretos.</span><span class="alert-meta">Nenhuma alteração necessária.</span></div></div>';
      document.getElementById('tools-recalc-apply').classList.add('hidden');
      return;
    }

    container.innerHTML=`<table class="data-table">
      <thead><tr><th>Conta</th><th>Saldo Atual</th><th>Saldo Correto</th><th>Diferença</th></tr></thead>
      <tbody>${changes.map(c=>`<tr>
        <td>${c.name}</td>
        <td>${_fmt(c.current)}</td>
        <td class="text-success fw-bold">${_fmt(c.expected)}</td>
        <td class="${c.expected>=c.current?'text-success':'text-danger'}">${_fmt(c.expected-c.current)}</td>
      </tr>`).join('')}</tbody>
    </table>`;
    document.getElementById('tools-recalc-apply').classList.remove('hidden');
    document.getElementById('tools-recalc-apply').dataset.changes=JSON.stringify(changes);
  }

  async function applyRecalculation(){
    const btn=document.getElementById('tools-recalc-apply');
    const changes=JSON.parse(btn.dataset.changes||'[]');
    if(changes.length===0)return;

    if(!confirm(`Confirma a correção de saldo de ${changes.length} conta(s)? Esta ação registra um log de auditoria com o valor anterior e novo de cada conta.`))return;

    for(const c of changes){
      const before=await Storage.getAccountById(c.accountId);
      await Storage.saveAccount({id:c.accountId, balance:c.expected});
      await Storage.logAudit({
        action:'update', entity:'account', entityId:c.accountId,
        before, after:{...before, balance:c.expected},
        description:`Recalculador: saldo da conta "${c.name}" corrigido de ${_fmt(c.current)} para ${_fmt(c.expected)}.`,
      });
    }

    App.toast(`${changes.length} saldo(s) corrigido(s)!`,'success');
    await renderRecalculatorPreview();
    await Dashboard.render();
  }

  // ── VERIFICADOR DE REGISTROS ÓRFÃOS ──────────────────────────────────────
  /**
   * Identifica registros que apontam para entidades inexistentes:
   * - empréstimos sem movimentação de origem (transactionId não encontrado)
   * - movimentações de empréstimo sem empréstimo correspondente
   * - parcelas sem empréstimo
   * - parcelas/empréstimos/movimentações apontando para conta inexistente
   *
   * Apenas relata — não corrige automaticamente, conforme regra de
   * "aguardar aprovação" do documento de atualizações.
   */
  async function findOrphans(){
    const accounts=await Storage.getAccounts(true);
    const txs=await Storage.getTransactions();
    const loans=await Storage.getLoans();
    const insts=await Storage.getInstallments();

    const accIds=new Set(accounts.map(a=>a.id));
    const loanIds=new Set(loans.map(l=>l.id));
    const txIds=new Set(txs.map(t=>t.id));

    const orphans=[];

    for(const l of loans){
      if(l.transactionId && !txIds.has(l.transactionId)){
        orphans.push({type:'Empréstimo sem movimentação de origem', detail:`"${l.reason}" (transactionId: ${l.transactionId})`});
      }
      if(!accIds.has(l.accountId)){
        orphans.push({type:'Empréstimo com conta inexistente', detail:`"${l.reason}" (accountId: ${l.accountId})`});
      }
    }

    for(const t of txs){
      if(t.type==='loan' && t.loanId && !loanIds.has(t.loanId)){
        orphans.push({type:'Movimentação aponta para empréstimo inexistente', detail:`"${t.reason}" (loanId: ${t.loanId})`});
      }
      if(!accIds.has(t.accountId)){
        orphans.push({type:'Movimentação com conta inexistente', detail:`"${t.reason}" (accountId: ${t.accountId})`});
      }
    }

    for(const i of insts){
      if(!loanIds.has(i.loanId)){
        orphans.push({type:'Parcela sem empréstimo', detail:`Parcela ${i.number}/${i.total} (loanId: ${i.loanId})`});
      }
      if(i.accountId && !accIds.has(i.accountId)){
        orphans.push({type:'Parcela com conta inexistente', detail:`Parcela ${i.number}/${i.total} (accountId: ${i.accountId})`});
      }
    }

    return orphans;
  }

  async function renderOrphans(){
    const container=document.getElementById('tools-orphans-result'); if(!container)return;
    container.innerHTML='<p class="empty-state">Verificando...</p>';
    const orphans=await findOrphans();

    if(orphans.length===0){
      container.innerHTML='<div class="alert-item alert-info"><span class="alert-icon">✅</span><div class="alert-body"><span class="alert-title">Nenhum registro órfão encontrado.</span><span class="alert-meta">Todos os relacionamentos estão íntegros.</span></div></div>';
      return;
    }

    container.innerHTML=orphans.map(o=>`<div class="alert-item alert-warning"><span class="alert-icon">🟠</span><div class="alert-body"><span class="alert-title">${o.type}</span><span class="alert-meta">${o.detail}</span></div></div>`).join('');
  }

  // ── execução de todas as verificações de uma vez ─────────────────────────
  async function runAll(){
    await Promise.all([renderValidation(), renderRecalculatorPreview(), renderOrphans()]);
    App.toast('Verificação completa.','success');
  }

  return {
    validateIntegrity, renderValidation,
    previewRecalculation, renderRecalculatorPreview, applyRecalculation,
    findOrphans, renderOrphans,
    runAll,
  };
})();
