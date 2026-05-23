import { toCsv } from './csv.js';

export function reportToCsv(report) {
  const rows = report.map((entry) => ({
    category: entry.category,
    reason: entry.reason,
    user_row_number: entry.user?.rowNumber ?? '',
    user_transaction_id: entry.user?.original.transaction_id ?? '',
    user_timestamp: entry.user?.original.timestamp ?? '',
    user_type: entry.user?.original.type ?? '',
    user_asset: entry.user?.original.asset ?? '',
    user_quantity: entry.user?.original.quantity ?? '',
    user_price_usd: entry.user?.original.price_usd ?? '',
    user_fee: entry.user?.original.fee ?? '',
    user_note: entry.user?.original.note ?? '',
    exchange_row_number: entry.exchange?.rowNumber ?? '',
    exchange_transaction_id: entry.exchange?.original.transaction_id ?? '',
    exchange_timestamp: entry.exchange?.original.timestamp ?? '',
    exchange_type: entry.exchange?.original.type ?? '',
    exchange_asset: entry.exchange?.original.asset ?? '',
    exchange_quantity: entry.exchange?.original.quantity ?? '',
    exchange_price_usd: entry.exchange?.original.price_usd ?? '',
    exchange_fee: entry.exchange?.original.fee ?? '',
    exchange_note: entry.exchange?.original.note ?? ''
  }));

  return toCsv(rows);
}
