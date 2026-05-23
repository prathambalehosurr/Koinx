import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseCsv } from '../src/csv.js';
import { normalizeBatch } from '../src/normalization.js';
import { reconcileRecords, summarize } from '../src/matcher.js';
import { JsonStore } from '../src/store.js';
import { runReconciliation } from '../src/reconciliationService.js';

test('parseCsv handles quoted commas', () => {
  const rows = parseCsv('id,note\n1,"hello, world"\n');
  assert.deepEqual(rows, [['id', 'note'], ['1', 'hello, world']]);
});

test('reconciles aliases, transfer direction, conflicts, and invalid rows', () => {
  const users = normalizeBatch('user', [
    row(2, 'USR-1', '2024-03-01T09:00:00Z', 'BUY', 'bitcoin', '0.5'),
    row(3, 'USR-2', '2024-03-01T10:00:00Z', 'TRANSFER_OUT', 'ETH', '1'),
    row(4, 'USR-3', '2024-03-01T11:00:00Z', 'BUY', 'BTC', '0.3000'),
    row(5, 'USR-4', 'bad-date', 'SELL', 'ETH', '0.3')
  ]);
  const exchanges = normalizeBatch('exchange', [
    row(2, 'EXC-1', '2024-03-01T09:02:00Z', 'BUY', 'BTC', '0.5'),
    row(3, 'EXC-2', '2024-03-01T10:00:00Z', 'TRANSFER_IN', 'ETH', '1'),
    row(4, 'EXC-3', '2024-03-01T11:00:00Z', 'BUY', 'BTC', '0.3001')
  ]);

  const report = reconcileRecords(users, exchanges, {
    timestampToleranceSeconds: 300,
    quantityTolerancePct: 0.01
  });
  const summary = summarize(report);

  assert.equal(summary.matched, 2);
  assert.equal(summary.conflicting, 1);
  assert.equal(summary.unmatched, 1);
  assert(report.some((entry) => entry.reason.includes('TRANSFER_IN = user TRANSFER_OUT')));
  assert(report.some((entry) => entry.reason.includes('Data quality issue')));
});

test('runReconciliation persists report CSV and summary', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'koinx-'));
  const userCsvPath = path.join(tempDir, 'user.csv');
  const exchangeCsvPath = path.join(tempDir, 'exchange.csv');
  await fs.writeFile(userCsvPath, 'transaction_id,timestamp,type,asset,quantity,price_usd,fee,note\nU1,2024-01-01T00:00:00Z,BUY,BTC,1,1,0,\n');
  await fs.writeFile(exchangeCsvPath, 'transaction_id,timestamp,type,asset,quantity,price_usd,fee,note\nE1,2024-01-01T00:00:01Z,BUY,Bitcoin,1,1,0,\n');

  const store = new JsonStore(tempDir);
  await store.init();
  const { run } = await runReconciliation(store, {
    userCsvPath,
    exchangeCsvPath,
    dataDir: tempDir,
    timestampToleranceSeconds: 300,
    quantityTolerancePct: 0.01
  });

  assert.equal(run.summary.matched, 1);
  assert.match(await fs.readFile(run.reportCsvPath, 'utf8'), /MATCHED/);
});

function row(rowNumber, transactionId, timestamp, type, asset, quantity) {
  return {
    rowNumber,
    original: {
      transaction_id: transactionId,
      timestamp,
      type,
      asset,
      quantity,
      price_usd: '',
      fee: '',
      note: ''
    }
  };
}
