import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import { createServer as createViteServer } from "vite";
import Database from "better-sqlite3";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const db = new Database("cashbook.db");

// Initialize Database
db.exec(`
  CREATE TABLE IF NOT EXISTS books (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    currency TEXT DEFAULT 'USD',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    color TEXT DEFAULT '#10b981',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  -- Insert default categories
  INSERT OR IGNORE INTO categories (name, color) VALUES 
  ('Food', '#f59e0b'),
  ('Rent', '#ef4444'),
  ('Salary', '#10b981'),
  ('Transport', '#3b82f6'),
  ('Entertainment', '#8b5cf6'),
  ('General', '#71717a');

  CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    book_id INTEGER NOT NULL,
    type TEXT CHECK(type IN ('IN', 'OUT')) NOT NULL,
    amount REAL NOT NULL,
    currency TEXT NOT NULL,
    exchange_rate REAL DEFAULT 1.0,
    base_amount REAL NOT NULL,
    category TEXT NOT NULL,
    note TEXT,
    date DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
  );

  -- Insert a default book if none exists
  INSERT INTO books (name, currency) 
  SELECT 'Main Ledger', 'USD' 
  WHERE NOT EXISTS (SELECT 1 FROM books);
`);

async function startServer() {
  const app = express();
  const httpServer = createServer(app);
  const io = new Server(httpServer, {
    cors: {
      origin: "*",
    },
  });

  app.use(express.json());

  // API Routes
  app.get("/api/books", (req, res) => {
    const books = db.prepare("SELECT * FROM books ORDER BY created_at DESC").all();
    res.json(books);
  });

  app.post("/api/books", (req, res) => {
    const { name, currency } = req.body;
    const info = db.prepare("INSERT INTO books (name, currency) VALUES (?, ?)").run(name, currency || 'USD');
    const newBook = db.prepare("SELECT * FROM books WHERE id = ?").get(info.lastInsertRowid);
    io.emit("book:created", newBook);
    res.json(newBook);
  });

  app.get("/api/books/:id/transactions", (req, res) => {
    const transactions = db.prepare("SELECT * FROM transactions WHERE book_id = ? ORDER BY date DESC").all(req.params.id);
    res.json(transactions);
  });

  app.post("/api/transactions", (req, res) => {
    const { book_id, type, amount, currency, exchange_rate, base_amount, category, note, date } = req.body;
    const info = db.prepare(`
      INSERT INTO transactions (book_id, type, amount, currency, exchange_rate, base_amount, category, note, date) 
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(book_id, type, amount, currency, exchange_rate || 1.0, base_amount, category, note, date || new Date().toISOString());
    
    const newTransaction = db.prepare("SELECT * FROM transactions WHERE id = ?").get(info.lastInsertRowid);
    io.emit("transaction:created", newTransaction);
    res.json(newTransaction);
  });

  app.delete("/api/transactions/:id", (req, res) => {
    const transaction = db.prepare("SELECT * FROM transactions WHERE id = ?").get(req.params.id);
    if (transaction) {
      db.prepare("DELETE FROM transactions WHERE id = ?").run(req.params.id);
      io.emit("transaction:deleted", { id: req.params.id, book_id: transaction.book_id });
    }
    res.json({ success: true });
  });

  // Category Routes
  app.get("/api/categories", (req, res) => {
    const categories = db.prepare("SELECT * FROM categories ORDER BY name ASC").all();
    res.json(categories);
  });

  app.post("/api/categories", (req, res) => {
    const { name, color } = req.body;
    try {
      const info = db.prepare("INSERT INTO categories (name, color) VALUES (?, ?)").run(name, color || '#10b981');
      const newCategory = db.prepare("SELECT * FROM categories WHERE id = ?").get(info.lastInsertRowid);
      io.emit("category:created", newCategory);
      res.json(newCategory);
    } catch (err) {
      res.status(400).json({ error: "Category already exists" });
    }
  });

  app.delete("/api/categories/:id", (req, res) => {
    db.prepare("DELETE FROM categories WHERE id = ?").run(req.params.id);
    io.emit("category:deleted", req.params.id);
    res.json({ success: true });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(__dirname, "dist", "index.html"));
    });
  }

  const PORT = 3000;
  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
