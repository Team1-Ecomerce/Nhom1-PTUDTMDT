const path = require('node:path');
const fs = require('node:fs');
const Database = require('better-sqlite3');

const BACKEND_ROOT = path.resolve(__dirname, '..');

function resolveDatabasePath(databasePath = process.env.DB_PATH) {
  const configuredPath = databasePath || '../Database/epack.db';
  return path.isAbsolute(configuredPath)
    ? configuredPath
    : path.resolve(BACKEND_ROOT, configuredPath);
}

function createDatabase(databasePath = resolveDatabasePath()) {
  if (databasePath !== ':memory:' && !fs.existsSync(databasePath)) {
    throw new Error(`SQLite database file not found: ${databasePath}`);
  }
  const database = new Database(databasePath);
  database.pragma('foreign_keys = ON');
  migratePaymentMethods(database);
  migrateWorkshopProfiles(database);
  return database;
}

function migratePaymentMethods(database) {
  const paymentTable = database.prepare(`
    SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'payments'
  `).get();
  if (!paymentTable || paymentTable.sql.includes("'stripe'")) return;

  const paymentColumns = new Set(database.pragma('table_info(payments)').map(column => column.name));
  if (!paymentColumns.has('vnpay_txn_ref')) {
    database.exec('ALTER TABLE payments ADD COLUMN vnpay_txn_ref TEXT');
  }

  const migrate = database.transaction(() => {
    database.exec(`
      CREATE TABLE payments_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL,
        payment_code TEXT NOT NULL UNIQUE,
        method TEXT NOT NULL DEFAULT 'bank_transfer'
          CHECK (method IN ('bank_transfer', 'stripe', 'vnpay', 'momo', 'cod')),
        payment_type TEXT NOT NULL DEFAULT 'deposit'
          CHECK (payment_type IN ('deposit', 'balance', 'full', 'refund')),
        amount NUMERIC NOT NULL CHECK (amount > 0),
        status TEXT NOT NULL DEFAULT 'pending'
          CHECK (status IN ('pending', 'success', 'failed', 'refunded')),
        transaction_ref TEXT,
        paid_at TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        vnpay_txn_ref TEXT,
        FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE
      );
      INSERT INTO payments_new (
        id, order_id, payment_code, method, payment_type, amount, status,
        transaction_ref, paid_at, created_at, vnpay_txn_ref
      )
      SELECT id, order_id, payment_code, method, payment_type, amount, status,
        transaction_ref, paid_at, created_at, vnpay_txn_ref
      FROM payments;
      DROP TABLE payments;
      ALTER TABLE payments_new RENAME TO payments;
      CREATE INDEX idx_payments_order ON payments (order_id);
      CREATE INDEX idx_payments_status ON payments (status);
    `);
  });
  migrate.immediate();
}

function migrateWorkshopProfiles(database) {
  const columns = new Set(database.pragma('table_info(print_workshops)').map(column => column.name));
  const additions = {
    contact_email: "TEXT NOT NULL DEFAULT ''",
    hotline: "TEXT NOT NULL DEFAULT ''",
    short_description: 'TEXT',
    portfolio_file_url: 'TEXT',
    portfolio_updated_at: 'TEXT',
    bank_name: "TEXT NOT NULL DEFAULT ''",
    bank_account_holder: "TEXT NOT NULL DEFAULT ''",
    bank_account_number: "TEXT NOT NULL DEFAULT ''",
    bank_branch: "TEXT NOT NULL DEFAULT ''"
  };
  Object.entries(additions).forEach(([name, definition]) => {
    if (!columns.has(name)) database.exec(`ALTER TABLE print_workshops ADD COLUMN ${name} ${definition}`);
  });
  database.exec(`
    CREATE TABLE IF NOT EXISTS workshop_products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workshop_id INTEGER NOT NULL,
      product_code TEXT NOT NULL UNIQUE,
      category_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      material TEXT NOT NULL DEFAULT '',
      dimensions_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(dimensions_json)),
      min_order_qty INTEGER NOT NULL CHECK (min_order_qty > 0),
      description TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (workshop_id) REFERENCES print_workshops (id) ON DELETE CASCADE,
      FOREIGN KEY (category_id) REFERENCES categories (id) ON DELETE RESTRICT
    );
    CREATE INDEX IF NOT EXISTS idx_workshop_products_owner
      ON workshop_products (workshop_id, is_active, id);
  `);
}

module.exports = {
  createDatabase,
  resolveDatabasePath,
  migratePaymentMethods,
  migrateWorkshopProfiles
};
