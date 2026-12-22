(function () {
  const PREFIX = 'epack.marketplace.v1.';
  const memory = {};
  const categories = [
    {key:'box',name:'Hộp giấy',image:'packaging-box.jpg',styles:['Nắp gài','Âm dương','Bao diêm','Quai xách'],materials:['Ivory','Kraft','Couche','Carton sóng']},
    {key:'bag',name:'Túi giấy',image:'packaging-bag.jpg',styles:['Quai vải / dây dù','Quai giấy xoắn','Đáy dẹp','Có cửa sổ'],materials:['Kraft','Couche','Ivory','Carton sóng']},
    {key:'tube',name:'Tube giấy',image:'packaging-tube.jpg',styles:['Nắp thiếc','Nắp giấy cuộn','Kraft mỹ phẩm','Kraft trà'],materials:['Kraft','Ivory','Couche','Carton sóng']},
    {key:'label',name:'Nhãn in',image:'packaging-label.jpg',styles:['Decal cuộn','Dán từng con','Trong suốt','Giấy vỡ'],materials:['Decal nhựa','Couche','Kraft','Ivory']}
  ];
  const finishes = ['Cán mờ','Cán bóng','Ép kim','Phủ UV'];
  const basePrices = {box:[1800,3900,2600,3200],bag:[2300,2100,1800,3400],tube:[3600,3000,3300,3100],label:[420,350,580,480]};
  const dimensions = {
    box:[[120,80,45],[220,160,80],[150,100,35],[200,100,250]],
    bag:[[250,120,320],[220,100,280],[180,80,240],[250,120,300]],
    tube:[[75,75,160],[70,70,140],[65,65,135],[70,70,150]],
    label:[[65,45,1],[50,35,1],[60,40,1],[55,35,1]]
  };
  const stylesDescriptions = {
    'Nắp gài':'Hộp gấp gọn, tiện đóng gói mỹ phẩm và hàng tiêu dùng.',
    'Âm dương':'Hộp nắp rời sang trọng cho quà tặng và sản phẩm cao cấp.',
    'Bao diêm':'Thiết kế kéo trượt gọn gàng, phù hợp phụ kiện và quà nhỏ.',
    'Quai xách':'Hộp có quai liền thân, thuận tiện làm hộp quà mang đi.',
    'Quai vải / dây dù':'Túi bán lẻ chắc chắn, tùy chọn quai vải hoặc dây dù.',
    'Quai giấy xoắn':'Túi giấy thân thiện môi trường với quai giấy xoắn.',
    'Đáy dẹp':'Túi đứng vững, phù hợp thực phẩm khô và cà phê.',
    'Có cửa sổ':'Túi có ô cửa sổ để khách hàng nhìn thấy sản phẩm bên trong.',
    'Nắp thiếc':'Ống giấy trụ tròn với nắp thiếc bảo vệ sản phẩm.',
    'Nắp giấy cuộn':'Tube giấy với nắp cuộn đồng bộ, gọn nhẹ và dễ tái chế.',
    'Kraft mỹ phẩm':'Ống Kraft tối giản cho mỹ phẩm và sản phẩm chăm sóc cá nhân.',
    'Kraft trà':'Ống giấy Kraft giúp đóng gói trà và thực phẩm khô.',
    'Decal cuộn':'Nhãn cuộn thuận tiện cho dây chuyền đóng gói số lượng lớn.',
    'Dán từng con':'Tem decal rời, dễ bóc dán cho sản phẩm thủ công.',
    'Trong suốt':'Nhãn trong suốt làm nổi bật bao bì và sản phẩm.',
    'Giấy vỡ':'Tem giấy vỡ hỗ trợ niêm phong và nhận diện mở hộp.'
  };

  function read(key, fallback) {
    const fullKey = PREFIX + key;
    try {
      const saved = window.localStorage.getItem(fullKey);
      if (saved !== null) return JSON.parse(saved);
    } catch (error) {
      console.error(`E-PACK: Không thể đọc dữ liệu "${key}" từ localStorage.`, error);
    }
    return Object.prototype.hasOwnProperty.call(memory, fullKey) ? memory[fullKey] : fallback;
  }

  function write(key, value) {
    const fullKey = PREFIX + key;
    memory[fullKey] = value;
    try {
      window.localStorage.setItem(fullKey, JSON.stringify(value));
      window.dispatchEvent(new CustomEvent('epack:store-change', {detail:{key,value}}));
      return true;
    } catch (error) {
      console.error(`E-PACK: Không thể lưu dữ liệu "${key}" vào localStorage.`, error);
      window.dispatchEvent(new CustomEvent('epack:storage-error', {detail:{key,error}}));
      return false;
    }
  }

  function makeProducts() {
    return categories.flatMap(category => category.styles.map((style, index) => {
      const price = basePrices[category.key][index];
      const discount = index % 2 === 0 ? 22 : 26;
      return {
        id:`${category.key}-${index + 1}`,
        name:`${category.name} ${style}`,
        category:category.key,
        categoryName:category.name,
        style,
        description:stylesDescriptions[style],
        image:`img/${category.image}`,
        price,
        originalPrice:Math.round(price / (1 - discount / 100) / 10) * 10,
        discount,
        rating:[4.8,4.9,4.7,4.8][index],
        reviews:34 + index * 17 + categories.indexOf(category) * 8,
        sold:180 + index * 49 + categories.indexOf(category) * 21,
        material:category.materials[index],
        minOrderQuantity:{box:500,bag:500,tube:300,label:1000}[category.key],
        finish:finishes[index],
        gsm:category.key === 'label' ? 80 + index * 15 : [120,200,350,400][index],
        dimensions:dimensions[category.key][index],
        useCases:['Mỹ phẩm','F&B','Thực phẩm khô','Quà tặng'][index],
        active:true
      };
    }));
  }

  function seedOrders() {
    return [
      {id:'EP-260501',createdAt:'2026-12-02',customer:'Linh Nguyễn',contact:'linh@example.vn',status:'Đang sản xuất',total:8450000,items:[{productId:'box-1',quantity:2000,config:{dimensions:[120,80,45],material:'Ivory',logoName:''}}]},
      {id:'EP-260502',createdAt:'2026-12-04',customer:'Quang Minh',contact:'minh@example.vn',status:'Đang giao',total:5200000,items:[{productId:'bag-2',quantity:1500,config:{dimensions:[220,100,280],material:'Kraft',logoName:''}}]},
      {id:'EP-260503',createdAt:'2026-12-05',customer:'Hà Trâm',contact:'tram@example.vn',status:'Hoàn thành',total:3200000,items:[{productId:'label-1',quantity:5000,config:{dimensions:[65,45,1],material:'Decal nhựa',logoName:''}}]},
      {id:'EP-260504',createdAt:'2026-12-06',customer:'Minh Anh',contact:'anh@example.vn',status:'Chờ báo giá',total:4600000,items:[{productId:'tube-3',quantity:1000,config:{dimensions:[65,65,135],material:'Kraft',logoName:''}}]}
    ];
  }

  function initialize(key, seed) {
    const existing = read(key, null);
    if (existing !== null) return existing;
    write(key, seed);
    return seed;
  }

  initialize('products', makeProducts());
  initialize('cart', []);
  initialize('wishlist', []);
  initialize('viewed', []);
  initialize('logos', []);
  initialize('designs', []);
  initialize('orders', seedOrders());
  initialize('vouchers', [{code:'EPACK10',type:'percent',value:10,active:true,description:'Giảm 10% đơn hàng'}]);
  initialize('profile', {name:'Khách hàng E-PACK',email:'',phone:'',business:'',address:''});

  function getProducts() { return read('products', []); }
  function saveProducts(products) { return write('products', products); }
  function getProduct(id) { return getProducts().find(product => product.id === id); }
  function getCategories() { return categories.map(category => ({...category,styles:[...category.styles],materials:[...category.materials]})); }
  function getCart() { return read('cart', []); }
  function getWishlist() { return read('wishlist', []); }
  function getViewed() { return read('viewed', []); }
  function getOrders() { return read('orders', []); }
  function getOrderById(orderId) { return getOrders().find(order => order.id === orderId) || null; }
  function getVouchers() { return read('vouchers', []); }
  function getLogos() { return read('logos', []); }
  function getDesigns() { return window.EPackMockDb?.getSavedDesigns() || read('designs', []); }

  function pricing(item) {
    const product = getProduct(item.productId);
    if (!product) return {unit:0,total:0};
    return window.EPackBusinessRules.pricing.calculateEstimatedPrice(product,item,item.config?.hideEpackMark);
  }

  function addToCart(productId, config = {}) {
    const product = getProduct(productId);
    if (!product || product.active === false) throw new Error('Không tìm thấy mẫu bao bì đang được bán để thêm vào giỏ.');
    const cart = getCart();
    const item = {
      id:`${productId}-${Date.now()}-${Math.random().toString(36).slice(2,7)}`,
      productId,
      quantity:Math.max(500,Number(config.quantity) || 1000),
      config:{
        dimensions:Array.isArray(config.dimensions) ? config.dimensions.map(value => Math.max(1,Number(value) || 1)) : [...product.dimensions],
        material:config.material || product.material,
        finish:config.finish || product.finish,
        savedDesignId:config.savedDesignId || '',
        logoName:config.logoName || '',
        logoFileName:config.logoFileName || '',
        logoUrl:typeof config.logoUrl === 'string' && !config.logoUrl.startsWith('blob:') ? config.logoUrl : '',
        logoThumbnailUrl:config.logoThumbnailUrl || '',
        artworkFileName:config.artworkFileName || '',
        artworkFileUrl:typeof config.artworkFileUrl === 'string' && !config.artworkFileUrl.startsWith('blob:') ? config.artworkFileUrl : '',
        artworkThumbnailUrl:config.artworkThumbnailUrl || '',
        logoPlacement:['TOP_LID','FRONT'].includes(config.logoPlacement) ? config.logoPlacement : 'FRONT',
        hideEpackMark:config.hideEpackMark === true || config.removeEpackLogo === true,
        removeEpackLogo:config.hideEpackMark === true || config.removeEpackLogo === true
      }
    };
    cart.push(item);
    write('cart', cart);
    return item;
  }

  function updateCartItem(id, quantity) {
    const cart = getCart().map(item => {
      if (item.id !== id) return item;
      const updatedQuantity = Math.max(500,Math.min(100000,Number(quantity) || 500));
      return {...item,quantity:updatedQuantity,config:{...item.config,quantity:updatedQuantity}};
    });
    write('cart', cart);
    return cart;
  }

  function removeCartItem(id) {
    const cart = getCart().filter(item => item.id !== id);
    write('cart', cart);
    return cart;
  }

  function clearCart() { return write('cart', []); }
  function subtotal() {
    const cart=getCart();
    const productsTotal=cart.reduce((sum,item) => sum + pricing(item).total,0);
    const removeLogo=cart.some(item=>item.config?.hideEpackMark || item.config?.removeEpackLogo);
    return productsTotal+(removeLogo?window.EPackBusinessRules.pricing.LOGO_REMOVAL_FEE:0);
  }

  function getVoucherUserContext() {
    const user = window.EPackMockDb.getSession();
    const orders = getOrders();
    const userOrders = user ? orders.filter(order => order.userId === user.id
      && (['deposited', 'paid'].includes(String(order.paymentStatus || '').toLowerCase())
        || order.status === 'Completed')) : [];
    return {
      userId: user?.id || 'guest',
      isNewCustomer: userOrders.length === 0,
      isReorder: userOrders.length > 0,
      hasPreviousOrders: userOrders.length > 0,
      referralSuccess: user?.referralSuccess === true,
      successfulReferrals: Number(user?.successfulReferrals || 0)
    };
  }

  function applyVoucher(code, amount = subtotal(), orderContext = {}) {
    return window.EPackBusinessRules.voucher.validateAndApplyVoucher(code, {
      total: amount,
      orderValue: amount,
      productLines: getCart().length,
      ...orderContext
    }, getVoucherUserContext());
  }

  function addOrder(order) {
    const orders = getOrders();
    const id = order.id || `EP-${Date.now().toString().slice(-8)}`;
    const created = {
      id,
      orderCode:order.orderCode || id,
      createdAt:new Date().toISOString(),
      status:'AwaitingPayment',
      ...order
    };
    orders.unshift(created);
    write('orders',orders);
    return created;
  }

  function checkout({customer,contact,address,voucherCode}) {
    window.EPackBusinessRules.auth.requireAuthenticated(window.EPackMockDb.getSession());
    const cart = getCart();
    if (!cart.length) throw new Error('Giỏ hàng đang trống.');
    const amount = subtotal();
    const voucher = voucherCode ? applyVoucher(voucherCode,amount) : {valid:true,discount:0,total:amount};
    if (voucherCode && !voucher.valid) throw new Error(voucher.message);
    const user = window.EPackMockDb.getSession();
    const shippingFee = 0;
    const totalAmount = Math.max(0, voucher.total + shippingFee);
    let whiteLabelFeeRemaining = cart.some(item => item.config?.hideEpackMark || item.config?.removeEpackLogo)
      ? window.EPackBusinessRules.pricing.WHITE_LABEL_FEE
      : 0;
    const items = cart.map(item => {
      const product = getProduct(item.productId);
      if (!product || product.active === false) throw new Error('Một sản phẩm trong giỏ không còn được bán.');
      const price = pricing(item);
      const whiteLabelFee = item.config?.hideEpackMark || item.config?.removeEpackLogo
        ? Math.min(whiteLabelFeeRemaining, window.EPackBusinessRules.pricing.WHITE_LABEL_FEE)
        : 0;
      whiteLabelFeeRemaining -= whiteLabelFee;
      return {
        productId:item.productId,
        variantId:item.productId,
        savedDesignId:item.config?.savedDesignId || '',
        quantity:Number(item.quantity),
        unitPrice:price.unit,
        lineTotal:price.total + whiteLabelFee,
        config:{...item.config}
      };
    });
    const order = addOrder({
      sourceType:'catalog',
      fixedPrice:true,
      userId:user.id,
      workshopId:'',
      rfqId:'',
      bidId:'',
      rfqQuoteId:'',
      voucherId:'',
      customer,
      contact,
      address,
      subtotal:amount,
      discountAmount:voucher.discount,
      shippingFee,
      totalAmount,
      total:totalAmount,
      depositAmount:Math.round(totalAmount * 0.5),
      paymentStatus:'unpaid',
      voucherCode:voucherCode || '',
      voucherUsageApplied:!voucherCode,
      savedDesignId:items.length===1?items[0].savedDesignId:'',
      artworkFileUrl:cart.length===1?(cart[0].config?.artworkFileUrl||''):'',
      artworkFileName:cart.length===1?(cart[0].config?.artworkFileName||''):'',
      items
    });
    clearCart();
    return order;
  }

  function toggleWishlist(productId) {
    const wishlist = getWishlist();
    const index = wishlist.indexOf(productId);
    if (index >= 0) wishlist.splice(index,1);
    else wishlist.push(productId);
    write('wishlist',wishlist);
    return wishlist.includes(productId);
  }

  function recordViewed(productId) {
    const viewed = getViewed().filter(id => id !== productId);
    viewed.unshift(productId);
    write('viewed',viewed.slice(0,30));
  }

  function saveLogo(logo) {
    const logos = read('logos',[]);
    logos.unshift({id:`logo-${Date.now()}`,...logo,createdAt:new Date().toISOString().slice(0,10)});
    write('logos',logos.slice(0,8));
  }

  function saveDesign(design) {
    if (window.EPackMockDb?.saveSavedDesign) return window.EPackMockDb.saveSavedDesign(design);
    const designs=read('designs',[]);
    designs.unshift({id:`design-${Date.now()}`,...design,createdAt:new Date().toISOString().slice(0,10)});
    write('designs',designs.slice(0,30));
  }

  function saveProfile(profile) { return write('profile',profile); }
  function saveOrders(orders) { return write('orders',orders); }
  function updateOrderPaymentStatus(orderId, paymentStatus, isSuccess, paymentAmount, voucherUsageApplied) {
    const orders = getOrders();
    const order = orders.find(item => item.id === orderId);
    const user = window.EPackMockDb.getSession();
    if (!order || !user || (user.role !== 'Admin' && order.userId !== user.id)) return false;
    order.paymentStatus = paymentStatus;
    if (isSuccess) {
      order.status = 'FILE_REVIEW';
      order.preflightStatus = 'pending';
      order.voucherUsageApplied = Boolean(voucherUsageApplied || !order.voucherCode);
      if (paymentStatus === 'deposited') order.depositAmount = Number(paymentAmount) || order.depositAmount;
    }
    write('orders', orders);
    return true;
  }
  function approveOrderArtwork(orderId, fileInfo) {
    window.EPackBusinessRules.auth.requireRole(window.EPackMockDb.getSession(), ['Admin']);
    const orders = getOrders();
    const order = orders.find(item => item.id === orderId);
    if (!order) throw new Error('Không tìm thấy đơn hàng.');
    if (order.status !== 'FILE_REVIEW') throw new Error('Chỉ đơn đang chờ duyệt file mới được kiểm tra.');
    const preflight = window.EPackBusinessRules.rfqOrder.runMockPreflightCheck(fileInfo);
    if (preflight.status !== 'PASSED') throw new Error(preflight.notes);
    order.preflightStatus = preflight.status;
    order.status = 'IN_PRODUCTION';
    write('orders',orders);
    return order;
  }
  function saveVouchers(vouchers) { return write('vouchers',vouchers); }
  function getDemoSession() { return read('demoSession',null); }
  function saveDemoSession(session) { return write('demoSession',session); }
  function clearDemoSession() { return write('demoSession',null); }

  window.EPackStore = {
    getCategories,getProducts,getProduct,saveProducts,getCart,addToCart,updateCartItem,removeCartItem,clearCart,
    pricing,subtotal,applyVoucher,checkout,addOrder,getWishlist,toggleWishlist,getViewed,recordViewed,
    getOrders,getOrderById:orderId=>{const order=getOrderById(orderId);const user=window.EPackMockDb.getSession();return order&&user&&(user.role==='Admin'||order.userId===user.id)?order:null;},updateOrderPaymentStatus,approveOrderArtwork,saveOrders,getVouchers,saveVouchers,saveLogo,getLogos,getDesigns,saveDesign,getProfile:()=>read('profile',{}),saveProfile,
    getDemoSession,saveDemoSession,clearDemoSession
  };

  window.addEventListener('storage',event=>{
    if(event.key&&event.key.startsWith(PREFIX)){
      const key=event.key.slice(PREFIX.length);
      let value;
      try{value=event.newValue===null?null:JSON.parse(event.newValue);}
      catch(error){console.error(`E-PACK: Dữ liệu "${key}" từ tab khác không hợp lệ.`,error);return;}
      window.dispatchEvent(new CustomEvent('epack:store-change',{detail:{key,value,external:true}}));
    }
  });
})();
