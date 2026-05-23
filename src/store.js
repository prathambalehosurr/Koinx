import fs from 'node:fs/promises';
import path from 'node:path';

export class JsonStore {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.dbPath = path.join(dataDir, 'db.json');
    this.state = {
      runs: {},
      transactions: [],
      reports: {}
    };
  }

  async init() {
    await fs.mkdir(this.dataDir, { recursive: true });
    try {
      this.state = JSON.parse(await fs.readFile(this.dbPath, 'utf8'));
    } catch {
      await this.persist();
    }
  }

  async saveRun(run) {
    this.state.runs[run.runId] = run;
    await this.persist();
  }

  async saveTransactions(runId, transactions) {
    this.state.transactions = this.state.transactions.filter((record) => record.runId !== runId);
    this.state.transactions.push(...transactions.map((record) => ({ ...record, runId })));
    await this.persist();
  }

  async saveReport(runId, report) {
    this.state.reports[runId] = report;
    await this.persist();
  }

  async getReport(runId) {
    return this.state.reports[runId] || null;
  }

  async getRun(runId) {
    return this.state.runs[runId] || null;
  }

  async persist() {
    await fs.writeFile(this.dbPath, JSON.stringify(this.state, null, 2));
  }
}
