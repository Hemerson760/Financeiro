/**
 * virtualize.js — Virtualização simples de listas grandes (Etapa 4, item 16)
 *
 * Mantém a experiência de "lista contínua" (sem paginação), mas só
 * renderiza no DOM as linhas visíveis na janela de rolagem + uma margem,
 * para evitar lentidão quando há muitos registros (100+).
 *
 * Uso:
 *   Virtualize.renderTable({
 *     container: document.getElementById('transactions-list'),
 *     items: data,                    // array completo já filtrado/ordenado
 *     rowHeight: 45,                  // altura aproximada de cada linha (px)
 *     renderHeader: () => '<tr>...</tr>',
 *     renderRow: (item) => '<tr>...</tr>',
 *     threshold: 100,                 // só virtualiza acima deste total
 *   });
 */
const Virtualize = (() => {

  /**
   * Renderiza uma tabela, virtualizando linhas se item.length > threshold.
   * Abaixo do threshold, renderiza tudo normalmente (comportamento anterior).
   */
  function renderTable({ container, items, rowHeight = 45, renderHeader, renderRow, threshold = 100 }) {
    if (!container) return;

    if (items.length <= threshold) {
      // comportamento normal: lista completa, sem virtualização
      container.innerHTML = `<table class="data-table">
        <thead>${renderHeader()}</thead>
        <tbody>${items.map(renderRow).join('')}</tbody>
      </table>`;
      return;
    }

    // ── modo virtualizado ──
    const viewportHeight = 600; // altura visível aproximada da área de rolagem
    const buffer = 10; // linhas extras renderizadas acima/abaixo da janela visível

    container.innerHTML = `
      <div class="virtual-scroll-wrap" style="position:relative;overflow:auto;-webkit-overflow-scrolling:touch;max-height:${viewportHeight}px">
        <table class="data-table">
          <thead>${renderHeader()}</thead>
          <tbody class="virtual-tbody" style="position:relative;display:block">
            <tr class="virtual-spacer-top" style="display:block"><td colspan="20" style="padding:0;border:none;height:0"></td></tr>
            <tr class="virtual-spacer-bottom" style="display:block"><td colspan="20" style="padding:0;border:none;height:0"></td></tr>
          </tbody>
        </table>
      </div>
      <p class="form-hint" style="margin-top:6px">Exibindo ${items.length} registros (lista otimizada para grandes volumes).</p>
    `;

    const scrollWrap = container.querySelector('.virtual-scroll-wrap');
    const tbody = container.querySelector('.virtual-tbody');
    const spacerTop = container.querySelector('.virtual-spacer-top');
    const spacerBottom = container.querySelector('.virtual-spacer-bottom');

    function update() {
      const scrollTop = scrollWrap.scrollTop;
      const visibleCount = Math.ceil(viewportHeight / rowHeight);

      let startIdx = Math.floor(scrollTop / rowHeight) - buffer;
      let endIdx = startIdx + visibleCount + buffer * 2;

      startIdx = Math.max(0, startIdx);
      endIdx = Math.min(items.length, endIdx);

      const topHeight = startIdx * rowHeight;
      const bottomHeight = (items.length - endIdx) * rowHeight;

      spacerTop.style.height = topHeight + 'px';
      spacerBottom.style.height = bottomHeight + 'px';

      // remove linhas de dados anteriores (mantém apenas os spacers)
      tbody.querySelectorAll('tr:not(.virtual-spacer-top):not(.virtual-spacer-bottom)').forEach(tr => tr.remove());

      const rowsHtml = items.slice(startIdx, endIdx).map(renderRow).join('');
      spacerTop.insertAdjacentHTML('afterend', rowsHtml);
    }

    scrollWrap.addEventListener('scroll', () => {
      window.requestAnimationFrame(update);
    });

    update();
  }

  return { renderTable };
})();
