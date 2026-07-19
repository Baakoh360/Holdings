require('dotenv').config();
const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const { MongoClient } = require('mongodb');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const {
  MONGODB_URI,
  APP_PASSWORD,
  JWT_SECRET,
  PORT = 3000
} = process.env;

if (!MONGODB_URI || !APP_PASSWORD || !JWT_SECRET) {
  console.error('Missing required environment variables. Check .env.example and set MONGODB_URI, APP_PASSWORD, JWT_SECRET.');
  process.exit(1);
}

let db;
const client = new MongoClient(MONGODB_URI);

async function connectDB() {
  await client.connect();
  db = client.db('baby_boss_holdings');
  console.log('Connected to MongoDB');
}

// --- Auth ---

function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Missing token' });
  try {
    jwt.verify(token, JWT_SECRET);
    next();
  } catch (e) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

app.post('/api/login', (req, res) => {
  const { password } = req.body || {};
  if (typeof password !== 'string' || password !== APP_PASSWORD) {
    return res.status(401).json({ error: 'Wrong password' });
  }
  const token = jwt.sign({ ok: true }, JWT_SECRET, { expiresIn: '30d' });
  res.json({ token });
});

// --- Data ---
// Single-user key/value store: { key: string, value: string, updatedAt: Date }

app.get('/api/data', authMiddleware, async (req, res) => {
  try {
    const rows = await db.collection('data').find({}).toArray();
    const out = {};
    rows.forEach(r => { out[r.key] = r.value; });
    res.json(out);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/data', authMiddleware, async (req, res) => {
  const { key, value } = req.body || {};
  if (!key || typeof key !== 'string') return res.status(400).json({ error: 'Missing key' });
  try {
    await db.collection('data').updateOne(
      { key },
      { $set: { key, value: String(value ?? ''), updatedAt: new Date() } },
      { upsert: true }
    );
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Server error' });
  }
});

app.get('/healthz', (req, res) => res.send('ok'));

connectDB()
  .then(() => {
    app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
  })
  .catch(err => {
    console.error('Failed to connect to MongoDB', err);
    process.exit(1);
  });
