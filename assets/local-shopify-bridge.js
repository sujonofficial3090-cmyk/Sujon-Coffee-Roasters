(function () {
  var STORAGE_KEY = 'sujon_coffee_cart_v1';
  var CATALOG = {};

  // Preload catalog.json so variant lookups are instant and accurate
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
      var cart = loadCart();
      var body = {};
      try {
        body = JSON.parse((init && init.body) || '{}');
      } catch (e) {}
      var items = Array.isArray(body.items) ? body.items : [body];
      var added = [];

      items.forEach(function (req) {
        if (!req || !req.id) return;
        var qty = parseInt(req.quantity || 1, 10);
        var props = req.properties || {};
        var key = String(req.id) + ':' + JSON.stringify(props);
        var existing = cart.items.find(function (x) {
          return x.key === key;
        });
        if (existing) {
          existing.quantity += qty;
          added.push(existing);
        } else {
          var info = findProductInfo(req.id, props);
          var item = {
            id: Number(req.id) || req.id,
            key: key,
            product_id: info.product_id,
            variant_id: Number(req.id) || req.id,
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
            properties: props,
            selling_plan_allocation: req.selling_plan
              ? { selling_plan: { id: req.selling_plan, name: 'Subscribe & Save' } }
              : null
          };
          cart.items.push(item);
          added.push(item);
        }
      });

      recalc(cart);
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

  // Ensure checkout button / form goes cleanly to /checkout/
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('button[name="checkout"], [data-checkout]');
    if (btn) {
      e.preventDefault();
      window.location.href = '/checkout/';
    }
  });

  // Graceful local form handling for newsletter/contact/account forms
  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (form && form.tagName === 'FORM') {
      var action = form.getAttribute('action') || '';
      if (action.indexOf('/checkout') !== -1) {
        e.preventDefault();
        window.location.href = '/checkout/';
        return;
      }
      if (action.indexOf('/contact') !== -1 || action.indexOf('/account') !== -1) {
        e.preventDefault();
        var msg = document.createElement('div');
        msg.style.cssText =
          'margin-top:10px;padding:10px 14px;background:#e06d2d;color:#f0ede8;font-weight:600;border-radius:4px;font-size:14px;';
        msg.textContent = 'Thank you! Your submission for Sujon Coffee has been received.';
        var old = form.querySelector('.local-form-ok');
        if (old) old.remove();
        msg.className = 'local-form-ok';
        form.appendChild(msg);
      }
    }
  });
})();
