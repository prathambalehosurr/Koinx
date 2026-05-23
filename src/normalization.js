const ASSET_ALIASES = new Map([
  ['bitcoin', 'BTC'],
  ['xbt', 'BTC'],
  ['btc', 'BTC'],
  ['ethereum', 'ETH'],
  ['ether', 'ETH'],
  ['eth', 'ETH'],
  ['tether', 'USDT'],
  ['usdt', 'USDT'],
  ['solana', 'SOL'],
  ['sol', 'SOL'],
  ['polygon', 'MATIC'],
  ['matic', 'MATIC'],
  ['chainlink', 'LINK'],
  ['link', 'LINK']
]);

const EXCHANGE_TO_USER_TYPE_EQUIVALENTS = new Map([
  ['TRANSFER_IN', 'TRANSFER_OUT'],
  ['TRANSFER_OUT', 'TRANSFER_IN']
]);

export function normalizeRecord(source, row) {
  const qualityIssues = [];
  const original = row.original;
  const transactionId = value(original.transaction_id);
  const type = value(original.type).toUpperCase();
  const asset = normalizeAsset(original.asset);
  const quantity = Number(value(original.quantity));
  const timestampRaw = value(original.timestamp);
  const timestampMs = Date.parse(timestampRaw);

  if (!transactionId) qualityIssues.push('Missing transaction_id');
  if (!timestampRaw) qualityIssues.push('Missing timestamp');
  if (timestampRaw && Number.isNaN(timestampMs)) qualityIssues.push(`Invalid timestamp: ${timestampRaw}`);
  if (!type) qualityIssues.push('Missing type');
  if (!asset) qualityIssues.push('Missing asset');
  if (!Number.isFinite(quantity)) qualityIssues.push(`Invalid quantity: ${original.quantity}`);
  if (Number.isFinite(quantity) && quantity <= 0) qualityIssues.push(`Quantity must be positive: ${original.quantity}`);

  return {
    source,
    rowNumber: row.rowNumber,
    original,
    transactionId,
    timestampRaw,
    timestampMs: Number.isNaN(timestampMs) ? null : timestampMs,
    type,
    asset,
    quantity: Number.isFinite(quantity) ? quantity : null,
    qualityIssues
  };
}

export function normalizeBatch(source, rows) {
  const records = rows.map((row) => normalizeRecord(source, row));
  const byId = records.reduce((map, record) => {
    if (!record.transactionId) return map;
    const key = record.transactionId.toLowerCase();
    map.set(key, [...(map.get(key) || []), record]);
    return map;
  }, new Map());

  for (const duplicates of byId.values()) {
    if (duplicates.length <= 1) continue;
    for (const record of duplicates) {
      record.qualityIssues.push(`Duplicate transaction_id in ${source} file: ${record.transactionId}`);
    }
  }

  return records;
}

export function equivalentTypes(exchangeType, userType) {
  return exchangeType === userType || EXCHANGE_TO_USER_TYPE_EQUIVALENTS.get(exchangeType) === userType;
}

export function typeReason(exchangeType, userType) {
  if (exchangeType === userType) return `Type matched: ${userType}`;
  if (EXCHANGE_TO_USER_TYPE_EQUIVALENTS.get(exchangeType) === userType) {
    return `Type mapped as equivalent: exchange ${exchangeType} = user ${userType}`;
  }
  return `Type mismatch: exchange ${exchangeType}, user ${userType}`;
}

function normalizeAsset(asset) {
  const raw = value(asset);
  if (!raw) return '';
  return ASSET_ALIASES.get(raw.toLowerCase()) || raw.toUpperCase();
}

function value(input) {
  return String(input ?? '').trim();
}
