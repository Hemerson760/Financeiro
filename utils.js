/**
 * utils.js — Funções utilitárias compartilhadas
 * Centraliza formatação monetária e de datas para garantir
 * consistência em todo o sistema (Etapa 1).
 */

const Utils = (() => {

  const HIDE_KEY = 'fin_hide_values';
  let _hideValues = (localStorage.getItem(HIDE_KEY) === '1');

  /**
   * Retorna se os valores monetários estão ocultos no momento.
   */
  function isHidden() {
    return _hideValues;
  }

  /**
   * Define o estado de ocultação global e persiste no localStorage
   * (persistência local do navegador, não no Firebase — é uma preferência
   * de exibição pessoal, não um dado financeiro).
   */
  function setHidden(value) {
    _hideValues = !!value;
    localStorage.setItem(HIDE_KEY, _hideValues ? '1' : '0');
    document.body.classList.toggle('values-hidden', _hideValues);
    document.dispatchEvent(new CustomEvent('hideValuesChanged', { detail: { hidden: _hideValues } }));
  }

  /**
   * Alterna entre mostrar/ocultar valores.
   */
  function toggleHidden() {
    setHidden(!_hideValues);
    return _hideValues;
  }

  /**
   * Formata um valor numérico como moeda brasileira.
   * Sempre retorna no padrão: R$ 1.000,00
   * Trata valores nulos, indefinidos, NaN e strings numéricas.
   * Se a ocultação global estiver ativa, retorna "R$ ••••••" no lugar.
   */
  function fmtMoney(value) {
    if (_hideValues) return 'R$ ••••.••';
    const num = Number(value);
    const safe = isNaN(num) ? 0 : num;
    return 'R$ ' + safe.toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  /**
   * Formata uma data no padrão brasileiro (dd/mm/aaaa).
   * Espera uma string no formato YYYY-MM-DD.
   */
  function fmtDate(d) {
    if (!d) return '—';
    return new Date(d + 'T00:00:00').toLocaleDateString('pt-BR');
  }

  /**
   * Converte um valor digitado (ex: "1.000,00" ou "1000.00") em número.
   * Útil para inputs que aceitam formato brasileiro.
   */
  function parseMoney(value) {
    if (typeof value === 'number') return value;
    if (!value) return 0;
    // remove "R$", espaços, e troca separadores BR para formato numérico
    const cleaned = String(value)
      .replace(/R\$\s?/g, '')
      .replace(/\./g, '')
      .replace(',', '.');
    const num = parseFloat(cleaned);
    return isNaN(num) ? 0 : num;
  }

  /**
   * Aplica máscara monetária em tempo real a um input de texto.
   * Enquanto o usuário digita, formata como R$ 1.234,56.
   * Deve ser usado em inputs type="text" com classe "money-input".
   * Use Utils.getMoneyValue(el) para obter o valor numérico real.
   */
  function attachMoneyMask(input) {
    if (!input) return;
    input.addEventListener('input', () => {
      let digits = input.value.replace(/\D/g, '');
      if (digits === '') { input.value = ''; return; }
      const num = parseInt(digits, 10) / 100;
      input.value = num.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    });
    input.addEventListener('focus', () => input.select());
  }

  /**
   * Inicializa a máscara em todos os inputs com classe "money-input"
   * dentro de um container (ex: o modal recém-criado).
   */
  function initMoneyInputs(container) {
    const root = container || document;
    root.querySelectorAll('.money-input').forEach(attachMoneyMask);
  }

  /**
   * Lê o valor numérico real de um input com máscara monetária.
   */
  function getMoneyValue(input) {
    if (!input || !input.value) return 0;
    return parseMoney(input.value);
  }

  /**
   * Define o valor de um input com máscara monetária a partir de um número.
   */
  function setMoneyValue(input, value) {
    if (!input) return;
    const num = Number(value) || 0;
    input.value = num.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  return { fmtMoney, fmtDate, parseMoney, attachMoneyMask, initMoneyInputs, getMoneyValue, setMoneyValue, isHidden, setHidden, toggleHidden };
})();
