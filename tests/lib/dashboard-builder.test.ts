import { describe, expect, test } from "vitest";
import { parseDashboardExport } from "@/lib/dashboard-export";
import { blockSpecSchema } from "@/lib/schemas/block-spec";
import { dashboardVariableSchema } from "@/lib/schemas/dashboard";
import {
  aggregateExpr,
  buildDashboardExportPayload,
  buildPanelBlockSpec,
  buildVariableFromColumn,
  qualifyTableRef,
  quoteIdent,
  resolveTableQueryTarget,
  timeBucketExpr,
  type TableTarget,
  type VisualPanelDraft,
} from "@/app/(app)/dashboards/build/query-builder";

const PG_ORDERS: TableTarget = {
  connection: "orders_service",
  engine: "postgres",
  database: "orders_service",
  schema: "public",
  table: "orders",
};

const MYSQL_TICKETS: TableTarget = {
  connection: "support_service",
  engine: "mysql",
  database: "support_service",
  schema: "support_service",
  table: "tickets",
};

const MONGO_EVENTS: TableTarget = {
  connection: "events_service",
  engine: "mongo",
  database: "events_service",
  schema: "events_service",
  table: "page_views",
};

function baseDraft(overrides: Partial<VisualPanelDraft> = {}): VisualPanelDraft {
  return {
    id: "p1",
    title: "Orders panel",
    target: PG_ORDERS,
    viewChoice: "bar",
    aggregation: "count_all",
    timeGrain: "raw",
    filterBindings: [],
    galleryFields: [],
    rowLimit: 50,
    w: 6,
    h: 8,
    ...overrides,
  };
}

describe("dashboard query-builder", () => {
  test("quotes identifiers and qualifies table refs per engine", () => {
    expect(quoteIdent('bad"col', "postgres")).toBe('"bad""col"');
    expect(quoteIdent("bad`col", "mysql")).toBe("`bad``col`");

    expect(qualifyTableRef(PG_ORDERS)).toBe('"public"."orders"');
    expect(qualifyTableRef(MYSQL_TICKETS)).toBe("`tickets`");
    expect(qualifyTableRef(MONGO_EVENTS)).toBe('"events_service"."events_service"."page_views"');

    expect(resolveTableQueryTarget(PG_ORDERS)).toEqual({ target: "single", dialect: "postgres" });
    expect(resolveTableQueryTarget(MONGO_EVENTS)).toEqual({ target: "federated", dialect: "duckdb" });
  });

  test("generates dialect-specific time buckets and aggregations", () => {
    expect(timeBucketExpr('"created_at"', "day", "postgres")).toBe("date_trunc('day', \"created_at\")");
    expect(timeBucketExpr("`created_at`", "day", "mysql")).toBe("DATE(`created_at`)");
    expect(timeBucketExpr("`created_at`", "month", "mysql")).toBe("DATE_FORMAT(`created_at`, '%Y-%m-01')");

    expect(aggregateExpr("count_all", undefined, "postgres")).toEqual({ expr: "COUNT(*)", alias: "count" });
    expect(aggregateExpr("sum", "total_cents", "postgres")).toEqual({ expr: 'SUM("total_cents")', alias: "sum_total_cents" });
    expect(aggregateExpr("count_distinct", "customer_id", "mysql")).toEqual({
      expr: "COUNT(DISTINCT `customer_id`)",
      alias: "distinct_customer_id",
    });
  });

  test("builds stat card with sparkline date series, thresholds, and optional variable filters", () => {
    const spec = buildPanelBlockSpec(
      baseDraft({
        title: "Daily Revenue",
        viewChoice: "stat",
        aggregation: "sum",
        measureColumn: "total_cents",
        dateFilterColumn: "created_at",
        timeGrain: "day",
        thresholds: { warn: 5000, crit: 1000, highIsBad: false },
        filterBindings: [
          { column: "status", variableName: "status", multi: true },
          { column: "country", variableName: "country", multi: false },
        ],
      }),
    );

    expect(() => blockSpecSchema.parse(spec)).not.toThrow();
    expect(spec.view).toEqual({
      kind: "chart",
      chartType: "stat",
      yFields: ["sum_total_cents"],
      thresholds: { warn: 5000, crit: 1000, highIsBad: false },
    });
    expect(spec.query.sql).toContain("BETWEEN '${datetime.from}' AND '${datetime.to}'");
    expect(spec.query.sql).toContain('[[AND "status" IN (${status})]]');
    expect(spec.query.sql).toContain("[[AND \"country\" = '${country}']]");
    expect(spec.query.sql).toContain('date_trunc(\'day\', "created_at") AS "period"');
  });

  test("builds operational views (table, kanban, gallery, record) and linkTo targets", () => {
    const tableSpec = buildPanelBlockSpec(
      baseDraft({
        viewChoice: "table",
        tableColumns: ["id", "status", "total_cents"],
        linkToKeyColumn: "id",
      }),
    );
    expect(() => blockSpecSchema.parse(tableSpec)).not.toThrow();
    expect(tableSpec.linkTo).toEqual({
      connection: "orders_service",
      schema: "public",
      table: "orders",
      keyField: "id",
      keyColumn: "id",
    });

    const kanbanSpec = buildPanelBlockSpec(
      baseDraft({
        target: MYSQL_TICKETS,
        viewChoice: "kanban",
        kanbanGroupBy: "status",
        kanbanTitleField: "subject",
        kanbanKeyField: "id",
        linkToKeyColumn: "id",
      }),
    );
    expect(() => blockSpecSchema.parse(kanbanSpec)).not.toThrow();
    expect(kanbanSpec.linkTo?.schema).toBeUndefined();

    const gallerySpec = buildPanelBlockSpec(
      baseDraft({
        viewChoice: "gallery",
        galleryTitleField: "name",
        galleryImageField: "avatar_url",
        galleryFields: ["email", "country"],
      }),
    );
    expect(() => blockSpecSchema.parse(gallerySpec)).not.toThrow();

    const recordSpec = buildPanelBlockSpec(
      baseDraft({
        viewChoice: "record",
        recordTitleField: "id",
        recordSubtitleField: "status",
        recordImageField: "avatar_url",
      }),
    );
    expect(() => blockSpecSchema.parse(recordSpec)).not.toThrow();
    expect(recordSpec.query.sql).toContain("LIMIT 1");
    expect(recordSpec.linkTo).toBeUndefined();
  });

  test("supports dual measures on axis charts and server cacheSeconds", () => {
    const dualLine = buildPanelBlockSpec(
      baseDraft({
        viewChoice: "line",
        xColumn: "created_at",
        timeGrain: "day",
        aggregation: "sum",
        measureColumn: "total_cents",
        secondaryAggregation: "count_all",
        cacheSeconds: 120,
      }),
    );
    expect(() => blockSpecSchema.parse(dualLine)).not.toThrow();
    expect(dualLine.cacheSeconds).toBe(120);
    expect(dualLine.view).toEqual({
      kind: "chart",
      chartType: "line",
      xField: "created_at",
      yFields: ["sum_total_cents", "count"],
    });
    expect(dualLine.query.sql).toContain('SUM("total_cents") AS "sum_total_cents", COUNT(*) AS "count"');
  });

  test("promotes table columns to deduplicated query variables", () => {
    const existing = new Set(["status"]);
    const selectVar = buildVariableFromColumn({
      target: PG_ORDERS,
      column: "status",
      label: "Status",
      kind: "select",
      multi: true,
      existingNames: existing,
    });
    expect(() => dashboardVariableSchema.parse(selectVar)).not.toThrow();
    expect(selectVar.name).toBe("status_2");
    expect(selectVar.type).toBe("select");

    const autoVar = buildVariableFromColumn({
      target: MYSQL_TICKETS,
      column: "subject",
      label: "Subject",
      kind: "autocomplete",
      existingNames: existing,
    });
    expect(() => dashboardVariableSchema.parse(autoVar)).not.toThrow();
    expect(autoVar.type).toBe("autocomplete");
    if (autoVar.type === "autocomplete") {
      expect(autoVar.sql).toContain("LIKE '%${q}%'");
    }
  });

  test("builds a complete DashboardExport v1 payload with rows and packed layout", () => {
    const row1 = { id: "row-kpi", title: "KPIs", collapsed: false };
    const row2 = { id: "row-trends", title: "Trends", collapsed: false };
    const vStatus = buildVariableFromColumn({
      target: PG_ORDERS,
      column: "status",
      label: "Order status",
      kind: "select",
      multi: true,
      existingNames: new Set(),
    });

    const payload = buildDashboardExportPayload({
      name: "Custom Commerce",
      refreshSeconds: 60,
      showDatetime: false,
      datetimeDefault: { from: "now-30d", to: "now" },
      variables: [vStatus],
      rows: [row1, row2],
      panels: [
        baseDraft({ id: "p1", title: "Revenue", viewChoice: "stat", w: 4, h: 4, rowGroup: row1.id, dateFilterColumn: "created_at" }),
        baseDraft({ id: "p2", title: "Orders", viewChoice: "stat", w: 4, h: 4, rowGroup: row1.id }),
        baseDraft({
          id: "p3",
          title: "By Day",
          viewChoice: "line",
          xColumn: "created_at",
          timeGrain: "day",
          w: 12,
          h: 8,
          rowGroup: row2.id,
        }),
      ],
    });

    const parsed = parseDashboardExport(JSON.stringify(payload));
    expect(parsed.showDatetime).toBe(true);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.panels).toHaveLength(3);
    expect(parsed.panels[0]?.row).toBe(0);
    expect(parsed.panels[0]?.y).toBe(1);
    expect(parsed.panels[2]?.row).toBe(1);
    expect(parsed.panels[2]?.y).toBe(6);
    for (const p of parsed.panels) {
      expect(() => blockSpecSchema.parse(p.spec)).not.toThrow();
    }
  });
});
