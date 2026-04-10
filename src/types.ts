export interface Book {
  id: number;
  name: string;
  currency: string;
  created_at: string;
}

export interface Category {
  id: number;
  name: string;
  color: string;
  created_at: string;
}

export interface Transaction {
  id: number;
  book_id: number;
  type: 'IN' | 'OUT';
  amount: number;
  currency: string;
  exchange_rate: number;
  base_amount: number;
  category: string;
  note: string;
  date: string;
}

export interface DashboardStats {
  totalIn: number;
  totalOut: number;
  balance: number;
}
