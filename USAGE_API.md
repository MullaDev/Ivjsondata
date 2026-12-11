# Usage API

The Worker serves the existing configuration at `/`. Usage batches are stored
separately in Cloudflare D1; they are not committed back to `netproisv.json`.
This avoids giving the public endpoint permission to write repository files or
trigger a deployment for every batch.

## Configure D1

Create a D1 database and apply the schema:

```sh
npx wrangler d1 create ivjsondata-usage
```

Add the returned database ID to `wrangler.toml`:

```toml
[[d1_databases]]
binding = "USAGE_DB"
database_name = "ivjsondata-usage"
database_id = "<database-id-from-wrangler>"
```

Then apply the schema:

```sh
npx wrangler d1 execute ivjsondata-usage --remote --file=migrations/0001_usage_events.sql
```

Deploy again after adding the binding. Until the binding is configured, usage
requests return HTTP 503; the existing configuration endpoint continues to
work.

## Submit a batch

`POST /usage` accepts one batch per request:

```json
{
  "batch_id": "unique-id-for-this-batch",
  "tweak_id": "stable-tweak-id",
  "tweak_name": "Tweak name",
  "online_ms": 60000,
  "download_bytes": 2048,
  "upload_bytes": 512,
  "sessions": 1
}
```

The `batch_id` is an idempotency key. Retrying an accepted batch does not add
its counters twice. Counters must be non-negative safe integers; `online_ms`
is capped at seven days per batch, and `sessions` at 10,000. The body is limited
to 4 KiB.

`GET /usage` returns aggregated totals grouped by `tweak_id` and `tweak_name`.
When D1 is configured, `GET /` also includes those totals in a `tweak_usage`
property while preserving the existing configuration fields.

Usage submissions are untrusted client-reported analytics, not authenticated
or billing-grade data. Do not use them for access control, billing, or security
decisions.
