(function () {
  const ORDER_STATUSES = ['FILE_REVIEW', 'IN_PRODUCTION', 'Shipping', 'Completed'];
  const STATUS_LABELS = {
    Accepted: 'Đã chốt xưởng',
    FILE_REVIEW: 'Chờ duyệt file in',
    IN_PRODUCTION: 'Đang sản xuất',
    Shipping: 'Đang giao hàng',
    Completed: 'Hoàn thành'
  };

  function validateRfq(input) {
    if (!input || !String(input.productName || '').trim() || !Number.isFinite(Number(input.quantity)) || Number(input.quantity) <= 0) {
      throw new Error('Thiếu tên sản phẩm hoặc số lượng hợp lệ để tạo yêu cầu báo giá.');
    }
    return true;
  }

  function createRfq(input, buyerName, makeId, userId) {
    validateRfq(input);
    return {
      id: makeId('RFQ'),
      userId: String(userId || ''),
      buyerName,
      productId: input.productId || '',
      savedDesignId: input.savedDesignId || '',
      productName: input.productName,
      productCategory: input.productCategory || input.category || '',
      minOrderQuantity: Number(input.minOrderQuantity) || 0,
      dimensions: {
        length: Number(input.dimensions?.length) || 0,
        width: Number(input.dimensions?.width) || 0,
        height: Number(input.dimensions?.height) || 0
      },
      material: input.material || '',
      finish: input.finish || '',
      quantity: Number(input.quantity),
      logoUrl: input.logoUrl || '',
      logoFileName: input.logoFileName || '',
      logoThumbnailUrl: input.logoThumbnailUrl || '',
      artworkFileUrl: input.artworkFileUrl || '',
      artworkFileName: input.artworkFileName || '',
      artworkThumbnailUrl: input.artworkThumbnailUrl || '',
      logoPlacement: ['TOP_LID', 'FRONT'].includes(input.logoPlacement) ? input.logoPlacement : 'FRONT',
      hideEpackMark: input.hideEpackMark === true || input.removeEpackLogo === true,
      removeEpackLogo: input.hideEpackMark === true || input.removeEpackLogo === true,
      logoRemovalFee: input.hideEpackMark === true || input.removeEpackLogo === true
        ? window.EPackPricingRules.WHITE_LABEL_FEE
        : 0,
      neededBy: input.neededBy || '',
      notes: input.notes || '',
      status: 'Pending',
      bids: [],
      createdAt: new Date().toISOString()
    };
  }

  function createBid(rfq, bidInput, supplier, makeId) {
    if (!rfq || !['Pending', 'Quoted'].includes(rfq.status)) throw new Error('Yêu cầu báo giá không còn mở.');
    if (!bidInput || Number(bidInput.unitPrice) <= 0 || Number(bidInput.leadTimeDays) <= 0) {
      throw new Error('Đơn giá và số ngày sản xuất phải lớn hơn 0.');
    }
    if (rfq.bids.some(bid => bid.supplierId === supplier.id)) throw new Error('Xưởng đã gửi báo giá cho yêu cầu này.');
    return {
      id: makeId('BID'),
      supplierId: supplier.id,
      workshopId: supplier.workshopId || supplier.id,
      supplierName: supplier.name,
      workshop: {
        id: supplier.workshopId || supplier.id,
        supportedCategories: Array.isArray(supplier.supportedCategories) ? supplier.supportedCategories : [],
        monthlyCapacity: Number(supplier.monthlyCapacity) || 0,
        monthlyUsed: Number(supplier.monthlyUsed) || 0,
        minimumOrderQuantity: Number(supplier.minimumOrderQuantity) || 0,
        isVerified: supplier.isVerified === true,
        region: supplier.region || '',
        machines: supplier.machines || '',
        shortDescription: supplier.shortDescription || '',
        portfolioFileUrl: supplier.portfolioFileUrl || '',
        portfolioFileName: supplier.portfolioFileName || '',
        portfolioUpdatedAt: supplier.portfolioUpdatedAt || ''
      },
      unitPrice: Number(bidInput.unitPrice),
      leadTimeDays: Number(bidInput.leadTimeDays),
      notes: bidInput.notes || ''
    };
  }

  function createOrder(rfq, bid, userId) {
    if (!rfq || rfq.status !== 'Quoted') throw new Error('Yêu cầu này không còn ở trạng thái chờ chốt báo giá.');
    if (!bid || !(rfq.bids || []).some(item => item.id === bid.id)) throw new Error('Không tìm thấy báo giá đã chọn.');
    const hideEpackMark = rfq.hideEpackMark === true || rfq.removeEpackLogo === true;
    const logoRemovalFee = hideEpackMark ? window.EPackPricingRules.WHITE_LABEL_FEE : 0;
    const productSubtotal = Number(bid.unitPrice) * Number(rfq.quantity);
    const subtotal = productSubtotal + logoRemovalFee;
    const shippingFee = 0;
    const totalAmount = subtotal + shippingFee;
    return {
      id: `EP-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      sourceType: 'rfq',
      userId: String(userId || rfq.userId || ''),
      rfqId: rfq.id,
      bidId: bid.id,
      rfqQuoteId: bid.id,
      rfqStatus: 'Accepted',
      buyerName: rfq.buyerName,
      workshopId: bid.workshopId || bid.supplierId,
      supplierId: bid.workshopId || bid.supplierId,
      supplierName: bid.supplierName,
      productId: rfq.productId,
      savedDesignId: rfq.savedDesignId || '',
      productName: rfq.productName,
      productCategory: rfq.productCategory || '',
      dimensions: { ...rfq.dimensions },
      material: rfq.material,
      finish: rfq.finish,
      quantity: rfq.quantity,
      logoUrl: rfq.logoUrl || '',
      logoFileName: rfq.logoFileName || '',
      logoThumbnailUrl: rfq.logoThumbnailUrl || '',
      artworkFileUrl: rfq.artworkFileUrl || '',
      artworkFileName: rfq.artworkFileName || '',
      artworkThumbnailUrl: rfq.artworkThumbnailUrl || '',
      logoPlacement: rfq.logoPlacement || 'FRONT',
      hideEpackMark,
      removeEpackLogo: hideEpackMark,
      logoRemovalFee,
      unitPrice: bid.unitPrice,
      subtotal,
      discountAmount: 0,
      shippingFee,
      depositAmount: Math.round(totalAmount * 0.5),
      totalAmount,
      total: totalAmount,
      paymentStatus: 'unpaid',
      items: [{
        productId: rfq.productId,
        variantId: rfq.productId,
        savedDesignId: rfq.savedDesignId || '',
        quantity: Number(rfq.quantity),
        unitPrice: Number(bid.unitPrice),
        lineTotal: subtotal
      }],
      status: 'Accepted',
      createdAt: new Date().toISOString()
    };
  }

  function nextOrderStatus(current, next) {
    if (!ORDER_STATUSES.includes(next)) throw new Error('Trạng thái đơn hàng không hợp lệ.');
    const currentIndex = ORDER_STATUSES.indexOf(current);
    const nextIndex = ORDER_STATUSES.indexOf(next);
    if (current === 'FILE_REVIEW') {
      throw new Error('Chỉ duyệt file in đạt chuẩn mới được chuyển đơn sang sản xuất.');
    }
    if (nextIndex !== currentIndex + 1) throw new Error(`Chỉ có thể chuyển từ ${STATUS_LABELS[current] || current} sang bước kế tiếp.`);
    return next;
  }

  function runMockPreflightCheck(fileInfo = {}) {
    if (!fileInfo || typeof fileInfo !== 'object') fileInfo = {};
    const fileName = String(fileInfo.name || fileInfo.fileName || fileInfo.file?.name || '').trim();
    const rawExtension = String(fileInfo.extension || fileName.match(/\.[^.]+$/)?.[0] || '').toLowerCase();
    const extension = rawExtension && !rawExtension.startsWith('.') ? `.${rawExtension}` : rawExtension;
    const allowedExtensions = ['.pdf', '.ai', '.svg', '.png', '.jpg', '.jpeg', '.webp'];
    const issues = [];

    if (!allowedExtensions.includes(extension)) {
      return {
        status: 'ERROR_FORMAT',
        preflightStatus: 'failed',
        fileName,
        issues: ['Unsupported artwork format. Use PDF, AI, SVG, or PNG.'],
        notes: 'Định dạng file chưa được hỗ trợ. Vui lòng tải lên PDF, AI, SVG hoặc PNG.'
      };
    }

    const colorMode = normalizeFileValue(fileInfo.colorMode || fileInfo.colorSpace || fileInfo.colorProfile);
    if (colorMode.includes('rgb')) {
      issues.push('File is in RGB color mode; convert artwork to CMYK before print production.');
    }

    const bleedMm = Number(fileInfo.bleedMm);
    if (fileInfo.hasBleed === false || fileInfo.bleed === false
      || (fileInfo.bleedMm !== undefined && Number.isFinite(bleedMm) && bleedMm < 3)) {
      issues.push('Artwork requires at least 3 mm bleed on every cut edge.');
    }

    if (issues.some(issue => issue.includes('RGB'))) {
      return {
        status: 'ERROR_RGB',
        preflightStatus: 'failed',
        fileName,
        issues,
        notes: issues.join(' ')
      };
    }
    if (issues.length) {
      return {
        status: 'ERROR_BLEED',
        preflightStatus: 'failed',
        fileName,
        issues,
        notes: issues.join(' ')
      };
    }
    return {
      status: 'PASSED',
      preflightStatus: 'passed',
      fileName,
      issues: [],
      notes: 'File đạt kiểm tra mô phỏng; cần xác nhận preflight thực tế trước khi sản xuất.'
    };
  }

  function normalizeFileValue(value) {
    return String(value || '').trim().toLowerCase();
  }

  function calculatePaymentBreakdown(totalAmount, paymentMethod) {
    const total = Number(totalAmount);
    if (totalAmount === null || totalAmount === '' || typeof totalAmount === 'boolean'
      || !Number.isFinite(total) || total < 0) {
      throw new Error('Tổng tiền phải là số hợp lệ và không âm.');
    }

    if (paymentMethod === 'B2B_DEPOSIT_50') {
      const depositAmount = Math.round(total * 0.5);
      const balanceDueOnDelivery = total - depositAmount;
      return {
        paymentMethod,
        paymentType: 'deposit',
        totalAmount: total,
        amountDueNow: depositAmount,
        depositAmount,
        remainingAmount: balanceDueOnDelivery,
        balanceDueOnDelivery,
        amountDueOnDelivery: balanceDueOnDelivery
      };
    }
    if (paymentMethod === 'VNPAY_SANDBOX') {
      return {
        paymentMethod,
        paymentType: 'full',
        totalAmount: total,
        amountDueNow: total,
        depositAmount: total,
        remainingAmount: 0,
        balanceDueOnDelivery: 0,
        amountDueOnDelivery: 0
      };
    }
    throw new Error('Phương thức thanh toán không được hỗ trợ.');
  }

  window.EPackRfqOrderRules = {
    ORDER_STATUSES,
    STATUS_LABELS,
    validateRfq,
    createRfq,
    createBid,
    createOrder,
    nextOrderStatus,
    runMockPreflightCheck,
    calculatePaymentBreakdown
  };
})();
