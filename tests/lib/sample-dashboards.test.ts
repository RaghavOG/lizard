import { describe, expect, test } from "vitest";
import { blockSpecSchema } from "@/lib/schemas/block-spec";
import { CHART_TYPES } from "@/lib/types";
import { ALL_VISUALIZATION_EXAMPLES, CLAUDE_SKILL_CONTENT, IDE_DASHBOARD_PROMPT } from "@/app/(app)/dashboards/samples/sample-data";

describe("dashboard visualizations & prompts", () => {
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

  test("IDE prompt and Claude skill strings are present", () => {
    expect(IDE_DASHBOARD_PROMPT).toContain("lizard-dashboard.json");
    expect(CLAUDE_SKILL_CONTENT).toContain("name: lizard-dashboard");
  });
});
