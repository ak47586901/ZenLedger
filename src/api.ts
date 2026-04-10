import { Book, Transaction } from "./types";

export const fetchBooks = async (): Promise<Book[]> => {
  const res = await fetch("/api/books");
  return res.json();
};

export const fetchTransactions = async (bookId: number): Promise<Transaction[]> => {
  const res = await fetch(`/api/books/${bookId}/transactions`);
  return res.json();
};

export const createTransaction = async (data: Partial<Transaction>): Promise<Transaction> => {
  const res = await fetch("/api/transactions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  return res.json();
};

export const deleteTransaction = async (id: number): Promise<void> => {
  await fetch(`/api/transactions/${id}`, { method: "DELETE" });
};

export const createBook = async (name: string, currency: string): Promise<Book> => {
  const res = await fetch("/api/books", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, currency }),
  });
  return res.json();
};

export const fetchCategories = async (): Promise<any[]> => {
  const res = await fetch("/api/categories");
  return res.json();
};

export const createCategory = async (name: string, color: string): Promise<any> => {
  const res = await fetch("/api/categories", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, color }),
  });
  return res.json();
};

export const deleteCategory = async (id: number): Promise<void> => {
  await fetch(`/api/categories/${id}`, { method: "DELETE" });
};
