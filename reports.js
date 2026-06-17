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

    // popula "Quem realizou" com nomes de empréstimos e movimentações
    const whoSel=document.getElementById('report-who');
    if(whoSel){
      const whoCurrent=whoSel.value;
      const loans=await Storage.getLoans();
      const txs=await Storage.getTransactions();
      const names=[...new Set([...loans.map(l=>l.who),...txs.map(t=>t.who)].filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
      whoSel.innerHTML='<option value="">Todos</option>'+names.map(n=>`<option value="${n}">${n}</option>`).join('');
      if(whoCurrent && names.includes(whoCurrent)) whoSel.value=whoCurrent;
    }
  }

  async function generate() {
    const accId=document.getElementById('report-account')?.value||'';
    const type=document.getElementById('report-type')?.value||'';
    const who=document.getElementById('report-who')?.value||'';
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
    if(who)  filtTxs=filtTxs.filter(t=>t.who===who);
    if(from) filtTxs=filtTxs.filter(t=>t.date>=from);
    if(to)   filtTxs=filtTxs.filter(t=>t.date<=to);

    const totalIn=filtTxs.filter(t=>t.type==='income').reduce((s,t)=>s+Number(t.amount),0);
    const totalOut=filtTxs.filter(t=>t.type==='expense').reduce((s,t)=>s+Number(t.amount),0);
    const totalLoan=filtTxs.filter(t=>t.type==='loan').reduce((s,t)=>s+Number(t.amount),0);

    // empréstimos que atendem aos filtros de conta e "quem realizou"
    let filteredLoans=[...loans];
    if(accId) filteredLoans=filteredLoans.filter(l=>l.accountId===accId);
    if(who)   filteredLoans=filteredLoans.filter(l=>l.who===who);
    const filteredLoanIds=new Set(filteredLoans.map(l=>l.id));

    let filtInsts=insts.filter(i=>filteredLoanIds.has(i.loanId));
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
    _renderForecast(filteredLoans, insts, today);
    _renderRecoveryEvolution(filteredLoans, insts);
  }

  /**
   * Evolução de quanto cada "quem realizou" já devolveu ao longo do tempo
   * (item 3 da sugestão). Acumula os pagamentos de parcelas mês a mês.
   */
  let _evolutionChart = null;
  function _renderRecoveryEvolution(filteredLoans, allInsts){
    const ctx=document.getElementById('chart-evolution');
    if(!ctx)return;
    if(_evolutionChart){_evolutionChart.destroy();_evolutionChart=null;}

    const loanIds=new Set(filteredLoans.map(l=>l.id));
    const paidInsts=allInsts.filter(i=>loanIds.has(i.loanId) && i.status==='paid' && i.paidAt);

    if(paidInsts.length===0){
      const c=ctx.getContext('2d');
      c.clearRect(0,0,ctx.width,ctx.height);
      return;
    }

    // agrupa por AAAA-MM e acumula
    const byMonth={};
    for(const i of paidInsts){
      const key=i.paidAt.slice(0,7);
      byMonth[key]=(byMonth[key]||0)+Number(i.paidAmount||i.amount||0);
    }
    const months=Object.keys(byMonth).sort();
    let acc=0;
    const cumulative=months.map(m=>{ acc+=byMonth[m]; return acc; });

    const isDark=document.body.classList.contains('dark');
    const textColor=isDark?'#E2E8F0':'#1E293B';
    const gridColor=isDark?'rgba(255,255,255,0.08)':'rgba(0,0,0,0.06)';

    _evolutionChart=new Chart(ctx,{
      type:'line',
      data:{
        labels:months.map(m=>{const d=new Date(m+'-01T00:00:00');return d.toLocaleDateString('pt-BR',{month:'short',year:'2-digit'});}),
        datasets:[{
          label:'Total Recuperado (acumulado)',
          data:Utils.isHidden()?cumulative.map(()=>1):cumulative,
          borderColor:'#10B981', backgroundColor:'#10B98133',
          borderWidth:2, fill:true, tension:0.3,
        }],
      },
      options:{
        responsive:true, maintainAspectRatio:false,
        plugins:{legend:{labels:{color:textColor}}, tooltip:{callbacks:{label:ctx=>' '+Utils.fmtMoney(cumulative[ctx.dataIndex])}}},
        scales:{
          x:{ticks:{color:textColor},grid:{color:gridColor}},
          y:{ticks:{color:textColor,callback:v=>Utils.fmtMoney(v)},grid:{color:gridColor}},
        },
      },
    });
  }

  /**
   * Previsão de Entradas Mês a Mês (Etapa 5).
   * Agrupa as parcelas pendentes/atrasadas dos empréstimos filtrados
   * por mês de vencimento, mostrando quanto está previsto receber
   * em cada um dos próximos meses.
   */
  let _forecastChart = null;
  function _renderForecast(filteredLoans, allInsts, today){
    const tableBox=document.getElementById('report-forecast-table');
    const loanIds=new Set(filteredLoans.map(l=>l.id));
    const relevant=allInsts.filter(i=>loanIds.has(i.loanId) && i.status!=='paid');

    if(relevant.length===0){
      if(tableBox)tableBox.innerHTML='<p class="empty-state">Nenhuma parcela pendente para os filtros selecionados.</p>';
      if(_forecastChart){_forecastChart.destroy();_forecastChart=null;}
      const ctx=document.getElementById('chart-forecast');
      if(ctx){const c=ctx.getContext('2d');c.clearRect(0,0,ctx.width,ctx.height);}
      return;
    }

    // agrupa por AAAA-MM
    const byMonth={};
    for(const i of relevant){
      const key=i.dueDate.slice(0,7); // "2026-07"
      if(!byMonth[key]) byMonth[key]={total:0, overdue:0, count:0};
      byMonth[key].total+=Number(i.amount||0);
      byMonth[key].count+=1;
      if(i.dueDate<today) byMonth[key].overdue+=Number(i.amount||0);
    }

    const months=Object.keys(byMonth).sort();

    if(tableBox){
      tableBox.innerHTML=`<table class="data-table">
        <thead><tr><th>Mês</th><th>Parcelas</th><th>Valor Previsto</th><th>Já Atrasado</th></tr></thead>
        <tbody>${months.map(m=>{
          const d=new Date(m+'-01T00:00:00');
          const label=d.toLocaleDateString('pt-BR',{month:'long',year:'numeric'});
          const data=byMonth[m];
          return `<tr>
            <td style="text-transform:capitalize">${label}</td>
            <td>${data.count}</td>
            <td class="fw-bold">${_fmt(data.total)}</td>
            <td class="${data.overdue>0?'text-danger fw-bold':'text-muted'}">${data.overdue>0?_fmt(data.overdue):'—'}</td>
          </tr>`;
        }).join('')}</tbody>
      </table>`;
    }

    const ctx=document.getElementById('chart-forecast');
    if(ctx){
      if(_forecastChart){_forecastChart.destroy();_forecastChart=null;}
      const isDark=document.body.classList.contains('dark');
      const textColor=isDark?'#E2E8F0':'#1E293B';
      const gridColor=isDark?'rgba(255,255,255,0.08)':'rgba(0,0,0,0.06)';
      _forecastChart=new Chart(ctx,{
        type:'bar',
        data:{
          labels:months.map(m=>{const d=new Date(m+'-01T00:00:00');return d.toLocaleDateString('pt-BR',{month:'short',year:'2-digit'});}),
          datasets:[{label:'Previsto', data:Utils.isHidden()?months.map(()=>1):months.map(m=>byMonth[m].total), backgroundColor:'#2563EB88', borderColor:'#2563EB', borderWidth:2, borderRadius:6}],
        },
        options:{
          responsive:true, maintainAspectRatio:false,
          plugins:{legend:{labels:{color:textColor}}, tooltip:{callbacks:{label:ctx=>' '+Utils.fmtMoney(months[ctx.dataIndex]?byMonth[months[ctx.dataIndex]].total:0)}}},
          scales:{
            x:{ticks:{color:textColor},grid:{color:gridColor}},
            y:{ticks:{color:textColor,callback:v=>Utils.fmtMoney(v)},grid:{color:gridColor}},
          },
        },
      });
    }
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
