import http from 'node:http';
import fs from 'node:fs/promises';
import { buildConfig, loadEnvFile } from './config.js';
import { JsonStore } from './store.js';
import { runReconciliation } from './reconciliationService.js';

loadEnvFile();

const config = buildConfig();
const store = new JsonStore(config.dataDir);
await store.init();

const server = http.createServer(async (request, response) => {
  try {
    await route(request, response);
  } catch (error) {
    sendJson(response, error.statusCode || 500, {
      error: error.statusCode ? 'Bad request' : 'Internal server error',
      message: error.message
    });
  }
});

const port = Number(process.env.PORT || 3000);
server.listen(port, () => {
  console.log(`Reconciliation API listening on http://localhost:${port}`);
});

async function route(request, response) {
  const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);

  if (request.method === 'GET' && url.pathname === '/health') {
    sendJson(response, 200, { status: 'ok' });
    return;
  }

  if (request.method === 'POST' && url.pathname === '/reconcile') {
    const body = await readJsonBody(request);
    const runConfig = buildConfig(body || {});
    const result = await runReconciliation(store, runConfig);
    sendJson(response, 201, {
      runId: result.run.runId,
      summary: result.run.summary,
      config: result.run.config,
      ingestionIssues: result.run.ingestionIssues,
      reportCsvPath: result.run.reportCsvPath
    });
    return;
  }

  const reportMatch = url.pathname.match(/^\/report\/([^/]+)(?:\/(summary|unmatched))?$/);
  if (request.method === 'GET' && reportMatch) {
    const [, runId, section] = reportMatch;
    await reportRoute(response, runId, section, url);
    return;
  }

  sendJson(response, 404, { error: 'Not found' });
}

async function reportRoute(response, runId, section, url) {
  const run = await store.getRun(runId);
  if (!run) {
    sendJson(response, 404, { error: `Run not found: ${runId}` });
    return;
  }

  if (section === 'summary') {
    sendJson(response, 200, { runId, summary: run.summary });
    return;
  }

  const report = await store.getReport(runId);
  if (!report) {
    sendJson(response, 404, { error: `Report not found: ${runId}` });
    return;
  }

  if (!section && url.searchParams.get('format') === 'csv') {
    const csv = await fs.readFile(run.reportCsvPath, 'utf8');
    response.writeHead(200, {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="report-${runId}.csv"`
    });
    response.end(csv);
    return;
  }

  if (section === 'unmatched') {
    sendJson(response, 200, {
      runId,
      rows: report.filter((entry) => entry.category.startsWith('UNMATCHED'))
    });
    return;
  }

  sendJson(response, 200, { runId, report });
}

async function readJsonBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {};

  try {
    return JSON.parse(text);
  } catch {
    const error = new Error('Request body must be valid JSON');
    error.statusCode = 400;
    throw error;
  }
}

function sendJson(response, statusCode, body) {
  response.writeHead(statusCode, { 'content-type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body, null, 2));
}
