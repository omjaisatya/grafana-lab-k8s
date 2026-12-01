const client = require('prom-client');

const register = new client.Registry();
register.setDefaultLabels({ app: 'ecommerce-api' });

client.collectDefaultMetrics({ register });

const httpRequestsTotal = new client.Counter({
  name: 'ecommerce_http_requests_total',
  help: 'Total HTTP requests handled by ecommerce-api',
  labelNames: ['method', 'route', 'status_code'],
  registers: [register],
});

const httpRequestDurationSeconds = new client.Histogram({
  name: 'ecommerce_http_request_duration_seconds',
  help: 'HTTP request latency in seconds',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5],
  registers: [register],
});

const authRegistrationsTotal = new client.Counter({
  name: 'ecommerce_auth_registrations_total',
  help: 'Total user registration attempts',
  labelNames: ['status'],
  registers: [register],
});

const authLoginsTotal = new client.Counter({
  name: 'ecommerce_auth_logins_total',
  help: 'Total user login attempts',
  labelNames: ['status'],
  registers: [register],
});

const ordersTotal = new client.Counter({
  name: 'ecommerce_orders_total',
  help: 'Total checkout order attempts',
  labelNames: ['status'],
  registers: [register],
});

const orderRevenueUsdTotal = new client.Counter({
  name: 'ecommerce_order_revenue_usd_total',
  help: 'Cumulative order revenue in USD',
  registers: [register],
});

const mongodbUp = new client.Gauge({
  name: 'ecommerce_mongodb_up',
  help: 'MongoDB connection health (1 = connected, 0 = disconnected)',
  registers: [register],
});

const catalogProductsCount = new client.Gauge({
  name: 'ecommerce_catalog_products_count',
  help: 'Number of products in catalog',
  registers: [register],
});

const registeredUsersCount = new client.Gauge({
  name: 'ecommerce_registered_users_count',
  help: 'Number of registered users in MongoDB',
  registers: [register],
});

module.exports = {
  register,
  httpRequestsTotal,
  httpRequestDurationSeconds,
  authRegistrationsTotal,
  authLoginsTotal,
  ordersTotal,
  orderRevenueUsdTotal,
  mongodbUp,
  catalogProductsCount,
  registeredUsersCount,
};
