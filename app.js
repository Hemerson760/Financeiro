/**
 * app.js — versão async para Firebase
 */
const App = (() => {
  let _currentPage = 'dashboard';

  const _pages = {
    dashboard:    async () => { await Dashboard.render(); },
    accounts:     async () => { await Accounts.render(); },
    transactions: async () => { await _populateAccountFilter('filter-tx-account'); await Transactions.render(); },
    loans:        async () => { await _populateAccountFilter('filter-loan-account'); await _populateWhoFilter(); await Transactions.renderLoans(); },
    timeline:     async () => { await _populateAccountFilter('filter-tl-account'); await Transactions.renderTimeline(); },
    reports:      async () => { await Reports.render(); },
    export:       async () => { await _renderNotificationsStatus(); },
    audit:        async () => { await Audit.render(); await Audit.renderTrash(); },
    tools:        async () => {},
  };

  async function navigate(page) {
    if(!_pages[page])return;
    _currentPage=page;
    document.querySelectorAll('.page').forEach(p=>p.classList.add('hidden'));
    const target=document.getElementById(`page-${page}`);
    if(target)target.classList.remove('hidden');
    document.querySelectorAll('.nav-item').forEach(n=>n.classList.remove('active'));
    const navEl=document.querySelector(`.nav-item[data-page="${page}"]`);
    if(navEl)navEl.classList.add('active');
    document.getElementById('sidebar')?.classList.remove('open');
    document.getElementById('sidebar-overlay')?.classList.remove('visible');
    await _pages[page]();
  }

  async function _populateAccountFilter(id) {
    const sel=document.getElementById(id); if(!sel)return;
    const currentValue=sel.value;
    // inclui contas arquivadas para não "perder" contas com movimentações antigas
    const accounts=await Storage.getAccounts(true);
    sel.innerHTML='<option value="">Todas as contas</option>'+accounts.map(a=>`<option value="${a.id}">${a.name}${!a.active?' (arquivada)':''}</option>`).join('');
    // preserva a seleção anterior, se a conta ainda existir na lista
    if(currentValue && accounts.some(a=>a.id===currentValue)) sel.value=currentValue;
  }

  /**
   * Popula o filtro "Quem realizou" da aba Empréstimos com os nomes
   * já cadastrados em loans.who — em ordem alfabética, sem duplicatas.
   */
  async function _populateWhoFilter() {
    const sel=document.getElementById('filter-loan-who'); if(!sel)return;
    const currentValue=sel.value;
    const loans=await Storage.getLoans();
    const names=[...new Set(loans.map(l=>l.who).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
    sel.innerHTML='<option value="">Todos</option>'+names.map(n=>`<option value="${n}">${n}</option>`).join('');
    if(currentValue && names.includes(currentValue)) sel.value=currentValue;
  }

  function _applyTheme(theme) {
    document.body.classList.toggle('dark',theme==='dark');
    const btn=document.getElementById('theme-toggle');
    if(btn)btn.textContent=theme==='dark'?'☀️':'🌙';
  }

  async function toggleTheme() {
    const settings=await Storage.getSettings();
    const next=settings.theme==='dark'?'light':'dark';
    await Storage.saveSettings({theme:next});
    _applyTheme(next);
    if(_currentPage==='dashboard')await Dashboard.render();
    if(_currentPage==='reports')await Reports.generate();
  }

  /**
   * Atualiza o ícone do botão de ocultação conforme o estado atual.
   */
  function _applyHideValuesIcon() {
    const btn=document.getElementById('hide-values-toggle');
    if(btn) btn.textContent = Utils.isHidden() ? '🙈' : '👁️';
  }

  /**
   * Alterna a ocultação global de valores e re-renderiza a página atual
   * para que todos os valores sejam mascarados/revelados imediatamente.
   */
  async function toggleHideValues() {
    Utils.toggleHidden();
    _applyHideValuesIcon();
    await _rerenderCurrentPage();
    toast(Utils.isHidden() ? 'Valores ocultados.' : 'Valores visíveis.', 'info');

    // remove qualquer foco/seleção residual que cause uma sobreposição cinza
    // visual após o re-render da página
    if (document.activeElement && document.activeElement.blur) {
      document.activeElement.blur();
    }
    if (window.getSelection) {
      window.getSelection().removeAllRanges();
    }
  }

  /**
   * Re-renderiza a página atualmente exibida (usado após alternar
   * tema ou ocultação de valores).
   */
  async function _rerenderCurrentPage() {
    if(_pages[_currentPage]) await _pages[_currentPage]();
  }

  function closeModal() {
    const modal=document.getElementById('modal-overlay');
    if(modal)modal.classList.add('hidden');
  }

  function toast(message,type='info') {
    const container=document.getElementById('toast-container'); if(!container)return;
    const id='toast-'+Date.now();
    const cls={success:'toast-success',error:'toast-error',info:'toast-info',warning:'toast-warning'}[type]||'toast-info';
    const el=document.createElement('div');
    el.className=`toast ${cls}`; el.id=id;
    el.innerHTML=`<span>${message}</span><button onclick="document.getElementById('${id}').remove()">✕</button>`;
    container.appendChild(el);
    setTimeout(()=>el.remove(),4000);
  }

  function toggleSidebar() { document.getElementById('sidebar')?.classList.toggle('open'); }

  /**
   * Atualiza o checkbox e o texto de status da seção de notificações
   * na aba Exportar & Backup.
   */
  async function _renderNotificationsStatus(){
    const checkbox=document.getElementById('notifications-toggle');
    const statusEl=document.getElementById('notifications-status');
    if(!checkbox||!statusEl)return;

    const enabled=await Notifications.isEnabled();
    checkbox.checked=enabled;

    if(!('Notification' in window)){
      statusEl.textContent='⚠️ Seu navegador não suporta notificações.';
      checkbox.disabled=true;
      return;
    }
    if(enabled && Notification.permission==='granted'){
      statusEl.textContent='✅ Notificações ativadas. Você será avisado sobre parcelas vencendo hoje ou atrasadas.';
    } else if(enabled && Notification.permission!=='granted'){
      statusEl.textContent='⚠️ Permissão não concedida pelo navegador. Ative novamente para solicitar.';
    } else {
      statusEl.textContent='Desativado.';
    }
  }

  /**
   * Liga/desliga as notificações de vencimento (solicita permissão se necessário).
   */
  async function toggleNotifications(checked){
    const ok=await Notifications.setEnabled(checked);
    if(checked && ok) toast('Notificações ativadas!','success');
    if(checked && !ok){
      // reverte o checkbox visualmente se a permissão foi negada
      const checkbox=document.getElementById('notifications-toggle');
      if(checkbox) checkbox.checked=false;
    }
    if(!checked) toast('Notificações desativadas.','info');
    await _renderNotificationsStatus();
  }

  async function init() {
    const {theme}=await Storage.getSettings();
    _applyTheme(theme);

    // aplica estado de ocultação salvo (persistência local do navegador)
    document.body.classList.toggle('values-hidden', Utils.isHidden());
    _applyHideValuesIcon();

    document.querySelectorAll('.nav-item[data-page]').forEach(el=>{
      el.addEventListener('click',()=>navigate(el.dataset.page));
    });
    document.getElementById('modal-overlay')?.addEventListener('click',function(e){if(e.target===this)closeModal();});
    document.addEventListener('keydown',e=>{
      if(e.key==='Escape')closeModal();
      // Ctrl+Shift+H -> alterna ocultação de valores
      if(e.ctrlKey && e.shiftKey && (e.key==='H'||e.key==='h')){
        e.preventDefault();
        toggleHideValues();
      }
    });

    // inicializa checagem de notificações (se já habilitado anteriormente)
    await Notifications.init();

    await navigate('dashboard');
  }

  return {init,navigate,toggleTheme,toggleHideValues,toggleSidebar,toggleNotifications,closeModal,toast};
})();
