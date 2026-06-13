/**
 * app.js — versão async para Firebase
 */
const App = (() => {
  let _currentPage = 'dashboard';

  const _pages = {
    dashboard:    async () => { await Dashboard.render(); },
    accounts:     async () => { await Accounts.render(); },
    transactions: async () => { await _populateAccountFilter('filter-tx-account'); await Transactions.render(); },
    loans:        async () => { await _populateAccountFilter('filter-loan-account'); await Transactions.renderLoans(); },
    timeline:     async () => { await _populateAccountFilter('filter-tl-account'); await Transactions.renderTimeline(); },
    reports:      async () => { await Reports.render(); },
    export:       async () => {},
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
    await _pages[page]();
  }

  async function _populateAccountFilter(id) {
    const sel=document.getElementById(id); if(!sel||sel.dataset.populated)return;
    const accounts=await Storage.getAccounts();
    sel.innerHTML='<option value="">Todas as contas</option>'+accounts.map(a=>`<option value="${a.id}">${a.name}</option>`).join('');
    sel.dataset.populated='1';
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

  async function init() {
    const {theme}=await Storage.getSettings();
    _applyTheme(theme);
    document.querySelectorAll('.nav-item[data-page]').forEach(el=>{
      el.addEventListener('click',()=>navigate(el.dataset.page));
    });
    document.getElementById('modal-overlay')?.addEventListener('click',function(e){if(e.target===this)closeModal();});
    document.addEventListener('keydown',e=>{if(e.key==='Escape')closeModal();});
    await navigate('dashboard');
  }

  return {init,navigate,toggleTheme,toggleSidebar,closeModal,toast};
})();
