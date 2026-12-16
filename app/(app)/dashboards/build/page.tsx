"use client";

import { useMemo, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Download,
  FileJson,
  LayoutDashboard,
  Pencil,
  Plus,
  Rows3,
  SlidersHorizontal,
  Trash2,
  Variable,
} from "lucide-react";
import type { DashboardVariable } from "@/lib/types";
import { CHART_TYPES } from "@/lib/types";
import type { TimeRange } from "@/lib/date-presets";
import { DEFAULT_RANGE, toTimeRange } from "@/lib/date-presets";
import { defaultDatetimeVariable } from "@/lib/dashboard-variables";
import { copyText } from "@/lib/clipboard";
import { downloadBlob } from "@/lib/csv";
import { request } from "@/lib/request";
import { v7 } from "@/lib/uuid";
import { useAuth } from "@/components/auth-context";
import { usePermission } from "@/hooks/permission";
import { useRequireAccess } from "@/hooks/require-access";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { Button } from "@/components/ui/button";
import { Button as AsyncButton } from "@/components/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { TagsInput } from "@/components/ui/tags-input";
import { AutoRefreshSelect } from "@/components/ui/auto-refresh-select";
import { DatetimeRangePicker } from "@/components/range-pickers";
import { Dialog } from "@/components/dialog";
import { VariableFormCard } from "@/components/charts/variable-form-card";
import { useTags } from "@/components/use-tags";
import { useDashboards } from "@/components/charts/use-dashboards";
import type { TeamOption } from "../../settings/teams-combobox";
import { DashboardShareControl } from "../dashboard-share-control";
import { createDashboardFromExport } from "../create-dashboard-from-export";
import { PanelBuilderCard, createBlankPanelDraft } from "./panel-builder-card";
import {
  buildDashboardExportPayload,
  buildPanelBlockSpec,
  buildVariableFromColumn,
  type RowSectionDraft,
  type TableTarget,
  type VisualPanelDraft,
} from "./query-builder";

function viewChoiceLabel(choice: VisualPanelDraft["viewChoice"]): string {
  if (choice in CHART_TYPES) return CHART_TYPES[choice as keyof typeof CHART_TYPES].label;
  return choice.charAt(0).toUpperCase() + choice.slice(1);
}

export default function CustomDashboardBuilderPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const { loading: authLoading } = useAuth();
  const { canEdit } = usePermission();
  useRequireAccess(canEdit, { loading: authLoading, fallback: "/dashboards" });

  const allTags = useTags();
  const { data: myTeams } = useQuery<TeamOption[]>({
    queryKey: ["teams", "mine"],
    queryFn: ({ signal }) => request<TeamOption[]>("/api/teams", { params: { mine: 1 }, signal }),
  });

  const [name, setName] = useState("My custom dashboard");
  const [tags, setTags] = useState<string[]>([]);
  const [shared, setShared] = useState(true);
  const [teamIds, setTeamIds] = useState<string[]>([]);
  const [refreshSeconds, setRefreshSeconds] = useState<number | null>(null);
  const [showDatetime, setShowDatetime] = useState(true);
  const [datetimeDefault, setDatetimeDefault] = useState<TimeRange>(() => toTimeRange(DEFAULT_RANGE));

  const [variables, setVariables] = useState<DashboardVariable[]>([]);
  const [editingVar, setEditingVar] = useState<number | "new" | null>(null);
  const [rows, setRows] = useState<RowSectionDraft[]>([]);
  const [panels, setPanels] = useState<VisualPanelDraft[]>([]);
  const [activeDraft, setActiveDraft] = useState<VisualPanelDraft>(() => createBlankPanelDraft(v7()));
  const [editingPanelId, setEditingPanelId] = useState<string | null>(null);
  const [showJsonModal, setShowJsonModal] = useState(false);

  const previewDatetime = useMemo(
    () => ({ ...defaultDatetimeVariable(datetimeDefault), from: datetimeDefault.from, to: datetimeDefault.to }),
    [datetimeDefault],
  );

  const exportPayload = useMemo(
    () =>
      buildDashboardExportPayload({
        name,
        refreshSeconds,
        showDatetime,
        datetimeDefault,
        variables,
        rows,
        panels,
      }),
    [name, refreshSeconds, showDatetime, datetimeDefault, variables, rows, panels],
  );

  const exportJson = useMemo(() => JSON.stringify(exportPayload, null, 2), [exportPayload]);

  const handlePromoteFilter = (target: TableTarget, column: string, kind: "select" | "autocomplete" | "text", multi: boolean): string => {
    const existingNames = new Set(variables.map((v) => v.name));
    const created = buildVariableFromColumn({
      target,
      column,
      label: column.replaceAll("_", " "),
      kind,
      multi,
      existingNames,
    });
    setVariables((prev) => [...prev, created]);
    return created.name;
  };

  const commitActivePanel = () => {
    if (editingPanelId) {
      setPanels((prev) => prev.map((p) => (p.id === editingPanelId ? activeDraft : p)));
      toast(`Updated "${activeDraft.title}"`);
      setEditingPanelId(null);
    } else {
      setPanels((prev) => [...prev, activeDraft]);
      toast(`Added "${activeDraft.title}"`);
    }
    setActiveDraft(createBlankPanelDraft(v7()));
  };

  const startEditPanel = (panel: VisualPanelDraft) => {
    setEditingPanelId(panel.id);
    setActiveDraft(panel);
  };

  const duplicatePanel = (panel: VisualPanelDraft) => {
    const copy: VisualPanelDraft = { ...panel, id: v7(), title: `${panel.title} (copy)` };
    setPanels((prev) => [...prev, copy]);
  };

  const movePanel = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= panels.length) return;
    setPanels((prev) => {
      const next = [...prev];
      const item = next[index]!;
      next[index] = next[nextIdx]!;
      next[nextIdx] = item;
      return next;
    });
  };

  const removePanel = (id: string) => {
    setPanels((prev) => prev.filter((p) => p.id !== id));
    if (editingPanelId === id) {
      setEditingPanelId(null);
      setActiveDraft(createBlankPanelDraft(v7()));
    }
  };

  const addRowSection = () => {
    setRows((prev) => [...prev, { id: v7(), title: `Section ${prev.length + 1}`, collapsed: false }]);
  };

  const createDashboard = async () => {
    if (!name.trim() || panels.length === 0) return;
    const id = await createDashboardFromExport(exportPayload, {
      name: name.trim(),
      tags,
      shared,
      teamIds,
      showDatetime: !!exportPayload.showDatetime,
    });
    useDashboards.invalidate(qc);
    toast("Dashboard created");
    router.push(`/dashboards/${id}`);
  };

  return (
    <div className="container mx-auto space-y-5 pb-12">
      <Breadcrumbs items={[{ label: "Home", link: "/" }, { label: "Dashboards", link: "/dashboards" }, { label: "Custom builder" }]} />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold mb-1 flex items-center gap-2">
            <LayoutDashboard className="size-4.5" /> Custom Dashboard Builder
          </h1>
          <p className="text-[13px]" style={{ color: "var(--muted-foreground)" }}>
            Build a dashboard tailored to your needs — pick tables, aggregations, charts, cards, and interactive filters with live previews.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" disabled={panels.length === 0} onClick={() => setShowJsonModal(true)}>
            <FileJson className="size-3.5" /> View JSON
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={panels.length === 0}
            onClick={() => downloadBlob(exportJson, "application/json", "lizard-dashboard.json")}
          >
            <Download className="size-3.5" /> Download .json
          </Button>
          <AsyncButton size="sm" disabled={!name.trim() || panels.length === 0} onClick={createDashboard}>
            Create dashboard ({panels.length})
          </AsyncButton>
        </div>
      </div>

      {/* Step 1: Dashboard Settings */}
      <Card>
        <CardContent className="p-4 space-y-4">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="size-4" style={{ color: "var(--muted-foreground)" }} />
            <h2 className="text-[14px] font-semibold">1. Dashboard settings &amp; controls</h2>
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="label">Dashboard name</label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Revenue & Support Overview" />
            </div>
            <div>
              <label className="label">Tags</label>
              <TagsInput value={tags} onChange={setTags} suggestions={allTags} placeholder="e.g. sales, ops" />
            </div>
            <div>
              <label className="label">Auto-refresh</label>
              <AutoRefreshSelect
                value={(refreshSeconds ?? 0) * 1000}
                onChange={(ms) => setRefreshSeconds(ms === 0 ? null : ms / 1000)}
                className="w-full"
              />
            </div>
            <div className="space-y-1.5">
              <label className="flex items-center justify-between text-[12.5px] font-medium cursor-pointer">
                Global date range
                <Switch size="sm" checked={showDatetime} onCheckedChange={setShowDatetime} />
              </label>
              {showDatetime && <DatetimeRangePicker from={datetimeDefault.from} to={datetimeDefault.to} onChange={setDatetimeDefault} />}
            </div>
          </div>

          <div className="pt-2 border-t border-border">
            <label className="label">Who can see this</label>
            <DashboardShareControl
              shared={shared}
              teamIds={teamIds}
              onChange={({ shared: s, teamIds: t }) => {
                setShared(s);
                setTeamIds(t);
              }}
              myTeams={myTeams ?? []}
            />
          </div>
        </CardContent>
      </Card>

      {/* Step 2: Panel Builder */}
      <PanelBuilderCard
        draft={activeDraft}
        editing={editingPanelId !== null}
        variables={variables}
        datetime={previewDatetime}
        rows={rows}
        onChange={setActiveDraft}
        onCommit={commitActivePanel}
        onCancelEdit={() => {
          setEditingPanelId(null);
          setActiveDraft(createBlankPanelDraft(v7()));
        }}
        onPromoteFilter={handlePromoteFilter}
      />

      {/* Step 3: Sections, Variables, and Layout Preview */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardContent className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[13.5px] font-semibold flex items-center gap-1.5">
                <Rows3 className="size-3.5" /> Sections (collapsible rows)
              </h3>
              <Button variant="secondary" size="xs" onClick={addRowSection}>
                <Plus className="size-3" /> Add section
              </Button>
            </div>
            {rows.length === 0 ? (
              <p className="text-[12px]" style={{ color: "var(--muted-foreground)" }}>
                Optional: group panels into collapsible sections.
              </p>
            ) : (
              <div className="space-y-2">
                {rows.map((r) => (
                  <div key={r.id} className="flex items-center gap-2">
                    <Input
                      value={r.title}
                      onChange={(e) => setRows((prev) => prev.map((x) => (x.id === r.id ? { ...x, title: e.target.value } : x)))}
                      className="h-7 text-[12.5px]"
                    />
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Remove section"
                      onClick={() => {
                        setRows((prev) => prev.filter((x) => x.id !== r.id));
                        setPanels((prev) => prev.map((p) => (p.rowGroup === r.id ? { ...p, rowGroup: undefined } : p)));
                      }}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardContent className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[13.5px] font-semibold flex items-center gap-1.5">
                <Variable className="size-3.5" /> Dashboard variables ({variables.length})
              </h3>
              {editingVar === null && (
                <Button variant="secondary" size="xs" onClick={() => setEditingVar("new")}>
                  <Plus className="size-3" /> Custom variable
                </Button>
              )}
            </div>

            {editingVar !== null && (
              <VariableFormCard
                initial={editingVar === "new" ? null : (variables[editingVar] ?? null)}
                onCancel={() => setEditingVar(null)}
                onSave={(v) => {
                  setVariables((prev) => (editingVar === "new" ? [...prev, v] : prev.map((item, idx) => (idx === editingVar ? v : item))));
                  setEditingVar(null);
                }}
              />
            )}

            {variables.length === 0 && editingVar === null ? (
              <p className="text-[12px]" style={{ color: "var(--muted-foreground)" }}>
                Promote any column to a filter inside the panel builder above, or add a custom variable here.
              </p>
            ) : (
              <div className="space-y-1.5">
                {variables.map((v, i) => (
                  <div key={v.name} className="panel px-3 py-2 flex items-center gap-2 text-[12.5px]">
                    <span className="font-medium truncate">{v.label || v.name}</span>
                    <span className="code text-[11px]" style={{ color: "var(--muted-foreground-faint)" }}>
                      ${`{${v.name}}`}
                    </span>
                    <span className="tag" style={{ fontSize: 10 }}>
                      {v.type}
                    </span>
                    <span className="flex-1" />
                    <Button variant="ghost" size="icon-xs" onClick={() => setEditingVar(i)}>
                      <Pencil className="size-3" />
                    </Button>
                    <Button variant="ghost" size="icon-xs" onClick={() => setVariables((prev) => prev.filter((_, idx) => idx !== i))}>
                      <Trash2 className="size-3" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Added Panels Layout Queue */}
      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[14px] font-semibold">3. Dashboard layout ({panels.length} panels)</h2>
            <Link
              href="/dashboards/samples"
              className="text-[12px] underline underline-offset-2"
              style={{ color: "var(--muted-foreground)" }}
            >
              Need inspiration? View sample dashboards
            </Link>
          </div>

          {panels.length === 0 ? (
            <div className="panel p-8 text-center text-[13px]" style={{ color: "var(--muted-foreground)" }}>
              No panels added yet. Configure a panel above and click <strong>Add panel to dashboard</strong>.
            </div>
          ) : (
            <div className="grid grid-cols-12 gap-2.5">
              {panels.map((p, idx) => {
                const spec = buildPanelBlockSpec(p);
                const rowTitle = rows.find((r) => r.id === p.rowGroup)?.title;
                return (
                  <div
                    key={p.id}
                    className="panel p-3 flex flex-col gap-2 col-span-12 md:[grid-column:span_var(--span)/span_var(--span)]"
                    style={{ "--span": p.w } as CSSProperties}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[13px] font-semibold truncate">{spec.title}</span>
                      <span className="tag shrink-0" style={{ fontSize: 10 }}>
                        {viewChoiceLabel(p.viewChoice)}
                      </span>
                      <span className="tag shrink-0" style={{ fontSize: 10 }}>
                        {p.w}×{p.h}
                      </span>
                      {rowTitle && (
                        <span className="tag shrink-0" style={{ fontSize: 10 }}>
                          {rowTitle}
                        </span>
                      )}
                      <span className="flex-1" />
                      <Button variant="ghost" size="icon-xs" disabled={idx === 0} title="Move up" onClick={() => movePanel(idx, -1)}>
                        <ArrowUp className="size-3" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        disabled={idx === panels.length - 1}
                        title="Move down"
                        onClick={() => movePanel(idx, 1)}
                      >
                        <ArrowDown className="size-3" />
                      </Button>
                      <Button variant="ghost" size="icon-xs" title="Edit panel" onClick={() => startEditPanel(p)}>
                        <Pencil className="size-3" />
                      </Button>
                      <Button variant="ghost" size="icon-xs" title="Duplicate panel" onClick={() => duplicatePanel(p)}>
                        <Copy className="size-3" />
                      </Button>
                      <Button variant="ghost" size="icon-xs" title="Delete panel" onClick={() => removePanel(p.id)}>
                        <Trash2 className="size-3" />
                      </Button>
                    </div>
                    <div className="code text-[11px] truncate" style={{ color: "var(--muted-foreground-faint)" }}>
                      {spec.query.connections.join(", ")} · {spec.query.sql}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={showJsonModal} onOpenChange={setShowJsonModal} title="Generated DashboardExport JSON" size="lg">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[12px]" style={{ color: "var(--muted-foreground)" }}>
              Valid <code className="code">version: 1</code> JSON ready for <code className="code">/dashboards/import</code>.
            </span>
            <Button variant="secondary" size="sm" onClick={() => copyText(exportJson).then(() => toast.success("Copied JSON"))}>
              <Copy className="size-3.5" /> Copy JSON
            </Button>
          </div>
          <pre
            className="code text-[11.5px] p-3 rounded-lg border overflow-auto max-h-[60vh] scrollbar-thin"
            style={{ background: "var(--background)", borderColor: "var(--border)" }}
          >
            {exportJson}
          </pre>
        </div>
      </Dialog>
    </div>
  );
}
