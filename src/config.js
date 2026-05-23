import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DEFAULT_TIMESTAMP_TOLERANCE_SECONDS = 300;
const DEFAULT_QUANTITY_TOLERANCE_PCT = 0.01;

export function loadEnvFile(filePath = '.env') {
  try {
    if (!fs.existsSync(filePath)) return;

    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
      const index = trimmed.indexOf('=');
      const key = trimmed.slice(0, index).trim();
      const value = trimmed.slice(index + 1).trim().replace(/^["']|["']$/g, '');
      if (!(key in process.env)) process.env[key] = value;
    }
  } catch {
    // The service can run without a .env file.
  }
}

export function defaultCsvPaths() {
  const downloads = path.join(os.homedir(), 'Downloads');
  return {
    userCsvPath: process.env.USER_CSV_PATH || path.join(downloads, 'user_transactions.csv'),
    exchangeCsvPath: process.env.EXCHANGE_CSV_PATH || path.join(downloads, 'exchange_transactions.csv')
  };
}

export function buildConfig(overrides = {}) {
  const timestampToleranceSeconds = numberOrDefault(
    overrides.timestampToleranceSeconds ?? overrides.TIMESTAMP_TOLERANCE_SECONDS ?? process.env.TIMESTAMP_TOLERANCE_SECONDS,
    DEFAULT_TIMESTAMP_TOLERANCE_SECONDS
  );
  const quantityTolerancePct = numberOrDefault(
    overrides.quantityTolerancePct ?? overrides.QUANTITY_TOLERANCE_PCT ?? process.env.QUANTITY_TOLERANCE_PCT,
    DEFAULT_QUANTITY_TOLERANCE_PCT
  );

  return {
    timestampToleranceSeconds,
    quantityTolerancePct,
    dataDir: overrides.dataDir || process.env.DATA_DIR || path.resolve('data'),
    ...defaultCsvPaths(),
    ...(overrides.userCsvPath ? { userCsvPath: overrides.userCsvPath } : {}),
    ...(overrides.exchangeCsvPath ? { exchangeCsvPath: overrides.exchangeCsvPath } : {})
  };
}

function numberOrDefault(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}
