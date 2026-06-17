/**
 * dashboard.js — versão async para Firebase
 */
const Dashboard = (() => {
  let _charts = {};

  function _fmt(v) { return Utils.fmtMoney(v); }
  function _today() { return new Date().toISOString().slice(0,10); }
  function _destroyChart(key) { if(_charts[key]){_charts[key].destroy();delete _charts[key];} }
  function _chartColors() {
    const isDark = document.body.classList.contains('dark');
    return { text: isDark?'#E2E8F0':'#1E293B', grid: isDark?'rgba(255,255,255,0.08)':'rgba(0,0,0,0.06)', palette:['#2563EB','#38BDF8','#10B981','#F59E0B','#EF4444','#8B5CF6','#EC4899'] };
  }

  async function _calcKPIs() {
    const accounts     = await Storage.getAccounts();
    const loans        = await Storage.getLoans();
    const installments = await Storage.getInstallments();
    const today        = _today();

    const totalBalance   = accounts.reduce((s,a)=>s+Number(a.balance||0),0);
    // "Total Emprestado" = valor efetivamente RETIRADO (não o valor a receber com juros)
    const totalLent      = loans.reduce((s,l)=>s+Number((l.totalWithdrawn!=null?l.totalWithdrawn:l.totalAmount)||0),0);
    // "A Receber" = baseado no valor total a receber (com possível acréscimo) menos o recuperado
    const totalToReceive = loans.reduce((s,l)=>s+Number(l.totalAmount||0),0);
    const totalRecovered = installments.filter(i=>i.status==='paid').reduce((s,i)=>s+Number(i.paidAmount||i.amount||0),0);
    const pendingInsts   = installments.filter(i=>i.status==='pending'||i.status==='overdue');
    const overdueInsts   = installments.filter(i=>i.status!=='paid'&&i.dueDate<today);

    for(const inst of installments){
      if(inst.status!=='paid'&&inst.dueDate<today&&inst.status!=='overdue'){
        inst.status='overdue';
        await Storage.saveInstallment(inst);
      }
    }
    return { totalBalance, accountCount:accounts.length, totalLent, totalRecovered, totalPending:totalToReceive-totalRecovered, pendingCount:pendingInsts.length, overdueCount:overdueInsts.length };
  }

  function _renderKPIs(k) {
    document.getElementById('kpi-balance').textContent       = _fmt(k.totalBalance);
    document.getElementById('kpi-accounts').textContent      = k.accountCount;
    document.getElementById('kpi-lent').textContent          = _fmt(k.totalLent);
    document.getElementById('kpi-pending-val').textContent   = _fmt(k.totalPending);
    document.getElementById('kpi-pending-count').textContent = k.pendingCount;
    document.getElementById('kpi-overdue').textContent       = k.overdueCount;
    document.getElementById('kpi-recovered').textContent     = _fmt(k.totalRecovered);
  }

  /**
   * Quando a ocultação global de valores está ativa, substitui os
   * dados reais por valores iguais (todos = 1), para que o formato do
   * gráfico não revele proporções/valores reais. Os rótulos e tooltips
   * já mostram "R$ ••••••" via Utils.fmtMoney.
   */
  function _maskData(arr) {
    if (!Utils.isHidden()) return arr;
    return arr.map(v => (Number(v) > 0 ? 1 : 0));
  }

  async function _chartBalanceByAccount() {
    _destroyChart('balance');
    const ctx = document.getElementById('chart-balance'); if(!ctx)return;
    const accounts = await Storage.getAccounts();
    const c = _chartColors();
    _charts.balance = new Chart(ctx,{type:'doughnut',data:{labels:accounts.map(a=>a.name),datasets:[{data:_maskData(accounts.map(a=>Number(a.balance||0))),backgroundColor:c.palette,borderWidth:3,borderColor:document.body.classList.contains('dark')?'#1E293B':'#FFFFFF'}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{position:'bottom',labels:{color:c.text,padding:16,font:{size:13}}},tooltip:{callbacks:{label:ctx=>' '+_fmt(accounts[ctx.dataIndex]?.balance||0)}}}}});
  }

  async function _chartMonthly() {
    _destroyChart('monthly');
    const ctx = document.getElementById('chart-monthly'); if(!ctx)return;
    const txs = await Storage.getTransactions();
    const c = _chartColors();
    const months=[]; const now=new Date();
    for(let i=5;i>=0;i--){const d=new Date(now.getFullYear(),now.getMonth()-i,1);months.push({label:d.toLocaleString('pt-BR',{month:'short',year:'2-digit'}),key:`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`});}
    const inMap={},outMap={};
    months.forEach(m=>{inMap[m.key]=0;outMap[m.key]=0;});
    txs.forEach(t=>{const k=t.date?t.date.slice(0,7):'';if(!inMap.hasOwnProperty(k))return;if(t.type==='income')inMap[k]+=Number(t.amount||0);if(t.type==='expense'||t.type==='loan')outMap[k]+=Number(t.amount||0);});
    _charts.monthly=new Chart(ctx,{type:'bar',data:{labels:months.map(m=>m.label),datasets:[{label:'Entradas',data:_maskData(months.map(m=>inMap[m.key])),backgroundColor:'#10B98188',borderColor:'#10B981',borderWidth:2,borderRadius:6},{label:'Saídas',data:_maskData(months.map(m=>outMap[m.key])),backgroundColor:'#EF444488',borderColor:'#EF4444',borderWidth:2,borderRadius:6}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{labels:{color:c.text}},tooltip:{callbacks:{label:ctx=>{const key=months[ctx.dataIndex].key;const val=ctx.dataset.label==='Entradas'?inMap[key]:outMap[key];return ' '+ctx.dataset.label+': '+_fmt(val);}}}},scales:{x:{ticks:{color:c.text},grid:{color:c.grid}},y:{ticks:{color:c.text,callback:v=>Utils.fmtMoney(v)},grid:{color:c.grid}}}}});
  }

  async function _chartLentVsRecovered() {
    _destroyChart('lentRec');
    const ctx = document.getElementById('chart-lent-recovered'); if(!ctx)return;
    const loans=await Storage.getLoans(); const insts=await Storage.getInstallments(); const accounts=await Storage.getAccounts();
    const c=_chartColors();
    const lentByAcc={},recByAcc={};
    accounts.forEach(a=>{lentByAcc[a.id]=0;recByAcc[a.id]=0;});
    loans.forEach(l=>{lentByAcc[l.accountId]=(lentByAcc[l.accountId]||0)+Number((l.totalWithdrawn!=null?l.totalWithdrawn:l.totalAmount)||0);});
    for(const i of insts.filter(i=>i.status==='paid')){const loan=loans.find(l=>l.id===i.loanId);if(loan)recByAcc[loan.accountId]=(recByAcc[loan.accountId]||0)+Number(i.paidAmount||i.amount||0);}
    _charts.lentRec=new Chart(ctx,{type:'bar',data:{labels:accounts.map(a=>a.name),datasets:[{label:'Emprestado',data:_maskData(accounts.map(a=>lentByAcc[a.id]||0)),backgroundColor:'#2563EB88',borderColor:'#2563EB',borderWidth:2,borderRadius:6},{label:'Recuperado',data:_maskData(accounts.map(a=>recByAcc[a.id]||0)),backgroundColor:'#10B98188',borderColor:'#10B981',borderWidth:2,borderRadius:6}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{labels:{color:c.text}},tooltip:{callbacks:{label:ctx=>{const accId=accounts[ctx.dataIndex]?.id;const val=ctx.dataset.label==='Emprestado'?lentByAcc[accId]:recByAcc[accId];return ' '+ctx.dataset.label+': '+_fmt(val||0);}}}},scales:{x:{ticks:{color:c.text},grid:{color:c.grid}},y:{ticks:{color:c.text,callback:v=>Utils.fmtMoney(v)},grid:{color:c.grid}}}}});
  }

  async function _chartInstallmentsStatus() {
    _destroyChart('instStatus');
    const ctx=document.getElementById('chart-installments'); if(!ctx)return;
    const insts=await Storage.getInstallments(); const c=_chartColors();
    const paid=insts.filter(i=>i.status==='paid').length, pending=insts.filter(i=>i.status==='pending').length, overdue=insts.filter(i=>i.status==='overdue').length;
    _charts.instStatus=new Chart(ctx,{type:'pie',data:{labels:['Pagas','Pendentes','Atrasadas'],datasets:[{data:[paid,pending,overdue],backgroundColor:['#10B981','#F59E0B','#EF4444'],borderWidth:3,borderColor:document.body.classList.contains('dark')?'#1E293B':'#FFFFFF'}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{position:'bottom',labels:{color:c.text,padding:16,font:{size:13}}}}}});
  }

  async function _renderAlerts() {
    const container=document.getElementById('alerts-list'); if(!container)return;
    const today=new Date(); const todayStr=today.toISOString().slice(0,10);
    const insts=await Storage.getInstallments(); const loans=await Storage.getLoans(); const accounts=await Storage.getAccounts();
    const alerts=[];
    insts.forEach(inst=>{
      if(inst.status==='paid')return;
      const due=new Date(inst.dueDate+'T00:00:00'); const diff=Math.floor((due-today)/86400000);
      const loan=loans.find(l=>l.id===inst.loanId); const acc=loan?accounts.find(a=>a.id===loan.accountId):null;
      const label=loan?loan.reason:'N/A'; const acName=acc?acc.name:'?';
      if(inst.dueDate<todayStr) alerts.push({type:'overdue',label:`Parcela ${inst.number}/${inst.total} – ${label} (${acName})`,date:inst.dueDate,amount:inst.amount,diff});
      else if(diff<=7)  alerts.push({type:'warn7', label:`Parcela ${inst.number}/${inst.total} – ${label} (${acName})`,date:inst.dueDate,amount:inst.amount,diff});
      else if(diff<=15) alerts.push({type:'warn15',label:`Parcela ${inst.number}/${inst.total} – ${label} (${acName})`,date:inst.dueDate,amount:inst.amount,diff});
      else if(diff<=30) alerts.push({type:'warn30',label:`Parcela ${inst.number}/${inst.total} – ${label} (${acName})`,date:inst.dueDate,amount:inst.amount,diff});
    });
    if(alerts.length===0){container.innerHTML='<p class="empty-state">Nenhum alerta no momento. ✅</p>';return;}
    const typeMap={overdue:{cls:'alert-danger',icon:'🔴',txt:'Vencida'},warn7:{cls:'alert-warning',icon:'🟠',txt:'Vence em 7 dias'},warn15:{cls:'alert-info',icon:'🟡',txt:'Vence em 15 dias'},warn30:{cls:'alert-muted',icon:'🔵',txt:'Vence em 30 dias'}};
    container.innerHTML=alerts.map(a=>{const m=typeMap[a.type];return `<div class="alert-item ${m.cls}"><span class="alert-icon">${m.icon}</span><div class="alert-body"><span class="alert-title">${a.label}</span><span class="alert-meta">${m.txt} · ${new Date(a.date+'T00:00:00').toLocaleDateString('pt-BR')} · ${_fmt(a.amount)}</span></div></div>`;}).join('');
  }

  /**
   * Resumo de previsão de entradas (item 1 da sugestão): mostra quanto
   * está previsto para retornar este mês e no próximo, com base nas
   * parcelas pendentes/atrasadas de todos os empréstimos.
   */
  async function _renderForecastSummary() {
    const container=document.getElementById('forecast-summary'); if(!container)return;
    const insts=await Storage.getInstallments();
    const today=new Date();
    const todayStr=today.toISOString().slice(0,10);
    const curKey=`${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}`;
    const nextDate=new Date(today.getFullYear(), today.getMonth()+1, 1);
    const nextKey=`${nextDate.getFullYear()}-${String(nextDate.getMonth()+1).padStart(2,'0')}`;

    const pending=insts.filter(i=>i.status!=='paid');
    const curTotal=pending.filter(i=>i.dueDate.slice(0,7)===curKey).reduce((s,i)=>s+Number(i.amount||0),0);
    const nextTotal=pending.filter(i=>i.dueDate.slice(0,7)===nextKey).reduce((s,i)=>s+Number(i.amount||0),0);
    const overdueTotal=pending.filter(i=>i.dueDate<todayStr).reduce((s,i)=>s+Number(i.amount||0),0);

    const curLabel=today.toLocaleDateString('pt-BR',{month:'long'});
    const nextLabel=nextDate.toLocaleDateString('pt-BR',{month:'long'});

    if(curTotal===0 && nextTotal===0 && overdueTotal===0){
      container.innerHTML='';
      return;
    }

    container.innerHTML=`<div class="card" style="margin-bottom:20px">
      <div class="page-header" style="margin-bottom:12px"><h2 style="font-size:15px;font-weight:700;">📅 Previsão de Entradas</h2></div>
      <div class="kpi-grid" style="margin-bottom:0">
        ${overdueTotal>0?`<div class="kpi-card"><div class="kpi-label">Atrasado</div><div class="kpi-value text-danger">${_fmt(overdueTotal)}</div></div>`:''}
        <div class="kpi-card"><div class="kpi-label" style="text-transform:capitalize">Previsto em ${curLabel}</div><div class="kpi-value text-primary">${_fmt(curTotal)}</div></div>
        <div class="kpi-card"><div class="kpi-label" style="text-transform:capitalize">Previsto em ${nextLabel}</div><div class="kpi-value">${_fmt(nextTotal)}</div></div>
      </div>
    </div>`;
  }

  async function render() {
    const kpis=await _calcKPIs();
    _renderKPIs(kpis);
    await Promise.all([_chartBalanceByAccount(),_chartMonthly(),_chartLentVsRecovered(),_chartInstallmentsStatus(),_renderAlerts(),_renderForecastSummary()]);
  }

  return { render };
})();
