import type {
  BlockSpec,
  BlockView,
  ChartThresholds,
  ChartType,
  DashboardVariable,
  DbEngine,
  QuerySpec,
  QueryTarget,
  SqlDialect,
} from "@/lib/types";
import { CHART_TYPES, hasSqlDialect, singleSchemaName, supportsSchemas } from "@/lib/types";
import type { DashboardExport, PanelExport, RowExport } from "@/lib/dashboard-export";
import { packPanels } from "@/lib/dashboard-layout";
import { DEFAULT_RANGE, toTimeRange, type TimeRange } from "@/lib/date-presets";
import { slugify } from "@/lib/slug";

export type AggregationOp = "count_all" | "count_distinct" | "sum" | "avg" | "min" | "max";
export type TimeGrain = "raw" | "hour" | "day" | "week" | "month";
export type PanelViewChoice = ChartType | "table" | "kanban" | "gallery" | "record";

export interface TableTarget {
  connection: string;
  engine: DbEngine;
  database: string;
  schema: string;
  table: string;
}

export interface PanelFilterBinding {
  column: string;
  variableName: string;
  multi: boolean;
}

export interface VisualPanelDraft {
  id: string;
  title: string;
  target: TableTarget;
  viewChoice: PanelViewChoice;
  aggregation: AggregationOp;
  measureColumn?: string | undefined;
  secondaryAggregation?: AggregationOp | undefined;
  secondaryMeasureColumn?: string | undefined;
  xColumn?: string | undefined;
  timeGrain: TimeGrain;
  seriesColumn?: string | undefined;
  dateFilterColumn?: string | undefined;
  filterBindings: PanelFilterBinding[];
  thresholds?: ChartThresholds | undefined;
  tableColumns?: string[] | undefined;
  kanbanGroupBy?: string | undefined;
  kanbanTitleField?: string | undefined;
  kanbanKeyField?: string | undefined;
  galleryTitleField?: string | undefined;
  galleryImageField?: string | undefined;
  galleryFields: string[];
  recordTitleField?: string | undefined;
  recordSubtitleField?: string | undefined;
  recordImageField?: string | undefined;
  linkToKeyColumn?: string | undefined;
  rowLimit: number;
  w: number;
  h: number;
  rowGroup?: string | undefined;
  cacheSeconds?: number | undefined;
  customSql?: string | undefined;
}

export interface RowSectionDraft {
  id: string;
  title: string;
  collapsed: boolean;
}

export interface DashboardBuilderPayloadInput {
  name: string;
  refreshSeconds: number | null;
  showDatetime: boolean;
  datetimeDefault: TimeRange | null;
  variables: DashboardVariable[];
  rows: RowSectionDraft[];
  panels: VisualPanelDraft[];
}

const AGGREGATION_LABELS: Record<AggregationOp, string> = {
  count_all: "Count rows",
  count_distinct: "Count distinct",
  sum: "Sum",
  avg: "Average",
  min: "Minimum",
  max: "Maximum",
};

const AGGREGATION_SQL_FN: Record<Exclude<AggregationOp, "count_all" | "count_distinct">, string> = {
  sum: "SUM",
  avg: "AVG",
  min: "MIN",
  max: "MAX",
};

export const AGGREGATION_OPTIONS = (Object.keys(AGGREGATION_LABELS) as AggregationOp[]).map((value) => ({
  value,
  label: AGGREGATION_LABELS[value],
  needsColumn: value !== "count_all",
}));

export const TIME_GRAIN_OPTIONS: { value: TimeGrain; label: string }[] = [
  { value: "raw", label: "Exact value" },
  { value: "hour", label: "Hour" },
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
];

const MYSQL_DATE_FORMAT: Record<Exclude<TimeGrain, "raw" | "day" | "week">, string> = {
  hour: "%Y-%m-%d %H:00:00",
  month: "%Y-%m-01",
};

/** Quotes a SQL identifier safely for the target dialect. */
export function quoteIdent(identifier: string, dialect: SqlDialect): string {
  if (dialect === "mysql") return `\`${identifier.replaceAll("`", "``")}\``;
  return `"${identifier.replaceAll('"', '""')}"`;
}

/** Resolves execution target and SQL dialect for a single connection engine. */
export function resolveTableQueryTarget(target: TableTarget): { target: QueryTarget; dialect: SqlDialect } {
  if (hasSqlDialect(target.engine)) return { target: "single", dialect: target.engine };
  return { target: "federated", dialect: "duckdb" };
}

/** Builds a dialect-qualified table reference for SQL queries. */
export function qualifyTableRef(t: TableTarget): string {
  const { target, dialect } = resolveTableQueryTarget(t);
  if (target === "federated") {
    const schema = supportsSchemas(t.engine) ? t.schema : singleSchemaName({ engine: t.engine, database: t.database });
    return `${quoteIdent(t.connection, dialect)}.${quoteIdent(schema, dialect)}.${quoteIdent(t.table, dialect)}`;
  }
  if (t.engine === "postgres") return `${quoteIdent(t.schema, dialect)}.${quoteIdent(t.table, dialect)}`;
  if (t.engine === "duckdb") return `${quoteIdent(t.connection, dialect)}.${quoteIdent(t.table, dialect)}`;
  return quoteIdent(t.table, dialect);
}

/** Builds a time-bucketing expression for the given column, grain, and SQL dialect. */
export function timeBucketExpr(colExpr: string, grain: TimeGrain, dialect: SqlDialect): string {
  if (grain === "raw") return colExpr;
  if (dialect === "mysql") {
    if (grain === "day") return `DATE(${colExpr})`;
    if (grain === "week") return `DATE_SUB(DATE(${colExpr}), INTERVAL WEEKDAY(${colExpr}) DAY)`;
    return `DATE_FORMAT(${colExpr}, '${MYSQL_DATE_FORMAT[grain]}')`;
  }
  return `date_trunc('${grain}', ${colExpr})`;
}

/** Builds an aggregate SQL expression and output alias for the selected measure. */
export function aggregateExpr(op: AggregationOp, measureColumn: string | undefined, dialect: SqlDialect): { expr: string; alias: string } {
  if (op === "count_all" || !measureColumn) {
    return { expr: "COUNT(*)", alias: "count" };
  }
  const col = quoteIdent(measureColumn, dialect);
  if (op === "count_distinct") {
    return { expr: `COUNT(DISTINCT ${col})`, alias: `distinct_${measureColumn}` };
  }
  const fn = AGGREGATION_SQL_FN[op];
  return { expr: `${fn}(${col})`, alias: `${op}_${measureColumn}` };
}

function buildWhereClause(draft: VisualPanelDraft, dialect: SqlDialect): string {
  const clauses: string[] = [];
  if (draft.dateFilterColumn) {
    const col = quoteIdent(draft.dateFilterColumn, dialect);
    clauses.push(`${col} BETWEEN '\${datetime.from}' AND '\${datetime.to}'`);
  }
  for (const b of draft.filterBindings) {
    const col = quoteIdent(b.column, dialect);
    const expr = b.multi ? `${col} IN (\${${b.variableName}})` : `${col} = '\${${b.variableName}}'`;
    clauses.push(`[[AND ${expr}]]`);
  }
  if (clauses.length === 0) return "";
  const firstIsOptional = !draft.dateFilterColumn;
  if (!firstIsOptional) return `WHERE ${clauses.join(" ")}`;
  return `WHERE 1=1 ${clauses.join(" ")}`;
}

function isChartChoice(choice: PanelViewChoice): choice is ChartType {
  return choice in CHART_TYPES;
}

function buildOperationalSql(draft: VisualPanelDraft, tableRef: string, whereClause: string, dialect: SqlDialect): string {
  const limit = Math.max(1, Math.min(500, draft.rowLimit || 50));
  const selectedCols =
    draft.viewChoice === "table" && draft.tableColumns && draft.tableColumns.length > 0
      ? draft.tableColumns.map((c) => quoteIdent(c, dialect)).join(", ")
      : "*";
  const orderCol = draft.dateFilterColumn ?? draft.linkToKeyColumn ?? draft.xColumn;
  const orderSql = orderCol ? `ORDER BY ${quoteIdent(orderCol, dialect)} DESC` : "";
  const effectiveLimit = draft.viewChoice === "record" ? 1 : limit;
  return ["SELECT", selectedCols, "FROM", tableRef, whereClause, orderSql, `LIMIT ${effectiveLimit}`].filter(Boolean).join(" ");
}

function buildChartSql(
  draft: VisualPanelDraft,
  tableRef: string,
  whereClause: string,
  dialect: SqlDialect,
): { sql: string; xAlias: string | undefined; yAliases: string[]; seriesAlias: string | undefined } {
  const { expr: yExpr, alias: yAlias } = aggregateExpr(draft.aggregation, draft.measureColumn, dialect);
  const ySelects = [`${yExpr} AS ${quoteIdent(yAlias, dialect)}`];
  const yAliases = [yAlias];
  const limit = Math.max(1, Math.min(500, draft.rowLimit || 50));

  if (draft.viewChoice === "stat" || draft.viewChoice === "gauge") {
    if (draft.viewChoice === "stat" && draft.dateFilterColumn) {
      const bucket = timeBucketExpr(
        quoteIdent(draft.dateFilterColumn, dialect),
        draft.timeGrain === "raw" ? "day" : draft.timeGrain,
        dialect,
      );
      const xAlias = "period";
      const sql = [
        `SELECT ${bucket} AS ${quoteIdent(xAlias, dialect)}, ${ySelects[0]}`,
        `FROM ${tableRef}`,
        whereClause,
        `GROUP BY 1 ORDER BY 1 ASC LIMIT ${limit}`,
      ]
        .filter(Boolean)
        .join(" ");
      return { sql, xAlias: undefined, yAliases, seriesAlias: undefined };
    }
    const sql = [`SELECT ${ySelects[0]}`, `FROM ${tableRef}`, whereClause].filter(Boolean).join(" ");
    return { sql, xAlias: undefined, yAliases, seriesAlias: undefined };
  }

  const xCol = draft.xColumn;
  if (!xCol) {
    const sql = [`SELECT ${ySelects[0]}`, `FROM ${tableRef}`, whereClause].filter(Boolean).join(" ");
    return { sql, xAlias: undefined, yAliases, seriesAlias: undefined };
  }

  const xAlias = xCol;
  const xExpr = timeBucketExpr(quoteIdent(xCol, dialect), draft.timeGrain, dialect);
  const selectParts = [`${xExpr} AS ${quoteIdent(xAlias, dialect)}`];
  const groupPositions = ["1"];
  let seriesAlias: string | undefined;

  if (draft.seriesColumn && draft.seriesColumn !== xCol) {
    seriesAlias = draft.seriesColumn;
    selectParts.push(quoteIdent(seriesAlias, dialect));
    groupPositions.push("2");
  } else if (draft.secondaryAggregation && isChartChoice(draft.viewChoice) && !CHART_TYPES[draft.viewChoice].singleValueField) {
    const sec = aggregateExpr(draft.secondaryAggregation, draft.secondaryMeasureColumn, dialect);
    const secAlias = sec.alias === yAlias ? `${sec.alias}_2` : sec.alias;
    ySelects.push(`${sec.expr} AS ${quoteIdent(secAlias, dialect)}`);
    yAliases.push(secAlias);
  }
  selectParts.push(...ySelects);

  const isTemporalBucket = draft.timeGrain !== "raw";
  const orderBy = isTemporalBucket ? "ORDER BY 1 ASC" : `ORDER BY ${quoteIdent(yAlias, dialect)} DESC`;
  const effectiveLimit = draft.viewChoice === "pie" || draft.viewChoice === "donut" ? Math.min(8, limit) : limit;
  const sql = [
    `SELECT ${selectParts.join(", ")}`,
    `FROM ${tableRef}`,
    whereClause,
    `GROUP BY ${groupPositions.join(", ")}`,
    orderBy,
    `LIMIT ${effectiveLimit}`,
  ]
    .filter(Boolean)
    .join(" ");

  return { sql, xAlias, yAliases, seriesAlias };
}

function buildView(draft: VisualPanelDraft, xAlias: string | undefined, yAliases: string[], seriesAlias: string | undefined): BlockView {
  if (isChartChoice(draft.viewChoice)) {
    const meta = CHART_TYPES[draft.viewChoice];
    const supportsThresholds = draft.viewChoice === "stat" || draft.viewChoice === "gauge";
    const hasThreshold =
      supportsThresholds && draft.thresholds && (draft.thresholds.warn !== undefined || draft.thresholds.crit !== undefined);
    return {
      kind: "chart",
      chartType: draft.viewChoice,
      ...(meta.needsXField && xAlias ? { xField: xAlias } : {}),
      yFields: meta.singleValueField ? yAliases.slice(0, 1) : yAliases,
      ...(seriesAlias ? { seriesField: seriesAlias } : {}),
      ...(hasThreshold ? { thresholds: draft.thresholds } : {}),
    };
  }
  switch (draft.viewChoice) {
    case "table":
      return { kind: "table", ...(draft.tableColumns && draft.tableColumns.length > 0 ? { columns: draft.tableColumns } : {}) };
    case "kanban":
      return {
        kind: "kanban",
        groupBy: draft.kanbanGroupBy || draft.xColumn || "",
        ...(draft.kanbanTitleField ? { titleField: draft.kanbanTitleField } : {}),
        ...(draft.kanbanKeyField ? { keyField: draft.kanbanKeyField } : {}),
      };
    case "gallery":
      return {
        kind: "gallery",
        ...(draft.galleryTitleField ? { titleField: draft.galleryTitleField } : {}),
        ...(draft.galleryImageField ? { imageField: draft.galleryImageField } : {}),
        fields: draft.galleryFields,
      };
    case "record":
      return {
        kind: "record",
        ...(draft.recordTitleField ? { titleField: draft.recordTitleField } : {}),
        ...(draft.recordSubtitleField ? { subtitleField: draft.recordSubtitleField } : {}),
        ...(draft.recordImageField ? { imageField: draft.recordImageField } : {}),
      };
  }
}

/** Compiles a visual panel draft into a schema-valid Lizard BlockSpec. */
export function buildPanelBlockSpec(draft: VisualPanelDraft): BlockSpec {
  const { target, dialect } = resolveTableQueryTarget(draft.target);
  const tableRef = qualifyTableRef(draft.target);
  const whereClause = buildWhereClause(draft, dialect);

  let sql: string;
  let xAlias: string | undefined;
  let yAliases = ["value"];
  let seriesAlias: string | undefined;

  if (isChartChoice(draft.viewChoice)) {
    const built = buildChartSql(draft, tableRef, whereClause, dialect);
    sql = built.sql;
    xAlias = built.xAlias;
    yAliases = built.yAliases;
    seriesAlias = built.seriesAlias;
  } else {
    sql = buildOperationalSql(draft, tableRef, whereClause, dialect);
  }

  const query: QuerySpec = {
    target,
    connections: [draft.target.connection],
    sql: draft.customSql?.trim() ? draft.customSql.trim() : sql,
    dialect,
  };

  const view = buildView(draft, xAlias, yAliases, seriesAlias);
  const canLink = !isChartChoice(draft.viewChoice) && draft.viewChoice !== "record" && !!draft.linkToKeyColumn;

  return {
    title: draft.title.trim() || "Untitled panel",
    query,
    view,
    ...(canLink && draft.linkToKeyColumn
      ? {
          linkTo: {
            connection: draft.target.connection,
            ...(supportsSchemas(draft.target.engine) ? { schema: draft.target.schema } : {}),
            table: draft.target.table,
            keyField: draft.linkToKeyColumn,
            keyColumn: draft.linkToKeyColumn,
          },
        }
      : {}),
    ...(draft.cacheSeconds !== undefined ? { cacheSeconds: draft.cacheSeconds } : {}),
  };
}

/** Builds a query-backed Select, Autocomplete, or Text DashboardVariable from a table column. */
export function buildVariableFromColumn(args: {
  target: TableTarget;
  column: string;
  label: string;
  kind: "select" | "autocomplete" | "text";
  multi?: boolean;
  existingNames: Set<string>;
}): DashboardVariable {
  const baseName = slugify(args.label || args.column) || "filter";
  let name = /^[a-zA-Z]/.test(baseName) ? baseName : `f_${baseName}`;
  if (name === "datetime" || name === "q") name = `filter_${name}`;
  let suffix = 2;
  while (args.existingNames.has(name)) {
    name = `${baseName}_${suffix++}`;
  }

  if (args.kind === "text") {
    return { name, label: args.label || args.column, type: "text", value: "" };
  }

  const { target, dialect } = resolveTableQueryTarget(args.target);
  const tableRef = qualifyTableRef(args.target);
  const col = quoteIdent(args.column, dialect);

  if (args.kind === "autocomplete") {
    const searchPredicate = dialect === "mysql" ? `CAST(${col} AS CHAR) LIKE '%\${q}%'` : `CAST(${col} AS VARCHAR) ILIKE '%\${q}%'`;
    return {
      name,
      label: args.label || args.column,
      type: "autocomplete",
      target,
      connections: [args.target.connection],
      sql: `SELECT DISTINCT ${col} AS value, ${col} AS label FROM ${tableRef} [[WHERE ${searchPredicate}]] ORDER BY 1 LIMIT 50`,
      dialect,
      valueField: "value",
      labelField: "label",
      value: "",
      allowEmpty: true,
      limit: 50,
    };
  }

  return {
    name,
    label: args.label || args.column,
    type: "select",
    source: {
      kind: "query",
      target,
      connections: [args.target.connection],
      sql: `SELECT DISTINCT ${col} AS value, ${col} AS label FROM ${tableRef} WHERE ${col} IS NOT NULL ORDER BY 1 LIMIT 100`,
      dialect,
      valueField: "value",
      labelField: "label",
    },
    value: "",
    multi: args.multi ?? false,
    includeAll: args.multi ?? false,
    allowEmpty: true,
    values: args.multi ? ["$__all"] : [],
  };
}

/** Packs visual panel drafts and optional row sections into a valid DashboardExport v1 payload. */
export function buildDashboardExportPayload(input: DashboardBuilderPayloadInput): DashboardExport {
  const rowIndexById = new Map(input.rows.map((r, i) => [r.id, i]));
  const ungrouped = input.panels.filter((p) => !p.rowGroup || !rowIndexById.has(p.rowGroup));
  const grouped = input.rows.map((row) => ({
    row,
    panels: input.panels.filter((p) => p.rowGroup === row.id),
  }));

  const panelsOut: PanelExport[] = [];
  const rowsOut: RowExport[] = [];
  let yCursor = 0;

  if (ungrouped.length > 0) {
    const packed = packPanels(ungrouped.map((p) => ({ w: p.w, h: p.h })));
    ungrouped.forEach((p, idx) => {
      const pos = packed[idx]!;
      panelsOut.push({ x: pos.x, y: pos.y + yCursor, w: pos.w, h: pos.h, spec: buildPanelBlockSpec(p) });
    });
    yCursor = packed.reduce((m, pos) => Math.max(m, pos.y + pos.h), yCursor);
  }

  grouped.forEach(({ row, panels }, rIdx) => {
    rowsOut.push({ title: row.title.trim() || "Section", y: yCursor, collapsed: row.collapsed });
    yCursor += 1;
    if (panels.length === 0) return;
    const packed = packPanels(panels.map((p) => ({ w: p.w, h: p.h })));
    panels.forEach((p, idx) => {
      const pos = packed[idx]!;
      panelsOut.push({
        x: pos.x,
        y: pos.y + yCursor,
        w: pos.w,
        h: pos.h,
        row: rIdx,
        spec: buildPanelBlockSpec(p),
      });
    });
    yCursor += packed.reduce((m, pos) => Math.max(m, pos.y + pos.h), 0);
  });

  const usesDatetime = panelsOut.some((p) => p.spec.query.sql.includes("${datetime."));
  const showDatetime = input.showDatetime || usesDatetime;

  return {
    version: 1,
    name: input.name.trim() || "Custom dashboard",
    refreshSeconds: input.refreshSeconds,
    showDatetime,
    ...(showDatetime ? { datetimeDefault: input.datetimeDefault ?? toTimeRange(DEFAULT_RANGE) } : {}),
    variables: input.variables,
    ...(rowsOut.length > 0 ? { rows: rowsOut } : {}),
    panels: panelsOut,
  };
}
