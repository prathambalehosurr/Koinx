import { equivalentTypes, typeReason } from './normalization.js';

export function reconcileRecords(userRecords, exchangeRecords, config) {
  const report = [];
  const usedUser = new Set();
  const usedExchange = new Set();
  const validUsers = userRecords.filter(isMatchable);
  const validExchanges = exchangeRecords.filter(isMatchable);

  for (const user of validUsers) {
    const exchange = validExchanges.find((candidate) => {
      return !usedExchange.has(key(candidate)) &&
        user.transactionId &&
        candidate.transactionId &&
        user.transactionId.toLowerCase() === candidate.transactionId.toLowerCase();
    });

    if (!exchange) continue;
    addPair(report, user, exchange, config, true);
    usedUser.add(key(user));
    usedExchange.add(key(exchange));
  }

  for (const user of validUsers) {
    if (usedUser.has(key(user))) continue;

    const candidate = bestCandidate(user, validExchanges, usedExchange, config, true);
    if (!candidate) continue;

    addPair(report, user, candidate, config, false);
    usedUser.add(key(user));
    usedExchange.add(key(candidate));
  }

  for (const user of validUsers) {
    if (usedUser.has(key(user))) continue;

    const candidate = bestCandidate(user, validExchanges, usedExchange, config, false);
    if (!candidate) continue;

    report.push(buildEntry({
      category: 'CONFLICTING',
      reason: conflictReason(user, candidate, config),
      user,
      exchange: candidate
    }));
    usedUser.add(key(user));
    usedExchange.add(key(candidate));
  }

  for (const user of userRecords) {
    if (usedUser.has(key(user))) continue;
    const reason = user.qualityIssues.length > 0
      ? `Data quality issue: ${user.qualityIssues.join('; ')}`
      : 'No matching exchange transaction found';
    report.push(buildEntry({ category: 'UNMATCHED_USER_ONLY', reason, user, exchange: null }));
  }

  for (const exchange of exchangeRecords) {
    if (usedExchange.has(key(exchange))) continue;
    const reason = exchange.qualityIssues.length > 0
      ? `Data quality issue: ${exchange.qualityIssues.join('; ')}`
      : 'No matching user transaction found';
    report.push(buildEntry({ category: 'UNMATCHED_EXCHANGE_ONLY', reason, user: null, exchange }));
  }

  return report;
}

export function summarize(report) {
  return report.reduce((summary, entry) => {
    if (entry.category === 'MATCHED') summary.matched += 1;
    else if (entry.category === 'CONFLICTING') summary.conflicting += 1;
    else summary.unmatched += 1;
    summary.total += 1;
    return summary;
  }, { matched: 0, conflicting: 0, unmatched: 0, total: 0 });
}

function addPair(report, user, exchange, config, matchedById) {
  const checks = compare(user, exchange, config);
  if (checks.matches) {
    const warning = qualityWarning(user, exchange);
    report.push(buildEntry({
      category: 'MATCHED',
      reason: `${matchedById ? 'Matched by transaction_id' : 'Matched by proximity'}; ${checks.reason}${warning}`,
      user,
      exchange
    }));
    return;
  }

  const warning = qualityWarning(user, exchange);
  report.push(buildEntry({
    category: 'CONFLICTING',
    reason: `${matchedById ? 'Same transaction_id' : 'Matched by proximity'}, but ${checks.reason}${warning}`,
    user,
    exchange
  }));
}

function bestCandidate(user, exchanges, usedExchange, config, strictTolerance) {
  const candidates = exchanges
    .filter((exchange) => !usedExchange.has(key(exchange)))
    .filter((exchange) => exchange.asset === user.asset && equivalentTypes(exchange.type, user.type))
    .map((exchange) => ({ exchange, checks: compare(user, exchange, config) }))
    .filter(({ checks }) => strictTolerance ? checks.matches : checks.proximityMatch)
    .sort((a, b) => a.checks.score - b.checks.score);

  return candidates[0]?.exchange || null;
}

function compare(user, exchange, config) {
  const timestampDiffSeconds = Math.abs(user.timestampMs - exchange.timestampMs) / 1000;
  const quantityDiffPct = Math.abs(user.quantity - exchange.quantity) / user.quantity * 100;
  const timestampOk = timestampDiffSeconds <= config.timestampToleranceSeconds;
  const quantityOk = quantityDiffPct <= config.quantityTolerancePct;
  const assetOk = user.asset === exchange.asset;
  const typeOk = equivalentTypes(exchange.type, user.type);
  const proximityMatch = assetOk && typeOk && (
    timestampOk ||
    quantityOk ||
    timestampDiffSeconds <= config.timestampToleranceSeconds * 2
  );

  return {
    matches: assetOk && typeOk && timestampOk && quantityOk,
    proximityMatch,
    timestampDiffSeconds,
    quantityDiffPct,
    score: timestampDiffSeconds + (quantityDiffPct * 1000),
    reason: [
      typeReason(exchange.type, user.type),
      `asset ${assetOk ? 'matched' : 'mismatched'}: exchange ${exchange.asset}, user ${user.asset}`,
      `timestamp diff ${round(timestampDiffSeconds)}s (tolerance ${config.timestampToleranceSeconds}s)`,
      `quantity diff ${round(quantityDiffPct)}% (tolerance ${config.quantityTolerancePct}%)`
    ].join('; ')
  };
}

function conflictReason(user, exchange, config) {
  return `Matched by proximity, but ${compare(user, exchange, config).reason}`;
}

function buildEntry({ category, reason, user, exchange }) {
  return {
    category,
    reason,
    user: user ? publicRecord(user) : null,
    exchange: exchange ? publicRecord(exchange) : null
  };
}

function publicRecord(record) {
  return {
    rowNumber: record.rowNumber,
    transactionId: record.transactionId,
    timestamp: record.timestampRaw,
    type: record.type,
    asset: record.asset,
    quantity: record.quantity,
    qualityIssues: record.qualityIssues,
    original: record.original
  };
}

function key(record) {
  return `${record.source}:${record.rowNumber}`;
}

function round(value) {
  return Math.round(value * 1000000) / 1000000;
}

function isMatchable(record) {
  return record.qualityIssues.every((issue) => issue.startsWith('Duplicate transaction_id'));
}

function qualityWarning(user, exchange) {
  const warnings = [
    ...user.qualityIssues.map((issue) => `user ${issue}`),
    ...exchange.qualityIssues.map((issue) => `exchange ${issue}`)
  ];
  return warnings.length > 0 ? `; data quality warning: ${warnings.join('; ')}` : '';
}
