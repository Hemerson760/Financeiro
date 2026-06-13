/**
 * storage.js — Firebase Firestore (versão compat, funciona sem servidor)
 * Usa a versão "compat" do Firebase que não precisa de módulos ES.
 */

const Storage = (() => {

  // ── Firebase já inicializado no index.html ────────────────────────────────
  const _db = firebase.firestore();

  // ── helpers ───────────────────────────────────────────────────────────────

  function _uid() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2, 6);
  }

  async function _getAll(col) {
    const snap = await _db.collection(col).get();
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
  }

  async function _save(col, data) {
    if (!data.id) data.id = _uid();
    await _db.collection(col).doc(data.id).set(data);
    return data;
  }

  async function _delete(col, id) {
    await _db.collection(col).doc(id).delete();
  }

  async function _getById(col, id) {
    const snap = await _db.collection(col).doc(id).get();
    return snap.exists ? { id: snap.id, ...snap.data() } : null;
  }

  // ── inicialização ─────────────────────────────────────────────────────────

  async function init() {
    const accounts = await _getAll('accounts');
    if (accounts.length === 0) {
      await _save('accounts', {
        id: _uid(), name: 'Hemerson', owner: 'Hemerson',
        description: 'Conta principal de Hemerson',
        initialBalance: 10000, balance: 10000,
        active: true, createdAt: new Date().toISOString(),
      });
      await _save('accounts', {
        id: _uid(), name: 'Ana Paula', owner: 'Ana Paula',
        description: 'Conta principal de Ana Paula',
        initialBalance: 5000, balance: 5000,
        active: true, createdAt: new Date().toISOString(),
      });
    }
    const settings = await _getAll('settings');
    if (settings.length === 0) {
      await _save('settings', { id: 'main', theme: 'light' });
    }
  }

  // ── CONTAS ────────────────────────────────────────────────────────────────

  async function getAccounts(includeArchived = false) {
    const all = await _getAll('accounts');
    return includeArchived ? all : all.filter(a => a.active);
  }

  async function getAccountById(id) {
    return await _getById('accounts', id);
  }

  async function saveAccount(data) {
    if (!data.id) {
      data.id = _uid();
      data.createdAt = new Date().toISOString();
      data.active = true;
      data.balance = Number(data.initialBalance) || 0;
    }
    return await _save('accounts', data);
  }

  async function archiveAccount(id) {
    await _db.collection('accounts').doc(id).update({ active: false });
  }

  async function deleteAccount(id) {
    await _delete('accounts', id);
  }

  async function updateAccountBalance(id, delta) {
    const acc = await getAccountById(id);
    if (acc) {
      await _db.collection('accounts').doc(id).update({
        balance: (Number(acc.balance) || 0) + delta
      });
    }
  }

  // ── TRANSAÇÕES ────────────────────────────────────────────────────────────

  async function getTransactions() {
    return await _getAll('transactions');
  }

  async function getTransactionsByAccount(accountId) {
    const all = await getTransactions();
    return all.filter(t => t.accountId === accountId);
  }

  async function saveTransaction(data) {
    if (!data.id) {
      data.id = _uid();
      data.createdAt = new Date().toISOString();
    }
    return await _save('transactions', data);
  }

  async function deleteTransaction(id) {
    await _delete('transactions', id);
  }

  // ── EMPRÉSTIMOS ───────────────────────────────────────────────────────────

  async function getLoans() {
    return await _getAll('loans');
  }

  async function getLoanById(id) {
    return await _getById('loans', id);
  }

  async function getLoansByAccount(accountId) {
    const all = await getLoans();
    return all.filter(l => l.accountId === accountId);
  }

  async function saveLoan(data) {
    if (!data.id) {
      data.id = _uid();
      data.createdAt = new Date().toISOString();
    }
    return await _save('loans', data);
  }

  async function deleteLoan(id) {
    await _delete('loans', id);
    const insts = await getInstallments();
    for (const i of insts.filter(i => i.loanId === id)) {
      await _delete('installments', i.id);
    }
  }

  // ── PARCELAS ──────────────────────────────────────────────────────────────

  async function getInstallments() {
    return await _getAll('installments');
  }

  async function getInstallmentsByLoan(loanId) {
    const all = await getInstallments();
    return all.filter(i => i.loanId === loanId);
  }

  async function saveInstallment(data) {
    if (!data.id) data.id = _uid();
    return await _save('installments', data);
  }

  async function saveInstallments(list) {
    for (const item of list) {
      if (!item.id) item.id = _uid();
      await _save('installments', item);
    }
  }

  // ── CONFIGURAÇÕES ─────────────────────────────────────────────────────────

  async function getSettings() {
    const snap = await _db.collection('settings').doc('main').get();
    return snap.exists ? snap.data() : { theme: 'light' };
  }

  async function saveSettings(data) {
    const cur = await getSettings();
    await _db.collection('settings').doc('main').set({ ...cur, ...data });
  }

  // ── BACKUP ────────────────────────────────────────────────────────────────

  async function exportAll() {
    return {
      exportedAt:   new Date().toISOString(),
      accounts:     await _getAll('accounts'),
      transactions: await _getAll('transactions'),
      loans:        await _getAll('loans'),
      installments: await _getAll('installments'),
      settings:     await _getAll('settings'),
    };
  }

  async function importAll(data) {
    if (!data || typeof data !== 'object') throw new Error('Dados inválidos');
    for (const col of ['accounts','transactions','loans','installments','settings']) {
      if (data[col]) {
        for (const item of data[col]) {
          await _save(col, item);
        }
      }
    }
  }

  // ── exportação pública ────────────────────────────────────────────────────
  return {
    init, uid: _uid,
    getAccounts, getAccountById, saveAccount, archiveAccount, deleteAccount, updateAccountBalance,
    getTransactions, getTransactionsByAccount, saveTransaction, deleteTransaction,
    getLoans, getLoanById, getLoansByAccount, saveLoan, deleteLoan,
    getInstallments, getInstallmentsByLoan, saveInstallment, saveInstallments,
    getSettings, saveSettings,
    exportAll, importAll,
  };
})();
