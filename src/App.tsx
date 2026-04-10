/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import { 
  Plus, 
  ArrowUpCircle, 
  ArrowDownCircle, 
  Wallet, 
  TrendingUp, 
  History, 
  PieChart as PieChartIcon,
  Settings,
  Search,
  Filter,
  Trash2,
  ChevronRight,
  Sparkles,
  Book as BookIcon,
  X,
  Menu,
  Calendar,
  DollarSign,
  Download
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { io } from 'socket.io-client';
import { 
  LineChart, 
  Line, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  PieChart, 
  Pie, 
  Cell 
} from 'recharts';
import { format } from 'date-fns';
import Markdown from 'react-markdown';

import { Book, Transaction, Category } from './types';
import { 
  fetchBooks, 
  fetchTransactions, 
  createTransaction, 
  deleteTransaction, 
  createBook,
  fetchCategories,
  createCategory,
  deleteCategory
} from './api';
import { formatCurrency, cn, CURRENCIES, fetchExchangeRate } from './lib/utils';
import { getFinancialInsights, suggestCategory } from './services/geminiService';

const socket = io();

export default function App() {
  const [books, setBooks] = useState<Book[]>([]);
  const [activeBook, setActiveBook] = useState<Book | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showBookModal, setShowBookModal] = useState(false);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [aiInsights, setAiInsights] = useState<string>("");
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterType, setFilterType] = useState<'ALL' | 'IN' | 'OUT'>('ALL');
  const [showFilters, setShowFilters] = useState(false);
  const [filterCategory, setFilterCategory] = useState("");
  const [filterStartDate, setFilterStartDate] = useState("");
  const [filterEndDate, setFilterEndDate] = useState("");
  const [filterMinAmount, setFilterMinAmount] = useState("");
  const [filterMaxAmount, setFilterMaxAmount] = useState("");

  // Form states
  const [newTx, setNewTx] = useState({
    type: 'OUT' as 'IN' | 'OUT',
    amount: '',
    currency: 'USD',
    exchangeRate: '1.0',
    manualExchangeRate: false,
    category: '',
    note: '',
    date: format(new Date(), "yyyy-MM-dd'T'HH:mm")
  });

  const [isFetchingRate, setIsFetchingRate] = useState(false);

  useEffect(() => {
    if (activeBook) {
      setNewTx(prev => ({ ...prev, currency: activeBook.currency }));
    }
  }, [activeBook]);

  useEffect(() => {
    const updateRate = async () => {
      if (!activeBook || newTx.manualExchangeRate) return;
      if (newTx.currency === activeBook.currency) {
        setNewTx(prev => ({ ...prev, exchangeRate: '1.0' }));
        return;
      }
      setIsFetchingRate(true);
      const rate = await fetchExchangeRate(newTx.currency, activeBook.currency);
      setNewTx(prev => ({ ...prev, exchangeRate: rate.toString() }));
      setIsFetchingRate(false);
    };
    updateRate();
  }, [newTx.currency, activeBook?.currency, newTx.manualExchangeRate]);

  const [newBookName, setNewBookName] = useState("");
  const [newCatName, setNewCatName] = useState("");
  const [newCatColor, setNewCatColor] = useState("#10b981");
  const [exportStartDate, setExportStartDate] = useState("");
  const [exportEndDate, setExportEndDate] = useState("");

  useEffect(() => {
    const init = async () => {
      try {
        const [fetchedBooks, fetchedCats] = await Promise.all([
          fetchBooks(),
          fetchCategories()
        ]);
        setBooks(fetchedBooks);
        setCategories(fetchedCats);
        if (fetchedBooks.length > 0) {
          setActiveBook(fetchedBooks[0]);
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    init();

    socket.on('transaction:created', (tx: Transaction) => {
      if (activeBook && tx.book_id === activeBook.id) {
        setTransactions(prev => [tx, ...prev]);
      }
    });

    socket.on('transaction:deleted', ({ id, book_id }: { id: number, book_id: number }) => {
      if (activeBook && book_id === activeBook.id) {
        setTransactions(prev => prev.filter(t => t.id !== id));
      }
    });

    socket.on('book:created', (book: Book) => {
      setBooks(prev => [book, ...prev]);
    });

    socket.on('category:created', (cat: Category) => {
      setCategories(prev => [...prev, cat]);
    });

    socket.on('category:deleted', (id: number) => {
      setCategories(prev => prev.filter(c => c.id !== id));
    });

    return () => {
      socket.off('transaction:created');
      socket.off('transaction:deleted');
      socket.off('book:created');
      socket.off('category:created');
      socket.off('category:deleted');
    };
  }, [activeBook?.id]);

  useEffect(() => {
    if (activeBook) {
      fetchTransactions(activeBook.id).then(setTransactions);
    }
  }, [activeBook]);

  const stats = useMemo(() => {
    const totalIn = transactions.filter(t => t.type === 'IN').reduce((sum, t) => sum + t.base_amount, 0);
    const totalOut = transactions.filter(t => t.type === 'OUT').reduce((sum, t) => sum + t.base_amount, 0);
    return {
      totalIn,
      totalOut,
      balance: totalIn - totalOut
    };
  }, [transactions]);

  const chartData = useMemo(() => {
    const sorted = [...transactions].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    let runningBalance = 0;
    return sorted.map(t => {
      runningBalance += (t.type === 'IN' ? t.base_amount : -t.base_amount);
      return {
        date: format(new Date(t.date), 'MMM dd'),
        balance: runningBalance
      };
    });
  }, [transactions]);

  const categoryData = useMemo(() => {
    const cats: Record<string, number> = {};
    transactions.filter(t => t.type === 'OUT').forEach(t => {
      cats[t.category] = (cats[t.category] || 0) + t.base_amount;
    });
    return Object.entries(cats).map(([name, value]) => ({ name, value }));
  }, [transactions]);

  const filteredTransactions = transactions.filter(t => {
    const matchesSearch = t.note.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          t.category.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesType = filterType === 'ALL' || t.type === filterType;
    const matchesCategory = !filterCategory || t.category === filterCategory;
    
    const txDate = new Date(t.date).getTime();
    const matchesStartDate = !filterStartDate || txDate >= new Date(filterStartDate).getTime();
    const matchesEndDate = !filterEndDate || txDate <= new Date(filterEndDate).getTime();
    
    const matchesMinAmount = !filterMinAmount || t.amount >= parseFloat(filterMinAmount);
    const matchesMaxAmount = !filterMaxAmount || t.amount <= parseFloat(filterMaxAmount);

    return matchesSearch && matchesType && matchesCategory && matchesStartDate && matchesEndDate && matchesMinAmount && matchesMaxAmount;
  });

  const resetFilters = () => {
    setSearchTerm("");
    setFilterType("ALL");
    setFilterCategory("");
    setFilterStartDate("");
    setFilterEndDate("");
    setFilterMinAmount("");
    setFilterMaxAmount("");
  };

  const handleExportCSV = (isFromModal = false) => {
    if (!activeBook) return;

    let dataToExport = filteredTransactions;

    if (isFromModal) {
      dataToExport = transactions.filter(t => {
        const txDate = new Date(t.date).getTime();
        const matchesStart = !exportStartDate || txDate >= new Date(exportStartDate).getTime();
        const matchesEnd = !exportEndDate || txDate <= new Date(exportEndDate).getTime();
        return matchesStart && matchesEnd;
      });
    }

    if (dataToExport.length === 0) {
      alert("No transactions found for the selected range.");
      return;
    }

    const headers = ["Date", "Type", "Category", "Amount", "Note"];
    const rows = dataToExport.map(t => [
      format(new Date(t.date), 'yyyy-MM-dd HH:mm'),
      t.type,
      t.category,
      t.amount.toString(),
      `"${(t.note || '').replace(/"/g, '""')}"`
    ]);

    const csvContent = [
      headers.join(","),
      ...rows.map(e => e.join(","))
    ].join("\n");

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `${activeBook.name}_export_${format(new Date(), 'yyyy-MM-dd')}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setShowExportModal(false);
  };

  const handleAddTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBook) return;
    
    const amount = parseFloat(newTx.amount);
    const rate = parseFloat(newTx.exchangeRate);
    const baseAmount = amount * rate;

    await createTransaction({
      type: newTx.type,
      amount: amount,
      currency: newTx.currency,
      exchange_rate: rate,
      base_amount: baseAmount,
      category: newTx.category,
      note: newTx.note,
      date: newTx.date,
      book_id: activeBook.id,
    });
    
    setShowAddModal(false);
    setNewTx({
      type: 'OUT',
      amount: '',
      currency: activeBook.currency,
      exchangeRate: '1.0',
      manualExchangeRate: false,
      category: '',
      note: '',
      date: format(new Date(), "yyyy-MM-dd'T'HH:mm")
    });
  };

  const handleCreateBook = async (e: React.FormEvent) => {
    e.preventDefault();
    const book = await createBook(newBookName, 'USD');
    setActiveBook(book);
    setShowBookModal(false);
    setNewBookName("");
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    await createCategory(newCatName, newCatColor);
    setNewCatName("");
    setNewCatColor("#10b981");
  };

  const handleDeleteCategory = async (id: number) => {
    await deleteCategory(id);
  };

  const fetchAiInsights = async () => {
    setIsAiLoading(true);
    const insights = await getFinancialInsights(transactions, activeBook?.currency || 'USD');
    setAiInsights(insights);
    setIsAiLoading(false);
  };

  const handleNoteBlur = async () => {
    if (newTx.note && !newTx.category) {
      const suggested = await suggestCategory(newTx.note);
      setNewTx(prev => ({ ...prev, category: suggested }));
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen bg-zinc-50">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-zinc-500 font-medium">Loading your ledger...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      {/* Sidebar - Desktop */}
      <aside className="hidden lg:flex flex-col w-72 bg-white border-r border-zinc-200 p-6 gap-8">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-emerald-600 rounded-xl flex items-center justify-center text-white shadow-lg shadow-emerald-200">
            <Wallet size={24} />
          </div>
          <h1 className="text-xl font-bold tracking-tight">ZenLedger</h1>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">My Books</span>
            <button 
              onClick={() => setShowBookModal(true)}
              className="p-1 hover:bg-zinc-100 rounded-md text-emerald-600 transition-colors"
            >
              <Plus size={18} />
            </button>
          </div>
          {books.map(book => (
            <button
              key={book.id}
              onClick={() => setActiveBook(book)}
              className={cn(
                "flex items-center gap-3 px-4 py-3 rounded-xl text-left transition-all duration-200",
                activeBook?.id === book.id 
                  ? "bg-emerald-50 text-emerald-700 font-medium ring-1 ring-emerald-200" 
                  : "text-zinc-600 hover:bg-zinc-50"
              )}
            >
              <BookIcon size={18} className={activeBook?.id === book.id ? "text-emerald-600" : "text-zinc-400"} />
              <span className="truncate">{book.name}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">Categories</span>
            <button 
              onClick={() => setShowCategoryModal(true)}
              className="p-1 hover:bg-zinc-100 rounded-md text-emerald-600 transition-colors"
            >
              <Settings size={18} />
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {categories.slice(0, 8).map(cat => (
              <div 
                key={cat.id}
                className="px-2 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider border border-zinc-200 text-zinc-500"
                style={{ borderLeftColor: cat.color, borderLeftWidth: '4px' }}
              >
                {cat.name}
              </div>
            ))}
            {categories.length > 8 && (
              <button 
                onClick={() => setShowCategoryModal(true)}
                className="px-2 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider bg-zinc-100 text-zinc-400"
              >
                +{categories.length - 8} more
              </button>
            )}
          </div>
        </div>

        <div className="mt-auto pt-6 border-t border-zinc-100 space-y-4">
          <button 
            onClick={() => setShowExportModal(true)}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-zinc-600 hover:bg-zinc-50 transition-all text-sm font-medium"
          >
            <Download size={18} className="text-zinc-400" />
            <span>Export Data</span>
          </button>

          <div className="p-4 bg-zinc-900 rounded-2xl text-white">
            <div className="flex items-center gap-2 mb-2 text-emerald-400">
              <Sparkles size={16} />
              <span className="text-xs font-bold uppercase tracking-widest">AI Assistant</span>
            </div>
            <p className="text-xs text-zinc-400 mb-4">Get personalized insights on your spending habits.</p>
            <button 
              onClick={fetchAiInsights}
              className="w-full py-2 bg-white/10 hover:bg-white/20 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-2"
            >
              Generate Insights
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 bg-zinc-50 p-4 lg:p-10 overflow-y-auto">
        {/* Header - Mobile */}
        <header className="lg:hidden flex items-center justify-between mb-6">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-emerald-600 rounded-lg flex items-center justify-center text-white">
              <Wallet size={18} />
            </div>
            <span className="font-bold">ZenLedger</span>
          </div>
          <button className="p-2 bg-white rounded-lg border border-zinc-200">
            <Menu size={20} />
          </button>
        </header>

        <div className="max-w-6xl mx-auto space-y-8">
          {/* Top Stats */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-white p-6 rounded-3xl border border-zinc-200 shadow-sm flex flex-col gap-1"
            >
              <span className="text-sm font-medium text-zinc-500">Net Balance</span>
              <div className="text-3xl font-bold tracking-tight text-zinc-900">
                {formatCurrency(stats.balance, activeBook?.currency)}
              </div>
              <div className="mt-4 h-1 w-full bg-zinc-100 rounded-full overflow-hidden">
                <div 
                  className="h-full bg-emerald-500 transition-all duration-500" 
                  style={{ width: `${Math.min(100, (stats.totalIn / (stats.totalIn + stats.totalOut || 1)) * 100)}%` }}
                />
              </div>
            </motion.div>

            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
              className="bg-white p-6 rounded-3xl border border-zinc-200 shadow-sm flex items-center gap-4"
            >
              <div className="w-12 h-12 bg-emerald-50 rounded-2xl flex items-center justify-center text-emerald-600">
                <ArrowUpCircle size={24} />
              </div>
              <div>
                <span className="text-sm font-medium text-zinc-500">Total Cash In</span>
                <div className="text-xl font-bold text-emerald-600">
                  {formatCurrency(stats.totalIn, activeBook?.currency)}
                </div>
              </div>
            </motion.div>

            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
              className="bg-white p-6 rounded-3xl border border-zinc-200 shadow-sm flex items-center gap-4"
            >
              <div className="w-12 h-12 bg-rose-50 rounded-2xl flex items-center justify-center text-rose-600">
                <ArrowDownCircle size={24} />
              </div>
              <div>
                <span className="text-sm font-medium text-zinc-500">Total Cash Out</span>
                <div className="text-xl font-bold text-rose-600">
                  {formatCurrency(stats.totalOut, activeBook?.currency)}
                </div>
              </div>
            </motion.div>
          </div>

          {/* Charts & AI */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-8">
            <div className="xl:col-span-2 space-y-8">
              {/* Main Chart */}
              <div className="bg-white p-8 rounded-3xl border border-zinc-200 shadow-sm">
                <div className="flex items-center justify-between mb-8">
                  <div className="flex items-center gap-2">
                    <TrendingUp size={20} className="text-emerald-600" />
                    <h2 className="font-bold text-lg">Balance Trend</h2>
                  </div>
                  <div className="flex gap-2">
                    <button className="px-3 py-1 text-xs font-semibold bg-zinc-100 rounded-full">7D</button>
                    <button className="px-3 py-1 text-xs font-semibold text-zinc-400 hover:text-zinc-600">30D</button>
                  </div>
                </div>
                <div className="h-[300px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
                      <XAxis 
                        dataKey="date" 
                        axisLine={false} 
                        tickLine={false} 
                        tick={{ fontSize: 12, fill: '#a1a1aa' }}
                        dy={10}
                      />
                      <YAxis 
                        axisLine={false} 
                        tickLine={false} 
                        tick={{ fontSize: 12, fill: '#a1a1aa' }}
                        tickFormatter={(val) => `$${val}`}
                      />
                      <Tooltip 
                        contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }}
                      />
                      <Line 
                        type="monotone" 
                        dataKey="balance" 
                        stroke="#10b981" 
                        strokeWidth={3} 
                        dot={false}
                        activeDot={{ r: 6, strokeWidth: 0 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Transactions List */}
              <div className="bg-white rounded-3xl border border-zinc-200 shadow-sm overflow-hidden">
                <div className="p-6 border-b border-zinc-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-center gap-2">
                    <History size={20} className="text-zinc-400" />
                    <h2 className="font-bold text-lg">Recent Transactions</h2>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="relative">
                      <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                      <input 
                        type="text" 
                        placeholder="Search..." 
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="pl-9 pr-4 py-2 bg-zinc-50 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 w-full md:w-48"
                      />
                    </div>
                    <button 
                      onClick={() => setShowFilters(!showFilters)}
                      className={cn(
                        "p-2 rounded-xl border transition-all flex items-center gap-2 text-sm font-medium",
                        showFilters ? "bg-emerald-50 border-emerald-200 text-emerald-600" : "bg-white border-zinc-200 text-zinc-600 hover:bg-zinc-50"
                      )}
                    >
                      <Filter size={18} />
                      <span className="hidden sm:inline">Filters</span>
                    </button>
                    <button 
                      onClick={() => handleExportCSV()}
                      disabled={filteredTransactions.length === 0}
                      className="p-2 rounded-xl border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 transition-all flex items-center gap-2 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <Download size={18} />
                      <span className="hidden sm:inline">Export</span>
                    </button>
                  </div>
                </div>

                <AnimatePresence>
                  {showFilters && (
                    <motion.div 
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      className="overflow-hidden border-b border-zinc-100 bg-zinc-50/50"
                    >
                      <div className="p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Type</label>
                          <select 
                            value={filterType}
                            onChange={(e) => setFilterType(e.target.value as any)}
                            className="w-full px-3 py-2 bg-white border border-zinc-200 rounded-xl text-sm focus:outline-none"
                          >
                            <option value="ALL">All Types</option>
                            <option value="IN">Cash In</option>
                            <option value="OUT">Cash Out</option>
                          </select>
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Category</label>
                          <select 
                            value={filterCategory}
                            onChange={(e) => setFilterCategory(e.target.value)}
                            className="w-full px-3 py-2 bg-white border border-zinc-200 rounded-xl text-sm focus:outline-none"
                          >
                            <option value="">All Categories</option>
                            {categories.map(cat => (
                              <option key={cat.id} value={cat.name}>{cat.name}</option>
                            ))}
                          </select>
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Start Date</label>
                          <input 
                            type="date"
                            value={filterStartDate}
                            onChange={(e) => setFilterStartDate(e.target.value)}
                            className="w-full px-3 py-2 bg-white border border-zinc-200 rounded-xl text-sm focus:outline-none"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">End Date</label>
                          <input 
                            type="date"
                            value={filterEndDate}
                            onChange={(e) => setFilterEndDate(e.target.value)}
                            className="w-full px-3 py-2 bg-white border border-zinc-200 rounded-xl text-sm focus:outline-none"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Min Amount</label>
                          <div className="relative">
                            <DollarSign size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                            <input 
                              type="number"
                              placeholder="0.00"
                              value={filterMinAmount}
                              onChange={(e) => setFilterMinAmount(e.target.value)}
                              className="w-full pl-8 pr-3 py-2 bg-white border border-zinc-200 rounded-xl text-sm focus:outline-none"
                            />
                          </div>
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Max Amount</label>
                          <div className="relative">
                            <DollarSign size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                            <input 
                              type="number"
                              placeholder="Any"
                              value={filterMaxAmount}
                              onChange={(e) => setFilterMaxAmount(e.target.value)}
                              className="w-full pl-8 pr-3 py-2 bg-white border border-zinc-200 rounded-xl text-sm focus:outline-none"
                            />
                          </div>
                        </div>
                        <div className="sm:col-span-2 lg:col-span-2 flex items-end">
                          <button 
                            onClick={resetFilters}
                            className="text-xs font-bold text-zinc-400 hover:text-rose-500 transition-colors"
                          >
                            Reset All Filters
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="text-xs font-bold text-zinc-400 uppercase tracking-wider bg-zinc-50/50">
                        <th className="px-6 py-4">Date</th>
                        <th className="px-6 py-4">Note / Category</th>
                        <th className="px-6 py-4 text-right">Amount</th>
                        <th className="px-6 py-4"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      <AnimatePresence mode="popLayout">
                        {filteredTransactions.map(tx => (
                          <motion.tr 
                            layout
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            key={tx.id} 
                            className="group hover:bg-zinc-50 transition-colors"
                          >
                            <td className="px-6 py-4">
                              <div className="text-sm font-medium text-zinc-900">{format(new Date(tx.date), 'MMM dd, yyyy')}</div>
                              <div className="text-xs text-zinc-400">{format(new Date(tx.date), 'hh:mm a')}</div>
                            </td>
                            <td className="px-6 py-4">
                              <div className="text-sm font-semibold text-zinc-900">{tx.note || 'No note'}</div>
                              <div className="inline-block px-2 py-0.5 bg-zinc-100 rounded text-[10px] font-bold text-zinc-500 uppercase mt-1">
                                {tx.category}
                              </div>
                            </td>
                            <td className="px-6 py-4 text-right">
                              <div className={cn(
                                "text-sm font-bold",
                                tx.type === 'IN' ? "text-emerald-600" : "text-rose-600"
                              )}>
                                {tx.type === 'IN' ? '+' : '-'}{formatCurrency(tx.amount, tx.currency)}
                              </div>
                              {tx.currency !== activeBook?.currency && (
                                <div className="text-[10px] text-zinc-400">
                                  ≈ {formatCurrency(tx.base_amount, activeBook?.currency)}
                                </div>
                              )}
                            </td>
                            <td className="px-6 py-4 text-right">
                              <button 
                                onClick={() => deleteTransaction(tx.id)}
                                className="p-2 text-zinc-300 hover:text-rose-500 opacity-0 group-hover:opacity-100 transition-all"
                              >
                                <Trash2 size={16} />
                              </button>
                            </td>
                          </motion.tr>
                        ))}
                      </AnimatePresence>
                      {filteredTransactions.length === 0 && (
                        <tr>
                          <td colSpan={4} className="px-6 py-12 text-center">
                            <div className="flex flex-col items-center gap-2 text-zinc-400">
                              <History size={40} strokeWidth={1} />
                              <p className="text-sm">No transactions found</p>
                            </div>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Side Column */}
            <div className="space-y-8">
              {/* Category Breakdown */}
              <div className="bg-white p-8 rounded-3xl border border-zinc-200 shadow-sm">
                <div className="flex items-center gap-2 mb-6">
                  <PieChartIcon size={20} className="text-emerald-600" />
                  <h2 className="font-bold text-lg">Spending</h2>
                </div>
                <div className="h-[200px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={categoryData}
                        innerRadius={60}
                        outerRadius={80}
                        paddingAngle={5}
                        dataKey="value"
                      >
                        {categoryData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={['#10b981', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6'][index % 5]} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-6 space-y-3">
                  {categoryData.slice(0, 4).map((cat, i) => (
                    <div key={cat.name} className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="w-2 h-2 rounded-full" style={{ backgroundColor: ['#10b981', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6'][i % 5] }} />
                        <span className="text-sm text-zinc-600">{cat.name}</span>
                      </div>
                      <span className="text-sm font-bold">{formatCurrency(cat.value, activeBook?.currency)}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* AI Insights Panel */}
              <div className="bg-zinc-900 rounded-3xl p-8 text-white relative overflow-hidden">
                <div className="absolute top-0 right-0 p-4 opacity-10">
                  <Sparkles size={120} />
                </div>
                <div className="relative z-10">
                  <div className="flex items-center gap-2 mb-4 text-emerald-400">
                    <Sparkles size={20} />
                    <h2 className="font-bold text-lg">AI Insights</h2>
                  </div>
                  
                  {isAiLoading ? (
                    <div className="space-y-4 animate-pulse">
                      <div className="h-4 bg-white/10 rounded w-3/4"></div>
                      <div className="h-4 bg-white/10 rounded w-full"></div>
                      <div className="h-4 bg-white/10 rounded w-5/6"></div>
                    </div>
                  ) : aiInsights ? (
                    <div className="text-sm text-zinc-300 prose prose-invert prose-sm max-w-none">
                      <Markdown>{aiInsights}</Markdown>
                    </div>
                  ) : (
                    <p className="text-sm text-zinc-400">Click the button in the sidebar to generate financial insights.</p>
                  )}
                  
                  <button 
                    onClick={fetchAiInsights}
                    disabled={isAiLoading}
                    className="mt-6 w-full py-3 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 rounded-2xl text-sm font-bold transition-all flex items-center justify-center gap-2"
                  >
                    {isAiLoading ? "Analyzing..." : "Refresh Insights"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Floating Action Button */}
      <button 
        onClick={() => setShowAddModal(true)}
        className="fixed bottom-8 right-8 w-16 h-16 bg-emerald-600 text-white rounded-full shadow-2xl shadow-emerald-500/40 flex items-center justify-center hover:scale-110 active:scale-95 transition-all z-40"
      >
        <Plus size={32} />
      </button>

      {/* Add Transaction Modal */}
      <AnimatePresence>
        {showAddModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowAddModal(false)}
              className="absolute inset-0 bg-zinc-900/60 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-md bg-white rounded-[32px] shadow-2xl overflow-hidden"
            >
              <div className="p-8">
                <div className="flex items-center justify-between mb-8">
                  <h2 className="text-2xl font-bold">Add Transaction</h2>
                  <button onClick={() => setShowAddModal(false)} className="p-2 hover:bg-zinc-100 rounded-full transition-colors">
                    <X size={20} />
                  </button>
                </div>

                <form onSubmit={handleAddTransaction} className="space-y-6">
                  <div className="flex p-1 bg-zinc-100 rounded-2xl">
                    <button 
                      type="button"
                      onClick={() => setNewTx(prev => ({ ...prev, type: 'OUT' }))}
                      className={cn(
                        "flex-1 py-3 rounded-xl text-sm font-bold transition-all",
                        newTx.type === 'OUT' ? "bg-white text-rose-600 shadow-sm" : "text-zinc-500"
                      )}
                    >
                      Cash Out
                    </button>
                    <button 
                      type="button"
                      onClick={() => setNewTx(prev => ({ ...prev, type: 'IN' }))}
                      className={cn(
                        "flex-1 py-3 rounded-xl text-sm font-bold transition-all",
                        newTx.type === 'IN' ? "bg-white text-emerald-600 shadow-sm" : "text-zinc-500"
                      )}
                    >
                      Cash In
                    </button>
                  </div>

                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Amount</label>
                        <div className="relative">
                          <input 
                            autoFocus
                            type="number" 
                            required
                            value={newTx.amount}
                            onChange={(e) => setNewTx(prev => ({ ...prev, amount: e.target.value }))}
                            placeholder="0.00"
                            className="w-full px-4 py-4 bg-zinc-50 border-2 border-transparent focus:border-emerald-500/20 focus:bg-white rounded-2xl text-2xl font-bold focus:outline-none transition-all"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Currency</label>
                        <select 
                          value={newTx.currency}
                          onChange={(e) => setNewTx(prev => ({ ...prev, currency: e.target.value }))}
                          className="w-full px-4 py-4 bg-zinc-50 border-2 border-transparent focus:border-emerald-500/20 focus:bg-white rounded-2xl text-lg font-bold focus:outline-none transition-all"
                        >
                          {CURRENCIES.map((c) => (
                            <option key={c.code} value={c.code}>{c.code} - {c.name}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {newTx.currency !== activeBook?.currency && (
                      <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-100">
                        <div className="flex items-center justify-between mb-2">
                          <label className="text-xs font-bold text-emerald-700 uppercase tracking-wider">Exchange Rate</label>
                          <button 
                            type="button"
                            onClick={() => setNewTx(prev => ({ ...prev, manualExchangeRate: !prev.manualExchangeRate }))}
                            className="text-[10px] font-bold text-emerald-600 hover:underline"
                          >
                            {newTx.manualExchangeRate ? "Use Automatic" : "Set Manually"}
                          </button>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-emerald-600">1 {newTx.currency} =</span>
                          <input 
                            type="number"
                            step="0.0001"
                            disabled={!newTx.manualExchangeRate || isFetchingRate}
                            value={newTx.exchangeRate}
                            onChange={(e) => setNewTx(prev => ({ ...prev, exchangeRate: e.target.value }))}
                            className="w-24 px-2 py-1 bg-white border border-emerald-200 rounded-lg text-sm font-bold focus:outline-none disabled:opacity-50"
                          />
                          <span className="text-sm font-medium text-emerald-600">{activeBook?.currency}</span>
                          {isFetchingRate && <div className="w-4 h-4 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />}
                        </div>
                        <div className="mt-2 text-[10px] text-emerald-500 font-medium">
                          Converted: {formatCurrency(parseFloat(newTx.amount || '0') * parseFloat(newTx.exchangeRate || '0'), activeBook?.currency)}
                        </div>
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Note</label>
                      <input 
                        type="text" 
                        required
                        value={newTx.note}
                        onBlur={handleNoteBlur}
                        onChange={(e) => setNewTx(prev => ({ ...prev, note: e.target.value }))}
                        placeholder="What was this for?"
                        className="w-full px-4 py-4 bg-zinc-50 border-2 border-transparent focus:border-emerald-500/20 focus:bg-white rounded-2xl text-sm font-medium focus:outline-none transition-all"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Category</label>
                      <select 
                        required
                        value={newTx.category}
                        onChange={(e) => setNewTx(prev => ({ ...prev, category: e.target.value }))}
                        className="w-full px-4 py-4 bg-zinc-50 border-2 border-transparent focus:border-emerald-500/20 focus:bg-white rounded-2xl text-sm font-medium focus:outline-none transition-all"
                      >
                        <option value="">Select Category</option>
                        {categories.map(cat => (
                          <option key={cat.id} value={cat.name}>{cat.name}</option>
                        ))}
                      </select>
                      <button 
                        type="button"
                        onClick={() => setShowCategoryModal(true)}
                        className="mt-2 text-xs font-bold text-emerald-600 hover:underline"
                      >
                        + Manage Categories
                      </button>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Date & Time</label>
                      <input 
                        type="datetime-local" 
                        required
                        value={newTx.date}
                        onChange={(e) => setNewTx(prev => ({ ...prev, date: e.target.value }))}
                        className="w-full px-4 py-4 bg-zinc-50 border-2 border-transparent focus:border-emerald-500/20 focus:bg-white rounded-2xl text-sm font-medium focus:outline-none transition-all"
                      />
                    </div>
                  </div>

                  <button 
                    type="submit"
                    className={cn(
                      "w-full py-4 rounded-2xl text-white font-bold text-lg shadow-lg transition-all active:scale-95",
                      newTx.type === 'IN' ? "bg-emerald-600 shadow-emerald-200" : "bg-rose-600 shadow-rose-200"
                    )}
                  >
                    Save Transaction
                  </button>
                </form>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Add Book Modal */}
      <AnimatePresence>
        {showBookModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowBookModal(false)}
              className="absolute inset-0 bg-zinc-900/60 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="relative w-full max-w-sm bg-white rounded-[32px] shadow-2xl p-8"
            >
              <h2 className="text-xl font-bold mb-6">Create New Ledger</h2>
              <form onSubmit={handleCreateBook} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Ledger Name</label>
                  <input 
                    autoFocus
                    type="text" 
                    required
                    value={newBookName}
                    onChange={(e) => setNewBookName(e.target.value)}
                    placeholder="e.g. Business, Personal"
                    className="w-full px-4 py-4 bg-zinc-50 border-2 border-transparent focus:border-emerald-500/20 focus:bg-white rounded-2xl text-sm font-medium focus:outline-none transition-all"
                  />
                </div>
                <button 
                  type="submit"
                  className="w-full py-4 bg-zinc-900 text-white rounded-2xl font-bold transition-all active:scale-95"
                >
                  Create Ledger
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Manage Categories Modal */}
      <AnimatePresence>
        {showCategoryModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowCategoryModal(false)}
              className="absolute inset-0 bg-zinc-900/60 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="relative w-full max-w-md bg-white rounded-[32px] shadow-2xl p-8 max-h-[80vh] flex flex-col"
            >
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-bold">Manage Categories</h2>
                <button onClick={() => setShowCategoryModal(false)} className="p-2 hover:bg-zinc-100 rounded-full">
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleCreateCategory} className="mb-8 space-y-4">
                <div className="flex gap-2">
                  <div className="flex-1">
                    <input 
                      type="text" 
                      required
                      value={newCatName}
                      onChange={(e) => setNewCatName(e.target.value)}
                      placeholder="Category name"
                      className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl text-sm focus:outline-none"
                    />
                  </div>
                  <input 
                    type="color" 
                    value={newCatColor}
                    onChange={(e) => setNewCatColor(e.target.value)}
                    className="w-12 h-11 p-1 bg-white border border-zinc-200 rounded-xl cursor-pointer"
                  />
                  <button 
                    type="submit"
                    className="px-4 py-3 bg-emerald-600 text-white rounded-xl font-bold text-sm"
                  >
                    Add
                  </button>
                </div>
              </form>

              <div className="flex-1 overflow-y-auto space-y-2 pr-2">
                {categories.map(cat => (
                  <div key={cat.id} className="flex items-center justify-between p-3 bg-zinc-50 rounded-xl group">
                    <div className="flex items-center gap-3">
                      <div className="w-4 h-4 rounded-full" style={{ backgroundColor: cat.color }} />
                      <span className="text-sm font-medium">{cat.name}</span>
                    </div>
                    <button 
                      onClick={() => handleDeleteCategory(cat.id)}
                      className="p-2 text-zinc-300 hover:text-rose-500 opacity-0 group-hover:opacity-100 transition-all"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Export Modal */}
      <AnimatePresence>
        {showExportModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowExportModal(false)}
              className="absolute inset-0 bg-zinc-900/60 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="relative w-full max-w-sm bg-white rounded-[32px] shadow-2xl p-8"
            >
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-bold">Export to CSV</h2>
                <button onClick={() => setShowExportModal(false)} className="p-2 hover:bg-zinc-100 rounded-full">
                  <X size={20} />
                </button>
              </div>

              <div className="space-y-4">
                <p className="text-sm text-zinc-500">Select a date range to export your transactions for <strong>{activeBook?.name}</strong>.</p>
                
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Start Date</label>
                  <input 
                    type="date"
                    value={exportStartDate}
                    onChange={(e) => setExportStartDate(e.target.value)}
                    className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl text-sm focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">End Date</label>
                  <input 
                    type="date"
                    value={exportEndDate}
                    onChange={(e) => setExportEndDate(e.target.value)}
                    className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl text-sm focus:outline-none"
                  />
                </div>

                <div className="pt-4 flex flex-col gap-2">
                  <button 
                    onClick={() => handleExportCSV(true)}
                    className="w-full py-4 bg-emerald-600 text-white rounded-2xl font-bold transition-all active:scale-95 shadow-lg shadow-emerald-100"
                  >
                    Download CSV
                  </button>
                  <button 
                    onClick={() => {
                      setExportStartDate("");
                      setExportEndDate("");
                      handleExportCSV(true);
                    }}
                    className="w-full py-2 text-xs font-bold text-zinc-400 hover:text-zinc-600 transition-colors"
                  >
                    Export All Transactions
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
