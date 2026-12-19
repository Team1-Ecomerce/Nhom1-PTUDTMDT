(function () {
  const ui = window.EPackUI;
  const promotions = window.fetchMockPromotions();
  const search = document.getElementById('promotionSearch');
  const statusFilter = document.getElementById('promotionStatus');
  const count = document.getElementById('promotionCount');
  const grid = document.getElementById('promotionGrid');

  function render() {
    const query = search.value.trim().toLocaleLowerCase('vi');
    const status = statusFilter.value;
    const filtered = promotions.filter(promotion => {
      const matchesQuery = [promotion.badge, promotion.code, promotion.description]
        .some(value => value.toLocaleLowerCase('vi').includes(query));
      return matchesQuery && (status === 'all' || promotion.status === status);
    });

    count.textContent = `Hiển thị ${filtered.length} / ${promotions.length} chương trình`;
    grid.innerHTML = filtered.map(promotion => {
      const active = promotion.status === 'active';
      return `<article class="voucher-campaign-card">
        <span class="product-tag">${ui.escape(promotion.badge)}</span>
        <h3>${ui.escape(promotion.code)}</h3>
        <p>${ui.escape(promotion.description)}</p>
        <span class="muted small">Còn ${Number(promotion.remaining).toLocaleString('vi-VN')} mã</span>
        <span class="promotion-status">${active ? 'Đang áp dụng' : 'Hết hiệu lực'}</span>
        <button class="btn btn-outline btn-small" type="button" data-copy-voucher="${ui.escape(promotion.code)}" ${active ? '' : 'disabled'}>Sao chép mã</button>
      </article>`;
    }).join('') || '<div class="empty-state">Không tìm thấy chương trình khuyến mãi phù hợp.</div>';
  }

  async function copyVoucherCode(code) {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(code);
        return;
      } catch (error) {
        console.warn('E-PACK: Clipboard API không khả dụng, thử cách sao chép dự phòng.', error);
      }
    }
    const input = document.createElement('textarea');
    input.value = code;
    input.style.position = 'fixed';
    input.style.opacity = '0';
    document.body.append(input);
    input.select();
    const copied = document.execCommand('copy');
    input.remove();
    if (!copied) throw new Error('Trình duyệt không hỗ trợ sao chép mã.');
  }

  search.addEventListener('input', render);
  statusFilter.addEventListener('change', render);
  grid.addEventListener('click', async event => {
    const button = event.target.closest('[data-copy-voucher]');
    if (!button) return;
    try {
      await copyVoucherCode(button.dataset.copyVoucher);
      ui.toast(`Đã sao chép mã ${button.dataset.copyVoucher}.`);
    } catch (error) {
      console.error('E-PACK: Không thể sao chép mã khuyến mãi.', error);
      ui.toast('Không thể sao chép mã. Vui lòng nhập mã thủ công.', true);
    }
  });

  render();
})();
