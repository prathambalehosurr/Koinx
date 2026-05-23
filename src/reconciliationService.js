import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { readCsv } from './csv.js';
import { normalizeBatch } from './normalization.js';
import { reconcileRecords, summarize } from './matcher.js';
import { reportToCsv } from './reportCsv.js';

export async function runReconciliation(store, config) {
  const runId = crypto.randomUUID();
  const startedAt = new Date().toISOString();
  const [userCsv, exchangeCsv] = await Promise.all([
    readCsv(config.userCsvPath),
    readCsv(config.exchangeCsvPath)
  ]);

  const userRecords = normalizeBatch('user', userCsv.records);
  const exchangeRecords = normalizeBatch('exchange', exchangeCsv.records);
  const report = reconcileRecords(userRecords, exchangeRecords, config);
  const summary = summarize(report);
  const reportCsv = reportToCsv(report);
  const reportCsvPath = path.join(config.dataDir, `report-${runId}.csv`);

  await fs.mkdir(config.dataDir, { recursive: true });
  await fs.writeFile(reportCsvPath, reportCsv);

  const run = {
    runId,
    startedAt,
    finishedAt: new Date().toISOString(),
    config: {
      timestampToleranceSeconds: config.timestampToleranceSeconds,
      quantityTolerancePct: config.quantityTolerancePct,
      userCsvPath: config.userCsvPath,
      exchangeCsvPath: config.exchangeCsvPath
    },
    reportCsvPath,
    summary,
    ingestionIssues: {
      user: userRecords.filter((record) => record.qualityIssues.length > 0).map(issueSummary),
      exchange: exchangeRecords.filter((record) => record.qualityIssues.length > 0).map(issueSummary)
    }
  };

  await store.saveRun(run);
  await store.saveTransactions(runId, [...userRecords, ...exchangeRecords]);
  await store.saveReport(runId, report);

  return { run, report };
}

function issueSummary(record) {
  return {
    rowNumber: record.rowNumber,
    transactionId: record.transactionId,
    issues: record.qualityIssues
  };
}
