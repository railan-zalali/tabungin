// Tipe data untuk transaksi keuangan
import type { TransactionSource } from "./ocr";

export type TransactionType = "income" | "expense" | "transfer";

export interface Transaction {
  id: string;
  type: TransactionType;
  amount: number;
  category: string;
  note: string | null;
  date: number; // timestamp unix
  created_at: number;
  wallet_id?: string | null;
  /** Dompet tujuan untuk transaksi tipe transfer (F1). */
  to_wallet_id?: string | null;
  profile_id?: string;
  /** ID struk sumber transaksi (fitur OCR). */
  receipt_id?: string | null;
  /** Asal transaksi: manual, hasil scan struk, transaksi berulang, atau impor. */
  source?: TransactionSource;
}

export type TransactionInput = Omit<Transaction, "id" | "created_at">;

export interface TransactionFilter {
  type?: TransactionType | "all";
  period?: "today" | "week" | "month" | "custom";
  startDate?: number;
  endDate?: number;
  searchQuery?: string;
  profile_id?: string;
}

export interface DailySummary {
  date: number;
  transactions: Transaction[];
  totalIncome: number;
  totalExpense: number;
}

export interface MonthlySummary {
  month: number; // 1-12
  year: number;
  totalIncome: number;
  totalExpense: number;
  balance: number;
}

export interface CategorySummary {
  category: string;
  total: number;
  percentage: number;
  count: number;
}
