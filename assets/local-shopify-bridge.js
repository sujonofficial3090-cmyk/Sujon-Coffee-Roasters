(function () {
  var STORAGE_KEY = 'sujon_coffee_cart_v1';
  var USER_KEY = 'sujon_coffee_user_v1';
  var ORDERS_KEY = 'sujon_coffee_orders_v1';
  var CATALOG = {};

  try {
    var xhr = new XMLHttpRequest();
    xhr.open('GET', '/assets/catalog.json', false);
    xhr.send(null);
    if (xhr.status >= 200 && xhr.status < 300) {
      CATALOG = JSON.parse(xhr.responseText || '{}');
    }
  } catch (e) {}

  function loadCart() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    return {
      token: 'local-sujon-cart',
      note: null,
      attributes: {},
      original_total_price: 0,
      total_price: 0,
      total_discount: 0,
      total_weight: 0,
      item_count: 0,
      items: [],
      requires_shipping: true,
      currency: 'USD',
      items_subtotal_price: 0
    };
  }

  function recalc(cart) {
    var count = 0;
    var total = 0;
    cart.items.forEach(function (it) {
      it.quantity = Math.max(1, parseInt(it.quantity || 1, 10));
      it.line_price = it.price * it.quantity;
      it.final_line_price = it.line_price;
      it.original_line_price = it.line_price;
      count += it.quantity;
      total += it.line_price;
    });
    cart.item_count = count;
    cart.total_price = total;
    cart.original_total_price = total;
    cart.items_subtotal_price = total;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cart));
    } catch (e) {}
    return cart;
  }

  function findProductInfo(variantId, props) {
    var idStr = String(variantId);
    if (CATALOG[idStr]) {
      var c = CATALOG[idStr];
      var grind = (props && props.Grind) || 'Whole Bean';
      return {
        product_id: c.product_id || Number(idStr),
        product_title: c.product_title,
        variant_title: c.variant_title + (props && props.Grind ? ' / ' + grind : ''),
        price: c.price,
        image: c.image,
        url: c.url || '/collections/all',
        variant_options: [c.variant_title, grind]
      };
    }

    var el =
      document.querySelector('[data-variant-id="' + idStr + '"]') ||
      document.querySelector('[data-id="' + idStr + '"]') ||
      document.querySelector('input[value="' + idStr + '"]') ||
      document.querySelector('option[value="' + idStr + '"]');
    var card = el ? el.closest('[data-product], .prod-card, .hm-card, .merch-card, .bundle-card, article, section') : null;
    var title = 'Sujon Coffee Roast';
    var price = 2200;
    var image = 'https://apocalypsecoffee.com/cdn/shop/t/60/assets/hm-bag-uprising.webp';
    var variantTitle = '12 oz';

    if (card) {
      var tEl = card.querySelector('h3, h4, h2, .hm-card__title, .prod-card__title, [data-title]');
      if (tEl && tEl.textContent.trim()) title = tEl.textContent.trim();
      var pEl = card.querySelector('[data-price], .hm-card__price, .price');
      if (pEl) {
        var num = parseFloat((pEl.textContent || '').replace(/[^0-9.]/g, ''));
        if (!isNaN(num) && num > 0) price = Math.round(num * 100);
      }
      var imgEl = card.querySelector('img');
      if (imgEl && imgEl.src) image = imgEl.src;
    }

    return {
      product_id: Number(idStr) || idStr,
      product_title: title,
      variant_title: variantTitle,
      price: price,
      image: image,
      url: '/collections/all',
      variant_options: [variantTitle, (props && props.Grind) || 'Whole Bean']
    };
  }

  function addItemDirect(id, qty, props, sellingPlan) {
    var cart = loadCart();
    var p = props || {};
    var key = String(id) + ':' + JSON.stringify(p);
    var existing = cart.items.find(function (x) {
      return x.key === key;
    });
    if (existing) {
      existing.quantity += qty;
      recalc(cart);
      return existing;
    }
    var info = findProductInfo(id, p);
    var item = {
      id: Number(id) || id,
      key: key,
      product_id: info.product_id,
      variant_id: Number(id) || id,
      title: info.product_title + ' - ' + info.variant_title,
      product_title: info.product_title,
      variant_title: info.variant_title,
      variant_options: info.variant_options,
      quantity: qty,
      price: info.price,
      final_price: info.price,
      original_price: info.price,
      line_price: info.price * qty,
      final_line_price: info.price * qty,
      original_line_price: info.price * qty,
      image: info.image,
      featured_image: { url: info.image, alt: info.product_title },
      url: info.url,
      properties: p,
      selling_plan_allocation: sellingPlan
        ? { selling_plan: { id: sellingPlan, name: 'Subscribe & Save' } }
        : null
    };
    cart.items.push(item);
    recalc(cart);
    return item;
  }

  function jsonResponse(data, status) {
    return Promise.resolve(
      new Response(JSON.stringify(data), {
        status: status || 200,
        headers: { 'Content-Type': 'application/json' }
      })
    );
  }

  var origFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    var method = ((init && init.method) || 'GET').toUpperCase();

    if (url.indexOf('/cart.js') !== -1) {
      return jsonResponse(recalc(loadCart()));
    }

    if (url.indexOf('/cart/add.js') !== -1 && method === 'POST') {
      var body = {};
      try {
        body = JSON.parse((init && init.body) || '{}');
      } catch (e) {}
      var items = Array.isArray(body.items) ? body.items : [body];
      var added = [];
      items.forEach(function (req) {
        if (!req || !req.id) return;
        added.push(addItemDirect(req.id, parseInt(req.quantity || 1, 10), req.properties, req.selling_plan));
      });
      return jsonResponse({ items: added });
    }

    if (url.indexOf('/cart/change.js') !== -1 && method === 'POST') {
      var cartC = loadCart();
      var bodyC = {};
      try {
        bodyC = JSON.parse((init && init.body) || '{}');
      } catch (e) {}
      var idx = typeof bodyC.line === 'number' ? bodyC.line - 1 : -1;
      if (idx >= 0 && cartC.items[idx]) {
        var q = parseInt(bodyC.quantity, 10);
        if (q <= 0) cartC.items.splice(idx, 1);
        else cartC.items[idx].quantity = q;
      } else if (bodyC.id) {
        cartC.items = cartC.items.filter(function (it) {
          if (String(it.key) === String(bodyC.id) || String(it.id) === String(bodyC.id)) {
            var q2 = parseInt(bodyC.quantity, 10);
            if (q2 <= 0) return false;
            it.quantity = q2;
          }
          return true;
        });
      }
      return jsonResponse(recalc(cartC));
    }

    if (url.indexOf('/cart/update.js') !== -1 && method === 'POST') {
      var cartU = loadCart();
      var bodyU = {};
      try {
        bodyU = JSON.parse((init && init.body) || '{}');
      } catch (e) {}
      if (bodyU.updates) {
        Object.keys(bodyU.updates).forEach(function (k) {
          var q = parseInt(bodyU.updates[k], 10);
          cartU.items = cartU.items.filter(function (it) {
            if (String(it.key) === String(k) || String(it.id) === String(k)) {
              if (q <= 0) return false;
              it.quantity = q;
            }
            return true;
          });
        });
      }
      return jsonResponse(recalc(cartU));
    }

    if (url.indexOf('/cart/clear.js') !== -1 && method === 'POST') {
      var empty = loadCart();
      empty.items = [];
      return jsonResponse(recalc(empty));
    }

    if (url.indexOf('sections=cart-data') !== -1) {
      return jsonResponse({
        'cart-data': '<div id="shopify-section-cart-data" class="shopify-section"></div>'
      });
    }

    return origFetch(input, init);
  };

  // Handle checkout buttons & /buy/variantId:qty links
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('button[name="checkout"], [data-checkout]');
    if (btn) {
      e.preventDefault();
      window.location.href = '/checkout/';
      return;
    }
    var buyLink = e.target.closest('a[href^="/buy/"]');
    if (buyLink) {
      e.preventDefault();
      var m = (buyLink.getAttribute('href') || '').match(/\/buy\/(\d+)(?::(\d+))?/);
      if (m) {
        addItemDirect(m[1], parseInt(m[2] || '1', 10), { Grind: 'Whole Bean' });
      }
      window.location.href = '/checkout/';
    }
  });

  // Handle local forms (/checkout, /account, /account/login, /account/recover, /contact)
  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form || form.tagName !== 'FORM') return;
    var action = form.getAttribute('action') || '';

    if (action.indexOf('/checkout') !== -1) {
      e.preventDefault();
      window.location.href = '/checkout/';
      return;
    }

    if (action === '/account' || action.indexOf('/account/login') !== -1) {
      e.preventDefault();
      var emailEl = form.querySelector('input[type="email"]');
      var firstEl = form.querySelector('input[name="customer[first_name]"]');
      var lastEl = form.querySelector('input[name="customer[last_name]"]');
      var email = (emailEl && emailEl.value.trim()) || 'sujonofficial3090@gmail.com';
      var name = ((firstEl && firstEl.value) || '') + ' ' + ((lastEl && lastEl.value) || '');
      name = name.trim() || email.split('@')[0];
      try {
        localStorage.setItem(USER_KEY, JSON.stringify({ name: name, email: email, loggedInAt: new Date().toISOString() }));
      } catch (err) {}
      window.location.href = '/account/';
      return;
    }

    if (action.indexOf('/account/recover') !== -1) {
      e.preventDefault();
      var msgR = document.createElement('div');
      msgR.className = 'local-form-ok';
      msgR.style.cssText = 'margin-top:10px;padding:10px 14px;background:#e06d2d;color:#0d0d0d;font-weight:700;border-radius:4px;font-size:14px;';
      msgR.textContent = 'Password reset instructions sent! You can sign in directly.';
      var oldR = form.querySelector('.local-form-ok');
      if (oldR) oldR.remove();
      form.appendChild(msgR);
      return;
    }

    if (action.indexOf('/contact') !== -1) {
      e.preventDefault();
      var msg = document.createElement('div');
      msg.className = 'local-form-ok';
      msg.style.cssText =
        'margin-top:10px;padding:10px 14px;background:#e06d2d;color:#0d0d0d;font-weight:700;border-radius:4px;font-size:14px;';
      msg.textContent = 'Thank you! Your message for Sujon Coffee Roasters has been received.';
      var old = form.querySelector('.local-form-ok');
      if (old) old.remove();
      form.appendChild(msg);
    }
  });
})();
