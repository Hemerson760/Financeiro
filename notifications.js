/**
 * notifications.js — Notificações locais de vencimento (Etapa 6, item 4)
 *
 * Usa a API de Notification do navegador para avisar sobre parcelas
 * que vencem hoje ou estão atrasadas. Funciona enquanto o app/PWA
 * estiver aberto (ou em segundo plano, se o navegador suportar
 * Service Worker + Periodic Background Sync — aqui usamos uma
 * verificação simples ao abrir o app + checagem periódica enquanto
 * a aba estiver ativa).
 *
 * Persistência: a preferência (ativado/desativado) é salva em
 * Storage.settings, e o histórico do que já foi notificado hoje
 * fica no localStorage para não notificar a mesma parcela 2x no dia.
 */
const Notifications = (() => {
  const NOTIFIED_KEY = 'fin_notified_today';
  let _intervalId = null;

  /**
   * Retorna se as notificações estão habilitadas nas configurações do sistema.
   */
  async function isEnabled(){
    const settings=await Storage.getSettings();
    return !!settings.notificationsEnabled;
  }

  /**
   * Solicita permissão do navegador e ativa/desativa a preferência.
   */
  async function setEnabled(enabled){
    if(enabled){
      if(!('Notification' in window)){
        App.toast('Seu navegador não suporta notificações.','error');
        return false;
      }
      let permission=Notification.permission;
      if(permission==='default'){
        permission=await Notification.requestPermission();
      }
      if(permission!=='granted'){
        App.toast('Permissão de notificações negada pelo navegador.','error');
        return false;
      }
    }
    await Storage.saveSettings({notificationsEnabled:enabled});
    if(enabled) start(); else stop();
    return true;
  }

  /**
   * Verifica parcelas que vencem hoje ou estão atrasadas e dispara
   * notificações locais (uma por parcela, no máximo 1x por dia).
   */
  async function checkDueInstallments(){
    if(!('Notification' in window) || Notification.permission!=='granted') return;
    const enabled=await isEnabled();
    if(!enabled) return;

    const today=new Date().toISOString().slice(0,10);
    const insts=await Storage.getInstallments();
    const loans=await Storage.getLoans();
    const accounts=await Storage.getAccounts(true);

    const dueOrOverdue=insts.filter(i=>i.status!=='paid' && i.dueDate<=today);
    if(dueOrOverdue.length===0) return;

    // evita notificar a mesma parcela mais de uma vez no mesmo dia
    let notifiedToday={};
    try{
      const raw=localStorage.getItem(NOTIFIED_KEY);
      notifiedToday=raw?JSON.parse(raw):{};
    }catch(e){ notifiedToday={}; }

    if(notifiedToday.date!==today){
      notifiedToday={date:today, ids:[]};
    }

    const toNotify=dueOrOverdue.filter(i=>!notifiedToday.ids.includes(i.id));
    if(toNotify.length===0) return;

    for(const inst of toNotify){
      const loan=loans.find(l=>l.id===inst.loanId);
      const acc=loan?accounts.find(a=>a.id===loan.accountId):null;
      const isOverdue=inst.dueDate<today;
      const title=isOverdue?'⚠️ Parcela atrasada':'📅 Parcela vence hoje';
      const body=`${loan?loan.reason:'Empréstimo'} (${acc?acc.name:'?'}) — Parcela ${inst.number}/${inst.total}: ${Utils.fmtMoney(inst.amount)}`;
      try{
        new Notification(title, { body, icon:'icon-192.svg', tag:`inst-${inst.id}-${today}` });
      }catch(e){ /* ambiente sem suporte total a Notification */ }
      notifiedToday.ids.push(inst.id);
    }

    localStorage.setItem(NOTIFIED_KEY, JSON.stringify(notifiedToday));
  }

  /**
   * Inicia a checagem periódica (a cada 30 minutos) enquanto o app
   * estiver aberto, além de uma checagem imediata.
   */
  function start(){
    checkDueInstallments();
    if(_intervalId) clearInterval(_intervalId);
    _intervalId = setInterval(checkDueInstallments, 30*60*1000); // 30 minutos
  }

  function stop(){
    if(_intervalId){ clearInterval(_intervalId); _intervalId=null; }
  }

  /**
   * Inicializa o módulo: se já estiver habilitado nas configurações
   * E o navegador já tiver concedido permissão, inicia a checagem.
   */
  async function init(){
    const enabled=await isEnabled();
    if(enabled && 'Notification' in window && Notification.permission==='granted'){
      start();
    }
  }

  return { isEnabled, setEnabled, checkDueInstallments, init };
})();
