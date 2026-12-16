"use client";

import { useEffect, useMemo, useState } from "react";
import { Code2, Play, Plus, Sparkles, Wand2 } from "lucide-react";
import { toast } from "sonner";
import type { BlockSpec, ChartType, ColumnInfo, DashboardVariable, QueryResult, TableInfo } from "@/lib/types";
import { CHART_TYPES, singleSchemaName, supportsSchemas } from "@/lib/types";
import { effectiveKey } from "@/lib/introspect/heuristics";
import { substituteVariables } from "@/lib/dashboard-variables";
import { request } from "@/lib/request";
import { isAbortError } from "@/lib/errors";
import { useAction } from "@/hooks/action";
import { Button } from "@/components/ui/button";
import { Button as AsyncButton } from "@/components/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { DataSelect } from "@/components/ui/data-select";
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from "@/components/ui/combobox";
import { ConnectionPicker, type ConnectionOption } from "@/components/connections/connection-picker";
import { useConnection } from "@/components/connections/use-connections";
import { useConnectionSchemas } from "@/components/browse/use-connection-schemas";
import { useSchemaMeta } from "@/components/browse/use-table-meta";
import { ColumnsSelect } from "@/components/browse/columns-select";
import { ChartTypeSelect } from "@/components/charts/chart-type-select";
import { BlockRenderer } from "@/components/charts/block-renderer";
import { VariableValueControl } from "@/components/charts/variable-controls";
import { SqlCode, SqlEditor } from "@/components/ui/sql-editor";
import {
  AGGREGATION_OPTIONS,
  TIME_GRAIN_OPTIONS,
  buildPanelBlockSpec,
  resolveTableQueryTarget,
  type AggregationOp,
  type PanelViewChoice,
  type RowSectionDraft,
  type TableTarget,
  type VisualPanelDraft,
} from "./query-builder";

const TEMPORAL_TYPE_RE = /date|time/i;
const NUMERIC_TYPE_RE = /int|numeric|double|real|float|decimal|bigint|smallint/i;
const WIDTH_OPTIONS = [
  { value: 3, label: "1/4 (3 cols)" },
  { value: 4, label: "1/3 (4 cols)" },
  { value: 6, label: "1/2 (6 cols)" },
  { value: 8, label: "2/3 (8 cols)" },
  { value: 12, label: "Full (12 cols)" },
];
const HEIGHT_OPTIONS = [
  { value: 4, label: "Compact (4)" },
  { value: 6, label: "Medium (6)" },
  { value: 8, label: "Standard (8)" },
  { value: 10, label: "Tall (10)" },
];

const NON_CHART_CHOICES: { value: Exclude<PanelViewChoice, ChartType>; label: string }[] = [
  { value: "table", label: "Table" },
  { value: "kanban", label: "Kanban" },
  { value: "gallery", label: "Gallery" },
  { value: "record", label: "Details" },
];

function defaultSizeFor(choice: PanelViewChoice): { w: number; h: number } {
  if (choice === "stat" || choice === "gauge") return { w: 4, h: 4 };
  if (choice === "table" || choice === "kanban") return { w: 12, h: 8 };
  return { w: 6, h: 8 };
}

function isChart(choice: PanelViewChoice): choice is ChartType {
  return choice in CHART_TYPES;
}

function suggestColumnDefaults(table: TableInfo): Partial<VisualPanelDraft> {
  const cols = table.columns;
  const dateCol = cols.find((c) => TEMPORAL_TYPE_RE.test(c.dataType))?.name;
  const numCol = cols.find((c) => NUMERIC_TYPE_RE.test(c.dataType) && !/^(.*_)?id$/i.test(c.name))?.name;
  const catCol = cols.find(
    (c) => !TEMPORAL_TYPE_RE.test(c.dataType) && !NUMERIC_TYPE_RE.test(c.dataType) && !/^(.*_)?id$/i.test(c.name),
  )?.name;
  const keyCol = effectiveKey(table)[0] ?? cols[0]?.name;
  const imgCol = cols.find((c) => /(image|avatar|photo|pic|url)/i.test(c.name))?.name;
  return {
    measureColumn: numCol,
    xColumn: dateCol ?? catCol ?? cols[0]?.name,
    timeGrain: dateCol ? "day" : "raw",
    dateFilterColumn: dateCol,
    kanbanGroupBy: catCol,
    kanbanTitleField: catCol ?? cols[0]?.name,
    kanbanKeyField: keyCol,
    galleryTitleField: catCol ?? cols[0]?.name,
    galleryImageField: imgCol,
    galleryFields: cols
      .filter((c) => c.name !== catCol && c.name !== imgCol)
      .slice(0, 3)
      .map((c) => c.name),
    recordTitleField: catCol ?? cols[0]?.name,
    recordImageField: imgCol,
    linkToKeyColumn: keyCol,
  };
}

export function createBlankPanelDraft(id: string): VisualPanelDraft {
  return {
    id,
    title: "New panel",
    target: { connection: "", engine: "postgres", database: "", schema: "public", table: "" },
    viewChoice: "bar",
    aggregation: "count_all",
    timeGrain: "raw",
    filterBindings: [],
    galleryFields: [],
    rowLimit: 50,
    w: 6,
    h: 8,
  };
}

export interface PanelBuilderCardProps {
  draft: VisualPanelDraft;
  editing: boolean;
  variables: DashboardVariable[];
  datetime: DashboardVariable;
  rows: RowSectionDraft[];
  onChange(next: VisualPanelDraft): void;
  onCommit(): void;
  onCancelEdit(): void;
  onPromoteFilter(target: TableTarget, column: string, kind: "select" | "autocomplete" | "text", multi: boolean): string;
}

export function PanelBuilderCard({
  draft,
  editing,
  variables,
  datetime,
  rows,
  onChange,
  onCommit,
  onCancelEdit,
  onPromoteFilter,
}: PanelBuilderCardProps) {
  const [showSql, setShowSql] = useState(false);
  const [preview, setPreview] = useState<{ result?: QueryResult; error?: string; spec?: BlockSpec }>({});
  const [previewVarPatches, setPreviewVarPatches] = useState<Record<string, Partial<DashboardVariable>>>({});
  const [previewDatetimePatch, setPreviewDatetimePatch] = useState<Partial<DashboardVariable>>({});
  const [filterColToAdd, setFilterColToAdd] = useState<ColumnInfo | null>(null);
  const [filterKind, setFilterKind] = useState<"select" | "autocomplete" | "text">("select");
  const [filterMulti, setFilterMulti] = useState(false);

  const { connection: connObj } = useConnection(draft.target.connection || undefined);
  const hasSchema = !!connObj && supportsSchemas(connObj.engine);
  const { schemas } = useConnectionSchemas(hasSchema ? draft.target.connection : undefined);
  const resolvedSchema = hasSchema
    ? draft.target.schema
    : connObj
      ? singleSchemaName({ engine: connObj.engine, database: connObj.database })
      : "";
  const { schemaMeta } = useSchemaMeta(draft.target.connection || undefined, hasSchema ? resolvedSchema || undefined : undefined);

  const tables = schemaMeta?.tables ?? [];
  const selectedTable = tables.find((t) => t.name === draft.target.table);
  const columns = selectedTable?.columns ?? [];
  const colByName = useMemo(() => new Map(columns.map((c) => [c.name, c])), [columns]);

  useEffect(() => {
    if (!hasSchema || schemas.length === 0) return;
    if (!schemas.includes(draft.target.schema)) {
      const preferred = schemas.includes("public") ? "public" : schemas[0]!;
      onChange({ ...draft, target: { ...draft.target, schema: preferred, table: "" } });
    }
  }, [hasSchema, schemas, draft.target.schema]);

  const compiledSpec = useMemo(() => (draft.target.connection && draft.target.table ? buildPanelBlockSpec(draft) : null), [draft]);
  const effectivePreviewVars = useMemo(
    () => variables.map((v) => ({ ...v, ...(previewVarPatches[v.name] ?? {}) }) as DashboardVariable),
    [variables, previewVarPatches],
  );
  const effectivePreviewDatetime = useMemo(
    () => ({ ...datetime, ...previewDatetimePatch }) as DashboardVariable,
    [datetime, previewDatetimePatch],
  );

  const runPreview = useAction(async (_arg: undefined, signal) => {
    if (!compiledSpec) return;
    setPreview({});
    try {
      const sql = substituteVariables(
        compiledSpec.query.sql,
        [...effectivePreviewVars, effectivePreviewDatetime],
        compiledSpec.query.dialect,
      );
      const result = await request.post<QueryResult>("/api/query", { ...compiledSpec.query, sql, maxRows: draft.rowLimit }, { signal });
      setPreview({ result, spec: compiledSpec });
    } catch (e) {
      if (isAbortError(e)) return;
      setPreview({ error: e instanceof Error ? e.message : String(e), spec: compiledSpec });
    }
  });

  const patchTarget = (patch: Partial<TableTarget>) => {
    onChange({ ...draft, target: { ...draft.target, ...patch }, customSql: undefined });
    setPreview({});
  };

  const selectConnection = (conn: ConnectionOption | null) => {
    if (!conn) {
      patchTarget({ connection: "", engine: "postgres", database: "", schema: "", table: "" });
      return;
    }
    const defaultSchema = supportsSchemas(conn.engine) ? "public" : singleSchemaName({ engine: conn.engine, database: conn.database });
    onChange({
      ...draft,
      target: { connection: conn.name, engine: conn.engine, database: conn.database, schema: defaultSchema, table: "" },
      filterBindings: [],
      customSql: undefined,
    });
    setPreview({});
  };

  const selectTable = (tableName: string | null) => {
    const table = tables.find((t) => t.name === tableName);
    if (!table) return;
    const defaults = suggestColumnDefaults(table);
    onChange({
      ...draft,
      ...defaults,
      title: draft.title === "New panel" ? table.name.replaceAll("_", " ") : draft.title,
      target: { ...draft.target, schema: resolvedSchema, table: table.name },
      filterBindings: [],
      customSql: undefined,
    });
    setPreview({});
  };

  const setViewChoice = (choice: PanelViewChoice) => {
    const size = defaultSizeFor(choice);
    onChange({ ...draft, viewChoice: choice, w: size.w, h: size.h, customSql: undefined });
  };

  const addFilterFromColumn = () => {
    if (!filterColToAdd || !draft.target.table) return;
    const varName = onPromoteFilter(
      { ...draft.target, schema: resolvedSchema },
      filterColToAdd.name,
      filterKind,
      filterKind === "select" ? filterMulti : false,
    );
    const alreadyBound = draft.filterBindings.some((b) => b.variableName === varName);
    if (!alreadyBound) {
      onChange({
        ...draft,
        filterBindings: [
          ...draft.filterBindings,
          { column: filterColToAdd.name, variableName: varName, multi: filterKind === "select" ? filterMulti : false },
        ],
      });
    }
    setFilterColToAdd(null);
    toast(`Linked filter \${${varName}} to this panel`);
  };

  const toggleBinding = (v: DashboardVariable, col: string) => {
    const exists = draft.filterBindings.some((b) => b.variableName === v.name);
    const multi = v.type === "select" && !!v.multi;
    onChange({
      ...draft,
      filterBindings: exists
        ? draft.filterBindings.filter((b) => b.variableName !== v.name)
        : [...draft.filterBindings, { column: col, variableName: v.name, multi }],
    });
  };

  const chartMeta = isChart(draft.viewChoice) ? CHART_TYPES[draft.viewChoice] : null;
  const canSubmit = !!draft.target.connection && !!draft.target.table && (draft.viewChoice !== "kanban" || !!draft.kanbanGroupBy);

  return (
    <Card>
      <CardContent className="p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wand2 className="size-4" style={{ color: "var(--primary)" }} />
            <h2 className="text-[14px] font-semibold">{editing ? "Edit panel" : "Add a panel"}</h2>
          </div>
          <div className="flex items-center gap-2">
            {compiledSpec && (
              <Button variant="ghost" size="sm" onClick={() => setShowSql((s) => !s)}>
                <Code2 className="size-3.5" /> {showSql ? "Hide SQL" : "Inspect / edit SQL"}
              </Button>
            )}
            {compiledSpec && (
              <AsyncButton variant="secondary" size="sm" onClick={() => runPreview(undefined)}>
                <Play className="size-3.5" /> Test &amp; preview
              </AsyncButton>
            )}
          </div>
        </div>

        {/* Source: Connection -> Schema -> Table + Panel Title */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="label">Panel title</label>
            <Input value={draft.title} onChange={(e) => onChange({ ...draft, title: e.target.value })} placeholder="e.g. Revenue by day" />
          </div>
          <div>
            <label className="label">Connection</label>
            <ConnectionPicker
              value={connObj}
              onChange={selectConnection}
              placeholder="Choose database…"
              clearable={false}
              className="w-full"
            />
          </div>
          {hasSchema && (
            <div>
              <label className="label">Schema</label>
              <DataSelect
                items={schemas}
                value={schemas.find((s) => s === draft.target.schema) ?? null}
                onChange={(s) => patchTarget({ schema: s ?? "", table: "" })}
                getValue={(s) => s}
                getLabel={(s) => s}
                placeholder="Select schema…"
                className="w-full"
              />
            </div>
          )}
          <div>
            <label className="label">Table / collection</label>
            <Combobox
              items={tables.map((t) => t.name)}
              value={draft.target.table || null}
              onValueChange={selectTable}
              disabled={!draft.target.connection}
            >
              <ComboboxInput placeholder={draft.target.connection ? "Choose table…" : "Pick a connection first"} className="w-full" />
              <ComboboxContent>
                <ComboboxEmpty>No tables found</ComboboxEmpty>
                <ComboboxList>
                  {(t) => (
                    <ComboboxItem key={t} value={t}>
                      {t}
                    </ComboboxItem>
                  )}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
          </div>
        </div>

        {/* Visualization Type Picker */}
        <div className="space-y-2">
          <label className="label">Visualization type</label>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap gap-1.5">
              <Chip active={isChart(draft.viewChoice)} onClick={() => !isChart(draft.viewChoice) && setViewChoice("bar")}>
                Chart
              </Chip>
              {NON_CHART_CHOICES.map((c) => (
                <Chip key={c.value} active={draft.viewChoice === c.value} onClick={() => setViewChoice(c.value)}>
                  {c.label}
                </Chip>
              ))}
            </div>
            {isChart(draft.viewChoice) && (
              <div className="w-56">
                <ChartTypeSelect value={draft.viewChoice} onChange={(chartType) => setViewChoice(chartType)} />
              </div>
            )}
          </div>
        </div>

        {/* Field & Aggregation Configuration */}
        {selectedTable && (
          <div className="panel p-3 space-y-3" style={{ background: "var(--background)" }}>
            {chartMeta ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="label">Metric calculation</label>
                  <DataSelect
                    items={AGGREGATION_OPTIONS}
                    value={AGGREGATION_OPTIONS.find((a) => a.value === draft.aggregation) ?? null}
                    onChange={(a) => a && onChange({ ...draft, aggregation: a.value })}
                    className="w-full"
                  />
                </div>
                {draft.aggregation !== "count_all" && (
                  <div>
                    <label className="label">Metric column</label>
                    <ColumnsSelect
                      items={columns}
                      value={(draft.measureColumn ? colByName.get(draft.measureColumn) : null) ?? null}
                      onChange={(c) => onChange({ ...draft, measureColumn: c?.name })}
                      placeholder="Select column…"
                      className="w-full"
                    />
                  </div>
                )}
                {chartMeta.needsXField && (
                  <div>
                    <label className="label">Group by (X axis)</label>
                    <ColumnsSelect
                      items={columns}
                      value={(draft.xColumn ? colByName.get(draft.xColumn) : null) ?? null}
                      onChange={(c) => {
                        const isTemporal = !!c && TEMPORAL_TYPE_RE.test(c.dataType);
                        onChange({ ...draft, xColumn: c?.name, timeGrain: isTemporal ? "day" : "raw" });
                      }}
                      placeholder="Select column…"
                      className="w-full"
                    />
                  </div>
                )}
                {chartMeta.needsXField && draft.xColumn && (
                  <div>
                    <label className="label">Time bucket</label>
                    <DataSelect
                      items={TIME_GRAIN_OPTIONS}
                      value={TIME_GRAIN_OPTIONS.find((g) => g.value === draft.timeGrain) ?? null}
                      onChange={(g) => g && onChange({ ...draft, timeGrain: g.value })}
                      className="w-full"
                    />
                  </div>
                )}
                {(draft.viewChoice === "heatmap" || (chartMeta.needsXField && !chartMeta.singleValueField)) && (
                  <div>
                    <label className="label">{draft.viewChoice === "heatmap" ? "Y axis category" : "Split series by (optional)"}</label>
                    <ColumnsSelect
                      items={columns.filter((c) => c.name !== draft.xColumn)}
                      value={(draft.seriesColumn ? colByName.get(draft.seriesColumn) : null) ?? null}
                      onChange={(c) =>
                        onChange({
                          ...draft,
                          seriesColumn: c?.name,
                          ...(c ? { secondaryAggregation: undefined, secondaryMeasureColumn: undefined } : {}),
                        })
                      }
                      placeholder="— none —"
                      clearable
                      className="w-full"
                    />
                  </div>
                )}
                {chartMeta.needsXField && !chartMeta.singleValueField && !draft.seriesColumn && (
                  <>
                    <div>
                      <label className="label">2nd metric (optional)</label>
                      <DataSelect
                        items={AGGREGATION_OPTIONS}
                        value={AGGREGATION_OPTIONS.find((a) => a.value === draft.secondaryAggregation) ?? null}
                        onChange={(a) =>
                          onChange({
                            ...draft,
                            secondaryAggregation: a?.value as AggregationOp | undefined,
                            ...(a?.value === "count_all" || !a ? { secondaryMeasureColumn: undefined } : {}),
                          })
                        }
                        clearable
                        placeholder="— none —"
                        className="w-full"
                      />
                    </div>
                    {draft.secondaryAggregation && draft.secondaryAggregation !== "count_all" && (
                      <div>
                        <label className="label">2nd metric column</label>
                        <ColumnsSelect
                          items={columns}
                          value={(draft.secondaryMeasureColumn ? colByName.get(draft.secondaryMeasureColumn) : null) ?? null}
                          onChange={(c) => onChange({ ...draft, secondaryMeasureColumn: c?.name })}
                          placeholder="Select column…"
                          className="w-full"
                        />
                      </div>
                    )}
                  </>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {draft.viewChoice === "kanban" && (
                    <>
                      <div>
                        <label className="label">Group columns by</label>
                        <ColumnsSelect
                          items={columns}
                          value={(draft.kanbanGroupBy ? colByName.get(draft.kanbanGroupBy) : null) ?? null}
                          onChange={(c) => onChange({ ...draft, kanbanGroupBy: c?.name })}
                          className="w-full"
                        />
                      </div>
                      <div>
                        <label className="label">Card title column</label>
                        <ColumnsSelect
                          items={columns}
                          value={(draft.kanbanTitleField ? colByName.get(draft.kanbanTitleField) : null) ?? null}
                          onChange={(c) => onChange({ ...draft, kanbanTitleField: c?.name })}
                          clearable
                          className="w-full"
                        />
                      </div>
                      <div>
                        <label className="label">Row key column</label>
                        <ColumnsSelect
                          items={columns}
                          value={(draft.kanbanKeyField ? colByName.get(draft.kanbanKeyField) : null) ?? null}
                          onChange={(c) => onChange({ ...draft, kanbanKeyField: c?.name })}
                          clearable
                          className="w-full"
                        />
                      </div>
                    </>
                  )}
                  {draft.viewChoice === "gallery" && (
                    <>
                      <div>
                        <label className="label">Card title column</label>
                        <ColumnsSelect
                          items={columns}
                          value={(draft.galleryTitleField ? colByName.get(draft.galleryTitleField) : null) ?? null}
                          onChange={(c) => onChange({ ...draft, galleryTitleField: c?.name })}
                          clearable
                          className="w-full"
                        />
                      </div>
                      <div>
                        <label className="label">Image URL column</label>
                        <ColumnsSelect
                          items={columns}
                          value={(draft.galleryImageField ? colByName.get(draft.galleryImageField) : null) ?? null}
                          onChange={(c) => onChange({ ...draft, galleryImageField: c?.name })}
                          placeholder="— none —"
                          clearable
                          className="w-full"
                        />
                      </div>
                    </>
                  )}
                  {draft.viewChoice === "record" && (
                    <>
                      <div>
                        <label className="label">Title column</label>
                        <ColumnsSelect
                          items={columns}
                          value={(draft.recordTitleField ? colByName.get(draft.recordTitleField) : null) ?? null}
                          onChange={(c) => onChange({ ...draft, recordTitleField: c?.name })}
                          clearable
                          className="w-full"
                        />
                      </div>
                      <div>
                        <label className="label">Subtitle column</label>
                        <ColumnsSelect
                          items={columns}
                          value={(draft.recordSubtitleField ? colByName.get(draft.recordSubtitleField) : null) ?? null}
                          onChange={(c) => onChange({ ...draft, recordSubtitleField: c?.name })}
                          clearable
                          className="w-full"
                        />
                      </div>
                      <div>
                        <label className="label">Image URL column</label>
                        <ColumnsSelect
                          items={columns}
                          value={(draft.recordImageField ? colByName.get(draft.recordImageField) : null) ?? null}
                          onChange={(c) => onChange({ ...draft, recordImageField: c?.name })}
                          placeholder="— none —"
                          clearable
                          className="w-full"
                        />
                      </div>
                    </>
                  )}
                  {draft.viewChoice !== "record" && (
                    <div>
                      <label className="label">Drill-down key column (linkTo)</label>
                      <ColumnsSelect
                        items={columns}
                        value={(draft.linkToKeyColumn ? colByName.get(draft.linkToKeyColumn) : null) ?? null}
                        onChange={(c) => onChange({ ...draft, linkToKeyColumn: c?.name })}
                        placeholder="— none —"
                        clearable
                        className="w-full"
                      />
                    </div>
                  )}
                </div>

                {draft.viewChoice === "table" && (
                  <div>
                    <label className="label">Columns to display (leave empty for all)</label>
                    <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto scrollbar-thin p-0.5">
                      {columns.map((c) => {
                        const active = !!draft.tableColumns?.includes(c.name);
                        return (
                          <Badge
                            key={c.name}
                            variant={active ? "default" : "outline"}
                            className={active ? undefined : "bg-muted"}
                            render={
                              <button
                                type="button"
                                onClick={() => {
                                  const curr = draft.tableColumns ?? [];
                                  const next = active ? curr.filter((x) => x !== c.name) : [...curr, c.name];
                                  onChange({ ...draft, tableColumns: next.length > 0 ? next : undefined });
                                }}
                              />
                            }
                          >
                            {c.name}
                          </Badge>
                        );
                      })}
                    </div>
                  </div>
                )}

                {draft.viewChoice === "gallery" && (
                  <div>
                    <label className="label">Fields shown on each card</label>
                    <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto scrollbar-thin p-0.5">
                      {columns.map((c) => {
                        const active = draft.galleryFields.includes(c.name);
                        return (
                          <Badge
                            key={c.name}
                            variant={active ? "default" : "outline"}
                            className={active ? undefined : "bg-muted"}
                            render={
                              <button
                                type="button"
                                onClick={() =>
                                  onChange({
                                    ...draft,
                                    galleryFields: active
                                      ? draft.galleryFields.filter((x) => x !== c.name)
                                      : [...draft.galleryFields, c.name],
                                  })
                                }
                              />
                            }
                          >
                            {c.name}
                          </Badge>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Thresholds for stat / gauge */}
            {(draft.viewChoice === "stat" || draft.viewChoice === "gauge") && (
              <div className="grid gap-3 sm:grid-cols-3 pt-2 border-t border-border items-end">
                <div>
                  <label className="label">Warn threshold</label>
                  <Input
                    type="number"
                    value={draft.thresholds?.warn ?? ""}
                    placeholder="optional"
                    onChange={(e) =>
                      onChange({
                        ...draft,
                        thresholds: {
                          warn: e.target.value === "" ? undefined : Number(e.target.value),
                          crit: draft.thresholds?.crit,
                          highIsBad: draft.thresholds?.highIsBad ?? true,
                        },
                      })
                    }
                  />
                </div>
                <div>
                  <label className="label">Critical threshold</label>
                  <Input
                    type="number"
                    value={draft.thresholds?.crit ?? ""}
                    placeholder="optional"
                    onChange={(e) =>
                      onChange({
                        ...draft,
                        thresholds: {
                          warn: draft.thresholds?.warn,
                          crit: e.target.value === "" ? undefined : Number(e.target.value),
                          highIsBad: draft.thresholds?.highIsBad ?? true,
                        },
                      })
                    }
                  />
                </div>
                <label className="flex items-center gap-2 text-[12.5px] h-8 cursor-pointer select-none">
                  <Switch
                    size="sm"
                    checked={draft.thresholds?.highIsBad ?? true}
                    onCheckedChange={(highIsBad) =>
                      onChange({
                        ...draft,
                        thresholds: { warn: draft.thresholds?.warn, crit: draft.thresholds?.crit, highIsBad },
                      })
                    }
                  />
                  Higher is bad
                </label>
              </div>
            )}

            {/* Date filter, layout, row limit, and cache */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6 pt-2 border-t border-border">
              <div>
                <label className="label">Date range filter column</label>
                <ColumnsSelect
                  items={columns}
                  value={(draft.dateFilterColumn ? colByName.get(draft.dateFilterColumn) : null) ?? null}
                  onChange={(c) => onChange({ ...draft, dateFilterColumn: c?.name })}
                  placeholder="— no date filter —"
                  clearable
                  className="w-full"
                />
              </div>
              <div>
                <label className="label">Width</label>
                <DataSelect
                  items={WIDTH_OPTIONS}
                  value={WIDTH_OPTIONS.find((o) => o.value === draft.w) ?? null}
                  onChange={(o) => o && onChange({ ...draft, w: o.value })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="label">Height</label>
                <DataSelect
                  items={HEIGHT_OPTIONS}
                  value={HEIGHT_OPTIONS.find((o) => o.value === draft.h) ?? null}
                  onChange={(o) => o && onChange({ ...draft, h: o.value })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="label">Row limit</label>
                <Input
                  type="number"
                  min={1}
                  max={500}
                  value={draft.rowLimit}
                  onChange={(e) => onChange({ ...draft, rowLimit: Math.max(1, Number(e.target.value) || 50) })}
                />
              </div>
              <div>
                <label className="label">Server cache (s)</label>
                <Input
                  type="number"
                  min={0}
                  max={3600}
                  value={draft.cacheSeconds ?? ""}
                  placeholder="off"
                  onChange={(e) =>
                    onChange({
                      ...draft,
                      cacheSeconds: e.target.value === "" ? undefined : Math.min(3600, Math.max(0, Number(e.target.value) || 0)),
                    })
                  }
                />
              </div>
              {rows.length > 0 && (
                <div>
                  <label className="label">Section (row)</label>
                  <DataSelect
                    items={rows}
                    value={rows.find((r) => r.id === draft.rowGroup) ?? null}
                    onChange={(r) => onChange({ ...draft, rowGroup: r?.id })}
                    getValue={(r) => r.id}
                    getLabel={(r) => r.title || "Section"}
                    clearable
                    placeholder="— top / ungrouped —"
                    className="w-full"
                  />
                </div>
              )}
            </div>

            {/* Promote any column into an interactive dashboard filter variable */}
            <div className="pt-2 border-t border-border space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11.5px] font-medium" style={{ color: "var(--muted-foreground)" }}>
                  Interactive dashboard filters
                </span>
                {variables.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {variables.map((v) => {
                      const active = draft.filterBindings.some((b) => b.variableName === v.name);
                      const fallbackCol = columns.find((c) => c.name === v.name)?.name ?? draft.xColumn ?? columns[0]?.name ?? v.name;
                      return (
                        <Badge
                          key={v.name}
                          variant={active ? "default" : "outline"}
                          className={active ? undefined : "bg-muted"}
                          render={<button type="button" onClick={() => toggleBinding(v, fallbackCol)} />}
                        >
                          {active ? "✓ " : "+ "}
                          {v.label || v.name} (${`{${v.name}}`})
                        </Badge>
                      );
                    })}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <div className="w-48">
                  <label className="label">Create filter from column</label>
                  <ColumnsSelect
                    items={columns}
                    value={filterColToAdd}
                    onChange={setFilterColToAdd}
                    placeholder="Pick column…"
                    className="w-full"
                  />
                </div>
                <div className="w-36">
                  <label className="label">Control</label>
                  <DataSelect
                    items={[
                      { value: "select", label: "Dropdown" },
                      { value: "autocomplete", label: "Search box" },
                      { value: "text", label: "Text input" },
                    ]}
                    value={{
                      value: filterKind,
                      label: filterKind === "select" ? "Dropdown" : filterKind === "autocomplete" ? "Search box" : "Text input",
                    }}
                    onChange={(o) => o && setFilterKind(o.value as "select" | "autocomplete" | "text")}
                    className="w-full"
                  />
                </div>
                {filterKind === "select" && (
                  <label className="flex items-center gap-1.5 text-[12px] h-8 px-1 cursor-pointer">
                    <Switch size="sm" checked={filterMulti} onCheckedChange={setFilterMulti} />
                    Multi-select
                  </label>
                )}
                <Button variant="secondary" size="sm" disabled={!filterColToAdd} onClick={addFilterFromColumn}>
                  <Sparkles className="size-3.5" /> Add &amp; bind filter
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Test filter values bar for live preview */}
        {compiledSpec && (draft.dateFilterColumn || draft.filterBindings.length > 0) && (
          <div className="flex flex-wrap items-center gap-3 px-3 py-2 rounded-lg border border-border text-[12px]">
            <span className="font-medium" style={{ color: "var(--muted-foreground)" }}>
              Preview filter values:
            </span>
            {draft.dateFilterColumn && (
              <div className="flex items-center gap-1.5">
                <span style={{ color: "var(--muted-foreground-faint)" }}>Date</span>
                <VariableValueControl variable={effectivePreviewDatetime} onChange={setPreviewDatetimePatch} />
              </div>
            )}
            {effectivePreviewVars
              .filter((v) => draft.filterBindings.some((b) => b.variableName === v.name))
              .map((v) => (
                <div key={v.name} className="flex items-center gap-1.5">
                  <span style={{ color: "var(--muted-foreground-faint)" }}>{v.label || v.name}</span>
                  <VariableValueControl
                    variable={v}
                    onChange={(patch) => setPreviewVarPatches((prev) => ({ ...prev, [v.name]: { ...(prev[v.name] ?? {}), ...patch } }))}
                  />
                </div>
              ))}
          </div>
        )}

        {/* SQL inspect & override */}
        {showSql && compiledSpec && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11.5px]" style={{ color: "var(--muted-foreground)" }}>
                Generated SQL ({compiledSpec.query.dialect} · {compiledSpec.query.target})
              </span>
              {draft.customSql !== undefined && (
                <Button variant="ghost" size="xs" onClick={() => onChange({ ...draft, customSql: undefined })}>
                  Reset to auto SQL
                </Button>
              )}
            </div>
            <SqlEditor
              value={draft.customSql ?? compiledSpec.query.sql}
              onChange={(sql) => onChange({ ...draft, customSql: sql })}
              dialect={resolveTableQueryTarget(draft.target).dialect}
              minRows={3}
            />
          </div>
        )}

        {/* Live query preview */}
        {preview.error && (
          <div
            className="rounded-md border px-3 py-2 text-[12.5px]"
            style={{ color: "var(--destructive)", borderColor: "rgba(229,83,75,.4)" }}
          >
            {preview.error}
            {preview.spec && <SqlCode sql={preview.spec.query.sql} className="mt-2 text-[11.5px]" />}
          </div>
        )}
        {preview.result && preview.spec && (
          <div className="panel p-3 h-72 overflow-hidden flex flex-col">
            <div className="text-[11px] font-semibold uppercase tracking-wide mb-2" style={{ color: "var(--muted-foreground-faint)" }}>
              Live preview ({preview.result.rowCount} rows · {preview.result.durationMs} ms)
            </div>
            <div className="flex-1 min-h-0">
              <BlockRenderer spec={{ ...preview.spec, linkTo: undefined }} result={preview.result} height="100%" />
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
          {editing && (
            <Button variant="secondary" size="sm" onClick={onCancelEdit}>
              Cancel edit
            </Button>
          )}
          <Button size="sm" disabled={!canSubmit} onClick={onCommit}>
            <Plus className="size-3.5" /> {editing ? "Update panel" : "Add panel to dashboard"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
