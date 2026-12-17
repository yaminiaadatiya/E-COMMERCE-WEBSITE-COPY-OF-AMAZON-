(() => {
  "use strict";

  const PRODUCTS = window.MAGAZON_PRODUCTS || [];
  const STORAGE_KEY = "magazon_store_v2_inr";
  const FREE_SHIP_THRESHOLD = 499;
  const SHIPPING_FEE = 49;
  const money = (n) => "₹" + Math.round(n).toLocaleString("en-IN");

  const defaultPersisted = {
    cart: [], // [{ id, variant, qty }]
    wishlist: [], // [id]
    orders: [], // [{ id, date, items, total, status, address, payment }]
    recent: [], // [id]
    location: "Mumbai 400001",
    user: null, // { name, email, plusMember }
    promoCode: "",
    customReviews: {} // { [productId]: [{ author, rating, date, text }] }
  };

  function loadPersisted() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...defaultPersisted };
      return { ...defaultPersisted, ...JSON.parse(raw) };
    } catch {
      return { ...defaultPersisted };
    }
  }

  let persisted = loadPersisted();

  function savePersisted() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted));
    } catch {
      // Ignore storage quota errors in restricted environments
    }
  }

  const filters = {
    category: "all",
    search: "",
    minRating: 0,
    priceRange: "all",
    plusOnly: false,
    dealsOnly: false,
    bestSellersOnly: false,
    sort: "featured"
  };

  let activeSlide = 0;
  let slideTimer = null;

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function findProduct(id) {
    return PRODUCTS.find((p) => p.id === id) || null;
  }

  function getDiscountPct(p) {
    if (!p.listPrice || p.listPrice <= p.price) return 0;
    return Math.round(((p.listPrice - p.price) / p.listPrice) * 100);
  }

  function formatAmazonPrice(amount) {
    return `<span class="amazon-price"><span class="sym">₹</span><span class="whole">${Math.round(amount).toLocaleString("en-IN")}</span></span>`;
  }

  function renderStars(rating) {
    const full = Math.round(rating);
    return "★".repeat(full) + "☆".repeat(Math.max(0, 5 - full));
  }

  function showToast(message) {
    const region = $("#toastRegion");
    const toast = document.createElement("div");
    toast.className = "toast";
    toast.textContent = message;
    region.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 2800);
  }

  /* ======================== OVERLAYS, DRAWERS, MODALS ======================== */
  function closeAllOverlays() {
    $("#backdrop").hidden = true;
    $$(".side-drawer, .modal").forEach((el) => {
      el.hidden = true;
    });
    $("#filtersSidebar").classList.remove("is-open");
  }

  function openOverlay(id) {
    closeAllOverlays();
    $("#backdrop").hidden = false;
    const target = document.getElementById(id);
    if (target) target.hidden = false;
  }

  /* ======================== HEADER & ACCOUNT STATE ======================== */
  function syncHeaderUI() {
    const cartCount = persisted.cart.reduce((sum, item) => sum + item.qty, 0);
    $("#cartCount").textContent = cartCount;
    $("#wishlistCount").textContent = persisted.wishlist.length;
    $("#deliverLocationLabel").textContent = persisted.location;

    if (persisted.user) {
      $("#accountGreeting").textContent = `Hello, ${persisted.user.name.split(" ")[0]}`;
      $("#deliverToGreeting").textContent = `Deliver to ${persisted.user.name.split(" ")[0]}`;
      $("#drawerUserLabel").textContent = persisted.user.name;
      $("#bentoAccountTitle").textContent = `Welcome back, ${persisted.user.name.split(" ")[0]}`;
      $("#bentoAccountCopy").textContent = persisted.user.plusMember
        ? "Magazon Plus active — enjoy free next-day delivery on eligible items."
        : "View your orders, saved items, or activate Magazon Plus.";
      $("#bentoAccountBtn").textContent = "Manage your account";
    } else {
      $("#accountGreeting").textContent = "Hello, sign in";
      $("#deliverToGreeting").textContent = "Deliver to Guest";
      $("#drawerUserLabel").textContent = "Sign in";
      $("#bentoAccountTitle").textContent = "Sign in for the best experience";
      $("#bentoAccountCopy").textContent = "Track orders, save wishlists, and unlock Magazon Plus one-day delivery.";
      $("#bentoAccountBtn").textContent = "Sign in securely";
    }
  }

  /* ======================== HERO CAROUSEL ======================== */
  function goToSlide(idx) {
    const slides = $$(".hero-slide");
    const dots = $$("#heroDots .dot");
    if (!slides.length) return;
    activeSlide = (idx + slides.length) % slides.length;
    slides.forEach((s, i) => s.classList.toggle("is-active", i === activeSlide));
    dots.forEach((d, i) => d.classList.toggle("is-active", i === activeSlide));
  }

  function resetSlideTimer() {
    if (slideTimer) clearInterval(slideTimer);
    slideTimer = setInterval(() => goToSlide(activeSlide + 1), 5500);
  }

  /* ======================== DEALS COUNTDOWN & STRIP ======================== */
  function startDealCountdown() {
    let remaining = 5 * 3600 + 42 * 60 + 18;
    const el = $("#dealCountdown");
    const tick = () => {
      const h = String(Math.floor(remaining / 3600)).padStart(2, "0");
      const m = String(Math.floor((remaining % 3600) / 60)).padStart(2, "0");
      const s = String(remaining % 60).padStart(2, "0");
      el.textContent = `Ends in ${h}:${m}:${s}`;
      remaining = remaining > 0 ? remaining - 1 : 6 * 3600;
    };
    tick();
    setInterval(tick, 1000);
  }

  function renderMiniStrip(containerEl, list) {
    containerEl.innerHTML = list
      .map((p) => {
        const pct = getDiscountPct(p);
        return `
          <article class="deal-mini-card">
            <div class="deal-mini-art" data-open-pdp="${p.id}">
              ${window.renderProductArtwork(p, 130)}
            </div>
            ${
              pct > 0
                ? `<div class="deal-badge-row"><span class="deal-pct">${pct}% off</span><span class="deal-tag">Limited time deal</span></div>`
                : `<div class="deal-badge-row"><span class="deal-tag">${escapeHtml(p.category)}</span></div>`
            }
            <h3 class="deal-mini-title" data-open-pdp="${p.id}">${escapeHtml(p.title)}</h3>
            <div class="deal-mini-prices">
              <strong>${money(p.price)}</strong>
              ${p.listPrice > p.price ? `<s>${money(p.listPrice)}</s>` : ""}
            </div>
            <button type="button" class="btn btn-gold btn-sm btn-full" data-add-cart="${p.id}">Add to Cart</button>
          </article>
        `;
      })
      .join("");
  }

  function renderDealsStrip() {
    const dealProducts = PRODUCTS.filter((p) => p.deal);
    renderMiniStrip($("#dealsStrip"), dealProducts);
  }

  function renderRecentStrip() {
    const section = $("#recentSection");
    const items = persisted.recent.map(findProduct).filter(Boolean);
    if (!items.length) {
      section.hidden = true;
      return;
    }
    section.hidden = false;
    renderMiniStrip($("#recentStrip"), items);
  }

  /* ======================== FILTERING, SORTING, CATALOG ======================== */
  function getFilteredProducts() {
    const q = filters.search.trim().toLowerCase();
    const list = PRODUCTS.filter((p) => {
      if (filters.category !== "all" && p.category !== filters.category) return false;
      if (filters.plusOnly && !p.plus) return false;
      if (filters.dealsOnly && !p.deal) return false;
      if (filters.bestSellersOnly && p.badge !== "#1 Best Seller") return false;
      if (p.rating < filters.minRating) return false;
      if (filters.priceRange !== "all") {
        const [min, max] = filters.priceRange.split("-").map(Number);
        if (p.price < min || p.price > max) return false;
      }
      if (q) {
        const hay = `${p.title} ${p.brand} ${p.category} ${p.bullets.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    switch (filters.sort) {
      case "price-asc":
        list.sort((a, b) => a.price - b.price);
        break;
      case "price-desc":
        list.sort((a, b) => b.price - a.price);
        break;
      case "rating":
        list.sort((a, b) => b.rating - a.rating || b.reviewCount - a.reviewCount);
        break;
      case "discount":
        list.sort((a, b) => getDiscountPct(b) - getDiscountPct(a));
        break;
      default:
        break;
    }
    return list;
  }

  function syncFilterControlsUI() {
    $$("#departmentFilters .filter-opt").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.cat === filters.category);
    });
    $$("#ratingFilters .filter-opt").forEach((btn) => {
      btn.classList.toggle("is-active", Number(btn.dataset.rating) === filters.minRating);
    });
    $$("#priceFilters .filter-opt").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.price === filters.priceRange);
    });
    $("#filterPlusOnly").checked = filters.plusOnly;
    $("#filterDealsOnly").checked = filters.dealsOnly;
    $("#searchCategory").value = filters.category;

    $$("#subnavLinks .subnav-link").forEach((btn) => {
      const active =
        (btn.dataset.cat && btn.dataset.cat === filters.category) ||
        (btn.dataset.quick === "deals" && filters.dealsOnly) ||
        (btn.dataset.quick === "plus" && filters.plusOnly) ||
        (btn.dataset.quick === "bestsellers" && filters.bestSellersOnly);
      btn.classList.toggle("is-active", Boolean(active));
    });
  }

  function renderActiveChips() {
    const chips = [];
    if (filters.category !== "all") {
      chips.push({ key: "category", label: `Department: ${filters.category}` });
    }
    if (filters.search.trim()) {
      chips.push({ key: "search", label: `Search: "${filters.search.trim()}"` });
    }
    if (filters.minRating > 0) {
      chips.push({ key: "minRating", label: `${filters.minRating}★ & Up` });
    }
    if (filters.priceRange !== "all") {
      chips.push({ key: "priceRange", label: `Price: ${filters.priceRange.endsWith("-99999999") ? money(Number(filters.priceRange.split("-")[0])) + "+" : filters.priceRange.split("-").map((v) => money(Number(v))).join(" – ")}` });
    }
    if (filters.plusOnly) {
      chips.push({ key: "plusOnly", label: "Magazon Plus" });
    }
    if (filters.dealsOnly) {
      chips.push({ key: "dealsOnly", label: "Today's Deals" });
    }
    if (filters.bestSellersOnly) {
      chips.push({ key: "bestSellersOnly", label: "#1 Best Sellers" });
    }

    $("#activeFilterChips").innerHTML = chips
      .map(
        (c) =>
          `<span class="filter-chip">${escapeHtml(c.label)} <button type="button" data-clear-chip="${c.key}" aria-label="Remove filter">✕</button></span>`
      )
      .join("");
  }

  function renderCatalog() {
    syncFilterControlsUI();
    renderActiveChips();

    const items = getFilteredProducts();
    const grid = $("#productGrid");
    const empty = $("#emptyState");

    $("#resultsSummary").innerHTML = `Showing <strong>${items.length}</strong> ${
      items.length === 1 ? "result" : "results"
    }${filters.category !== "all" ? ` in <strong>${escapeHtml(filters.category)}</strong>` : ""}`;

    if (!items.length) {
      grid.innerHTML = "";
      empty.hidden = false;
      return;
    }

    empty.hidden = true;
    grid.innerHTML = items
      .map((p) => {
        const pct = getDiscountPct(p);
        const saved = persisted.wishlist.includes(p.id);
        let badgeHtml = "";
        if (p.badge) {
          const cls =
            p.badge === "#1 Best Seller"
              ? "badge-bestseller"
              : p.badge === "Magazon's Choice"
              ? "badge-choice"
              : "badge-deal";
          badgeHtml = `<span class="card-badge ${cls}">${escapeHtml(p.badge)}</span>`;
        }

        return `
          <article class="product-card">
            <div class="card-media" data-open-pdp="${p.id}">
              ${badgeHtml}
              <button
                type="button"
                class="wishlist-heart ${saved ? "is-saved" : ""}"
                data-toggle-wish="${p.id}"
                aria-label="${saved ? "Remove from saved" : "Save to list"}"
                title="${saved ? "Saved" : "Save item"}"
              >${saved ? "♥" : "♡"}</button>
              ${window.renderProductArtwork(p, 162)}
            </div>
            <div class="card-body">
              <span class="card-brand">${escapeHtml(p.brand)}</span>
              <h3 class="card-title" data-open-pdp="${p.id}">${escapeHtml(p.title)}</h3>
              <div class="rating-row">
                <span class="stars" aria-label="${p.rating} out of 5 stars">${renderStars(p.rating)}</span>
                <span class="review-count">(${p.reviewCount.toLocaleString("en-IN")})</span>
              </div>
              <div class="price-row">
                ${formatAmazonPrice(p.price)}
                ${p.listPrice > p.price ? `<span class="list-price">List: <s>${money(p.listPrice)}</s></span>` : ""}
                ${pct > 0 ? `<span class="save-tag">Save ${pct}%</span>` : ""}
              </div>
              <div class="delivery-line">
                ${
                  p.plus
                    ? `<strong class="plus-inline">✓plus</strong> FREE delivery <strong>Tomorrow</strong>`
                    : `FREE delivery in 3–5 days`
                }
              </div>
              <div class="card-actions">
                <button type="button" class="btn btn-gold btn-full" data-add-cart="${p.id}">Add to Cart</button>
              </div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function resetAllFilters() {
    filters.category = "all";
    filters.search = "";
    filters.minRating = 0;
    filters.priceRange = "all";
    filters.plusOnly = false;
    filters.dealsOnly = false;
    filters.bestSellersOnly = false;
    filters.sort = "featured";
    $("#searchInput").value = "";
    $("#sortSelect").value = "featured";
    renderCatalog();
  }

  function jumpToCatalogWithCategory(cat) {
    filters.category = cat;
    filters.bestSellersOnly = false;
    renderCatalog();
    $("#catalogSection").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /* ======================== SEARCH AUTOCOMPLETE ======================== */
  function renderSearchSuggestions(query) {
    const box = $("#searchSuggestions");
    const q = query.trim().toLowerCase();
    if (!q) {
      box.hidden = true;
      box.innerHTML = "";
      return;
    }
    const matches = PRODUCTS.filter(
      (p) => p.title.toLowerCase().includes(q) || p.brand.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)
    ).slice(0, 6);

    if (!matches.length) {
      box.hidden = true;
      return;
    }

    box.innerHTML = matches
      .map(
        (p) => `
        <button type="button" class="suggestion-item" data-pick-suggestion="${p.id}">
          <span>${escapeHtml(p.title)}</span>
          <span class="suggestion-cat">${escapeHtml(p.category)}</span>
        </button>`
      )
      .join("");
    box.hidden = false;
  }

  /* ======================== CART & WISHLIST ======================== */
  function addToCart(productId, variant = null, qty = 1) {
    const product = findProduct(productId);
    if (!product) return;
    const chosenVariant = variant || product.variants[0];
    const existing = persisted.cart.find((c) => c.id === productId && c.variant === chosenVariant);
    if (existing) {
      existing.qty += qty;
    } else {
      persisted.cart.push({ id: productId, variant: chosenVariant, qty });
    }
    savePersisted();
    syncHeaderUI();
    renderCartDrawer();
    showToast(`Added "${product.title.slice(0, 34)}..." to Cart`);
  }

  function updateCartQty(index, delta) {
    const entry = persisted.cart[index];
    if (!entry) return;
    entry.qty += delta;
    if (entry.qty <= 0) {
      persisted.cart.splice(index, 1);
    }
    savePersisted();
    syncHeaderUI();
    renderCartDrawer();
  }

  function removeCartItem(index) {
    persisted.cart.splice(index, 1);
    savePersisted();
    syncHeaderUI();
    renderCartDrawer();
  }

  function toggleWishlist(productId) {
    const idx = persisted.wishlist.indexOf(productId);
    const product = findProduct(productId);
    if (idx === -1) {
      persisted.wishlist.push(productId);
      showToast(`Saved "${product ? product.brand : "Item"}" to your list`);
    } else {
      persisted.wishlist.splice(idx, 1);
      showToast("Removed from saved list");
    }
    savePersisted();
    syncHeaderUI();
    renderCatalog();
  }

  function computeCartPricing() {
    const subtotal = persisted.cart.reduce((sum, item) => {
      const p = findProduct(item.id);
      return sum + (p ? p.price * item.qty : 0);
    }, 0);
    const discountRate = persisted.promoCode === "MAGAZON10" ? 0.1 : 0;
    const discount = subtotal * discountRate;
    const afterDiscount = Math.max(0, subtotal - discount);
    const freeShipping = (persisted.user && persisted.user.plusMember) || afterDiscount >= FREE_SHIP_THRESHOLD || subtotal === 0;
    const shipping = freeShipping ? 0 : SHIPPING_FEE;
    const total = afterDiscount + shipping;
    return { subtotal, discount, shipping, total, freeShipping };
  }

  function renderCartDrawer() {
    const body = $("#cartItemsBody");
    const progressEl = $("#shippingProgress");
    const totalsEl = $("#cartTotals");
    const checkoutBtn = $("#proceedCheckoutBtn");
    const pricing = computeCartPricing();

    if (!persisted.cart.length) {
      progressEl.innerHTML = `Add <strong>${money(FREE_SHIP_THRESHOLD)}</strong> of eligible items for FREE shipping.`;
      body.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">🛒</div>
          <h3>Your Magazon Cart is empty</h3>
          <p class="muted">Explore Today's Deals or browse departments to add items.</p>
        </div>
      `;
      totalsEl.innerHTML = `<div class="total-line grand"><span>Subtotal</span><span>₹0</span></div>`;
      checkoutBtn.disabled = true;
      return;
    }

    checkoutBtn.disabled = false;
    if (pricing.freeShipping) {
      progressEl.innerHTML = `✅ Your order qualifies for <strong>FREE Shipping</strong>! <div class="progress-track"><div class="progress-fill" style="width:100%"></div></div>`;
    } else {
      const diff = Math.ceil(FREE_SHIP_THRESHOLD - (pricing.subtotal - pricing.discount));
      const pct = Math.min(100, Math.round(((pricing.subtotal - pricing.discount) / FREE_SHIP_THRESHOLD) * 100));
      progressEl.innerHTML = `Add <strong>${money(diff)}</strong> more to unlock <strong>FREE Shipping</strong>! <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>`;
    }

    body.innerHTML = persisted.cart
      .map((entry, idx) => {
        const p = findProduct(entry.id);
        if (!p) return "";
        return `
          <div class="cart-row">
            <div class="cart-thumb">${window.renderProductArtwork(p, 62)}</div>
            <div class="cart-row-info">
              <h4>${escapeHtml(p.title)}</h4>
              <div class="muted">${escapeHtml(entry.variant)}</div>
              <div class="cart-row-price">${money((p.price * entry.qty))}</div>
              <div class="cart-row-controls">
                <div class="qty-stepper">
                  <button type="button" data-cart-dec="${idx}" aria-label="Decrease quantity">−</button>
                  <span>${entry.qty}</span>
                  <button type="button" data-cart-inc="${idx}" aria-label="Increase quantity">+</button>
                </div>
                <button type="button" class="link-danger" data-cart-del="${idx}">Delete</button>
              </div>
            </div>
          </div>
        `;
      })
      .join("");

    totalsEl.innerHTML = `
      <div class="total-line"><span>Subtotal</span><span>${money(pricing.subtotal)}</span></div>
      ${
        pricing.discount > 0
          ? `<div class="total-line" style="color:var(--success)"><span>Promo (MAGAZON10)</span><span>−${money(pricing.discount)}</span></div>`
          : ""
      }
      <div class="total-line"><span>Shipping</span><span>${pricing.shipping === 0 ? "FREE" : `${money(pricing.shipping)}`}</span></div>
      <div class="total-line grand"><span>Order Total</span><span>${money(pricing.total)}</span></div>
    `;
  }

  /* ======================== PRODUCT DETAIL MODAL ======================== */
  function trackRecent(productId) {
    persisted.recent = [productId, ...persisted.recent.filter((id) => id !== productId)].slice(0, 8);
    savePersisted();
    renderRecentStrip();
  }

  function openProductModal(productId) {
    const p = findProduct(productId);
    if (!p) return;
    trackRecent(productId);

    const userReviews = persisted.customReviews[p.id] || [];
    const allReviews = [...userReviews, ...p.reviews];
    const pct = getDiscountPct(p);
    let selectedVariant = p.variants[0];

    const ratingDist = [
      { label: "5 star", pct: Math.min(88, Math.round(p.rating * 16)) },
      { label: "4 star", pct: 16 },
      { label: "3 star", pct: 6 },
      { label: "2 star", pct: 2 },
      { label: "1 star", pct: 2 }
    ];

    $("#productDetailContent").innerHTML = `
      <div class="pdp-visual">
        ${window.renderProductArtwork(p, 240)}
      </div>
      <div class="pdp-info">
        <span class="card-brand">${escapeHtml(p.brand)} • ${escapeHtml(p.category)}</span>
        <h2 id="modalProductTitle">${escapeHtml(p.title)}</h2>
        <div class="rating-row">
          <strong>${p.rating.toFixed(1)}</strong>
          <span class="stars">${renderStars(p.rating)}</span>
          <span class="review-count">${p.reviewCount.toLocaleString("en-IN")} ratings</span>
        </div>

        <div class="pdp-price-box">
          <div class="price-row">
            ${pct > 0 ? `<span class="deal-pct">-${pct}%</span>` : ""}
            ${formatAmazonPrice(p.price)}
          </div>
          ${p.listPrice > p.price ? `<div class="muted">List Price: <s>${money(p.listPrice)}</s></div>` : ""}
          <div class="delivery-line" style="margin-top:6px;">
            ${p.plus ? `<strong class="plus-inline">✓plus</strong> FREE delivery <strong>Tomorrow</strong> to ${escapeHtml(persisted.location)}` : `FREE delivery in 3–5 days to ${escapeHtml(persisted.location)}`}
          </div>
        </div>

        <div>
          <strong style="font-size:0.84rem;">Option: <span id="pdpVariantLabel">${escapeHtml(selectedVariant)}</span></strong>
          <div class="pdp-variants" id="pdpVariants">
            ${p.variants
              .map(
                (v, i) =>
                  `<button type="button" class="variant-pill ${i === 0 ? "is-active" : ""}" data-variant="${escapeHtml(v)}">${escapeHtml(v)}</button>`
              )
              .join("")}
          </div>
        </div>

        <strong style="font-size:0.88rem;">About this item</strong>
        <ul class="pdp-bullets">
          ${p.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join("")}
        </ul>

        <div class="pdp-buy-row">
          <label style="font-size:0.84rem; display:flex; align-items:center; gap:6px;">
            Qty:
            <select id="pdpQty" class="sort-select">
              <option value="1">1</option>
              <option value="2">2</option>
              <option value="3">3</option>
              <option value="4">4</option>
              <option value="5">5</option>
            </select>
          </label>
          <button type="button" class="btn btn-gold" id="pdpAddBtn">Add to Cart</button>
          <button type="button" class="btn btn-amber" id="pdpBuyNowBtn">Buy Now</button>
          <button type="button" class="btn btn-outline" id="pdpWishBtn">${
            persisted.wishlist.includes(p.id) ? "♥ Saved" : "♡ Save to List"
          }</button>
        </div>
      </div>

      <div class="pdp-reviews">
        <div>
          <h3 style="margin:0 0 8px;">Customer Reviews</h3>
          <div class="rating-row" style="margin-bottom:12px;">
            <span class="stars">${renderStars(p.rating)}</span>
            <strong>${p.rating.toFixed(1)} out of 5</strong>
          </div>
          ${ratingDist
            .map(
              (r) => `
              <div class="rating-bar-row">
                <span>${r.label}</span>
                <div class="rating-bar-track"><div class="rating-bar-fill" style="width:${r.pct}%"></div></div>
                <span>${r.pct}%</span>
              </div>`
            )
            .join("")}

          <form class="review-form" id="pdpReviewForm">
            <strong style="font-size:0.86rem;">Write a review</strong>
            <input type="text" id="revAuthor" placeholder="Your name" required maxlength="32" value="${
              persisted.user ? escapeHtml(persisted.user.name) : ""
            }">
            <select id="revRating">
              <option value="5">5 Stars — Love it</option>
              <option value="4">4 Stars — Good</option>
              <option value="3">3 Stars — Okay</option>
              <option value="2">2 Stars — Fair</option>
              <option value="1">1 Star — Poor</option>
            </select>
            <textarea id="revText" rows="2" placeholder="Share what you liked or disliked..." required maxlength="240"></textarea>
            <button type="submit" class="btn btn-outline btn-sm">Submit Review</button>
          </form>
        </div>

        <div>
          <h3 style="margin:0 0 8px;">Top Verified Reviews</h3>
          <div id="pdpReviewList">
            ${allReviews
              .map(
                (r) => `
                <article class="review-item">
                  <div style="font-weight:700; font-size:0.86rem;">${escapeHtml(r.author)}</div>
                  <div class="rating-row">
                    <span class="stars">${renderStars(r.rating)}</span>
                    <span class="muted">${escapeHtml(r.date)} • Verified Purchase</span>
                  </div>
                  <p style="margin:4px 0 0; font-size:0.88rem;">${escapeHtml(r.text)}</p>
                </article>`
              )
              .join("") || `<p class="muted">No written reviews yet.</p>`}
          </div>
        </div>
      </div>
    `;

    openOverlay("productModal");

    $$("#pdpVariants .variant-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectedVariant = btn.dataset.variant;
        $("#pdpVariantLabel").textContent = selectedVariant;
        $$("#pdpVariants .variant-pill").forEach((b) => b.classList.remove("is-active"));
        btn.classList.add("is-active");
      });
    });

    $("#pdpAddBtn").addEventListener("click", () => {
      const qty = Number($("#pdpQty").value) || 1;
      addToCart(p.id, selectedVariant, qty);
    });

    $("#pdpBuyNowBtn").addEventListener("click", () => {
      const qty = Number($("#pdpQty").value) || 1;
      addToCart(p.id, selectedVariant, qty);
      openCheckoutModal();
    });

    $("#pdpWishBtn").addEventListener("click", () => {
      toggleWishlist(p.id);
      $("#pdpWishBtn").textContent = persisted.wishlist.includes(p.id) ? "♥ Saved" : "♡ Save to List";
    });

    $("#pdpReviewForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const author = $("#revAuthor").value.trim();
      const rating = Number($("#revRating").value);
      const text = $("#revText").value.trim();
      if (!author || !text) return;
      const list = persisted.customReviews[p.id] || [];
      list.unshift({ author, rating, date: new Date().toISOString().slice(0, 10), text });
      persisted.customReviews[p.id] = list;
      savePersisted();
      showToast("Thank you! Your review has been posted.");
      openProductModal(p.id);
    });
  }

  /* ======================== CHECKOUT, ACCOUNT, ORDERS, WISHLIST ======================== */
  function openCheckoutModal() {
    if (!persisted.cart.length) {
      showToast("Your cart is empty");
      return;
    }
    const pricing = computeCartPricing();
    const itemCount = persisted.cart.reduce((s, i) => s + i.qty, 0);

    $("#checkoutContent").innerHTML = `
      <div class="checkout-wrap">
        <h2 id="checkoutTitle" style="margin:0;">Magazon Secure Checkout</h2>
        <p class="muted" style="margin:4px 0 0;">Review your shipping details and payment method.</p>

        <div class="checkout-grid">
          <form class="checkout-form" id="checkoutForm">
            <label>
              Full Name
              <input type="text" id="chkName" required value="${persisted.user ? escapeHtml(persisted.user.name) : ""}" placeholder="Priya Sharma">
            </label>
            <label>
              Shipping Address
              <input type="text" id="chkAddress" required value="12 MG Road, ${escapeHtml(persisted.location)}" placeholder="Street, City, ZIP">
            </label>
            <label>
              Delivery Speed
              <select id="chkSpeed">
                <option value="Tomorrow (Magazon Plus)">FREE Next-Day Delivery — Arrives Tomorrow</option>
                <option value="3-5 Business Days">Standard Delivery (3–5 Days)</option>
              </select>
            </label>
            <label>
              Payment Method (Demo)
              <select id="chkPayment">
                <option value="UPI">UPI (GPay / PhonePe / Paytm)</option>
                <option value="Card ending 4242">Debit / Credit Card ending 4242</option>
                <option value="Cash on Delivery">Cash on Delivery</option>
              </select>
            </label>
            <button type="submit" class="btn btn-gold btn-full" style="margin-top:6px;">
              Place Your Order (${money(pricing.total)})
            </button>
          </form>

          <div class="checkout-summary-box">
            <strong>Order Summary (${itemCount} ${itemCount === 1 ? "item" : "items"})</strong>
            <div class="total-line"><span>Items:</span><span>${money(pricing.subtotal)}</span></div>
            ${pricing.discount > 0 ? `<div class="total-line" style="color:var(--success)"><span>Promo Savings:</span><span>−${money(pricing.discount)}</span></div>` : ""}
            <div class="total-line"><span>Shipping:</span><span>${pricing.shipping === 0 ? "FREE" : `${money(pricing.shipping)}`}</span></div>
            <div class="total-line grand"><span>Order Total:</span><span>${money(pricing.total)}</span></div>
            <p class="muted" style="margin:4px 0 0; font-size:0.76rem;">Demo checkout — no real payment is charged.</p>
          </div>
        </div>
      </div>
    `;

    openOverlay("checkoutModal");

    $("#checkoutForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const orderId = `MZ-${Math.floor(100000 + Math.random() * 900000)}`;
      const order = {
        id: orderId,
        date: new Date().toLocaleDateString("en-IN", { month: "short", day: "numeric", year: "numeric" }),
        recipient: $("#chkName").value.trim(),
        address: $("#chkAddress").value.trim(),
        delivery: $("#chkSpeed").value,
        payment: $("#chkPayment").value,
        total: pricing.total,
        items: persisted.cart.map((c) => {
          const prod = findProduct(c.id);
          return {
            id: c.id,
            title: prod ? prod.title : "Product",
            variant: c.variant,
            qty: c.qty,
            price: prod ? prod.price : 0
          };
        })
      };
      persisted.orders.unshift(order);
      persisted.cart = [];
      persisted.promoCode = "";
      savePersisted();
      syncHeaderUI();
      renderCartDrawer();

      $("#checkoutContent").innerHTML = `
        <div class="checkout-wrap" style="text-align:center;">
          <div style="font-size:2.6rem;">🎉</div>
          <h2 style="color:var(--success); margin:6px 0;">Order placed, thank you!</h2>
          <p>Confirmation ID: <strong>${order.id}</strong></p>
          <p class="muted">Delivering to <strong>${escapeHtml(order.address)}</strong> • ${escapeHtml(order.delivery)}</p>
          <div style="display:flex; gap:10px; justify-content:center; margin-top:16px; flex-wrap:wrap;">
            <button type="button" class="btn btn-gold" id="viewPlacedOrdersBtn">View in Returns &amp; Orders</button>
            <button type="button" class="btn btn-outline" id="continueShopBtn">Continue Shopping</button>
          </div>
        </div>
      `;

      $("#viewPlacedOrdersBtn").addEventListener("click", openOrdersModal);
      $("#continueShopBtn").addEventListener("click", closeAllOverlays);
    });
  }

  function openAccountModal() {
    const body = $("#accountModalBody");
    if (persisted.user) {
      body.innerHTML = `
        <p>Signed in as <strong>${escapeHtml(persisted.user.name)}</strong> (${escapeHtml(persisted.user.email)})</p>
        <label class="checkbox-filter" style="margin:12px 0;">
          <input type="checkbox" id="togglePlusAccount" ${persisted.user.plusMember ? "checked" : ""}>
          <span><strong class="plus-inline">Magazon Plus</strong> Membership (Free Next-Day Shipping)</span>
        </label>
        <div style="display:flex; gap:10px; margin-top:14px;">
          <button type="button" class="btn btn-outline btn-full" id="signOutBtn">Sign Out</button>
        </div>
      `;
      openOverlay("accountModal");
      $("#togglePlusAccount").addEventListener("change", (e) => {
        persisted.user.plusMember = e.target.checked;
        savePersisted();
        syncHeaderUI();
        renderCartDrawer();
        showToast(e.target.checked ? "Magazon Plus activated!" : "Magazon Plus paused");
      });
      $("#signOutBtn").addEventListener("click", () => {
        persisted.user = null;
        savePersisted();
        syncHeaderUI();
        closeAllOverlays();
        showToast("Signed out of Magazon");
      });
    } else {
      body.innerHTML = `
        <form id="signInForm" class="checkout-form">
          <label>
            Your Name
            <input type="text" id="accName" required placeholder="Priya Sharma" maxlength="40">
          </label>
          <label>
            Email
            <input type="email" id="accEmail" required placeholder="priya@example.com">
          </label>
          <label class="checkbox-filter">
            <input type="checkbox" id="accPlus" checked>
            <span>Include 30-day free <strong class="plus-inline">Magazon Plus</strong> trial</span>
          </label>
          <button type="submit" class="btn btn-gold btn-full">Sign in to Magazon</button>
        </form>
      `;
      openOverlay("accountModal");
      $("#signInForm").addEventListener("submit", (e) => {
        e.preventDefault();
        persisted.user = {
          name: $("#accName").value.trim(),
          email: $("#accEmail").value.trim(),
          plusMember: $("#accPlus").checked
        };
        savePersisted();
        syncHeaderUI();
        closeAllOverlays();
        showToast(`Welcome to Magazon, ${persisted.user.name}!`);
      });
    }
  }

  function openOrdersModal() {
    $("#listModalTitle").textContent = "Your Orders";
    const body = $("#listModalBody");
    if (!persisted.orders.length) {
      body.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">📦</div>
          <h3>No orders placed yet</h3>
          <p class="muted">Items you purchase will appear here with order tracking IDs.</p>
        </div>
      `;
    } else {
      body.innerHTML = persisted.orders
        .map(
          (o) => `
          <article class="order-card">
            <div class="order-card-head">
              <div><strong>ORDER PLACED</strong><br>${escapeHtml(o.date)}</div>
              <div><strong>TOTAL</strong><br>${money(o.total)}</div>
              <div><strong>SHIP TO</strong><br>${escapeHtml(o.recipient)}</div>
              <div><strong>ORDER #</strong><br>${escapeHtml(o.id)}</div>
            </div>
            <div class="order-card-body">
              <div style="color:var(--success); font-weight:700; font-size:0.86rem;">Arriving ${escapeHtml(o.delivery)}</div>
              ${o.items
                .map(
                  (it) =>
                    `<div style="display:flex; justify-content:space-between; gap:8px; font-size:0.86rem;">
                      <span>${it.qty}× ${escapeHtml(it.title)} <span class="muted">(${escapeHtml(it.variant)})</span></span>
                      <strong>${money((it.price * it.qty))}</strong>
                    </div>`
                )
                .join("")}
            </div>
          </article>`
        )
        .join("");
    }
    openOverlay("listModal");
  }

  function openWishlistModal() {
    $("#listModalTitle").textContent = `Your Saved List (${persisted.wishlist.length})`;
    const body = $("#listModalBody");
    const items = persisted.wishlist.map(findProduct).filter(Boolean);
    if (!items.length) {
      body.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">♡</div>
          <h3>Your Saved List is empty</h3>
          <p class="muted">Click the heart icon on any product to save it for later.</p>
        </div>
      `;
    } else {
      body.innerHTML = items
        .map(
          (p) => `
          <div class="cart-row" style="align-items:center;">
            <div class="cart-thumb">${window.renderProductArtwork(p, 58)}</div>
            <div class="cart-row-info">
              <h4>${escapeHtml(p.title)}</h4>
              <div class="cart-row-price">${money(p.price)}</div>
              <div class="cart-row-controls">
                <button type="button" class="btn btn-gold btn-sm" data-wish-move="${p.id}">Move to Cart</button>
                <button type="button" class="link-danger" data-wish-rem="${p.id}">Remove</button>
              </div>
            </div>
          </div>`
        )
        .join("");
    }
    openOverlay("listModal");
  }

  /* ======================== EVENT BINDING ======================== */
  function bindEvents() {
    // Hero Carousel
    $("#heroPrev").addEventListener("click", () => {
      goToSlide(activeSlide - 1);
      resetSlideTimer();
    });
    $("#heroNext").addEventListener("click", () => {
      goToSlide(activeSlide + 1);
      resetSlideTimer();
    });
    $$("#heroDots .dot").forEach((dot) => {
      dot.addEventListener("click", () => {
        goToSlide(Number(dot.dataset.slide));
        resetSlideTimer();
      });
    });

    // Hero & Bento category jumps
    document.addEventListener("click", (e) => {
      const catTarget = e.target.closest("[data-filter-cat]");
      if (catTarget) {
        jumpToCatalogWithCategory(catTarget.dataset.filterCat);
        return;
      }

      const pdpTrigger = e.target.closest("[data-open-pdp]");
      if (pdpTrigger && !e.target.closest("[data-toggle-wish]")) {
        openProductModal(pdpTrigger.dataset.openPdp);
        return;
      }

      const addTrigger = e.target.closest("[data-add-cart]");
      if (addTrigger) {
        addToCart(addTrigger.dataset.addCart);
        return;
      }

      const wishTrigger = e.target.closest("[data-toggle-wish]");
      if (wishTrigger) {
        toggleWishlist(wishTrigger.dataset.toggleWish);
        return;
      }

      const closeTrigger = e.target.closest("[data-close]");
      if (closeTrigger) {
        closeAllOverlays();
        return;
      }

      const chipClear = e.target.closest("[data-clear-chip]");
      if (chipClear) {
        const key = chipClear.dataset.clearChip;
        if (key === "category") filters.category = "all";
        if (key === "search") {
          filters.search = "";
          $("#searchInput").value = "";
        }
        if (key === "minRating") filters.minRating = 0;
        if (key === "priceRange") filters.priceRange = "all";
        if (key === "plusOnly") filters.plusOnly = false;
        if (key === "dealsOnly") filters.dealsOnly = false;
        if (key === "bestSellersOnly") filters.bestSellersOnly = false;
        renderCatalog();
      }
    });

    // Subnav links
    $$("#subnavLinks .subnav-link").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (btn.dataset.cat) {
          filters.dealsOnly = false;
          filters.bestSellersOnly = false;
          jumpToCatalogWithCategory(btn.dataset.cat);
        } else if (btn.dataset.quick === "deals") {
          filters.category = "all";
          filters.bestSellersOnly = false;
          filters.dealsOnly = !filters.dealsOnly;
          renderCatalog();
          $("#catalogSection").scrollIntoView({ behavior: "smooth" });
        } else if (btn.dataset.quick === "bestsellers") {
          filters.category = "all";
          filters.dealsOnly = false;
          filters.bestSellersOnly = !filters.bestSellersOnly;
          renderCatalog();
          $("#catalogSection").scrollIntoView({ behavior: "smooth" });
        } else if (btn.dataset.quick === "plus") {
          filters.plusOnly = !filters.plusOnly;
          renderCatalog();
          $("#catalogSection").scrollIntoView({ behavior: "smooth" });
        }
      });
    });

    $("#seeAllDealsBtn").addEventListener("click", () => {
      filters.category = "all";
      filters.dealsOnly = true;
      renderCatalog();
      $("#catalogSection").scrollIntoView({ behavior: "smooth" });
    });

    // Sidebar Filters
    $$("#departmentFilters .filter-opt").forEach((btn) => {
      btn.addEventListener("click", () => {
        filters.category = btn.dataset.cat;
        renderCatalog();
      });
    });

    $$("#ratingFilters .filter-opt").forEach((btn) => {
      btn.addEventListener("click", () => {
        filters.minRating = Number(btn.dataset.rating);
        renderCatalog();
      });
    });

    $$("#priceFilters .filter-opt").forEach((btn) => {
      btn.addEventListener("click", () => {
        filters.priceRange = btn.dataset.price;
        renderCatalog();
      });
    });

    $("#filterPlusOnly").addEventListener("change", (e) => {
      filters.plusOnly = e.target.checked;
      renderCatalog();
    });

    $("#filterDealsOnly").addEventListener("change", (e) => {
      filters.dealsOnly = e.target.checked;
      renderCatalog();
    });

    $("#sortSelect").addEventListener("change", (e) => {
      filters.sort = e.target.value;
      renderCatalog();
    });

    $("#resetFiltersBtn").addEventListener("click", resetAllFilters);
    $("#emptyResetBtn").addEventListener("click", resetAllFilters);

    // Mobile filter drawer
    $("#mobileFilterToggle").addEventListener("click", () => {
      $("#backdrop").hidden = false;
      $("#filtersSidebar").classList.add("is-open");
    });
    $("#closeMobileFilters").addEventListener("click", closeAllOverlays);

    // Search form & autocomplete
    $("#searchInput").addEventListener("input", (e) => {
      renderSearchSuggestions(e.target.value);
    });

    $("#searchSuggestions").addEventListener("click", (e) => {
      const item = e.target.closest("[data-pick-suggestion]");
      if (!item) return;
      $("#searchSuggestions").hidden = true;
      openProductModal(item.dataset.pickSuggestion);
    });

    $("#searchForm").addEventListener("submit", (e) => {
      e.preventDefault();
      $("#searchSuggestions").hidden = true;
      filters.category = $("#searchCategory").value;
      filters.search = $("#searchInput").value;
      renderCatalog();
      $("#catalogSection").scrollIntoView({ behavior: "smooth" });
    });

    document.addEventListener("click", (e) => {
      if (!e.target.closest(".nav-search")) {
        $("#searchSuggestions").hidden = true;
      }
    });

    // Header & Drawer Triggers
    $("#brandLogo").addEventListener("click", () => {
      resetAllFilters();
    });
    $("#openDrawerBtn").addEventListener("click", () => openOverlay("deptDrawer"));
    $("#cartOpenBtn").addEventListener("click", () => {
      renderCartDrawer();
      openOverlay("cartDrawer");
    });
    $("#locationBtn").addEventListener("click", () => openOverlay("locationModal"));
    $("#accountBtn").addEventListener("click", openAccountModal);
    $("#bentoAccountBtn").addEventListener("click", openAccountModal);
    $("#ordersBtn").addEventListener("click", openOrdersModal);
    $("#wishlistBtn").addEventListener("click", openWishlistModal);
    $("#footerAccountLink").addEventListener("click", openAccountModal);
    $("#footerOrdersLink").addEventListener("click", openOrdersModal);
    $("#footerWishlistLink").addEventListener("click", openWishlistModal);
    $("#footerCartLink").addEventListener("click", () => {
      renderCartDrawer();
      openOverlay("cartDrawer");
    });

    $("#drawerAccountBtn").addEventListener("click", openAccountModal);
    $("#drawerOrdersBtn").addEventListener("click", openOrdersModal);
    $("#drawerWishlistBtn").addEventListener("click", openWishlistModal);

    $$("[data-drawer-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        closeAllOverlays();
        jumpToCatalogWithCategory(btn.dataset.drawerCat);
      });
    });

    $$("[data-drawer-quick]").forEach((btn) => {
      btn.addEventListener("click", () => {
        closeAllOverlays();
        const mode = btn.dataset.drawerQuick;
        filters.category = "all";
        filters.dealsOnly = mode === "deals";
        filters.plusOnly = mode === "plus";
        filters.bestSellersOnly = mode === "bestsellers";
        renderCatalog();
        $("#catalogSection").scrollIntoView({ behavior: "smooth" });
      });
    });

    // Cart Drawer Delegation
    $("#cartItemsBody").addEventListener("click", (e) => {
      const inc = e.target.closest("[data-cart-inc]");
      const dec = e.target.closest("[data-cart-dec]");
      const del = e.target.closest("[data-cart-del]");
      if (inc) updateCartQty(Number(inc.dataset.cartInc), 1);
      if (dec) updateCartQty(Number(dec.dataset.cartDec), -1);
      if (del) removeCartItem(Number(del.dataset.cartDel));
    });

    $("#applyPromoBtn").addEventListener("click", () => {
      const code = $("#promoInput").value.trim().toUpperCase();
      const fb = $("#promoFeedback");
      if (code === "MAGAZON10") {
        persisted.promoCode = "MAGAZON10";
        savePersisted();
        fb.className = "promo-feedback ok";
        fb.textContent = "MAGAZON10 applied — 10% off your order!";
      } else if (!code) {
        persisted.promoCode = "";
        savePersisted();
        fb.textContent = "";
      } else {
        fb.className = "promo-feedback err";
        fb.textContent = "Invalid code. Try MAGAZON10.";
      }
      renderCartDrawer();
    });

    $("#proceedCheckoutBtn").addEventListener("click", openCheckoutModal);

    // Location Modal
    $$(".preset-loc").forEach((btn) => {
      btn.addEventListener("click", () => {
        persisted.location = btn.dataset.loc;
        savePersisted();
        syncHeaderUI();
        closeAllOverlays();
        showToast(`Delivery location updated to ${persisted.location}`);
      });
    });

    $("#customLocationForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const val = $("#customLocationInput").value.trim();
      if (!val) return;
      persisted.location = val;
      savePersisted();
      syncHeaderUI();
      closeAllOverlays();
      showToast(`Delivery location updated to ${val}`);
    });

    // Wishlist Modal Actions
    $("#listModalBody").addEventListener("click", (e) => {
      const move = e.target.closest("[data-wish-move]");
      const rem = e.target.closest("[data-wish-rem]");
      if (move) {
        const id = move.dataset.wishMove;
        addToCart(id);
        persisted.wishlist = persisted.wishlist.filter((x) => x !== id);
        savePersisted();
        syncHeaderUI();
        renderCatalog();
        openWishlistModal();
      }
      if (rem) {
        const id = rem.dataset.wishRem;
        persisted.wishlist = persisted.wishlist.filter((x) => x !== id);
        savePersisted();
        syncHeaderUI();
        renderCatalog();
        openWishlistModal();
      }
    });

    $("#clearHistoryBtn").addEventListener("click", () => {
      persisted.recent = [];
      savePersisted();
      renderRecentStrip();
    });

    $("#backdrop").addEventListener("click", closeAllOverlays);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeAllOverlays();
    });
  }

  /* ======================== BOOT ======================== */
  function init() {
    syncHeaderUI();
    renderDealsStrip();
    renderRecentStrip();
    renderCatalog();
    renderCartDrawer();
    startDealCountdown();
    resetSlideTimer();
    bindEvents();
  }

  init();
})();
