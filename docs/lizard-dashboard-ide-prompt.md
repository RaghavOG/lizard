# Copy-Paste IDE Prompt: Generate a Lizard Dashboard JSON

Paste the prompt inside the code block below directly into your IDE's AI assistant (Antigravity, Claude Code, Cursor, Windsurf, etc.) inside **any application repository**. It will analyze your database schemas, models, enums, and business logic, and generate a ready-to-import `*.lizard-dashboard.json` file for Lizard (`/dashboards/import`).

---

```text
Analyze this codebase and design a complete, production-ready Lizard dashboard export file (`lizard-dashboard.json`) that I can import directly into Lizard (`/dashboards/import`).

### Step 1: Analyze My Codebase
Inspect this repository to discover:
1. **Databases & Connection Names**: Check `.env*`, `docker-compose.yml`, config files, and database clients to identify each database engine (`postgres`, `mysql`, `mongo`, or `duckdb` file) and its connection name (lowercase identifier, e.g. `orders_service`, `users_service`, `app_db`). If a connection name isn't obvious, use sensible lowercase names and list them at the end so I know what to name them in Lizard.
2. **Schemas, Tables/Collections & Enums**: Read Prisma/Drizzle/TypeORM/Sequelize/Mongoose/SQLAlchemy models, SQL migrations, and seed scripts to extract exact table names, schema names (`public`, etc.), column names, column types, primary keys, foreign keys, enum values, status fields, numeric metrics/money columns, timestamp columns (`created_at`, etc.), and image/avatar URL columns.
3. **Domain KPIs & Operational Workflows**: Identify the highest-value metrics, time-series trends, category breakdowns, operational queues (status columns suitable for Kanban), visual entities (avatars/product images for Gallery), and detail tables with primary keys for drill-down links.

### Step 2: Design a Comprehensive Dashboard Using Lizard's Capabilities
Choose the most insightful mix of panels for this domain:
- **KPI / Single-Value Cards**:
  - `stat` (no `xField`, 1 `yFields` entry): Big KPI number. If the query returns multiple chronological rows, Lizard automatically shows a % delta badge (first vs last) and an inline area sparkline! Supports `thresholds: { warn, crit, highIsBad }`.
  - `gauge` (no `xField`, 1 `yFields` entry): Radial progress arc with `thresholds`.
- **Time-Series & Axis Charts** (require `xField`, support 1–6 `yFields` OR 1 `yFields` + `seriesField` split; temporal X axes support drag-to-brush time filtering):
  - `line`, `area`, `area-stacked`, `bar`, `bar-stacked`, `bar-horizontal`, `scatter`
- **Part-to-Whole & 2D Matrix**:
  - `pie`, `donut` (1 `yFields`, ≤8 categories; clickable for cross-filtering)
  - `heatmap` (`xField` × `seriesField` × 1 `yFields` intensity)
- **Operational Data Blocks**:
  - `table` (`columns?: string[]` optional; shows up to 50 rows with row JSON inspection)
  - `kanban` (`groupBy`, optional `titleField`, `keyField` — great for statuses/workflows with ≤12 distinct values)
  - `gallery` (`titleField`, optional `imageField`, `fields: string[]` — great for users/products/items with images)
  - `record` (`titleField`, `subtitleField`, `imageField` — renders `rows[0]` as a 2-column detail card with badges, JSON blocks, URLs)
- **Interactivity & Filters**:
  - Global date range (`showDatetime: true`, `datetimeDefault: { "from": "now-30d", "to": "now" }`) referenced in queries as `'${datetime.from}'` and `'${datetime.to}'`.
  - Dashboard `variables` (`text`, `select` with `static` or `query` source + optional `multi: true` & `includeAll: true`, `autocomplete` with `${q}`) referenced in queries via `${var_name}`.
  - Wrap optional filter predicates in `[[ ... ]]` (e.g. `[[AND status = '${status}']]` or `[[AND status IN (${status})]]`, or in MongoDB `[[ { $match: { status: '${status}' } }, ]]`) so empty/`$__all` filters are cleanly stripped.
  - Add `linkTo: { connection, schema, table, keyField, keyColumn }` on `table`/`kanban`/`gallery` panels to enable click-to-open record pages.
  - Group panels into collapsible `rows: [{ title, y, collapsed }]` and assign each panel `"row": <0-based row index>`.

### Step 3: Follow Lizard's Strict Import JSON Schema (`version: 1`)
Write a valid JSON file named `lizard-dashboard.json` in the repo root matching this exact structure:
- Top-level keys:
  - `version`: `1`
  - `name`: string (non-empty)
  - `refreshSeconds`: `null` or `5 | 10 | 30 | 60 | 300`
  - `showDatetime`: boolean
  - `datetimeDefault`: `{ "from": "now-30d", "to": "now" }` or `null`
  - `variables`: array of `{ name, label, type, ... }` (`name` must match `/^[a-zA-Z][a-zA-Z0-9_]*$/`; never name a variable `datetime` or `q`)
  - `rows`: optional array of `{ title, y, collapsed }` (each row occupies height `1` at `y`)
  - `panels`: array of `{ x, y, w, h, row?, spec }`:
    - 12-column grid: `x` in `0..11`, `w` in `1..12` (`x + w <= 12`), `h >= 3` (`stat`/`gauge`: `w: 3–4, h: 3–4`; charts: `w: 6, h: 7–8`; `table`/`kanban`/`gallery`: `w: 6–12, h: 8–10`).
    - If `rows` is used, panels under `rows[i]` must have `"row": i` and `y > rows[i].y`.
    - `spec`: `{ title, query: { target: "single" | "federated", connections: [...], sql, dialect: "postgres" | "mysql" | "duckdb" | "mongo" }, view, linkTo?, cacheSeconds? }`.
- Query rules:
  - SQL: Single `SELECT` statement only, NO semicolons, NO `--` or `/* */` comments.
  - Postgres single: qualify tables as `schema.table` (e.g., `public.orders`).
  - MySQL single: use bare `table` names (no database prefix).
  - Federated (`target: "federated"`, `dialect: "duckdb"`, when `connections.length > 1`): qualify every table as `connection.schema.table` (MySQL: `conn.conn.table`; Mongo: `conn.db.collection`).
  - MongoDB (`target: "single"`, `dialect: "mongo"`): read-only shell syntax (`db.coll.aggregate([...])`), always `$project` `_id` out into named top-level fields (`{ $project: { _id: 0, status: "$_id", total: 1 } }`).
  - Every `chart` panel's `xField`, `yFields`, and `seriesField` must match the exact output column aliases of its query.

After creating `lizard-dashboard.json`, summarize:
1. All tables/models/metrics you found in this codebase.
2. The panels, charts, cards, and filters included in the dashboard.
3. Exact connection names expected when importing `lizard-dashboard.json` into Lizard (`/dashboards/import`).
```
