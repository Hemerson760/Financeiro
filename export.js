/**
 * export.js — versão async para Firebase
 */
const Export = (() => {
  function _fmt(v){return Number(v||0).toLocaleString('pt-BR',{minimumFractionDigits:2,style:'currency',currency:'BRL'});}
  function _fmtDate(d){if(!d)return '';return new Date(d+'T00:00:00').toLocaleDateString('pt-BR');}

  async function toExcel(){
    if(typeof XLSX==='undefined')return App.toast('Biblioteca XLSX não carregada.','error');
    const wb=XLSX.utils.book_new();
    const accounts=await Storage.getAccounts(true);
    const wsAcc=XLSX.utils.json_to_sheet(accounts.map(a=>({'Nome':a.name,'Responsável':a.owner,'Descrição':a.description||'','Saldo Inicial':Number(a.initialBalance),'Saldo Atual':Number(a.balance),'Status':a.active?'Ativa':'Arquivada'})));
    XLSX.utils.book_append_sheet(wb,wsAcc,'Contas');

    const txs=await Storage.getTransactions();
    const typeMap={income:'Entrada',expense:'Saída',loan:'Retirada c/ Dev.'};
    const wsTx=XLSX.utils.json_to_sheet(txs.sort((a,b)=>b.date.localeCompare(a.date)).map(t=>{const acc=accounts.find(a=>a.id===t.accountId);return {'Data':_fmtDate(t.date),'Conta':acc?acc.name:'','Tipo':typeMap[t.type]||t.type,'Valor':Number(t.amount),'Quem':t.who,'Motivo':t.reason,'Observações':t.obs||''};}));
    XLSX.utils.book_append_sheet(wb,wsTx,'Movimentações');

    const loans=await Storage.getLoans();
    const allInsts=await Storage.getInstallments();
    const wsLoans=XLSX.utils.json_to_sheet(loans.map(l=>{const acc=accounts.find(a=>a.id===l.accountId);const paid=allInsts.filter(i=>i.loanId===l.id&&i.status==='paid').reduce((s,i)=>s+Number(i.paidAmount||i.amount),0);return {'Conta':acc?acc.name:'','Motivo':l.reason,'Quem':l.who,'Data':_fmtDate(l.date),'Valor Total':Number(l.totalAmount),'Pago':paid,'Restante':Number(l.totalAmount)-paid,'Parcelas':l.count};}));
    XLSX.utils.book_append_sheet(wb,wsLoans,'Empréstimos');

    const statusMap={paid:'Pago',pending:'Pendente',overdue:'Atrasado'};
    const wsInsts=XLSX.utils.json_to_sheet(allInsts.map(i=>{const loan=loans.find(l=>l.id===i.loanId);const acc=loan?accounts.find(a=>a.id===loan.accountId):null;return {'Conta':acc?acc.name:'','Empréstimo':loan?loan.reason:'','Parcela':`${i.number}/${i.total}`,'Vencimento':_fmtDate(i.dueDate),'Valor':Number(i.amount),'Status':statusMap[i.status]||i.status,'Pago em':i.paidAt?_fmtDate(i.paidAt):'','Valor Pago':i.paidAmount?Number(i.paidAmount):''};}));
    XLSX.utils.book_append_sheet(wb,wsInsts,'Parcelas');

    [wsAcc,wsTx,wsLoans,wsInsts].forEach(ws=>{if(ws['!ref']){const range=XLSX.utils.decode_range(ws['!ref']);ws['!cols']=Array.from({length:range.e.c+1},()=>({wch:18}));}});
    XLSX.writeFile(wb,`Financeiro_${new Date().toISOString().slice(0,10)}.xlsx`);
    App.toast('Excel gerado!','success');
  }

  async function toPDF(){
    if(typeof jspdf==='undefined'&&typeof jsPDF==='undefined')return App.toast('Biblioteca jsPDF não carregada.','error');
    const {jsPDF}=window.jspdf||window;
    const doc=new jsPDF({orientation:'portrait',unit:'mm',format:'a4'});
    const pageW=210,margin=15; let y=margin;
    doc.setFillColor(37,99,235); doc.rect(0,0,pageW,28,'F');
    doc.setTextColor(255,255,255); doc.setFontSize(16); doc.setFont('helvetica','bold');
    doc.text('CONTROLE FINANCEIRO',margin,13);
    doc.setFontSize(9); doc.setFont('helvetica','normal');
    doc.text(`Relatório gerado em ${new Date().toLocaleString('pt-BR')}`,margin,21);
    y=38; doc.setTextColor(30,41,59);

    const accounts=await Storage.getAccounts();
    const loans=await Storage.getLoans();
    const insts=await Storage.getInstallments();
    const today=new Date().toISOString().slice(0,10);
    const totalBalance=accounts.reduce((s,a)=>s+Number(a.balance),0);
    const totalLent=loans.reduce((s,l)=>s+Number((l.totalWithdrawn!=null?l.totalWithdrawn:l.totalAmount)||0),0);
    const totalToReceive=loans.reduce((s,l)=>s+Number(l.totalAmount||0),0);
    const totalRecovered=insts.filter(i=>i.status==='paid').reduce((s,i)=>s+Number(i.paidAmount||i.amount),0);
    const overdue=insts.filter(i=>i.status!=='paid'&&i.dueDate<today).length;

    doc.setFontSize(13); doc.setFont('helvetica','bold'); doc.text('Resumo Geral',margin,y); y+=8;
    const summary=[['Saldo Total',_fmt(totalBalance)],['Total Emprestado',_fmt(totalLent)],['Total Recuperado',_fmt(totalRecovered)],['A Receber',_fmt(totalToReceive-totalRecovered)],['Parcelas Atrasadas',String(overdue)]];
    doc.setFontSize(9); doc.setFont('helvetica','normal');
    summary.forEach(([k,v])=>{doc.setFillColor(248,250,252);doc.rect(margin,y-4,pageW-margin*2,7,'F');doc.setFont('helvetica','bold');doc.text(k,margin+2,y);doc.setFont('helvetica','normal');doc.text(v,pageW-margin-2,y,{align:'right'});y+=8;});
    y+=4;

    doc.setFontSize(12); doc.setFont('helvetica','bold'); doc.text('Contas',margin,y); y+=6;
    _drawTable(doc,['Nome','Responsável','Saldo Inicial','Saldo Atual'],accounts.map(a=>[a.name,a.owner,_fmt(a.initialBalance),_fmt(a.balance)]),margin,y,pageW);
    y+=(accounts.length+1)*7+6;

    const openLoans=loans.filter(l=>insts.filter(i=>i.loanId===l.id).some(i=>i.status!=='paid'));
    if(openLoans.length>0){
      if(y>230){doc.addPage();y=margin;}
      doc.setFontSize(12); doc.setFont('helvetica','bold'); doc.text('Empréstimos em Aberto',margin,y); y+=6;
      _drawTable(doc,['Conta','Motivo','Total','Pago','Restante'],openLoans.map(l=>{const acc=accounts.find(a=>a.id===l.accountId);const paid=insts.filter(i=>i.loanId===l.id&&i.status==='paid').reduce((s,i)=>s+Number(i.paidAmount||i.amount),0);return [acc?acc.name:'?',l.reason.substring(0,25),_fmt(l.totalAmount),_fmt(paid),_fmt(Number(l.totalAmount)-paid)];}),margin,y,pageW);
      y+=(openLoans.length+1)*7+6;
    }

    const overdueInsts=insts.filter(i=>i.status!=='paid'&&i.dueDate<today);
    if(overdueInsts.length>0){
      if(y>220){doc.addPage();y=margin;}
      doc.setFontSize(12); doc.setFont('helvetica','bold'); doc.text('Parcelas Atrasadas',margin,y); y+=6;
      _drawTable(doc,['Conta','Empréstimo','Parcela','Vencimento','Valor'],overdueInsts.slice(0,20).map(i=>{const loan=loans.find(l=>l.id===i.loanId);const acc=loan?accounts.find(a=>a.id===loan.accountId):null;return [acc?acc.name:'?',loan?loan.reason.substring(0,20):'',`${i.number}/${i.total}`,_fmtDate(i.dueDate),_fmt(i.amount)];}),margin,y,pageW);
    }

    const totalPages=doc.internal.getNumberOfPages();
    for(let p=1;p<=totalPages;p++){doc.setPage(p);doc.setFontSize(8);doc.setTextColor(148,163,184);doc.text(`Controle Financeiro · Página ${p} de ${totalPages}`,pageW/2,292,{align:'center'});}
    doc.save(`Relatorio_${new Date().toISOString().slice(0,10)}.pdf`);
    App.toast('PDF gerado!','success');
  }

  function _drawTable(doc,headers,rows,x,y,pageW){
    const colW=(pageW-x*2)/headers.length;
    doc.setFontSize(8);
    doc.setFillColor(37,99,235); doc.rect(x,y-4,pageW-x*2,6,'F');
    doc.setTextColor(255,255,255); doc.setFont('helvetica','bold');
    headers.forEach((h,i)=>doc.text(h,x+colW*i+1,y)); y+=7;
    doc.setFont('helvetica','normal');
    rows.forEach((row,ri)=>{if(ri%2===0){doc.setFillColor(248,250,252);doc.rect(x,y-4,pageW-x*2,6,'F');}doc.setTextColor(30,41,59);row.forEach((cell,i)=>doc.text(String(cell),x+colW*i+1,y));y+=7;});
  }

  async function backupJSON(){
    const data=await Storage.exportAll();
    const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a'); a.href=url; a.download=`backup_${new Date().toISOString().slice(0,10)}.json`; a.click();
    URL.revokeObjectURL(url); App.toast('Backup gerado!','success');
  }

  async function restoreJSON(){
    const input=document.createElement('input'); input.type='file'; input.accept='.json';
    input.onchange=async e=>{
      const file=e.target.files[0]; if(!file)return;
      const reader=new FileReader();
      reader.onload=async ev=>{
        try{
          const data=JSON.parse(ev.target.result);
          if(!confirm('Isso vai mesclar os dados do backup com os dados atuais. Confirmar?'))return;
          await Storage.importAll(data);
          App.toast('Dados restaurados! Recarregando...','success');
          setTimeout(()=>location.reload(),1500);
        }catch(err){App.toast('Arquivo inválido: '+err.message,'error');}
      };
      reader.readAsText(file);
    };
    input.click();
  }

  return {toExcel,toPDF,backupJSON,restoreJSON};
})();
