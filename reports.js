/**
 * reports.js — versão async para Firebase
 */
const Reports = (() => {
  let _reportChart = null;
  function _fmt(v){return Utils.fmtMoney(v);}
  function _fmtDate(d){if(!d)return '—';return new Date(d+'T00:00:00').toLocaleDateString('pt-BR');}

  async function render() {
    await _populateFilters();
    await generate();
  }

  async function _populateFilters() {
    const sel=document.getElementById('report-account');
    if(!sel)return;
    const currentValue=sel.value;
    const accounts=await Storage.getAccounts(true);
    sel.innerHTML='<option value="">Todas as contas</option>'+accounts.map(a=>`<option value="${a.id}">${a.name}${!a.active?' (arquivada)':''}</option>`).join('');
    if(currentValue && accounts.some(a=>a.id===currentValue)) sel.value=currentValue;
  }

  async function generate() {
    const accId=document.getElementById('report-account')?.value||'';
    const type=document.getElementById('report-type')?.value||'';
    const from=document.getElementById('report-from')?.value||'';
    const to=document.getElementById('report-to')?.value||'';
    const txs=await Storage.getTransactions();
    const loans=await Storage.getLoans();
    const insts=await Storage.getInstallments();
    const accounts=await Storage.getAccounts(true);
    const today=new Date().toISOString().slice(0,10);

    let filtTxs=[...txs];
    if(accId)filtTxs=filtTxs.filter(t=>t.accountId===accId);
    if(type) filtTxs=filtTxs.filter(t=>t.type===type);
    if(from) filtTxs=filtTxs.filter(t=>t.date>=from);
    if(to)   filtTxs=filtTxs.filter(t=>t.date<=to);

    const totalIn=filtTxs.filter(t=>t.type==='income').reduce((s,t)=>s+Number(t.amount),0);
    const totalOut=filtTxs.filter(t=>t.type==='expense').reduce((s,t)=>s+Number(t.amount),0);
    const totalLoan=filtTxs.filter(t=>t.type==='loan').reduce((s,t)=>s+Number(t.amount),0);

    let filtInsts=[...insts];
    if(accId){const loanIds=loans.filter(l=>l.accountId===accId).map(l=>l.id);filtInsts=filtInsts.filter(i=>loanIds.includes(i.loanId));}
    if(from)filtInsts=filtInsts.filter(i=>i.dueDate>=from);
    if(to)  filtInsts=filtInsts.filter(i=>i.dueDate<=to);

    const recovered=filtInsts.filter(i=>i.status==='paid').reduce((s,i)=>s+Number(i.paidAmount||i.amount),0);
    const pendingVal=filtInsts.filter(i=>i.status!=='paid').reduce((s,i)=>s+Number(i.amount),0);
    const overdueVal=filtInsts.filter(i=>i.status!=='paid'&&i.dueDate<today).reduce((s,i)=>s+Number(i.amount),0);

    const kpiBox=document.getElementById('report-kpis');
    if(kpiBox)kpiBox.innerHTML=`
      <div class="kpi-card"><div class="kpi-label">Entradas</div><div class="kpi-value text-success">${_fmt(totalIn)}</div></div>
      <div class="kpi-card"><div class="kpi-label">Saídas Definitivas</div><div class="kpi-value text-danger">${_fmt(totalOut)}</div></div>
      <div class="kpi-card"><div class="kpi-label">Retiradas c/ Dev.</div><div class="kpi-value text-warning">${_fmt(totalLoan)}</div></div>
      <div class="kpi-card"><div class="kpi-label">Valores Recuperados</div><div class="kpi-value text-primary">${_fmt(recovered)}</div></div>
      <div class="kpi-card"><div class="kpi-label">A Receber</div><div class="kpi-value">${_fmt(pendingVal)}</div></div>
      <div class="kpi-card"><div class="kpi-label">Parcelas Atrasadas</div><div class="kpi-value text-danger">${_fmt(overdueVal)}</div></div>`;

    const balBox=document.getElementById('report-balance-table');
    if(balBox){
      const accsToShow=accId?accounts.filter(a=>a.id===accId):accounts;
      balBox.innerHTML=`<table class="data-table"><thead><tr><th>Conta</th><th>Responsável</th><th>Saldo Inicial</th><th>Saldo Atual</th></tr></thead><tbody>${accsToShow.map(a=>`<tr><td>${a.name}</td><td>${a.owner}</td><td>${_fmt(a.initialBalance)}</td><td class="${a.balance>=0?'text-success':'text-danger'} fw-bold">${_fmt(a.balance)}</td></tr>`).join('')}</tbody></table>`;
    }

    const txBox=document.getElementById('report-tx-table');
    if(txBox){
      const typeMap={income:'Entrada',expense:'Saída',loan:'Retirada c/ Dev.'};
      txBox.innerHTML=filtTxs.length===0?'<p class="empty-state">Sem movimentações no período.</p>':`<table class="data-table"><thead><tr><th>Data</th><th>Conta</th><th>Tipo</th><th>Valor</th><th>Quem</th><th>Motivo</th></tr></thead><tbody>${filtTxs.sort((a,b)=>b.date.localeCompare(a.date)).map(t=>{const acc=accounts.find(a=>a.id===t.accountId);return `<tr><td>${_fmtDate(t.date)}</td><td>${acc?acc.name:'?'}</td><td>${typeMap[t.type]||t.type}</td><td class="${t.type==='income'?'text-success':'text-danger'} fw-bold">${t.type==='income'?'+':'-'}${_fmt(t.amount)}</td><td>${t.who}</td><td>${t.reason}</td></tr>`;}).join('')}</tbody></table>`;
    }

    _renderChart(totalIn,totalOut,totalLoan,recovered,pendingVal);
  }

  function _renderChart(income,expense,loan,recovered,pending){
    const ctx=document.getElementById('chart-report'); if(!ctx)return;
    if(_reportChart){_reportChart.destroy();_reportChart=null;}
    const isDark=document.body.classList.contains('dark');
    const textColor=isDark?'#E2E8F0':'#1E293B';
    const gridColor=isDark?'rgba(255,255,255,0.08)':'rgba(0,0,0,0.06)';
    _reportChart=new Chart(ctx,{type:'bar',data:{labels:['Entradas','Saídas','Retiradas c/ Dev.','Recuperado','A Receber'],datasets:[{label:'R$',data:[income,expense,loan,recovered,pending],backgroundColor:['#10B98188','#EF444488','#F59E0B88','#2563EB88','#8B5CF688'],borderColor:['#10B981','#EF4444','#F59E0B','#2563EB','#8B5CF6'],borderWidth:2,borderRadius:6}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{x:{ticks:{color:textColor},grid:{color:gridColor}},y:{ticks:{color:textColor,callback:v=>Utils.fmtMoney(v)},grid:{color:gridColor}}}}});
  }

  return {render,generate};
})();
