const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const helmet = require('helmet');

const { User, Product, Order } = require('./models');
const metrics = require('./metrics');

const PORT = Number(process.env.PORT || 4000);
const MONGO_URI = process.env.MONGO_URI;
const JWT_SECRET = process.env.JWT_SECRET;

if (!MONGO_URI || !JWT_SECRET) {
  console.error('FATAL: MONGO_URI and JWT_SECRET environment variables are required.');
  process.exit(1);
}

const app = express();
app.use(helmet());
app.use(cors());
app.use(express.json());

// Record HTTP request count & latency for every API request (excluding /metrics & probes)
app.use((req, res, next) => {
  if (req.path === '/metrics' || req.path === '/healthz' || req.path === '/readyz') {
    return next();
  }
  const end = metrics.httpRequestDurationSeconds.startTimer();
  res.on('finish', () => {
    const route = req.route ? req.route.path : req.path;
    const labels = {
      method: req.method,
      route,
      status_code: String(res.statusCode),
    };
    metrics.httpRequestsTotal.inc(labels);
    end(labels);
  });
  next();
});

function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: 'Missing Bearer token' });
  }
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

async function seedCatalogIfEmpty() {
  const catalog = [
    { sku: 'K8S-HOODIE-01', name: 'Kubernetes SRE Hoodie', category: 'Apparel', priceUsd: 59, stock: 250, description: 'Heavyweight fleece for late-night on-call shifts.' },
    { sku: 'PROM-MUG-02', name: 'PromQL Ceramic Mug', category: 'Accessories', priceUsd: 18, stock: 400, description: '12oz matte mug with rate() cheat sheet.' },
    { sku: 'GRAF-KB-03', name: 'Grafana Mechanical Keycap Set', category: 'Hardware', priceUsd: 45, stock: 120, description: 'PBT keycaps in Grafana orange and charcoal.' },
    { sku: 'HELM-CAP-04', name: 'Helm Chart Captain Cap', category: 'Apparel', priceUsd: 24, stock: 300, description: 'Embroidered helm wheel cap.' },
    { sku: 'MONGO-SSD-05', name: 'NVMe Lab Storage Kit', category: 'Hardware', priceUsd: 129, stock: 80, description: 'High-IOPS lab storage kit for stateful workloads.' },
    { sku: 'NODE-STICKER-06', name: 'Cloud Native Sticker Pack', category: 'Accessories', priceUsd: 12, stock: 900, description: 'Die-cut Kubernetes, Prometheus, and Grafana stickers.' },
  ];
  await Promise.all(
    catalog.map((item) =>
      Product.updateOne({ sku: item.sku }, { $setOnInsert: item }, { upsert: true })
    )
  );
}

async function refreshBusinessGauges() {
  try {
    const isUp = mongoose.connection.readyState === 1;
    metrics.mongodbUp.set(isUp ? 1 : 0);
    if (isUp) {
      const [prodCount, userCount] = await Promise.all([
        Product.countDocuments(),
        User.countDocuments(),
      ]);
      metrics.catalogProductsCount.set(prodCount);
      metrics.registeredUsersCount.set(userCount);
    }
  } catch (err) {
    console.error('Error updating gauges:', err.message);
  }
}

// Health & readiness probes
app.get('/healthz', (_req, res) => {
  res.json({ status: 'ok', service: 'ecommerce-api' });
});

app.get('/readyz', (_req, res) => {
  const ready = mongoose.connection.readyState === 1;
  metrics.mongodbUp.set(ready ? 1 : 0);
  if (!ready) {
    return res.status(503).json({ status: 'not_ready', mongodb: 'disconnected' });
  }
  return res.json({ status: 'ready', mongodb: 'connected' });
});

// Prometheus scrape endpoint
app.get('/metrics', async (_req, res) => {
  await refreshBusinessGauges();
  res.set('Content-Type', metrics.register.contentType);
  res.end(await metrics.register.metrics());
});

// Auth routes
app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    if (!name || !email || !password || password.length < 6) {
      metrics.authRegistrationsTotal.inc({ status: 'invalid' });
      return res.status(400).json({ error: 'Name, valid email, and password (>=6 chars) required' });
    }
    const existing = await User.findOne({ email: email.toLowerCase() });
    if (existing) {
      metrics.authRegistrationsTotal.inc({ status: 'duplicate' });
      return res.status(409).json({ error: 'Email already registered' });
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({ name, email, passwordHash });
    metrics.authRegistrationsTotal.inc({ status: 'success' });
    const token = jwt.sign({ sub: user._id.toString(), email: user.email, name: user.name, role: user.role }, JWT_SECRET, { expiresIn: '12h' });
    return res.status(201).json({
      token,
      user: { id: user._id, name: user.name, email: user.email, role: user.role },
    });
  } catch (err) {
    metrics.authRegistrationsTotal.inc({ status: 'error' });
    return res.status(500).json({ error: 'Registration failed' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      metrics.authLoginsTotal.inc({ status: 'invalid_input' });
      return res.status(400).json({ error: 'Email and password required' });
    }
    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      metrics.authLoginsTotal.inc({ status: 'not_found' });
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      metrics.authLoginsTotal.inc({ status: 'invalid_password' });
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    metrics.authLoginsTotal.inc({ status: 'success' });
    const token = jwt.sign({ sub: user._id.toString(), email: user.email, name: user.name, role: user.role }, JWT_SECRET, { expiresIn: '12h' });
    return res.json({
      token,
      user: { id: user._id, name: user.name, email: user.email, role: user.role },
    });
  } catch (err) {
    metrics.authLoginsTotal.inc({ status: 'error' });
    return res.status(500).json({ error: 'Login failed' });
  }
});

app.get('/api/auth/me', requireAuth, async (req, res) => {
  const user = await User.findById(req.user.sub).select('-passwordHash');
  if (!user) return res.status(404).json({ error: 'User not found' });
  return res.json({ user });
});

// Product catalog routes
app.get('/api/products', async (req, res) => {
  const filter = {};
  if (req.query.category) filter.category = req.query.category;
  const products = await Product.find(filter).sort({ sku: 1 });
  return res.json({ products });
});

// Authenticated order checkout & history
app.post('/api/orders', requireAuth, async (req, res) => {
  try {
    const { items } = req.body || {};
    if (!Array.isArray(items) || items.length === 0) {
      metrics.ordersTotal.inc({ status: 'invalid' });
      return res.status(400).json({ error: 'Order items array required' });
    }

    let totalUsd = 0;
    const lineItems = [];
    for (const item of items) {
      const qty = Number(item.quantity || 1);
      if (qty < 1) {
        metrics.ordersTotal.inc({ status: 'invalid' });
        return res.status(400).json({ error: 'Quantity must be >= 1' });
      }
      const product = await Product.findOneAndUpdate(
        { _id: item.productId, stock: { $gte: qty } },
        { $inc: { stock: -qty } },
        { new: true }
      );
      if (!product) {
        metrics.ordersTotal.inc({ status: 'insufficient_stock' });
        return res.status(409).json({ error: `Product unavailable or insufficient stock: ${item.productId}` });
      }
      totalUsd += product.priceUsd * qty;
      lineItems.push({
        productId: product._id,
        sku: product.sku,
        name: product.name,
        quantity: qty,
        priceUsd: product.priceUsd,
      });
    }

    const order = await Order.create({
      userId: req.user.sub,
      userEmail: req.user.email,
      items: lineItems,
      totalUsd,
      status: 'confirmed',
    });

    metrics.ordersTotal.inc({ status: 'created' });
    metrics.orderRevenueUsdTotal.inc(totalUsd);
    return res.status(201).json({ order });
  } catch (err) {
    metrics.ordersTotal.inc({ status: 'error' });
    return res.status(500).json({ error: 'Order creation failed' });
  }
});

app.get('/api/orders', requireAuth, async (req, res) => {
  const orders = await Order.find({ userId: req.user.sub }).sort({ createdAt: -1 }).limit(25);
  return res.json({ orders });
});

async function start() {
  mongoose.connection.on('connected', () => metrics.mongodbUp.set(1));
  mongoose.connection.on('disconnected', () => metrics.mongodbUp.set(0));

  await mongoose.connect(MONGO_URI, { serverSelectionTimeoutMS: 10000 });
  console.log('Connected to MongoDB');
  await seedCatalogIfEmpty();
  await refreshBusinessGauges();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ecommerce-api listening on port ${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start ecommerce-api:', err);
  process.exit(1);
});
