import { describe, expect, test } from "vitest";
import { parseDashboardExport } from "@/lib/dashboard-export";
import { blockSpecSchema } from "@/lib/schemas/block-spec";
import { dashboardVariableSchema } from "@/lib/schemas/dashboard";
import { CHART_TYPES } from "@/lib/types";
import { ALL_VISUALIZATION_EXAMPLES, SAMPLE_DASHBOARDS } from "@/app/(app)/dashboards/samples/sample-data";

describe("sample dashboards & visualizations", () => {
  test("covers all 12 chart types and 4 operational block views", () => {
    const ids = new Set(ALL_VISUALIZATION_EXAMPLES.map((v) => v.id));
    for (const chartType of Object.keys(CHART_TYPES)) {
      expect(ids.has(chartType)).toBe(true);
    }
    for (const viewKind of ["table", "kanban", "gallery", "record"]) {
      expect(ids.has(viewKind)).toBe(true);
    }
  });

  test("all visualization specs satisfy blockSpecSchema", () => {
    for (const viz of ALL_VISUALIZATION_EXAMPLES) {
      expect(() => blockSpecSchema.parse(viz.spec)).not.toThrow();
    }
  });

  test("all sample dashboard exports satisfy parseDashboardExport, blockSpecSchema, and dashboardVariableSchema", () => {
    for (const sample of SAMPLE_DASHBOARDS) {
      const json = JSON.stringify(sample.exportData);
      const parsed = parseDashboardExport(json);
      expect(parsed.panels.length).toBe(sample.results.length);
      for (const variable of parsed.variables) {
        expect(() => dashboardVariableSchema.parse(variable)).not.toThrow();
      }
      for (const panel of parsed.panels) {
        expect(() => blockSpecSchema.parse(panel.spec)).not.toThrow();
        expect(panel.x + panel.w).toBeLessThanOrEqual(12);
        expect(panel.h).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
