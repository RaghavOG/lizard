import type { BlockSpec, QueryResult } from "@/lib/types";
import type { DashboardExport } from "@/lib/dashboard-export";

export const IDE_DASHBOARD_PROMPT = `Analyze this codebase and design a complete, production-ready Lizard dashboard export file (\`lizard-dashboard.json\`) that I can import directly into Lizard (\`/dashboards/import\`).

### Step 1: Analyze My Codebase
Inspect this repository to discover:
1. **Databases, Engines & Connection Names**: Check \`.env*\`, \`docker-compose.yml\`, config files, and database clients to identify each database engine (\`postgres\`, \`mysql\`, \`mongo\`, or \`duckdb\` file), its database name, and its Lizard connection name (lowercase identifier, e.g. \`orders_service\`, \`users_service\`, \`app_db\`). If a connection name isn't obvious, use sensible lowercase names and list them in a Connection Mapping Table at the end so I know what to name them in Lizard.
2. **Schemas, Tables/Collections & Enums**: Read Prisma/Drizzle/TypeORM/Sequelize/Mongoose/SQLAlchemy models, SQL migrations, and seed scripts to extract exact table/collection names, schema names (\`public\`, etc.), column/field names, column types, primary keys, foreign keys, enum values, status fields, numeric metrics/money columns, timestamp columns (\`created_at\`, etc.), and image/avatar URL columns.
3. **Domain KPIs & Operational Workflows**: Identify the highest-value metrics, time-series trends, category breakdowns, operational queues (status columns suitable for Kanban), visual entities (avatars/product images for Gallery), and detail tables with primary keys for drill-down links.

### Step 2: Design a Comprehensive Dashboard Using Lizard's Capabilities
Choose the most insightful mix of panels for this domain:
- **KPI / Single-Value Cards**:
  - \`stat\` (no \`xField\`, exactly 1 \`yFields\` entry): Displays the **last row's** value as a big KPI number. If the query returns multiple chronological rows (\`ORDER BY time ASC\`), Lizard automatically renders a **% delta badge** (first vs last row) and an **inline area sparkline**. Supports \`thresholds: { warn, crit, highIsBad }\` (set \`highIsBad: true\` for error rates, latency, open tickets, etc. so increases show red).
  - \`gauge\` (no \`xField\`, exactly 1 \`yFields\` entry): Radial progress arc displaying \`rows[0]\` with green/amber/red bands from \`thresholds\`.
- **Time-Series & Axis Charts** (require \`xField\`, support 1–6 \`yFields\` OR 1 \`yFields\` + \`seriesField\` split; temporal X axes auto-sort and support drag-to-brush time filtering):
  - \`line\`, \`area\`, \`area-stacked\`, \`bar\`, \`bar-stacked\`, \`bar-horizontal\`, \`scatter\`
- **Part-to-Whole & 2D Matrix**:
  - \`pie\`, \`donut\` (1 \`yFields\`, <=8 categories; clickable for cross-filtering)
  - \`heatmap\` (\`xField\` x \`seriesField\` [Y-axis category] x 1 \`yFields\` [intensity])
- **Operational Data Blocks**:
  - \`table\` (\`columns?: string[]\` optional; shows up to 50 rows with row JSON inspection)
  - \`kanban\` (\`groupBy\`, optional \`titleField\`, \`keyField\` — great for statuses/workflows with <=12 distinct values)
  - \`gallery\` (\`titleField\`, optional \`imageField\`, \`fields: string[]\` — great for users/products/items with images)
  - \`record\` (\`titleField\`, \`subtitleField\`, \`imageField\` — renders \`rows[0]\` as a 2-column detail card with boolean pills, JSON blocks, and clickable URLs)
- **Interactivity & Filters**:
  - Global date range (\`showDatetime: true\`, \`datetimeDefault: { "from": "now-30d", "to": "now" }\`) referenced in SQL as \`'\${datetime.from}'\` / \`'\${datetime.to}'\` (or \`ISODate('\${datetime.from}')\` in MongoDB).
  - Dashboard \`variables\` (\`text\`, \`select\` with \`static\` or \`query\` source + optional \`multi: true\` & \`includeAll: true\`, \`autocomplete\` with \`\${q}\`, \`daterange\`) referenced via \`\${var_name}\`.
  - For \`select\` variables with \`multi: true\` and \`includeAll: true\`, always set \`"values": ["$__all"]\` so the dashboard opens with All selected.
  - Wrap optional filter predicates in \`[[ ... ]]\` (e.g. \`[[AND status = '\${status}']]\` or \`[[AND status IN (\${status})]]\`, or in MongoDB \`[[ { $match: { status: '\${status}' } }, ]]\`) so empty/\`$__all\` filters are cleanly stripped.
  - Add \`linkTo: { connection, schema, table, keyField, keyColumn }\` on \`table\`/\`kanban\`/\`gallery\` panels (\`schema\` omitted for MySQL/Mongo/DuckDB file connections) for click-to-open record pages.
  - Group panels into collapsible \`rows: [{ title, y, collapsed }]\` and assign each panel \`"row": <0-based row index>\`.

### Step 3: Follow Lizard's Strict Import JSON Schema (\`version: 1\`)
Write a valid JSON file named \`lizard-dashboard.json\` in the repo root matching this exact structure:
- Top-level keys:
  - \`version\`: \`1\`
  - \`name\`: string (non-empty)
  - \`refreshSeconds\`: \`null\` or \`5 | 10 | 30 | 60 | 300\`
  - \`showDatetime\`: boolean
  - \`datetimeDefault\`: \`{ "from": "now-30d", "to": "now" }\` (or \`{ "value": 30, "unit": "days" }\`) or \`null\`
  - \`variables\`: array of \`{ name, label, type, ... }\` (\`name\` must match \`/^[a-zA-Z][a-zA-Z0-9_]*$/\`; never name a variable \`datetime\` or \`q\`)
  - \`rows\`: optional array of \`{ title, y, collapsed }\` (each row occupies height \`1\` at \`y\`)
  - \`panels\`: array of \`{ x, y, w, h, row?, spec }\`:
    - 12-column grid: \`x\` in \`0..11\`, \`w\` in \`1..12\` (\`x + w <= 12\`), \`h >= 3\` (\`stat\`/\`gauge\`: \`w: 3–4, h: 3–4\`; charts: \`w: 6, h: 7–8\`; \`table\`/\`kanban\`/\`gallery\`: \`w: 6–12, h: 8–10\`).
    - If \`rows\` is used, panels under \`rows[i]\` must have \`"row": i\` and \`y > rows[i].y\` (and \`< rows[i+1].y\`).
    - \`spec\`: \`{ title, query: { target: "single" | "federated", connections: [...], sql, dialect: "postgres" | "mysql" | "duckdb" | "mongo" }, view, linkTo?, cacheSeconds? }\` (\`cacheSeconds\` in \`0..3600\`).
- Query rules:
  - SQL: Single \`SELECT\` statement only, NO semicolons, NO \`--\` or \`/* */\` comments.
  - Postgres single: qualify tables as \`schema.table\` (e.g., \`public.orders\`).
  - MySQL single: use bare \`table\` names (no database prefix).
  - DuckDB file single: use \`table\` or \`connection.table\`.
  - Federated (\`target: "federated"\`, \`dialect: "duckdb"\`, when \`connections.length > 1\` or joining across engines): qualify every table as \`connection.<schema_or_db>.table\` (Postgres: \`conn.public.table\`; MySQL: \`conn.<mysql_database>.table\`; Mongo: \`conn.<db>.<collection>\`; DuckDB file: \`conn.table\`).
  - MongoDB (\`target: "single"\`, \`dialect: "mongo"\`): read-only shell syntax (\`db.coll.aggregate([...])\`), always \`$project\` \`_id\` out into named top-level fields (\`{ $project: { _id: 0, status: "$_id", total: 1 } }\`).
  - Every \`chart\` panel's \`xField\`, \`yFields\`, and \`seriesField\` must match the exact output column aliases of its query.

### Step 4: Self-Verify Before Finishing
Before finishing, re-check \`lizard-dashboard.json\`:
1. Valid JSON, \`version === 1\`, no trailing commas or comments.
2. Every panel fits the 12-column grid (\`x + w <= 12\`, \`h >= 3\`), with no overlapping panels and valid \`row\` indices.
3. All \`chart\` \`yFields\` (1 element for \`stat\`/\`gauge\`/\`pie\`/\`donut\`/\`heatmap\`), \`xField\`, and \`seriesField\` match SQL aliases; \`[[ ... ]]\` wraps every optional filter.

Then summarize:
1. All tables/models/metrics discovered in this codebase.
2. The panels, charts, cards, and filters included in \`lizard-dashboard.json\`.
3. Exact Connection Mapping Table (Lizard connection name -> engine -> database) expected when importing at \`/dashboards/import\`.`;

export const CLAUDE_SKILL_CONTENT = `---
name: lizard-dashboard
description: Complete specification and workflow for designing, generating, and importing Lizard dashboards (\`DashboardExport\` v1 JSON). Use when creating Lizard dashboards, writing panel \`BlockSpec\` definitions, configuring ECharts/table/kanban/gallery/record views, setting up variables or collapsible rows, or exporting/importing dashboards via \`/dashboards/import\` or \`/api/dashboards/import\`.
---

# Lizard Dashboard & Import Structure Skill

Use this skill whenever you need to design, generate, validate, or import dashboards for **Lizard**.

## Ways to Create a Dashboard in Lizard

1. **JSON Import UI (\`/dashboards/import\`)** — Paste \`DashboardExport\` v1 JSON or drop a \`.json\` file. Creates a new dashboard via \`POST /api/dashboards/import\`.
2. **Replace Existing Dashboard JSON (\`/dashboards/[id]/settings?tab=json\`)** — Edit, paste, or upload \`DashboardExport\` v1 JSON to overwrite settings, variables, rows, and all panels of an existing dashboard.
3. **Manual Builder (\`/dashboards\` -> New dashboard -> Edit mode)** — Add panels via **Describe it** (AI panel builder via \`POST /api/ai/chart\`) or **Write a query** (\`QueryComposer\` supporting SQL, MongoDB shell, and DuckDB federation).
4. **Full AI Dashboard Generation (\`/dashboards/generate\`)** — Two-stage pipeline (\`POST /api/ai/dashboard/outline\` -> parallel \`POST /api/ai/dashboard/panel\` -> \`packPanels\` -> \`POST /api/dashboards/import\`).
5. **Duplicate (\`/dashboards/[id]\` -> Edit mode -> Duplicate)** — Calls \`POST /api/dashboards/[id]/duplicate\`.
6. **From Version History (\`/dashboards/[id]/settings?tab=history\`)** — Restore any of the last 100 snapshots or click **New dashboard** to clone a snapshot.
7. **Copy & Paste Panels** — Copy a single panel (\`PanelWithSpec\` JSON) via the panel menu (**Copy panel**) and paste with \`Ctrl/Cmd+V\` or **Paste panel** in edit mode on any dashboard.
8. **API Endpoints**:
   - \`POST /api/dashboards\` — create empty dashboard
   - \`POST /api/dashboards/import\` — import full \`DashboardExport\` v1 payload
   - \`POST /api/dashboards/[id]/panels\` — add single panel (\`{ id: uuid, spec, pos }\`)
   - \`POST /api/dashboards/from-query\` — create single-panel dashboard (\`{ name, spec, shared?, tags?, teamIds? }\`)

---

## Dashboard Import JSON Structure (\`DashboardExport\` v1)

Every imported \`.json\` file MUST conform to \`dashboardExportSchema\` (\`lib/dashboard-export.ts\`), \`dashboardVariableSchema\` (\`lib/schemas/dashboard.ts\`), and \`blockSpecSchema\` (\`lib/schemas/block-spec.ts\`):

\`\`\`json
{
  "version": 1,
  "name": "Executive Revenue & Operations",
  "refreshSeconds": 60,
  "showDatetime": true,
  "datetimeDefault": { "from": "now-30d", "to": "now" },
  "variables": [],
  "rows": [{ "title": "Key Metrics", "y": 0, "collapsed": false }],
  "panels": [
    {
      "x": 0,
      "y": 1,
      "w": 4,
      "h": 4,
      "row": 0,
      "spec": {
        "title": "Total Revenue",
        "query": {
          "target": "single",
          "connections": ["orders_service"],
          "sql": "SELECT sum(total_cents) / 100.0 AS revenue FROM public.orders WHERE created_at BETWEEN '\${datetime.from}' AND '\${datetime.to}'",
          "dialect": "postgres"
        },
        "view": {
          "kind": "chart",
          "chartType": "stat",
          "yFields": ["revenue"],
          "thresholds": { "warn": 5000, "crit": 1000, "highIsBad": false }
        },
        "cacheSeconds": 60
      }
    }
  ]
}
\`\`\`

### Top-Level Fields
- \`version\`: \`1\` (required)
- \`name\`: non-empty string (required)
- \`refreshSeconds\`: \`number | null\` (UI presets: \`null\`, \`5\`, \`10\`, \`30\`, \`60\`, \`300\`)
- \`showDatetime\`: boolean (optional; auto-shown if any panel uses \`\${datetime.from}\` / \`\${datetime.to}\`)
- \`datetimeDefault\`: \`{ from, to } | { value?, unit } | null\`
- \`variables\`: \`DashboardVariable[]\` (required, may be \`[]\`)
- \`rows\`: optional \`{ title, y, collapsed }[]\`
- \`panels\`: \`{ x, y, w, h, row?, spec }[]\`

## Grid Layout & Collapsible Rows Rules
- **12-column grid** (\`x\`: \`0..11\`, \`w\`: \`1..12\`, \`x + w <= 12\`), row height \`40px\`, minimum \`h: 3\`.
- Recommended sizes: \`stat\`/\`gauge\`: \`w: 3–4, h: 3–4\`; charts: \`w: 6, h: 7–8\`; \`table\`/\`kanban\`/\`gallery\`/\`record\`: \`w: 6–12, h: 8–12\`.
- Each \`rows[i]\` occupies \`h: 1\` full-width at \`y\`; child panels set \`"row": i\` and \`y > rows[i].y\`.

## All 16 Panel Visualizations (\`spec.view\`)
- **Charts (\`kind: "chart"\`, 12 types):** \`line\`, \`area\`, \`area-stacked\`, \`bar\`, \`bar-stacked\`, \`bar-horizontal\`, \`scatter\`, \`pie\`, \`donut\`, \`heatmap\`, \`gauge\`, \`stat\`.
  - \`stat\` reads \`rows.at(-1)\` and draws a sparkline + % delta when \`rows.length > 1\`; \`thresholds.highIsBad\` controls threshold & delta colors (default \`false\`).
  - \`gauge\` reads \`rows[0]\` with threshold bands.
  - \`line\`/\`area\`/\`area-stacked\`/\`scatter\` support drag-to-brush time filtering; \`bar\`/\`pie\`/\`donut\` support cross-filtering.
- **Table (\`kind: "table"\`):** \`{ kind: "table", columns?: string[] }\`
- **Kanban (\`kind: "kanban"\`):** \`{ kind: "kanban", groupBy, titleField?, keyField? }\`
- **Gallery (\`kind: "gallery"\`):** \`{ kind: "gallery", titleField?, imageField?, fields: string[] }\`
- **Details (\`kind: "record"\`):** \`{ kind: "record", titleField?, subtitleField?, imageField? }\`
- Optional \`spec.linkTo\`: \`{ connection, schema?, table, keyField, keyColumn }\` and \`spec.cacheSeconds\` (\`0..3600\`).

## Query Dialects, Variables & Optional \`[[ ... ]]\` Clauses
- **Postgres (\`single\`):** \`schema.table\`. **MySQL (\`single\`):** \`table\`. **DuckDB file (\`single\`):** \`table\` or \`connection.table\`.
- **Federated (\`target: "federated"\`, \`dialect: "duckdb"\`):** \`connection.<schema_or_db>.table\` (Postgres \`conn.public.table\`, MySQL \`conn.<mysql_db>.table\`, Mongo \`conn.<db>.<collection>\`).
- **MongoDB (\`single\`, \`dialect: "mongo"\`):** read-only shell \`aggregate([...])\` with \`$project\` mapping \`_id\` out to named fields.
- **Variables:** \`text\`, \`select\` (\`static\` or \`query\`, single or \`multi: true\` + \`includeAll: true\` + \`values: ["$__all"]\`), \`autocomplete\` (\`\${q}\`), \`daterange\`.
- Wrap optional filters in \`[[ ... ]]\` (stripped automatically when empty or \`"$__all"\`).`;

function avatarSvg(initials: string, bg: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="96" viewBox="0 0 160 96"><rect width="160" height="96" fill="${bg}"/><circle cx="80" cy="48" r="26" fill="rgba(255,255,255,0.18)"/><text x="80" y="55" font-family="system-ui,sans-serif" font-size="20" font-weight="600" fill="#ffffff" text-anchor="middle">${initials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function makeResult(
  columns: { name: string; type: string }[],
  rows: Record<string, unknown>[],
  connections: string[],
  sql: string,
): QueryResult {
  return {
    columns,
    rows,
    rowCount: rows.length,
    truncated: false,
    durationMs: 18,
    connections,
    sql,
  };
}

export type VisualizationCategory = "all" | "axis" | "part" | "kpi" | "operational";

export interface VisualizationExample {
  id: string;
  title: string;
  category: Exclude<VisualizationCategory, "all">;
  description: string;
  fieldsSummary: string;
  interactions: string[];
  spec: BlockSpec;
  result: QueryResult;
}

const DAILY_REVENUE_SQL =
  "SELECT date_trunc('day', created_at)::date AS day, round(sum(total_cents)/100.0, 2) AS revenue, count(*) AS orders FROM public.orders GROUP BY 1 ORDER BY 1";

const DAILY_REVENUE_RESULT = makeResult(
  [
    { name: "day", type: "date" },
    { name: "revenue", type: "numeric" },
    { name: "orders", type: "bigint" },
  ],
  [
    { day: "2026-12-01", revenue: 4280, orders: 62 },
    { day: "2026-12-02", revenue: 5120, orders: 74 },
    { day: "2026-12-03", revenue: 4890, orders: 69 },
    { day: "2026-12-04", revenue: 6340, orders: 91 },
    { day: "2026-12-05", revenue: 7190, orders: 103 },
    { day: "2026-12-06", revenue: 6810, orders: 95 },
    { day: "2026-12-07", revenue: 8420, orders: 118 },
  ],
  ["orders_service"],
  DAILY_REVENUE_SQL,
);

const REGION_SERIES_SQL =
  "SELECT date_trunc('week', created_at)::date AS week, region, round(sum(total_cents)/100.0, 2) AS revenue FROM public.orders GROUP BY 1, 2 ORDER BY 1";

const REGION_SERIES_RESULT = makeResult(
  [
    { name: "week", type: "date" },
    { name: "region", type: "text" },
    { name: "revenue", type: "numeric" },
  ],
  [
    { week: "2026-11-09", region: "North America", revenue: 14200 },
    { week: "2026-11-09", region: "Europe", revenue: 9800 },
    { week: "2026-11-09", region: "APAC", revenue: 6100 },
    { week: "2026-11-16", region: "North America", revenue: 16400 },
    { week: "2026-11-16", region: "Europe", revenue: 11200 },
    { week: "2026-11-16", region: "APAC", revenue: 7400 },
    { week: "2026-11-23", region: "North America", revenue: 18900 },
    { week: "2026-11-23", region: "Europe", revenue: 12100 },
    { week: "2026-11-23", region: "APAC", revenue: 8900 },
    { week: "2026-11-30", region: "North America", revenue: 21500 },
    { week: "2026-11-30", region: "Europe", revenue: 13800 },
    { week: "2026-11-30", region: "APAC", revenue: 10200 },
  ],
  ["orders_service"],
  REGION_SERIES_SQL,
);

const CATEGORY_BREAKDOWN_SQL =
  "SELECT p.category, count(*) AS orders, round(sum(oi.qty * oi.unit_price_cents)/100.0, 2) AS revenue FROM public.order_items oi JOIN public.products p ON p.id = oi.product_id GROUP BY 1 ORDER BY revenue DESC";

const CATEGORY_BREAKDOWN_RESULT = makeResult(
  [
    { name: "category", type: "text" },
    { name: "orders", type: "bigint" },
    { name: "revenue", type: "numeric" },
  ],
  [
    { category: "Hardware", orders: 214, revenue: 28450 },
    { category: "Subscriptions", orders: 392, revenue: 21900 },
    { category: "Accessories", orders: 178, revenue: 9420 },
    { category: "Support Plans", orders: 86, revenue: 6180 },
    { category: "Training", orders: 42, revenue: 3150 },
  ],
  ["orders_service"],
  CATEGORY_BREAKDOWN_SQL,
);

const HEATMAP_SQL = "SELECT DAYNAME(created_at) AS weekday, HOUR(created_at) AS hour_slot, count(*) AS tickets FROM tickets GROUP BY 1, 2";

const HEATMAP_RESULT = makeResult(
  [
    { name: "weekday", type: "text" },
    { name: "hour_slot", type: "text" },
    { name: "tickets", type: "bigint" },
  ],
  [
    { weekday: "Mon", hour_slot: "09:00", tickets: 14 },
    { weekday: "Mon", hour_slot: "12:00", tickets: 28 },
    { weekday: "Mon", hour_slot: "15:00", tickets: 22 },
    { weekday: "Mon", hour_slot: "18:00", tickets: 9 },
    { weekday: "Tue", hour_slot: "09:00", tickets: 19 },
    { weekday: "Tue", hour_slot: "12:00", tickets: 35 },
    { weekday: "Tue", hour_slot: "15:00", tickets: 31 },
    { weekday: "Tue", hour_slot: "18:00", tickets: 12 },
    { weekday: "Wed", hour_slot: "09:00", tickets: 24 },
    { weekday: "Wed", hour_slot: "12:00", tickets: 42 },
    { weekday: "Wed", hour_slot: "15:00", tickets: 29 },
    { weekday: "Wed", hour_slot: "18:00", tickets: 11 },
    { weekday: "Thu", hour_slot: "09:00", tickets: 17 },
    { weekday: "Thu", hour_slot: "12:00", tickets: 31 },
    { weekday: "Thu", hour_slot: "15:00", tickets: 25 },
    { weekday: "Thu", hour_slot: "18:00", tickets: 8 },
    { weekday: "Fri", hour_slot: "09:00", tickets: 15 },
    { weekday: "Fri", hour_slot: "12:00", tickets: 21 },
    { weekday: "Fri", hour_slot: "15:00", tickets: 16 },
    { weekday: "Fri", hour_slot: "18:00", tickets: 5 },
  ],
  ["support_service"],
  HEATMAP_SQL,
);

const SLA_GAUGE_SQL = "SELECT round(100.0 * sum(CASE WHEN resolved_within_sla THEN 1 ELSE 0 END) / count(*), 1) AS sla_pct FROM tickets";

const SLA_GAUGE_RESULT = makeResult([{ name: "sla_pct", type: "numeric" }], [{ sla_pct: 91.4 }], ["support_service"], SLA_GAUGE_SQL);

const KANBAN_SQL = "SELECT id, subject, status, priority, assignee FROM tickets ORDER BY created_at DESC LIMIT 30";

const KANBAN_RESULT = makeResult(
  [
    { name: "id", type: "int" },
    { name: "subject", type: "text" },
    { name: "status", type: "text" },
    { name: "priority", type: "text" },
    { name: "assignee", type: "text" },
  ],
  [
    { id: 1041, subject: "Webhook signature mismatch on v2", status: "open", priority: "high", assignee: "Maya" },
    { id: 1042, subject: "Invoice PDF missing tax ID", status: "open", priority: "medium", assignee: "Liam" },
    { id: 1038, subject: "SSO callback redirect loop", status: "in_progress", priority: "urgent", assignee: "Priya" },
    { id: 1039, subject: "Bulk CSV export timeout >50k rows", status: "in_progress", priority: "high", assignee: "Noah" },
    { id: 1034, subject: "Add EU VAT number to billing", status: "waiting", priority: "low", assignee: "Maya" },
    { id: 1030, subject: "Role sync from Okta group", status: "resolved", priority: "medium", assignee: "Priya" },
  ],
  ["support_service"],
  KANBAN_SQL,
);

const GALLERY_SQL = "SELECT id, name, email, country, plan, avatar_url FROM public.customers ORDER BY created_at DESC LIMIT 12";

const GALLERY_RESULT = makeResult(
  [
    { name: "id", type: "uuid" },
    { name: "name", type: "text" },
    { name: "email", type: "text" },
    { name: "country", type: "text" },
    { name: "plan", type: "text" },
    { name: "avatar_url", type: "text" },
  ],
  [
    {
      id: "c_01",
      name: "Aarav Mehta",
      email: "aarav@acme.io",
      country: "India",
      plan: "Enterprise",
      avatar_url: avatarSvg("AM", "#2a78d6"),
    },
    {
      id: "c_02",
      name: "Elena Rostova",
      email: "elena@northstar.dev",
      country: "Germany",
      plan: "Growth",
      avatar_url: avatarSvg("ER", "#199e70"),
    },
    {
      id: "c_03",
      name: "Marcus Chen",
      email: "marcus@kinetic.ai",
      country: "United States",
      plan: "Enterprise",
      avatar_url: avatarSvg("MC", "#9085e9"),
    },
    {
      id: "c_04",
      name: "Sofia Alvarez",
      email: "sofia@solaris.co",
      country: "Spain",
      plan: "Pro",
      avatar_url: avatarSvg("SA", "#d55181"),
    },
  ],
  ["users_service"],
  GALLERY_SQL,
);

const RECORD_SQL =
  "SELECT id, subject, status, sla_met, customer_url, metadata FROM tickets WHERE priority = 'urgent' ORDER BY created_at DESC LIMIT 1";

const RECORD_RESULT = makeResult(
  [
    { name: "id", type: "int" },
    { name: "subject", type: "text" },
    { name: "status", type: "text" },
    { name: "sla_met", type: "boolean" },
    { name: "customer_url", type: "text" },
    { name: "metadata", type: "json" },
  ],
  [
    {
      id: 1038,
      subject: "SSO callback redirect loop on Entra ID v2.0",
      status: "in_progress",
      sla_met: true,
      customer_url: "https://status.example.com/incidents/1038",
      metadata: { tenant: "acme-corp", region: "eu-central-1", retries: 3 },
    },
  ],
  ["support_service"],
  RECORD_SQL,
);

const ORDERS_TABLE_SQL =
  "SELECT o.id AS order_id, c.name AS customer, c.country, round(o.total_cents/100.0, 2) AS total_usd, o.status, o.created_at FROM orders_service.public.orders o JOIN users_service.public.customers c ON c.id = o.customer_id ORDER BY o.created_at DESC LIMIT 20";

const ORDERS_TABLE_RESULT = makeResult(
  [
    { name: "order_id", type: "text" },
    { name: "customer", type: "text" },
    { name: "country", type: "text" },
    { name: "total_usd", type: "numeric" },
    { name: "status", type: "text" },
    { name: "created_at", type: "timestamp" },
  ],
  [
    { order_id: "ord_9821", customer: "Aarav Mehta", country: "India", total_usd: 1490.0, status: "paid", created_at: "2026-12-07 14:22" },
    {
      order_id: "ord_9820",
      customer: "Elena Rostova",
      country: "Germany",
      total_usd: 640.5,
      status: "paid",
      created_at: "2026-12-07 11:05",
    },
    {
      order_id: "ord_9819",
      customer: "Marcus Chen",
      country: "United States",
      total_usd: 2950.0,
      status: "processing",
      created_at: "2026-12-06 19:41",
    },
    {
      order_id: "ord_9818",
      customer: "Sofia Alvarez",
      country: "Spain",
      total_usd: 320.0,
      status: "refunded",
      created_at: "2026-12-06 08:17",
    },
  ],
  ["orders_service", "users_service"],
  ORDERS_TABLE_SQL,
);

export const ALL_VISUALIZATION_EXAMPLES: VisualizationExample[] = [
  {
    id: "stat",
    title: "Stat Card (+ Sparkline & % Delta)",
    category: "kpi",
    description: "Big KPI readout with threshold colors. Returning >1 chronological rows automatically adds a % delta badge and sparkline.",
    fieldsSummary: "yFields: [value] · optional thresholds { warn, crit, highIsBad }",
    interactions: ["Threshold coloring", "Auto sparkline", "First-to-last % delta"],
    spec: {
      title: "Daily Revenue",
      query: { target: "single", connections: ["orders_service"], sql: DAILY_REVENUE_SQL, dialect: "postgres" },
      view: { kind: "chart", chartType: "stat", yFields: ["revenue"], thresholds: { warn: 3000, crit: 1500, highIsBad: false } },
    },
    result: DAILY_REVENUE_RESULT,
  },
  {
    id: "gauge",
    title: "Gauge",
    category: "kpi",
    description: "Radial progress arc (0–100 or auto-scaled) with segmented green/amber/red bands from thresholds.",
    fieldsSummary: "yFields: [value] · thresholds { warn, crit, highIsBad }",
    interactions: ["Threshold arc bands", "Animated readout"],
    spec: {
      title: "SLA Compliance %",
      query: { target: "single", connections: ["support_service"], sql: SLA_GAUGE_SQL, dialect: "mysql" },
      view: { kind: "chart", chartType: "gauge", yFields: ["sla_pct"], thresholds: { warn: 90, crit: 80, highIsBad: false } },
    },
    result: SLA_GAUGE_RESULT,
  },
  {
    id: "line",
    title: "Line Chart",
    category: "axis",
    description: "Multi-metric or multi-series trend lines. Temporal X axes auto-sort chronologically.",
    fieldsSummary: "xField + yFields (up to 6) or 1 yField + seriesField",
    interactions: ["Drag-to-brush time range", "Multi-series legend"],
    spec: {
      title: "Revenue & Orders Trend",
      query: { target: "single", connections: ["orders_service"], sql: DAILY_REVENUE_SQL, dialect: "postgres" },
      view: { kind: "chart", chartType: "line", xField: "day", yFields: ["revenue"] },
    },
    result: DAILY_REVENUE_RESULT,
  },
  {
    id: "area",
    title: "Area Chart",
    category: "axis",
    description: "Filled trend chart emphasizing volume over time.",
    fieldsSummary: "xField + yFields (1–6) + optional seriesField",
    interactions: ["Drag-to-brush time range", "Axis hover tooltip"],
    spec: {
      title: "Order Volume",
      query: { target: "single", connections: ["orders_service"], sql: DAILY_REVENUE_SQL, dialect: "postgres" },
      view: { kind: "chart", chartType: "area", xField: "day", yFields: ["orders"] },
    },
    result: DAILY_REVENUE_RESULT,
  },
  {
    id: "area-stacked",
    title: "Area (Stacked)",
    category: "axis",
    description: "Stacked area chart splitting 1 metric across categories via seriesField.",
    fieldsSummary: "xField + yFields (1) + seriesField (up to 6 series)",
    interactions: ["Drag-to-brush time range", "Series split"],
    spec: {
      title: "Weekly Revenue by Region",
      query: { target: "single", connections: ["orders_service"], sql: REGION_SERIES_SQL, dialect: "postgres" },
      view: { kind: "chart", chartType: "area-stacked", xField: "week", yFields: ["revenue"], seriesField: "region" },
    },
    result: REGION_SERIES_RESULT,
  },
  {
    id: "bar",
    title: "Bar Chart",
    category: "axis",
    description: "Vertical categorical comparison; supports multiple metrics or seriesField grouping.",
    fieldsSummary: "xField + yFields (1–6) + optional seriesField",
    interactions: ["Click bar to cross-filter"],
    spec: {
      title: "Revenue by Category",
      query: { target: "single", connections: ["orders_service"], sql: CATEGORY_BREAKDOWN_SQL, dialect: "postgres" },
      view: { kind: "chart", chartType: "bar", xField: "category", yFields: ["revenue"] },
    },
    result: CATEGORY_BREAKDOWN_RESULT,
  },
  {
    id: "bar-stacked",
    title: "Bar (Stacked)",
    category: "axis",
    description: "Vertical stacked bars showing total and part composition per period or category.",
    fieldsSummary: "xField + yFields (1) + seriesField",
    interactions: ["Click bar to cross-filter"],
    spec: {
      title: "Regional Revenue Mix",
      query: { target: "single", connections: ["orders_service"], sql: REGION_SERIES_SQL, dialect: "postgres" },
      view: { kind: "chart", chartType: "bar-stacked", xField: "week", yFields: ["revenue"], seriesField: "region" },
    },
    result: REGION_SERIES_RESULT,
  },
  {
    id: "bar-horizontal",
    title: "Bar (Horizontal)",
    category: "axis",
    description: "Horizontal bars ideal for ranked lists or long category labels.",
    fieldsSummary: "xField (category) + yFields (value)",
    interactions: ["Click bar to cross-filter"],
    spec: {
      title: "Top Categories",
      query: { target: "single", connections: ["orders_service"], sql: CATEGORY_BREAKDOWN_SQL, dialect: "postgres" },
      view: { kind: "chart", chartType: "bar-horizontal", xField: "category", yFields: ["revenue"] },
    },
    result: CATEGORY_BREAKDOWN_RESULT,
  },
  {
    id: "scatter",
    title: "Scatter Plot",
    category: "axis",
    description: "Point distribution across an X axis and one or more Y measures.",
    fieldsSummary: "xField + yFields (1–6)",
    interactions: ["Drag-to-brush if temporal X"],
    spec: {
      title: "Daily Order Dispersion",
      query: { target: "single", connections: ["orders_service"], sql: DAILY_REVENUE_SQL, dialect: "postgres" },
      view: { kind: "chart", chartType: "scatter", xField: "day", yFields: ["orders"] },
    },
    result: DAILY_REVENUE_RESULT,
  },
  {
    id: "pie",
    title: "Pie Chart",
    category: "part",
    description: "Share of whole across up to 8 categories with bottom legend.",
    fieldsSummary: "xField (category) + yFields (1 measure)",
    interactions: ["Click slice to cross-filter"],
    spec: {
      title: "Orders Share by Category",
      query: { target: "single", connections: ["orders_service"], sql: CATEGORY_BREAKDOWN_SQL, dialect: "postgres" },
      view: { kind: "chart", chartType: "pie", xField: "category", yFields: ["orders"] },
    },
    result: CATEGORY_BREAKDOWN_RESULT,
  },
  {
    id: "donut",
    title: "Donut Chart",
    category: "part",
    description: "Hollow ring part-to-whole chart across up to 8 categories.",
    fieldsSummary: "xField (category) + yFields (1 measure)",
    interactions: ["Click slice to cross-filter"],
    spec: {
      title: "Revenue Share by Category",
      query: { target: "single", connections: ["orders_service"], sql: CATEGORY_BREAKDOWN_SQL, dialect: "postgres" },
      view: { kind: "chart", chartType: "donut", xField: "category", yFields: ["revenue"] },
    },
    result: CATEGORY_BREAKDOWN_RESULT,
  },
  {
    id: "heatmap",
    title: "Heatmap",
    category: "part",
    description: "2D category matrix (up to 60 X × 30 Y categories) with interactive visualMap intensity slider.",
    fieldsSummary: "xField + seriesField (Y axis) + yFields[0] (intensity)",
    interactions: ["VisualMap range filter", "Cell hover tooltip"],
    spec: {
      title: "Support Load (Day × Hour)",
      query: { target: "single", connections: ["support_service"], sql: HEATMAP_SQL, dialect: "mysql" },
      view: { kind: "chart", chartType: "heatmap", xField: "hour_slot", seriesField: "weekday", yFields: ["tickets"] },
    },
    result: HEATMAP_RESULT,
  },
  {
    id: "table",
    title: "Table (Data Grid)",
    category: "operational",
    description: "Formatted data table (up to 50 rows) with column types, JSON row-detail modal, CSV export, and drill-down links.",
    fieldsSummary: "columns?: string[] (omit for all columns) + optional linkTo",
    interactions: ["Row detail JSON viewer", "Record drill-down link"],
    spec: {
      title: "Recent Cross-DB Orders",
      query: { target: "federated", connections: ["orders_service", "users_service"], sql: ORDERS_TABLE_SQL, dialect: "duckdb" },
      view: { kind: "table" },
      linkTo: { connection: "orders_service", schema: "public", table: "orders", keyField: "order_id", keyColumn: "id" },
    },
    result: ORDERS_TABLE_RESULT,
  },
  {
    id: "kanban",
    title: "Kanban Board",
    category: "operational",
    description: "Groups query rows into status columns (up to 12 distinct groups) with card metadata and optional record links.",
    fieldsSummary: "groupBy + optional titleField, keyField, linkTo",
    interactions: ["Grouped workflow columns", "Card drill-down link"],
    spec: {
      title: "Support Queue by Status",
      query: { target: "single", connections: ["support_service"], sql: KANBAN_SQL, dialect: "mysql" },
      view: { kind: "kanban", groupBy: "status", titleField: "subject", keyField: "id" },
    },
    result: KANBAN_RESULT,
  },
  {
    id: "gallery",
    title: "Card Gallery",
    category: "operational",
    description: "Responsive visual card grid with optional thumbnails/avatars and chosen fields.",
    fieldsSummary: "titleField + imageField + fields: string[]",
    interactions: ["Image thumbnails", "Card drill-down link"],
    spec: {
      title: "Customer Directory",
      query: { target: "single", connections: ["users_service"], sql: GALLERY_SQL, dialect: "postgres" },
      view: { kind: "gallery", titleField: "name", imageField: "avatar_url", fields: ["email", "country", "plan"] },
    },
    result: GALLERY_RESULT,
  },
  {
    id: "record",
    title: "Details / Record Card",
    category: "operational",
    description:
      "Single-record spotlight for rows[0] with hero banner, boolean status pills, clickable URLs, JSON blocks, and copy buttons.",
    fieldsSummary: "optional titleField, subtitleField, imageField",
    interactions: ["Hover-to-copy values", "Formatted JSON & links"],
    spec: {
      title: "Latest Urgent Escalation",
      query: { target: "single", connections: ["support_service"], sql: RECORD_SQL, dialect: "mysql" },
      view: { kind: "record", titleField: "subject", subtitleField: "status" },
    },
    result: RECORD_RESULT,
  },
];

export interface SampleDashboardTemplate {
  id: string;
  name: string;
  subtitle: string;
  highlights: string[];
  exportData: DashboardExport;
  results: QueryResult[];
}

const COMMERCE_EXPORT: DashboardExport = {
  version: 1,
  name: "Commerce & Revenue Fleet",
  refreshSeconds: 60,
  showDatetime: true,
  datetimeDefault: { from: "now-30d", to: "now" },
  variables: [
    {
      name: "status",
      label: "Order status",
      type: "select",
      source: {
        kind: "static",
        options: [
          { label: "Paid", value: "paid" },
          { label: "Processing", value: "processing" },
          { label: "Refunded", value: "refunded" },
        ],
      },
      value: "",
      multi: true,
      includeAll: true,
      allowEmpty: true,
      values: ["$__all"],
    },
    {
      name: "customer",
      label: "Customer",
      type: "autocomplete",
      target: "single",
      connections: ["users_service"],
      sql: "SELECT id AS value, name AS label, email AS description FROM public.customers [[WHERE name ILIKE '%${q}%' OR email ILIKE '%${q}%']] ORDER BY name LIMIT 50",
      dialect: "postgres",
      valueField: "value",
      labelField: "label",
      descriptionField: "description",
      value: "",
      allowEmpty: true,
      limit: 50,
    },
  ],
  rows: [
    { title: "Executive KPIs", y: 0, collapsed: false },
    { title: "Revenue & Mix Trends", y: 5, collapsed: false },
    { title: "Customers & Recent Orders (Cross-DB Federation)", y: 14, collapsed: false },
  ],
  panels: [
    {
      x: 0,
      y: 1,
      w: 4,
      h: 4,
      row: 0,
      spec: {
        title: "Daily Revenue (USD)",
        query: {
          target: "single",
          connections: ["orders_service"],
          sql: "SELECT date_trunc('day', created_at)::date AS day, round(sum(total_cents)/100.0, 2) AS revenue FROM public.orders WHERE created_at BETWEEN '${datetime.from}' AND '${datetime.to}' [[AND status IN (${status})]] [[AND customer_id = '${customer}']] GROUP BY 1 ORDER BY 1",
          dialect: "postgres",
        },
        view: { kind: "chart", chartType: "stat", yFields: ["revenue"], thresholds: { warn: 3000, crit: 1500, highIsBad: false } },
        cacheSeconds: 60,
      },
    },
    {
      x: 4,
      y: 1,
      w: 4,
      h: 4,
      row: 0,
      spec: {
        title: "Daily Orders",
        query: {
          target: "single",
          connections: ["orders_service"],
          sql: "SELECT date_trunc('day', created_at)::date AS day, count(*) AS orders FROM public.orders WHERE created_at BETWEEN '${datetime.from}' AND '${datetime.to}' [[AND status IN (${status})]] GROUP BY 1 ORDER BY 1",
          dialect: "postgres",
        },
        view: { kind: "chart", chartType: "stat", yFields: ["orders"] },
        cacheSeconds: 60,
      },
    },
    {
      x: 8,
      y: 1,
      w: 4,
      h: 4,
      row: 0,
      spec: {
        title: "SLA Fulfillment %",
        query: {
          target: "single",
          connections: ["orders_service"],
          sql: "SELECT round(100.0 * sum(CASE WHEN status = 'paid' THEN 1 ELSE 0 END) / count(*), 1) AS fulfillment_pct FROM public.orders WHERE created_at BETWEEN '${datetime.from}' AND '${datetime.to}'",
          dialect: "postgres",
        },
        view: { kind: "chart", chartType: "gauge", yFields: ["fulfillment_pct"], thresholds: { warn: 85, crit: 70, highIsBad: false } },
        cacheSeconds: 60,
      },
    },
    {
      x: 0,
      y: 6,
      w: 6,
      h: 8,
      row: 1,
      spec: {
        title: "Weekly Revenue by Region",
        query: {
          target: "single",
          connections: ["orders_service"],
          sql: "SELECT date_trunc('week', created_at)::date AS week, region, round(sum(total_cents)/100.0, 2) AS revenue FROM public.orders WHERE created_at BETWEEN '${datetime.from}' AND '${datetime.to}' GROUP BY 1, 2 ORDER BY 1",
          dialect: "postgres",
        },
        view: { kind: "chart", chartType: "area-stacked", xField: "week", yFields: ["revenue"], seriesField: "region" },
      },
    },
    {
      x: 6,
      y: 6,
      w: 6,
      h: 8,
      row: 1,
      spec: {
        title: "Revenue Share by Category",
        query: {
          target: "single",
          connections: ["orders_service"],
          sql: CATEGORY_BREAKDOWN_SQL,
          dialect: "postgres",
        },
        view: { kind: "chart", chartType: "donut", xField: "category", yFields: ["revenue"] },
      },
    },
    {
      x: 0,
      y: 15,
      w: 6,
      h: 8,
      row: 2,
      spec: {
        title: "Recent Customer Profiles",
        query: { target: "single", connections: ["users_service"], sql: GALLERY_SQL, dialect: "postgres" },
        view: { kind: "gallery", titleField: "name", imageField: "avatar_url", fields: ["email", "country", "plan"] },
        linkTo: { connection: "users_service", schema: "public", table: "customers", keyField: "id", keyColumn: "id" },
      },
    },
    {
      x: 6,
      y: 15,
      w: 6,
      h: 8,
      row: 2,
      spec: {
        title: "Recent Orders (Joined Across DBs)",
        query: {
          target: "federated",
          connections: ["orders_service", "users_service"],
          sql: ORDERS_TABLE_SQL,
          dialect: "duckdb",
        },
        view: { kind: "table" },
        linkTo: { connection: "orders_service", schema: "public", table: "orders", keyField: "order_id", keyColumn: "id" },
      },
    },
  ],
};

const SUPPORT_OPS_EXPORT: DashboardExport = {
  version: 1,
  name: "Support & SLA Operations",
  refreshSeconds: 30,
  showDatetime: true,
  datetimeDefault: { from: "now-14d", to: "now" },
  variables: [
    {
      name: "priority",
      label: "Priority",
      type: "select",
      source: {
        kind: "static",
        options: [
          { label: "Urgent", value: "urgent" },
          { label: "High", value: "high" },
          { label: "Medium", value: "medium" },
          { label: "Low", value: "low" },
        ],
      },
      value: "",
      multi: false,
      includeAll: false,
      allowEmpty: true,
      values: [],
    },
  ],
  panels: [
    {
      x: 0,
      y: 0,
      w: 4,
      h: 4,
      spec: {
        title: "Open Tickets Trend",
        query: {
          target: "single",
          connections: ["support_service"],
          sql: "SELECT DATE(created_at) AS day, count(*) AS open_tickets FROM tickets WHERE status = 'open' [[AND priority = '${priority}']] GROUP BY 1 ORDER BY 1",
          dialect: "mysql",
        },
        view: { kind: "chart", chartType: "stat", yFields: ["open_tickets"], thresholds: { warn: 20, crit: 40, highIsBad: true } },
      },
    },
    {
      x: 4,
      y: 0,
      w: 4,
      h: 4,
      spec: {
        title: "SLA Compliance %",
        query: { target: "single", connections: ["support_service"], sql: SLA_GAUGE_SQL, dialect: "mysql" },
        view: { kind: "chart", chartType: "gauge", yFields: ["sla_pct"], thresholds: { warn: 90, crit: 80, highIsBad: false } },
      },
    },
    {
      x: 8,
      y: 0,
      w: 4,
      h: 4,
      spec: {
        title: "Avg First Response (mins)",
        query: {
          target: "single",
          connections: ["support_service"],
          sql: "SELECT DATE(created_at) AS day, round(avg(first_response_mins), 1) AS avg_mins FROM tickets GROUP BY 1 ORDER BY 1",
          dialect: "mysql",
        },
        view: { kind: "chart", chartType: "stat", yFields: ["avg_mins"], thresholds: { warn: 30, crit: 60, highIsBad: true } },
      },
    },
    {
      x: 0,
      y: 4,
      w: 6,
      h: 8,
      spec: {
        title: "Ticket Load (Day × Hour)",
        query: { target: "single", connections: ["support_service"], sql: HEATMAP_SQL, dialect: "mysql" },
        view: { kind: "chart", chartType: "heatmap", xField: "hour_slot", seriesField: "weekday", yFields: ["tickets"] },
      },
    },
    {
      x: 6,
      y: 4,
      w: 6,
      h: 8,
      spec: {
        title: "Latest Urgent Escalation",
        query: { target: "single", connections: ["support_service"], sql: RECORD_SQL, dialect: "mysql" },
        view: { kind: "record", titleField: "subject", subtitleField: "status" },
      },
    },
    {
      x: 0,
      y: 12,
      w: 12,
      h: 8,
      spec: {
        title: "Active Ticket Queue",
        query: { target: "single", connections: ["support_service"], sql: KANBAN_SQL, dialect: "mysql" },
        view: { kind: "kanban", groupBy: "status", titleField: "subject", keyField: "id" },
        linkTo: { connection: "support_service", table: "tickets", keyField: "id", keyColumn: "id" },
      },
    },
  ],
};

const TELEMETRY_EXPORT: DashboardExport = {
  version: 1,
  name: "Product Telemetry & Funnel (MongoDB)",
  refreshSeconds: null,
  showDatetime: true,
  datetimeDefault: { from: "now-7d", to: "now" },
  variables: [
    {
      name: "path",
      label: "Route path",
      type: "text",
      value: "",
    },
  ],
  panels: [
    {
      x: 0,
      y: 0,
      w: 4,
      h: 4,
      spec: {
        title: "Daily Page Views",
        query: {
          target: "single",
          connections: ["events_service"],
          sql: "db.page_views.aggregate([{ $match: { ts: { $gte: ISODate('${datetime.from}'), $lte: ISODate('${datetime.to}') } } }, [[ { $match: { path: '${path}' } }, ]] { $group: { _id: { $dateTrunc: { date: '$ts', unit: 'day' } }, views: { $sum: 1 } } }, { $sort: { _id: 1 } }, { $project: { _id: 0, day: '$_id', views: 1 } }])",
          dialect: "mongo",
        },
        view: { kind: "chart", chartType: "stat", yFields: ["views"] },
      },
    },
    {
      x: 4,
      y: 0,
      w: 8,
      h: 4,
      spec: {
        title: "Page Views Over Time",
        query: {
          target: "single",
          connections: ["events_service"],
          sql: "db.page_views.aggregate([{ $match: { ts: { $gte: ISODate('${datetime.from}'), $lte: ISODate('${datetime.to}') } } }, { $group: { _id: { $dateTrunc: { date: '$ts', unit: 'day' } }, views: { $sum: 1 } } }, { $sort: { _id: 1 } }, { $project: { _id: 0, day: '$_id', views: 1 } }])",
          dialect: "mongo",
        },
        view: { kind: "chart", chartType: "area", xField: "day", yFields: ["views"] },
      },
    },
    {
      x: 0,
      y: 4,
      w: 6,
      h: 8,
      spec: {
        title: "Top Routes",
        query: {
          target: "single",
          connections: ["events_service"],
          sql: "db.page_views.aggregate([{ $group: { _id: '$path', views: { $sum: 1 } } }, { $sort: { views: -1 } }, { $limit: 8 }, { $project: { _id: 0, path: '$_id', views: 1 } }])",
          dialect: "mongo",
        },
        view: { kind: "chart", chartType: "bar-horizontal", xField: "path", yFields: ["views"] },
      },
    },
    {
      x: 6,
      y: 4,
      w: 6,
      h: 8,
      spec: {
        title: "Device Share",
        query: {
          target: "single",
          connections: ["events_service"],
          sql: "db.sessions.aggregate([{ $group: { _id: '$device', sessions: { $sum: 1 } } }, { $sort: { sessions: -1 } }, { $limit: 6 }, { $project: { _id: 0, device: '$_id', sessions: 1 } }])",
          dialect: "mongo",
        },
        view: { kind: "chart", chartType: "pie", xField: "device", yFields: ["sessions"] },
      },
    },
  ],
};

export const SAMPLE_DASHBOARDS: SampleDashboardTemplate[] = [
  {
    id: "commerce",
    name: COMMERCE_EXPORT.name,
    subtitle:
      "Multi-database Postgres + DuckDB federation with KPI sparklines, thresholds, stacked trends, gallery cards, and drill-down tables.",
    highlights: [
      "Stat + Gauge Thresholds",
      "Collapsible Rows",
      "Cross-DB Federation",
      "Multi-Select + Autocomplete",
      "Gallery + Table Link",
    ],
    exportData: COMMERCE_EXPORT,
    results: [
      DAILY_REVENUE_RESULT,
      DAILY_REVENUE_RESULT,
      makeResult([{ name: "fulfillment_pct", type: "numeric" }], [{ fulfillment_pct: 94.2 }], ["orders_service"], "SELECT ..."),
      REGION_SERIES_RESULT,
      CATEGORY_BREAKDOWN_RESULT,
      GALLERY_RESULT,
      ORDERS_TABLE_RESULT,
    ],
  },
  {
    id: "support",
    name: SUPPORT_OPS_EXPORT.name,
    subtitle:
      "MySQL operational desk combining SLA gauges, high-is-bad KPI alerts, load heatmaps, single-record spotlight, and Kanban workflow.",
    highlights: ["High-is-Bad Thresholds", "2D Heatmap", "Kanban Board", "Single-Record Card", "30s Auto-Refresh"],
    exportData: SUPPORT_OPS_EXPORT,
    results: [
      makeResult(
        [
          { name: "day", type: "date" },
          { name: "open_tickets", type: "bigint" },
        ],
        [
          { day: "2026-12-03", open_tickets: 14 },
          { day: "2026-12-04", open_tickets: 18 },
          { day: "2026-12-05", open_tickets: 21 },
          { day: "2026-12-06", open_tickets: 16 },
          { day: "2026-12-07", open_tickets: 12 },
        ],
        ["support_service"],
        "SELECT ...",
      ),
      SLA_GAUGE_RESULT,
      makeResult(
        [
          { name: "day", type: "date" },
          { name: "avg_mins", type: "numeric" },
        ],
        [
          { day: "2026-12-03", avg_mins: 28.4 },
          { day: "2026-12-04", avg_mins: 24.1 },
          { day: "2026-12-05", avg_mins: 22.8 },
          { day: "2026-12-06", avg_mins: 19.5 },
          { day: "2026-12-07", avg_mins: 17.2 },
        ],
        ["support_service"],
        "SELECT ...",
      ),
      HEATMAP_RESULT,
      RECORD_RESULT,
      KANBAN_RESULT,
    ],
  },
  {
    id: "telemetry",
    name: TELEMETRY_EXPORT.name,
    subtitle:
      "MongoDB native aggregate() pipelines with ISODate time filtering, optional [[ $match ]] stages, area curves, and device share.",
    highlights: ["MongoDB aggregate()", "Optional [[ $match ]] Stage", "ISODate Filtering", "Area + Pie + Ranked Bar"],
    exportData: TELEMETRY_EXPORT,
    results: [
      makeResult(
        [
          { name: "day", type: "date" },
          { name: "views", type: "bigint" },
        ],
        [
          { day: "2026-12-01", views: 3420 },
          { day: "2026-12-02", views: 4180 },
          { day: "2026-12-03", views: 3910 },
          { day: "2026-12-04", views: 4850 },
          { day: "2026-12-05", views: 5490 },
          { day: "2026-12-06", views: 5120 },
          { day: "2026-12-07", views: 6280 },
        ],
        ["events_service"],
        "db.page_views.aggregate(...)",
      ),
      makeResult(
        [
          { name: "day", type: "date" },
          { name: "views", type: "bigint" },
        ],
        [
          { day: "2026-12-01", views: 3420 },
          { day: "2026-12-02", views: 4180 },
          { day: "2026-12-03", views: 3910 },
          { day: "2026-12-04", views: 4850 },
          { day: "2026-12-05", views: 5490 },
          { day: "2026-12-06", views: 5120 },
          { day: "2026-12-07", views: 6280 },
        ],
        ["events_service"],
        "db.page_views.aggregate(...)",
      ),
      makeResult(
        [
          { name: "path", type: "text" },
          { name: "views", type: "bigint" },
        ],
        [
          { path: "/pricing", views: 9420 },
          { path: "/docs/quickstart", views: 7180 },
          { path: "/dashboards", views: 6240 },
          { path: "/signup", views: 4110 },
          { path: "/changelog", views: 2390 },
        ],
        ["events_service"],
        "db.page_views.aggregate(...)",
      ),
      makeResult(
        [
          { name: "device", type: "text" },
          { name: "sessions", type: "bigint" },
        ],
        [
          { device: "Desktop", sessions: 14200 },
          { device: "Mobile", sessions: 7850 },
          { device: "Tablet", sessions: 1640 },
        ],
        ["events_service"],
        "db.sessions.aggregate(...)",
      ),
    ],
  },
];
