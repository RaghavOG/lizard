# Copy-Paste IDE Prompt: Generate a Lizard Dashboard JSON

Paste the prompt inside the code block below directly into your IDE's AI assistant (Antigravity, Claude Code, Cursor, Windsurf, etc.) inside **any application repository**. It will analyze your database schemas, models, enums, and business logic, and generate a ready-to-import `lizard-dashboard.json` file for Lizard (`/dashboards/import`).

---

```text
Analyze this codebase and design a complete, production-ready Lizard dashboard export file (`lizard-dashboard.json`) that I can import directly into Lizard (`/dashboards/import`).

### Step 1: Analyze My Codebase
Inspect this repository to discover:
1. **Databases, Engines & Connection Names**: Check `.env*`, `docker-compose.yml`, config files, and database clients to identify each database engine (`postgres`, `mysql`, `mongo`, or `duckdb` file), its database name, and its Lizard connection name (lowercase identifier, e.g. `orders_service`, `users_service`, `app_db`). If a connection name isn't obvious, use sensible lowercase names and list them in a Connection Mapping Table at the end so I know what to name them in Lizard.
2. **Schemas, Tables/Collections & Enums**: Read Prisma/Drizzle/TypeORM/Sequelize/Mongoose/SQLAlchemy models, SQL migrations, and seed scripts to extract exact table/collection names, schema names (`public`, etc.), column/field names, column types, primary keys, foreign keys, enum values, status fields, numeric metrics/money columns, timestamp columns (`created_at`, etc.), and image/avatar URL columns.
3. **Domain KPIs & Operational Workflows**: Identify the highest-value metrics, time-series trends, category breakdowns, operational queues (status columns suitable for Kanban), visual entities (avatars/product images for Gallery), and detail tables with primary keys for drill-down links.

### Step 2: Design a Comprehensive Dashboard Using Lizard's Capabilities
Choose the most insightful mix of panels for this domain:
- **KPI / Single-Value Cards**:
  - `stat` (no `xField`, exactly 1 `yFields` entry): Displays the **last row's** value as a big KPI number. If the query returns multiple chronological rows (`ORDER BY time ASC`), Lizard automatically renders a **% delta badge** (first vs last row) and an **inline area sparkline**. Supports `thresholds: { warn, crit, highIsBad }` (set `highIsBad: true` for error rates, latency, open tickets, etc. so increases show red).
  - `gauge` (no `xField`, exactly 1 `yFields` entry): Radial progress arc displaying `rows[0]` with green/amber/red bands from `thresholds`.
- **Time-Series & Axis Charts** (require `xField`, support 1–6 `yFields` OR 1 `yFields` + `seriesField` split; temporal X axes auto-sort and support drag-to-brush time filtering):
  - `line`, `area`, `area-stacked`, `bar`, `bar-stacked`, `bar-horizontal`, `scatter`
- **Part-to-Whole & 2D Matrix**:
  - `pie`, `donut` (1 `yFields`, <=8 categories; clickable for cross-filtering)
  - `heatmap` (`xField` x `seriesField` [Y-axis category] x 1 `yFields` [intensity])
- **Operational Data Blocks**:
  - `table` (`columns?: string[]` optional; shows up to 50 rows with row JSON inspection)
  - `kanban` (`groupBy`, optional `titleField`, `keyField` — great for statuses/workflows with <=12 distinct values)
  - `gallery` (`titleField`, optional `imageField`, `fields: string[]` — great for users/products/items with images)
  - `record` (`titleField`, `subtitleField`, `imageField` — renders `rows[0]` as a 2-column detail card with boolean pills, JSON blocks, and clickable URLs)
- **Interactivity & Filters**:
  - Global date range (`showDatetime: true`, `datetimeDefault: { "from": "now-30d", "to": "now" }`) referenced in SQL as `'${datetime.from}'` / `'${datetime.to}'` (or `ISODate('${datetime.from}')` in MongoDB).
  - Dashboard `variables` (`text`, `select` with `static` or `query` source + optional `multi: true` & `includeAll: true`, `autocomplete` with `${q}`, `daterange`) referenced via `${var_name}`.
  - For `select` variables with `multi: true` and `includeAll: true`, always set `"values": ["$__all"]` so the dashboard opens with All selected.
  - Wrap optional filter predicates in `[[ ... ]]` (e.g. `[[AND status = '${status}']]` or `[[AND status IN (${status})]]`, or in MongoDB `[[ { $match: { status: '${status}' } }, ]]`) so empty/`$__all` filters are cleanly stripped.
  - Add `linkTo: { connection, schema, table, keyField, keyColumn }` on `table`/`kanban`/`gallery` panels (`schema` omitted for MySQL/Mongo/DuckDB file connections) for click-to-open record pages.
  - Group panels into collapsible `rows: [{ title, y, collapsed }]` and assign each panel `"row": <0-based row index>`.

### Step 3: Follow Lizard's Strict Import JSON Schema (`version: 1`)
Write a valid JSON file named `lizard-dashboard.json` in the repo root matching this exact structure:
- Top-level keys:
  - `version`: `1`
  - `name`: string (non-empty)
  - `refreshSeconds`: `null` or `5 | 10 | 30 | 60 | 300`
  - `showDatetime`: boolean
  - `datetimeDefault`: `{ "from": "now-30d", "to": "now" }` (or `{ "value": 30, "unit": "days" }`) or `null`
  - `variables`: array of `{ name, label, type, ... }` (`name` must match `/^[a-zA-Z][a-zA-Z0-9_]*$/`; never name a variable `datetime` or `q`)
  - `rows`: optional array of `{ title, y, collapsed }` (each row occupies height `1` at `y`)
  - `panels`: array of `{ x, y, w, h, row?, spec }`:
    - 12-column grid: `x` in `0..11`, `w` in `1..12` (`x + w <= 12`), `h >= 3` (`stat`/`gauge`: `w: 3–4, h: 3–4`; charts: `w: 6, h: 7–8`; `table`/`kanban`/`gallery`: `w: 6–12, h: 8–10`).
    - If `rows` is used, panels under `rows[i]` must have `"row": i` and `y > rows[i].y` (and `< rows[i+1].y`).
    - `spec`: `{ title, query: { target: "single" | "federated", connections: [...], sql, dialect: "postgres" | "mysql" | "duckdb" | "mongo" }, view, linkTo?, cacheSeconds? }` (`cacheSeconds` in `0..3600`).
- Query rules:
  - SQL: Single `SELECT` statement only, NO semicolons, NO `--` or `/* */` comments.
  - Postgres single: qualify tables as `schema.table` (e.g., `public.orders`).
  - MySQL single: use bare `table` names (no database prefix).
  - DuckDB file single: use `table` or `connection.table`.
  - Federated (`target: "federated"`, `dialect: "duckdb"`, when `connections.length > 1` or joining across engines): qualify every table as `connection.<schema_or_db>.table` (Postgres: `conn.public.table`; MySQL: `conn.<mysql_database>.table`; Mongo: `conn.<db>.<collection>`; DuckDB file: `conn.table`).
  - MongoDB (`target: "single"`, `dialect: "mongo"`): read-only shell syntax (`db.coll.aggregate([...])`), always `$project` `_id` out into named top-level fields (`{ $project: { _id: 0, status: "$_id", total: 1 } }`).
  - Every `chart` panel's `xField`, `yFields`, and `seriesField` must match the exact output column aliases of its query.

### Step 4: Self-Verify Before Finishing
Before finishing, re-check `lizard-dashboard.json`:
1. Valid JSON, `version === 1`, no trailing commas or comments.
2. Every panel fits the 12-column grid (`x + w <= 12`, `h >= 3`), with no overlapping panels and valid `row` indices.
3. All `chart` `yFields` (1 element for `stat`/`gauge`/`pie`/`donut`/`heatmap`), `xField`, and `seriesField` match SQL aliases; `[[ ... ]]` wraps every optional filter.

Then summarize:
1. All tables/models/metrics discovered in this codebase.
2. The panels, charts, cards, and filters included in `lizard-dashboard.json`.
3. Exact Connection Mapping Table (Lizard connection name -> engine -> database) expected when importing at `/dashboards/import`.
```
