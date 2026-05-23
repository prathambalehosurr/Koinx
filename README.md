# KoinX Reconciliation Service

A Node.js REST API that ingests user and exchange CSV exports, validates data quality, reconciles transactions with configurable tolerances, and generates reconciliation reports with detailed matching results.

## Setup

### Prerequisites

- Node.js >= 20.x
- npm

### Installation

```bash
# Clone the repository
git clone https://github.com/prathambalehosurr/Koinx.git
cd Koinx

# Install dependencies
npm install
```

### Running the Service

```bash
npm start
```

The service will start on `http://localhost:3000` by default.

By default, the service reads CSV files from:

- `C:\Users\prath\Downloads\user_transactions.csv`
- `C:\Users\prath\Downloads\exchange_transactions.csv`

### Configuration

Configure the service via environment variables, a `.env` file, or request body parameters:

| Variable                      | Default                                              | Description                                       |
| ----------------------------- | ---------------------------------------------------- | ------------------------------------------------- |
| `PORT`                        | `3000`                                               | Server port                                       |
| `DATA_DIR`                    | `./data`                                             | Directory to store reports and transaction data   |
| `TIMESTAMP_TOLERANCE_SECONDS` | `300`                                                | Allowed time difference for matching (±5 minutes) |
| `QUANTITY_TOLERANCE_PCT`      | `0.01`                                               | Allowed quantity difference percentage (0.01%)    |
| `USER_CSV_PATH`               | `C:\Users\prath\Downloads\user_transactions.csv`     | Path to user transactions CSV                     |
| `EXCHANGE_CSV_PATH`           | `C:\Users\prath\Downloads\exchange_transactions.csv` | Path to exchange transactions CSV                 |

Example `.env` file:

```
PORT=3000
DATA_DIR=./data
TIMESTAMP_TOLERANCE_SECONDS=300
QUANTITY_TOLERANCE_PCT=0.01
```

## API Reference

### POST /reconcile

Triggers a reconciliation run and generates a report.

**Request:**

```bash
curl -X POST http://localhost:3000/reconcile \
  -H "Content-Type: application/json" \
  -d '{
    "timestampToleranceSeconds": 300,
    "quantityTolerancePct": 0.01
  }'
```

**Response:**

```json
{
  "runId": "550e8400-e29b-41d4-a716-446655440000",
  "startedAt": "2024-03-01T12:00:00.000Z",
  "finishedAt": "2024-03-01T12:00:05.000Z",
  "summary": {
    "matched": 150,
    "conflicting": 5,
    "unmatched": 10
  }
}
```

### GET /report/:runId

Retrieve the full reconciliation report (JSON).

### GET /report/:runId?format=csv

Retrieve the reconciliation report as CSV.

### GET /report/:runId/summary

Get a summary of the reconciliation results.

### GET /report/:runId/unmatched

Get unmatched transactions from the reconciliation run.

## Matching Algorithm

The reconciliation engine uses a **3-phase matching strategy** to pair transactions from user and exchange sources:

### Phase 1: Exact ID Match

- Compares `transaction_id` fields (case-insensitive)
- Validates timestamp and quantity within tolerance
- If both match, transaction is marked as **MATCHED**

### Phase 2: Tolerance-Based Match

- For unmatched transactions, finds the best candidate within time/quantity tolerances
- Matches on asset, type, and quantity
- If all conditions met, transaction is marked as **MATCHED**

### Phase 3: Conflict Detection

- For remaining unmatched transactions, attempts to find candidates with type mismatches or tolerance violations
- Marks these as **CONFLICTING** for review

## Data Validation & Quality Checks

The service validates CSV data during ingestion and flags issues:

- **Missing fields**: `transaction_id`, `timestamp`, `type`, `asset`, `quantity`
- **Invalid timestamps**: Non-ISO 8601 format
- **Invalid quantities**: Non-numeric or negative values
- **Duplicate transaction IDs**: Within the same source (user or exchange)

All invalid rows are included in reports with quality issue reasons.

## Key Design Decisions

### 1. **Asset Normalization with Aliases**

Assets are normalized to standard symbols (BTC, ETH, USDT, etc.) with common aliases supported:

- `bitcoin`, `xbt` → `BTC`
- `ethereum`, `ether` → `ETH`
- `tether` → `USDT`
- `solana` → `SOL`
- `polygon` → `MATIC`
- `chainlink` → `LINK`

**Rationale**: Exchanges and users often use different naming conventions. Case-insensitive normalization ensures transactions with equivalent assets are matched correctly.

### 2. **Transfer Direction Mapping**

`TRANSFER_IN` on the exchange side automatically maps to `TRANSFER_OUT` on the user side and vice versa.

**Rationale**: A transfer out of the user's wallet is logically equivalent to a transfer into the exchange. This prevents false unmatched records for legitimate transfer operations.

### 3. **CSV Quote Handling**

Custom CSV parser handles quoted fields containing commas (e.g., notes with punctuation).

**Rationale**: Standard library functions may fail on poorly formatted CSVs. Custom parsing ensures robustness with various CSV formats.

### 4. **Three-Phase Matching with Prioritization**

- **Phase 1 (Exact)**: Prioritizes ID-based matches for highest confidence
- **Phase 2 (Tolerance)**: Allows legitimate time/quantity variances
- **Phase 3 (Conflict)**: Flags suspicious mismatches for investigation

**Rationale**: Maximizes accurate matching while providing visibility into data quality issues. Users can review conflicting records separately.

### 5. **Persistent Run History**

Each reconciliation creates a unique `runId` (UUID) and persists:

- Configuration used
- Summary statistics
- Full report
- Ingestion issues per source
- Transaction records

**Rationale**: Provides audit trail and allows users to compare historical runs and investigate changes over time.

### 6. **Tolerance as Percentage for Quantity**

Quantity tolerance is expressed as a percentage rather than absolute value.

**Rationale**: Accommodates transactions of different scales (e.g., 0.001 BTC vs 1000 USDT) with consistent precision expectations.

### 7. **No Automatic CSV Path Resolution**

CSV paths must be explicitly provided; no automatic discovery in Downloads or other common directories.

**Rationale**: Prevents accidental processing of wrong files. Explicit configuration ensures intentional operation.

## Testing

Run the test suite:

```bash
npm test
```

Tests cover:

- CSV parsing with quoted fields
- Asset alias normalization
- Transfer direction mapping
- Timestamp and quantity tolerance matching
- Data quality validation
- Report generation and persistence

## Project Structure

```
.
├── src/
│   ├── server.js                  # HTTP server & routing
│   ├── config.js                  # Configuration loading
│   ├── reconciliationService.js   # Orchestration logic
│   ├── matcher.js                 # Matching algorithm
│   ├── normalization.js           # Data validation & normalization
│   ├── csv.js                     # CSV parsing
│   ├── reportCsv.js               # Report formatting
│   └── store.js                   # In-memory & file-based storage
├── test/
│   └── reconciliation.test.js      # Integration tests
├── data/                           # Generated reports & transaction history
├── package.json
└── README.md
```

## Error Handling

- Invalid CSV paths: Returns 400 with descriptive error
- Invalid configuration: Returns 400 with validation error
- Internal errors: Returns 500 with generic message
- Missing required fields: Data quality issues logged per row

## Future Enhancements

- Database persistence (PostgreSQL/MongoDB) instead of JSON files
- GraphQL API for complex queries
- Webhook notifications on reconciliation completion
- Batch reconciliation scheduling
- Advanced filtering and search on reports
- Performance optimization for large datasets (100k+ rows)

Reports are persisted under `DATA_DIR` as `report-<runId>.csv`; ingested records and report JSON are stored in `db.json`.
