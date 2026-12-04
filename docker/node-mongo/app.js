// Minimal CRUD API: /employees  (Express 5 forwards async errors automatically)
const express = require('express');
const mongoose = require('mongoose');

const app = express();
app.use(express.json());

const Employee = mongoose.model(
  'Employee',
  new mongoose.Schema(
    {
      name: { type: String, required: true, trim: true },
      email: { type: String, required: true, trim: true, lowercase: true },
    },
    { timestamps: true },
  ),
);

app.get('/health', (_req, res) => {
  const ok = mongoose.connection.readyState === 1;
  res.status(ok ? 200 : 503).json({ status: ok ? 'ok' : 'db-down' });
});

app.get('/employees', async (_req, res) => {
  res.json(await Employee.find().sort({ createdAt: -1 }));
});

app.post('/employees', async (req, res) => {
  const { name, email } = req.body;
  res.status(201).json(await Employee.create({ name, email }));
});

app.put('/employees/:id', async (req, res) => {
  const { name, email } = req.body;
  const employee = await Employee.findByIdAndUpdate(
    req.params.id,
    { name, email },
    { new: true, runValidators: true },
  );
  if (!employee) return res.status(404).json({ error: 'Employee not found' });
  res.json(employee);
});

app.delete('/employees/:id', async (req, res) => {
  const employee = await Employee.findByIdAndDelete(req.params.id);
  if (!employee) return res.status(404).json({ error: 'Employee not found' });
  res.sendStatus(204);
});

// Validation / bad ObjectId → 400, everything else → 500
app.use((err, _req, res, _next) => {
  const status = ['ValidationError', 'CastError'].includes(err.name) ? 400 : 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: err.message });
});

const port = Number(process.env.PORT) || 3000;
mongoose
  .connect(process.env.MONGO_URL)
  .then(() => app.listen(port, () => console.log(`API on http://localhost:${port}`)))
  .catch((err) => {
    console.error('MongoDB connection failed:', err.message);
    process.exit(1);
  });
