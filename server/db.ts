import mysql from 'mysql2/promise';
import type { Pool, PoolConnection, ResultSetHeader } from 'mysql2/promise';
import { config } from './config.ts';

const schema = [
  `users (
    id INT AUTO_INCREMENT PRIMARY KEY, username VARCHAR(40) NOT NULL UNIQUE, password_hash VARCHAR(255) NOT NULL,
    name VARCHAR(100) NOT NULL, email VARCHAR(120) NOT NULL DEFAULT '', email_notifications TINYINT NOT NULL DEFAULT 1,
    role VARCHAR(10) NOT NULL, active TINYINT NOT NULL DEFAULT 1, must_change TINYINT NOT NULL DEFAULT 0, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  `sessions (
    token_hash CHAR(64) PRIMARY KEY, user_id INT NOT NULL, expires_at BIGINT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE)`,
  `settings (name VARCHAR(30) PRIMARY KEY, value VARCHAR(500) NOT NULL)`,
  `categories (id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(60) NOT NULL UNIQUE)`,
  `products (
    id INT AUTO_INCREMENT PRIMARY KEY, item_no VARCHAR(40) NOT NULL UNIQUE, name VARCHAR(120) NOT NULL,
    category_id INT NOT NULL, model VARCHAR(80) NOT NULL DEFAULT '', description VARCHAR(1000) NOT NULL DEFAULT '',
    item_condition VARCHAR(4) NOT NULL DEFAULT 'new', price DECIMAL(12,2) NOT NULL, cost DECIMAL(12,2) NOT NULL DEFAULT 0,
    stock INT NOT NULL DEFAULT 0, reorder_level INT NOT NULL DEFAULT 2, warranty_months SMALLINT NOT NULL DEFAULT 0,
    supplier_name VARCHAR(100) NOT NULL DEFAULT '', supplier_phone VARCHAR(20) NOT NULL DEFAULT '',
    supplier_nic VARCHAR(20) NOT NULL DEFAULT '', image VARCHAR(80) NOT NULL DEFAULT '',
    published TINYINT NOT NULL DEFAULT 1, active TINYINT NOT NULL DEFAULT 1, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (category_id) REFERENCES categories(id))`,
  `stock_moves (
    id INT AUTO_INCREMENT PRIMARY KEY, product_id INT NOT NULL, qty INT NOT NULL, reason VARCHAR(200) NOT NULL,
    user_id INT NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (product_id) REFERENCES products(id), FOREIGN KEY (user_id) REFERENCES users(id))`,
  `orders (
    id INT AUTO_INCREMENT PRIMARY KEY, code CHAR(8) NOT NULL UNIQUE, name VARCHAR(100) NOT NULL, phone VARCHAR(20) NOT NULL,
    email VARCHAR(120) NOT NULL DEFAULT '', note VARCHAR(500) NOT NULL DEFAULT '', status VARCHAR(10) NOT NULL DEFAULT 'new',
    total DECIMAL(12,2) NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX (status))`,
  `order_items (
    order_id INT NOT NULL, product_id INT NOT NULL, qty INT NOT NULL, price DECIMAL(12,2) NOT NULL,
    PRIMARY KEY (order_id, product_id), FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id))`,
  `sales (
    id INT AUTO_INCREMENT PRIMARY KEY, customer_name VARCHAR(100) NOT NULL DEFAULT '', customer_phone VARCHAR(20) NOT NULL DEFAULT '',
    user_id INT NOT NULL, order_id INT NULL, subtotal DECIMAL(12,2) NOT NULL, discount DECIMAL(12,2) NOT NULL DEFAULT 0,
    total DECIMAL(12,2) NOT NULL, paid DECIMAL(12,2) NOT NULL, method VARCHAR(10) NOT NULL,
    voided TINYINT NOT NULL DEFAULT 0, void_reason VARCHAR(200) NOT NULL DEFAULT '', created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX (created_at), INDEX (customer_phone), FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (order_id) REFERENCES orders(id))`,
  `sale_items (
    id INT AUTO_INCREMENT PRIMARY KEY, sale_id INT NOT NULL, product_id INT NOT NULL, name VARCHAR(120) NOT NULL,
    item_no VARCHAR(40) NOT NULL, serial VARCHAR(60) NOT NULL DEFAULT '', qty INT NOT NULL, price DECIMAL(12,2) NOT NULL,
    cost DECIMAL(12,2) NOT NULL, warranty_months SMALLINT NOT NULL, INDEX (serial),
    FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE, FOREIGN KEY (product_id) REFERENCES products(id))`,
  `day_closes (
    id INT AUTO_INCREMENT PRIMARY KEY, day DATE NOT NULL UNIQUE, bills INT NOT NULL, total DECIMAL(12,2) NOT NULL,
    cash DECIMAL(12,2) NOT NULL, counted DECIMAL(12,2) NOT NULL, note VARCHAR(300) NOT NULL DEFAULT '', user_id INT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (user_id) REFERENCES users(id))`,
  `notifications (
    id INT AUTO_INCREMENT PRIMARY KEY, user_id INT NOT NULL, text VARCHAR(300) NOT NULL, link VARCHAR(100) NOT NULL,
    kind VARCHAR(10) NOT NULL, dedupe VARCHAR(80) NULL, read_at DATETIME NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, dedupe), INDEX (user_id, read_at), FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE)`,
  `email_outbox (
    id INT AUTO_INCREMENT PRIMARY KEY, user_id INT NULL, to_email VARCHAR(120) NOT NULL, subject VARCHAR(200) NOT NULL,
    body VARCHAR(1000) NOT NULL, link VARCHAR(100) NOT NULL, status VARCHAR(10) NOT NULL DEFAULT 'queued',
    attempts TINYINT NOT NULL DEFAULT 0, error VARCHAR(300) NOT NULL DEFAULT '', created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, sent_at DATETIME NULL, INDEX (status),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL)`,
  `product_images (
    id INT AUTO_INCREMENT PRIMARY KEY, product_id INT NOT NULL, file VARCHAR(80) NOT NULL, credit VARCHAR(200) NOT NULL DEFAULT '',
    source VARCHAR(300) NOT NULL DEFAULT '', position INT NOT NULL DEFAULT 0, FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE)`,
  `reviews (
    id INT AUTO_INCREMENT PRIMARY KEY, product_id INT NOT NULL, name VARCHAR(60) NOT NULL, rating TINYINT NOT NULL,
    comment VARCHAR(800) NOT NULL, verified TINYINT NOT NULL DEFAULT 0, status VARCHAR(10) NOT NULL DEFAULT 'pending',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX (product_id, status), FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE)`,
  `audit_log (
    id INT AUTO_INCREMENT PRIMARY KEY, user_id INT NULL, action VARCHAR(40) NOT NULL, detail VARCHAR(300) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (user_id) REFERENCES users(id))`,
];

// Columns added after the first release, for databases that already exist.
const upgrades: [string, string, string][] = [
  ['products', 'details', "VARCHAR(1500) NOT NULL DEFAULT ''"],
  ['orders', 'fulfilment', "VARCHAR(10) NOT NULL DEFAULT 'pickup'"],
  ['orders', 'address', "VARCHAR(300) NOT NULL DEFAULT ''"],
  ['orders', 'delivery_fee', 'DECIMAL(12,2) NOT NULL DEFAULT 0'],
  ['orders', 'paid_at', 'DATETIME NULL'],
  ['sales', 'customer_email', "VARCHAR(120) NOT NULL DEFAULT ''"],
  ['sales', 'delivery_fee', 'DECIMAL(12,2) NOT NULL DEFAULT 0'],
  ['email_outbox', 'sale_id', 'INT NULL'],
];

type Params = unknown[];
type Runner = Pool | PoolConnection;

export interface Db {
  all<T = any>(sql: string, params?: Params): Promise<T[]>;
  one<T = any>(sql: string, params?: Params): Promise<T | undefined>;
  run(sql: string, params?: Params): Promise<ResultSetHeader>;
}

const wrap = (r: Runner): Db => ({
  async all<T>(sql: string, params: Params = []) { return (await r.query(sql, params))[0] as T[]; },
  async one<T>(sql: string, params: Params = []) { return ((await r.query(sql, params))[0] as T[])[0]; },
  async run(sql: string, params: Params = []) { return (await r.query(sql, params))[0] as ResultSetHeader; },
});

let pool: Pool;
export let db: Db;

/** Creates the database and tables when they do not exist, then opens the pool. */
export async function initDb() {
  const { database, ...server } = config.db;
  if (!/^\w+$/.test(database)) throw new Error('DB_NAME may contain only letters, numbers and underscores.');
  const boot = await mysql.createConnection(server);
  await boot.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4`);
  await boot.end();
  pool = mysql.createPool({ ...config.db, dateStrings: true, decimalNumbers: true, connectionLimit: 10 });
  for (const table of schema) await pool.query(`CREATE TABLE IF NOT EXISTS ${table} ENGINE=InnoDB`);
  for (const [table, column, type] of upgrades) {
    const [found] = await pool.query<any[]>('SELECT 1 FROM information_schema.columns WHERE table_schema=? AND table_name=? AND column_name=?', [database, table, column]);
    if (!found.length) await pool.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  }
  db = wrap(pool);
}

export async function transaction<T>(work: (tx: Db) => Promise<T>): Promise<T> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await work(wrap(conn));
    await conn.commit();
    return result;
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}

export const closeDb = () => pool.end();
