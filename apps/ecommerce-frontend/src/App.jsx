import React, { useEffect, useMemo, useState } from "react";
import {
  CartIcon,
  CategoryIcon,
  CloseIcon,
  PersonIcon,
  ReceiptIcon,
  SearchIcon,
  StoreIcon,
  SunMoonIcon,
} from "./components/Icons";

const CATEGORIES = ["All", "Apparel", "Hardware", "Accessories"];

export default function App() {
  const [products, setProducts] = useState([]);
  const [cart, setCart] = useState([]);
  const [orders, setOrders] = useState([]);
  const [token, setToken] = useState(
    () => localStorage.getItem("km_token") || "",
  );
  const [user, setUser] = useState(null);
  const [category, setCategory] = useState("All");
  const [query, setQuery] = useState("");
  const [theme, setTheme] = useState(
    () => localStorage.getItem("km_theme") || "light",
  );

  const [sheetTab, setSheetTab] = useState(null); // 'cart' | 'orders' | null
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState("login");
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [authError, setAuthError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [snack, setSnack] = useState("");

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("km_theme", theme);
  }, [theme]);

  useEffect(() => {
    if (!snack) return;
    const t = setTimeout(() => setSnack(""), 3500);
    return () => clearTimeout(t);
  }, [snack]);

  async function loadProducts() {
    const res = await fetch("/api/products");
    const data = await res.json();
    setProducts(data.products || []);
  }

  async function loadProfileAndOrders(jwt) {
    if (!jwt) {
      setUser(null);
      setOrders([]);
      return;
    }
    const headers = { Authorization: `Bearer ${jwt}` };
    const [meRes, ordRes] = await Promise.all([
      fetch("/api/auth/me", { headers }),
      fetch("/api/orders", { headers }),
    ]);
    if (meRes.ok) {
      const me = await meRes.json();
      setUser(me.user);
    } else {
      localStorage.removeItem("km_token");
      setToken("");
      setUser(null);
    }
    if (ordRes.ok) {
      const ord = await ordRes.json();
      setOrders(ord.orders || []);
    }
  }

  useEffect(() => {
    loadProducts();
  }, []);

  useEffect(() => {
    loadProfileAndOrders(token);
  }, [token]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const catOk = category === "All" || p.category === category;
      const q = query.trim().toLowerCase();
      const qOk =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [products, category, query]);

  const cartCount = cart.reduce((sum, i) => sum + i.quantity, 0);
  const cartTotal = cart.reduce((sum, i) => sum + i.priceUsd * i.quantity, 0);

  function getQty(productId) {
    return cart.find((i) => i.productId === productId)?.quantity || 0;
  }

  function updateCart(product, delta) {
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === product._id);
      if (!existing && delta > 0) {
        return [
          ...prev,
          {
            productId: product._id,
            name: product.name,
            sku: product.sku,
            priceUsd: product.priceUsd,
            quantity: 1,
          },
        ];
      }
      if (!existing) return prev;
      const nextQty = existing.quantity + delta;
      if (nextQty <= 0) return prev.filter((i) => i.productId !== product._id);
      return prev.map((i) =>
        i.productId === product._id ? { ...i, quantity: nextQty } : i,
      );
    });
    if (delta > 0) setSnack(`Added ${product.name} to cart`);
  }

  async function handleAuth(e) {
    e.preventDefault();
    setAuthError("");
    setSubmitting(true);
    try {
      const endpoint =
        authMode === "register" ? "/api/auth/register" : "/api/auth/login";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || "Authentication failed");
        return;
      }
      localStorage.setItem("km_token", data.token);
      setToken(data.token);
      setUser(data.user);
      setAuthOpen(false);
      setForm({ name: "", email: "", password: "" });
      setSnack(`Signed in as ${data.user.name}`);
    } finally {
      setSubmitting(false);
    }
  }

  async function checkout() {
    if (!token) {
      setAuthOpen(true);
      setSnack("Please sign in to complete your order");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          items: cart.map((c) => ({
            productId: c.productId,
            quantity: c.quantity,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSnack(data.error || "Checkout failed");
        return;
      }
      setCart([]);
      setSheetTab("orders");
      setSnack(
        `Order #${data.order._id.slice(-6)} confirmed — $${data.order.totalUsd}`,
      );
      await Promise.all([loadProducts(), loadProfileAndOrders(token)]);
    } finally {
      setSubmitting(false);
    }
  }

  function logout() {
    localStorage.removeItem("km_token");
    setToken("");
    setUser(null);
    setOrders([]);
    setSheetTab(null);
    setSnack("Signed out");
  }

  return (
    <>
      <header className="m3-top-bar">
        <div className="m3-top-bar-inner">
          <div className="m3-brand">
            <div className="m3-brand-icon">
              <StoreIcon />
            </div>
            <div>
              <div className="m3-brand-title">KubeMart</div>
              <div className="m3-brand-sub">Cloud-Native Gear</div>
            </div>
          </div>

          <div className="m3-search-wrap">
            <SearchIcon />
            <input
              className="m3-search-input"
              placeholder="Search hoodies, mugs, SKUs..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div className="m3-top-actions">
            <button
              className="m3-icon-btn"
              title="Toggle light/dark Material 3 theme"
              onClick={() =>
                setTheme((t) => (t === "light" ? "dark" : "light"))
              }
            >
              <SunMoonIcon />
            </button>

            <button
              className="m3-icon-btn"
              title="Order History"
              onClick={() => setSheetTab("orders")}
            >
              <ReceiptIcon />
              {orders.length > 0 && (
                <span className="m3-badge">{orders.length}</span>
              )}
            </button>

            <button
              className="m3-icon-btn"
              title="Shopping Cart"
              onClick={() => setSheetTab("cart")}
            >
              <CartIcon />
              {cartCount > 0 && <span className="m3-badge">{cartCount}</span>}
            </button>

            {user ? (
              <div
                style={{ display: "flex", alignItems: "center", gap: "8px" }}
              >
                <button
                  className="m3-btn m3-btn-tonal"
                  onClick={() => setSheetTab("orders")}
                >
                  <PersonIcon />
                  <span>{user.name}</span>
                </button>
                <button className="m3-btn m3-btn-text" onClick={logout}>
                  Sign out
                </button>
              </div>
            ) : (
              <button
                className="m3-btn m3-btn-filled"
                onClick={() => setAuthOpen(true)}
              >
                <PersonIcon />
                <span>Sign in</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="m3-main">
        <section className="m3-hero">
          <div>
            <div className="m3-hero-pill">
              Production MERN • Monitored by Prometheus & Grafana 13
            </div>
            <h1>Gear built for Kubernetes & SRE teams</h1>
            <p>
              Browse cloud-native essentials backed by MongoDB StatefulSets,
              Express JWT auth, and real-time Prometheus metrics streamed
              directly into Grafana.
            </p>
          </div>
          <div className="m3-hero-stats">
            <div className="m3-stat-tile">
              <div className="m3-stat-val">{products.length}</div>
              <div className="m3-stat-lbl">Catalog SKUs</div>
            </div>
            <div className="m3-stat-tile">
              <div className="m3-stat-val">{cartCount}</div>
              <div className="m3-stat-lbl">In Cart</div>
            </div>
            <div className="m3-stat-tile">
              <div className="m3-stat-val">
                {user ? orders.length : "Guest"}
              </div>
              <div className="m3-stat-lbl">
                {user ? "Your Orders" : "Account"}
              </div>
            </div>
          </div>
        </section>

        <div className="m3-toolbar">
          <div className="m3-chips">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                className={`m3-chip ${category === cat ? "selected" : ""}`}
                onClick={() => setCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>
          <span
            style={{
              fontSize: "13px",
              color: "var(--md-sys-color-on-surface-variant)",
            }}
          >
            Showing {filteredProducts.length} of {products.length} products
          </span>
        </div>

        <section className="m3-grid">
          {filteredProducts.map((p) => {
            const qty = getQty(p._id);
            return (
              <article key={p._id} className="m3-card">
                <div className="m3-card-media">
                  <span className="m3-sku-tag">{p.sku}</span>
                  <div
                    style={{
                      color: "var(--md-sys-color-on-primary-container)",
                    }}
                  >
                    <CategoryIcon category={p.category} />
                  </div>
                </div>
                <div className="m3-card-body">
                  <span className="m3-card-cat">{p.category}</span>
                  <h2 className="m3-card-title">{p.name}</h2>
                  <p className="m3-card-desc">{p.description}</p>
                  <div className="m3-card-footer">
                    <div>
                      <div className="m3-price">${p.priceUsd}</div>
                      <div className="m3-stock">{p.stock} in stock</div>
                    </div>
                    {qty > 0 ? (
                      <div className="m3-stepper">
                        <button
                          onClick={() => updateCart(p, -1)}
                          aria-label="Decrease quantity"
                        >
                          −
                        </button>
                        <span>{qty}</span>
                        <button
                          onClick={() => updateCart(p, 1)}
                          aria-label="Increase quantity"
                        >
                          +
                        </button>
                      </div>
                    ) : (
                      <button
                        className="m3-btn m3-btn-filled"
                        disabled={p.stock <= 0}
                        onClick={() => updateCart(p, 1)}
                      >
                        Add to cart
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      </main>

      {sheetTab && (
        <div className="m3-scrim" onClick={() => setSheetTab(null)}>
          <aside className="m3-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="m3-sheet-header">
              <div
                className="m3-segmented"
                style={{ marginBottom: 0, width: "240px" }}
              >
                <button
                  className={sheetTab === "cart" ? "active" : ""}
                  onClick={() => setSheetTab("cart")}
                >
                  Cart ({cartCount})
                </button>
                <button
                  className={sheetTab === "orders" ? "active" : ""}
                  onClick={() => setSheetTab("orders")}
                >
                  Orders ({orders.length})
                </button>
              </div>
              <button
                className="m3-icon-btn"
                onClick={() => setSheetTab(null)}
                aria-label="Close panel"
              >
                <CloseIcon />
              </button>
            </div>

            <div className="m3-sheet-body">
              {sheetTab === "cart" ? (
                cart.length === 0 ? (
                  <p
                    style={{ color: "var(--md-sys-color-on-surface-variant)" }}
                  >
                    Your cart is empty. Add items from the catalog to check out.
                  </p>
                ) : (
                  cart.map((item) => (
                    <div key={item.productId} className="m3-list-item">
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                        }}
                      >
                        <div>
                          <strong>{item.name}</strong>
                          <div
                            style={{
                              fontSize: "12px",
                              color: "var(--md-sys-color-on-surface-variant)",
                            }}
                          >
                            {item.sku} • ${item.priceUsd} each
                          </div>
                        </div>
                        <div className="m3-stepper">
                          <button
                            onClick={() =>
                              updateCart(
                                {
                                  _id: item.productId,
                                  name: item.name,
                                  sku: item.sku,
                                  priceUsd: item.priceUsd,
                                },
                                -1,
                              )
                            }
                          >
                            −
                          </button>
                          <span>{item.quantity}</span>
                          <button
                            onClick={() =>
                              updateCart(
                                {
                                  _id: item.productId,
                                  name: item.name,
                                  sku: item.sku,
                                  priceUsd: item.priceUsd,
                                },
                                1,
                              )
                            }
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )
              ) : !user ? (
                <div className="m3-list-item">
                  <p style={{ marginTop: 0 }}>
                    Sign in to view your persisted MongoDB order history.
                  </p>
                  <button
                    className="m3-btn m3-btn-filled"
                    onClick={() => {
                      setSheetTab(null);
                      setAuthOpen(true);
                    }}
                  >
                    Sign in
                  </button>
                </div>
              ) : orders.length === 0 ? (
                <p style={{ color: "var(--md-sys-color-on-surface-variant)" }}>
                  No orders placed yet.
                </p>
              ) : (
                orders.map((o) => (
                  <div key={o._id} className="m3-list-item">
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        marginBottom: "6px",
                      }}
                    >
                      <strong>Order #{o._id.slice(-6)}</strong>
                      <span
                        className="m3-sku-tag"
                        style={{
                          background: "var(--md-sys-color-tertiary-container)",
                          color: "var(--md-sys-color-on-tertiary-container)",
                        }}
                      >
                        {o.status} • ${o.totalUsd}
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: "13px",
                        color: "var(--md-sys-color-on-surface-variant)",
                      }}
                    >
                      {o.items
                        .map((i) => `${i.name} ×${i.quantity}`)
                        .join(", ")}
                    </div>
                  </div>
                ))
              )}
            </div>

            {sheetTab === "cart" && cart.length > 0 && (
              <div className="m3-sheet-footer">
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    marginBottom: "12px",
                    fontSize: "16px",
                  }}
                >
                  <span>Subtotal</span>
                  <strong>${cartTotal}</strong>
                </div>
                <button
                  className="m3-btn m3-btn-filled"
                  style={{ width: "100%" }}
                  disabled={submitting}
                  onClick={checkout}
                >
                  {submitting
                    ? "Processing..."
                    : user
                      ? `Place Order • $${cartTotal}`
                      : "Sign in to Checkout"}
                </button>
              </div>
            )}
          </aside>
        </div>
      )}

      {authOpen && (
        <div
          className="m3-scrim m3-scrim-center"
          onClick={() => setAuthOpen(false)}
        >
          <div className="m3-dialog" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "16px",
              }}
            >
              <h2 style={{ margin: 0, fontSize: "22px" }}>
                {authMode === "register" ? "Create Account" : "Sign In"}
              </h2>
              <button
                className="m3-icon-btn"
                onClick={() => setAuthOpen(false)}
                aria-label="Close dialog"
              >
                <CloseIcon />
              </button>
            </div>

            <div className="m3-segmented">
              <button
                className={authMode === "login" ? "active" : ""}
                onClick={() => {
                  setAuthMode("login");
                  setAuthError("");
                }}
              >
                Sign In
              </button>
              <button
                className={authMode === "register" ? "active" : ""}
                onClick={() => {
                  setAuthMode("register");
                  setAuthError("");
                }}
              >
                Register
              </button>
            </div>

            {authError && <div className="m3-error-banner">{authError}</div>}

            <form onSubmit={handleAuth}>
              {authMode === "register" && (
                <div className="m3-field">
                  <label>Full Name</label>
                  <input
                    placeholder="Alex Rivera"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    required
                  />
                </div>
              )}
              <div className="m3-field">
                <label>Email</label>
                <input
                  type="email"
                  placeholder="sre@kubemart.local"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  required
                />
              </div>
              <div className="m3-field">
                <label>Password (min 6 chars)</label>
                <input
                  type="password"
                  placeholder="••••••••"
                  value={form.password}
                  onChange={(e) =>
                    setForm({ ...form, password: e.target.value })
                  }
                  required
                />
              </div>
              <button
                className="m3-btn m3-btn-filled"
                style={{ width: "100%", marginTop: "6px" }}
                disabled={submitting}
                type="submit"
              >
                {submitting
                  ? "Please wait..."
                  : authMode === "register"
                    ? "Create Account"
                    : "Sign In"}
              </button>
            </form>
          </div>
        </div>
      )}

      {snack && (
        <div className="m3-snackbar" role="status">
          <span>{snack}</span>
        </div>
      )}
    </>
  );
}
