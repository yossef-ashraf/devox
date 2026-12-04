// Minimal CRUD API: /employees  (Express 5 forwards async errors automatically)
const express = require('express');
const mysql = require('mysql2/promise');

const app = express();
app.use(express.json());

// A pool reconnects automatically — a single connection dies on the first DB restart
const db = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  connectionLimit: 10,
});

function validate(body) {
  const { name, email } = body ?? {};
  if (!name || !email) {
    const err = new Error('name and email are required');
    err.status = 400;
    throw err;
  }
  return { name: String(name).trim(), email: String(email).trim().toLowerCase() };
}

app.get('/health', async (_req, res) => {
  try {
    await db.query('SELECT 1');
    res.json({ status: 'ok' });
  } catch {
    res.status(503).json({ status: 'db-down' });
  }
});

app.get('/employees', async (_req, res) => {
  const [rows] = await db.query('SELECT * FROM employees ORDER BY id DESC');
  res.json(rows);
});

app.post('/employees', async (req, res) => {
  const { name, email } = validate(req.body);
  const [result] = await db.execute('INSERT INTO employees (name, email) VALUES (?, ?)', [name, email]);
  res.status(201).json({ id: result.insertId, name, email });
});

app.put('/employees/:id', async (req, res) => {
  const { name, email } = validate(req.body);
  const [result] = await db.execute('UPDATE employees SET name = ?, email = ? WHERE id = ?', [
    name,
    email,
    req.params.id,
  ]);
  if (result.affectedRows === 0) return res.status(404).json({ error: 'Employee not found' });
  res.json({ id: Number(req.params.id), name, email });
});

app.delete('/employees/:id', async (req, res) => {
  const [result] = await db.execute('DELETE FROM employees WHERE id = ?', [req.params.id]);
  if (result.affectedRows === 0) return res.status(404).json({ error: 'Employee not found' });
  res.sendStatus(204);
});

app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 500 ? 'Internal server error' : err.message });
});

async function start() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS employees (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      email VARCHAR(255) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`);
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, () => console.log(`API on http://localhost:${port}`));
}

start().catch((err) => {
  console.error('Startup failed:', err.message);
  process.exit(1);
});
