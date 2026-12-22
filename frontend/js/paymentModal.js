(function () {
  let dialog;
  let countdownTimer;

  function escapeHtml(value) {
    return String(value || '').replace(/[&<>"']/g, character => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[character]));
  }

  function makeQrSvg(seed) {
    let value = 0;
    for (const character of seed) value = (value * 31 + character.charCodeAt(0)) >>> 0;
    const cells = [];
    for (let y = 0; y < 21; y += 1) {
      for (let x = 0; x < 21; x += 1) {
        const inFinder = (x < 7 && y < 7) || (x > 13 && y < 7) || (x < 7 && y > 13);
        const finderX = x < 7 ? x : x > 13 ? x - 14 : 0;
        const finderY = y < 7 ? y : y > 13 ? y - 14 : 0;
        const finderCell = inFinder && (
          finderX === 0 || finderX === 6 || finderY === 0 || finderY === 6
          || (finderX >= 2 && finderX <= 4 && finderY >= 2 && finderY <= 4)
        );
        value = (value * 1664525 + 1013904223) >>> 0;
        if (finderCell || (!inFinder && (value & 3) === 0)) cells.push(`<rect x="${x}" y="${y}" width="1" height="1"/>`);
      }
    }
    return `<svg viewBox="-1 -1 23 23" role="img" aria-label="Mã QR thanh toán mô phỏng"><rect x="-1" y="-1" width="23" height="23" fill="white"/><g fill="#111">${cells.join('')}</g></svg>`;
  }

  function ensureDialog() {
    if (dialog) return dialog;
    const style = document.createElement('style');
    style.textContent = `
      .ep-payment-dialog{width:min(440px,calc(100% - 32px));border:0;border-radius:18px;padding:0;color:var(--color-text-main,#1F2937);box-shadow:0 24px 70px #0004}
      .ep-payment-dialog::backdrop{background:#10231bcc}
      .ep-payment-content{padding:24px;text-align:center}
      .ep-payment-brand{margin:-24px -24px 20px;padding:16px;color:#fff;font-size:18px;font-weight:700}
      .ep-payment-brand[data-provider="MOMO"]{background:#A50064}
      .ep-payment-brand[data-provider="VNPAY"]{background:#005BAA}
      .ep-payment-qr{width:176px;height:176px;margin:14px auto;padding:10px;border:1px solid var(--color-border,#E5E7EB);border-radius:12px}
      .ep-payment-qr svg{display:block;width:100%;height:100%;shape-rendering:crispEdges}
      .ep-payment-ref{overflow-wrap:anywhere;font-family:monospace}
      .ep-payment-actions{display:grid;gap:8px;margin-top:18px}
      .ep-payment-actions button{min-height:44px;border:0;border-radius:9px;padding:10px 14px;font:600 14px var(--font-family-base,Inter,sans-serif);cursor:pointer}
      .ep-payment-success{background:#1B4332;color:white}
      .ep-payment-failure{background:#fff;color:#B42318;border:1px solid #DC2626!important}
      .ep-payment-message{min-height:22px;color:#B42318}
    `;
    document.head.append(style);
    dialog = document.createElement('dialog');
    dialog.className = 'ep-payment-dialog';
    dialog.setAttribute('aria-labelledby', 'epPaymentTitle');
    document.body.append(dialog);
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      finish(false);
    });
    return dialog;
  }

  function finish(success) {
    if (!dialog || !dialog._paymentRequest || dialog._isProcessing) return;
    dialog._isProcessing = true;
    const request = dialog._paymentRequest;
    const resultPayload = request.provider === 'VNPAY'
      ? { provider: request.provider, transactionRef: request.transactionRef, amount: request.amount, resultCode: success ? 0 : 1006, vnp_ResponseCode: success ? '00' : '24' }
      : { provider: request.provider, transactionRef: request.transactionRef, amount: request.amount, resultCode: success ? 0 : 1006 };

    window.EPackBusinessRules.payment.handlePaymentCallback(resultPayload)
      .then(result => {
        dialog.querySelector('.ep-payment-message').textContent = result.message;
        window.dispatchEvent(new CustomEvent('epack:payment-change', { detail: result }));
        window.clearInterval(countdownTimer);
        window.setTimeout(() => {
          if (dialog.open) dialog.close();
          dialog._resolvePayment?.(result);
          dialog._paymentRequest = null;
          dialog._isProcessing = false;
        }, 900);
      })
      .catch(error => {
        dialog.querySelector('.ep-payment-message').textContent = error.message || 'Không thể xác nhận giao dịch.';
        dialog._isProcessing = false;
      });
  }

  function open(paymentRequest) {
    const modal = ensureDialog();
    if (modal.open) modal.close();
    modal._paymentRequest = paymentRequest;
    modal._isProcessing = false;
    const isMomo = paymentRequest.provider === 'MOMO';
    const brand = isMomo ? 'Ví MoMo Business · Sandbox' : 'VNPay QR · Sandbox';
    modal.innerHTML = `
      <div class="ep-payment-content">
        <div class="ep-payment-brand" data-provider="${escapeHtml(paymentRequest.provider)}">${brand}</div>
        <h2 id="epPaymentTitle" style="margin:0 0 6px">Thanh toán mô phỏng</h2>
        <p class="muted small">Mã QR minh họa, không phát sinh giao dịch thật.</p>
        <div class="ep-payment-qr">${makeQrSvg(paymentRequest.transactionRef)}</div>
        <p><strong>Số tiền:</strong> ${Number(paymentRequest.amount).toLocaleString('vi-VN')}đ</p>
        <p class="small"><strong>Mã giao dịch:</strong><br><span class="ep-payment-ref">${escapeHtml(paymentRequest.transactionRef)}</span></p>
        <p class="small">Hết hạn sau <strong id="epPaymentTimer">15:00</strong></p>
        <p class="ep-payment-message" role="status"></p>
        <div class="ep-payment-actions">
          <button type="button" class="ep-payment-success">✓ Giả lập Thanh toán Thành công</button>
          <button type="button" class="ep-payment-failure">✕ Giả lập Hủy / Thất bại</button>
        </div>
      </div>`;
    modal.querySelector('.ep-payment-success').addEventListener('click', () => finish(true));
    modal.querySelector('.ep-payment-failure').addEventListener('click', () => finish(false));
    modal.showModal();
    let secondsLeft = 900;
    window.clearInterval(countdownTimer);
    countdownTimer = window.setInterval(() => {
      secondsLeft -= 1;
      const timer = modal.querySelector('#epPaymentTimer');
      if (timer) timer.textContent = `${String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:${String(secondsLeft % 60).padStart(2, '0')}`;
      if (secondsLeft <= 0) {
        window.clearInterval(countdownTimer);
        finish(false);
      }
    }, 1000);
    return new Promise(resolve => { modal._resolvePayment = resolve; });
  }

  window.EPackPaymentModal = { open };
})();
