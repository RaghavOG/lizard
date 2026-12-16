"use client";

import { useMemo, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  BookOpen,
  CalendarRange,
  Check,
  Code2,
  Copy,
  Download,
  FileJson,
  LayoutGrid,
  Plug,
  Rows3,
  Sparkles,
  Terminal,
  TriangleAlert,
  Upload,
  Wand2,
} from "lucide-react";
import type { BlockSpec, QueryResult } from "@/lib/types";
import { blockViewLabel } from "@/lib/types";
import { config } from "@/config/client";
import { copyText } from "@/lib/clipboard";
import { downloadBlob } from "@/lib/csv";
import { toPanelExport, type PanelExport } from "@/lib/dashboard-export";
import { usePermission } from "@/hooks/permission";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog } from "@/components/dialog";
import { SqlCode } from "@/components/ui/sql-editor";
import { BlockRenderer } from "@/components/charts/block-renderer";
import { useConnectionLookup } from "@/components/connections/use-connections";
import { useDashboards } from "@/components/charts/use-dashboards";
import { createDashboardFromExport } from "../create-dashboard-from-export";
import { DashboardSaveDialog, type DashboardSaveDialogValues } from "../dashboard-save-dialog";
import {
  ALL_VISUALIZATION_EXAMPLES,
  IDE_DASHBOARD_PROMPT,
  SAMPLE_DASHBOARDS,
  type SampleDashboardTemplate,
  type VisualizationCategory,
} from "./sample-data";

interface InspectedPanel {
  title: string;
  spec: BlockSpec;
  w?: number;
  h?: number;
}

const CATEGORY_TABS: { id: VisualizationCategory; label: string }[] = [
  { id: "all", label: "All (16)" },
  { id: "kpi", label: "KPI & Gauges (2)" },
  { id: "axis", label: "Time & Axis Charts (7)" },
  { id: "part", label: "Part-to-Whole & Matrix (3)" },
  { id: "operational", label: "Tables, Kanban, Gallery, Record (4)" },
];

function CopyButton({ text, label = "Copy", size = "sm" }: { text: string; label?: string; size?: "xs" | "sm" }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = async () => {
    const ok = await copyText(text);
    if (ok) {
      setCopied(true);
      toast.success("Copied to clipboard");
      setTimeout(() => setCopied(false), 1800);
    } else {
      toast.error("Could not copy to clipboard");
    }
  };
  return (
    <Button variant="secondary" size={size} onClick={handleCopy}>
      {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      {copied ? "Copied" : label}
    </Button>
  );
}

function SamplePanelCard({ panel, result, onInspect }: { panel: PanelExport; result: QueryResult; onInspect(): void }) {
  // Strip linkTo in the static preview so clicking a mock row doesn't navigate to a non-existent record
  const previewSpec: BlockSpec = { ...panel.spec, linkTo: undefined };
  const heightPx = Math.max(150, panel.h * 34);

  return (
    <div
      className="panel p-3 flex flex-col min-w-0 overflow-hidden col-span-12 md:[grid-column:span_var(--span)/span_var(--span)]"
      style={{ "--span": panel.w, height: heightPx } as CSSProperties}
    >
      <div className="flex items-center gap-1.5 mb-2 shrink-0">
        <span className="text-[13px] font-medium truncate">{panel.spec.title}</span>
        <span className="tag shrink-0" style={{ fontSize: 10 }}>
          {blockViewLabel(panel.spec.view)}
        </span>
        <span className="flex-1" />
        <Button variant="ghost" size="icon-xs" title="Inspect SQL & BlockSpec JSON" onClick={onInspect}>
          <Code2 className="size-3.5" />
        </Button>
      </div>
      <div className="flex-1 min-h-0 min-w-0 overflow-hidden">
        <BlockRenderer spec={previewSpec} result={result} height="100%" />
      </div>
    </div>
  );
}

function SampleDashboardViewer({
  sample,
  onInspectPanel,
}: {
  sample: SampleDashboardTemplate;
  onInspectPanel(panel: InspectedPanel): void;
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const { canEdit } = usePermission();
  const [showJson, setShowJson] = useState(false);
  const [importing, setImporting] = useState(false);

  const exportJson = useMemo(() => JSON.stringify(sample.exportData, null, 2), [sample]);
  const referenced = useMemo(() => [...new Set(sample.exportData.panels.flatMap((p) => p.spec.query.connections))], [sample]);
  const { byName, pending } = useConnectionLookup(referenced);
  const missing = pending ? [] : referenced.filter((name) => !byName.has(name));

  const rows = sample.exportData.rows ?? [];

  const handleDownload = () => {
    downloadBlob(exportJson, "application/json", `${sample.id}-lizard-dashboard.json`);
  };

  const handleImport = async (values: DashboardSaveDialogValues) => {
    const id = await createDashboardFromExport(sample.exportData, values);
    useDashboards.invalidate(qc);
    router.push(`/dashboards/${id}?edit=true`);
  };

  // Group panels by row when rows are defined
  const rowGroups = useMemo(() => {
    if (rows.length === 0) return null;
    return rows.map((row, idx) => ({
      row,
      items: sample.exportData.panels
        .map((panel, pIdx) => ({ panel, result: sample.results[pIdx]! }))
        .filter(({ panel }) => panel.row === idx),
    }));
  }, [rows, sample]);

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[15px] font-semibold">{sample.name}</h2>
                <span className="tag">{sample.exportData.panels.length} panels</span>
                {sample.exportData.refreshSeconds && <span className="tag">refreshes every {sample.exportData.refreshSeconds}s</span>}
                {sample.exportData.showDatetime && (
                  <span className="tag gap-1">
                    <CalendarRange className="size-2.5" /> date range
                  </span>
                )}
              </div>
              <p className="text-[12.5px]" style={{ color: "var(--muted-foreground)" }}>
                {sample.subtitle}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <CopyButton text={exportJson} label="Copy JSON" />
              <Button variant="secondary" size="sm" onClick={handleDownload}>
                <Download className="size-3.5" /> Download .json
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setShowJson(true)}>
                <FileJson className="size-3.5" /> Full Export JSON
              </Button>
              {canEdit && (
                <Button size="sm" disabled={pending || missing.length > 0} onClick={() => setImporting(true)}>
                  <Upload className="size-3.5" /> Import template
                </Button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {sample.highlights.map((h) => (
              <Badge key={h} variant="outline" className="bg-muted">
                {h}
              </Badge>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1 border-t border-border text-[12px]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span style={{ color: "var(--muted-foreground-faint)" }}>Connections:</span>
              {referenced.map((conn) => (
                <span key={conn} className="tag gap-1" style={missing.includes(conn) ? { color: "var(--warning)" } : undefined}>
                  <Plug className="size-2.5" /> {conn}
                </span>
              ))}
            </div>
            {sample.exportData.variables.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span style={{ color: "var(--muted-foreground-faint)" }}>Variables:</span>
                {sample.exportData.variables.map((v) => (
                  <span key={v.name} className="tag code">
                    ${"{"}
                    {v.name}
                    {"}"} ({v.type}
                    {v.type === "select" && v.multi ? " · multi" : ""})
                  </span>
                ))}
              </div>
            )}
          </div>

          {missing.length > 0 && (
            <div
              className="rounded-md border px-3 py-2 text-[12px] flex items-start gap-2"
              style={{ color: "var(--warning)", borderColor: "color-mix(in srgb, var(--warning) 40%, transparent)" }}
            >
              <TriangleAlert className="size-3.5 shrink-0 mt-0.5" />
              <span>
                Connections <strong>{missing.join(", ")}</strong> aren&apos;t configured in this Lizard instance (these match Lizard&apos;s{" "}
                <code className="code">npm run db:up</code> seed fleet). You can still interact with the live previews below, download the
                JSON, or edit connection names before importing at{" "}
                <Link href="/dashboards/import" className="underline underline-offset-2">
                  Import dashboard
                </Link>
                .
              </span>
            </div>
          )}
        </CardContent>
      </Card>

      {rowGroups ? (
        <div className="space-y-4">
          {rowGroups.map(({ row, items }) => (
            <div key={row.title} className="space-y-2">
              <div className="flex items-center gap-2">
                <Rows3 className="size-3.5" style={{ color: "var(--muted-foreground)" }} />
                <span className="text-[13px] font-medium">{row.title}</span>
                <span className="h-px flex-1" style={{ background: "var(--border)" }} />
              </div>
              <div className="grid grid-cols-12 gap-2.5">
                {items.map(({ panel, result }) => (
                  <SamplePanelCard
                    key={panel.spec.title}
                    panel={panel}
                    result={result}
                    onInspect={() => onInspectPanel({ title: panel.spec.title, spec: panel.spec, w: panel.w, h: panel.h })}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-12 gap-2.5">
          {sample.exportData.panels.map((panel, i) => (
            <SamplePanelCard
              key={panel.spec.title}
              panel={panel}
              result={sample.results[i]!}
              onInspect={() => onInspectPanel({ title: panel.spec.title, spec: panel.spec, w: panel.w, h: panel.h })}
            />
          ))}
        </div>
      )}

      <Dialog open={showJson} onOpenChange={setShowJson} title={`${sample.name} — DashboardExport JSON`} size="lg">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px]" style={{ color: "var(--muted-foreground)" }}>
              Valid <code className="code">version: 1</code> export ready for <code className="code">/dashboards/import</code>.
            </span>
            <CopyButton text={exportJson} label="Copy JSON" />
          </div>
          <pre
            className="code text-[11.5px] p-3 rounded-lg border overflow-auto max-h-[60vh] scrollbar-thin"
            style={{ background: "var(--background)", borderColor: "var(--border)" }}
          >
            {exportJson}
          </pre>
        </div>
      </Dialog>

      <DashboardSaveDialog
        open={importing}
        onOpenChange={setImporting}
        title="Import sample dashboard"
        description="Creates a new dashboard from this template."
        defaultName={sample.exportData.name}
        defaultShowDatetime={sample.exportData.showDatetime ?? false}
        submitLabel="Import"
        onSubmit={handleImport}
      />
    </div>
  );
}

export default function SampleDashboardsPage() {
  const { canEdit } = usePermission();
  const [selectedSampleId, setSelectedSampleId] = useState<string>(SAMPLE_DASHBOARDS[0]!.id);
  const [vizCategory, setVizCategory] = useState<VisualizationCategory>("all");
  const [inspected, setInspected] = useState<InspectedPanel | null>(null);

  const activeSample = SAMPLE_DASHBOARDS.find((s) => s.id === selectedSampleId) ?? SAMPLE_DASHBOARDS[0]!;
  const visibleVisualizations =
    vizCategory === "all" ? ALL_VISUALIZATION_EXAMPLES : ALL_VISUALIZATION_EXAMPLES.filter((v) => v.category === vizCategory);

  return (
    <div className="container mx-auto space-y-5 pb-10">
      <Breadcrumbs
        items={[{ label: "Home", link: "/" }, { label: "Dashboards", link: "/dashboards" }, { label: "Samples & capabilities" }]}
      />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold mb-1 flex items-center gap-2">
            <LayoutGrid className="size-4.5" /> Sample Dashboards &amp; Capabilities
          </h1>
          <p className="text-[13px]" style={{ color: "var(--muted-foreground)" }}>
            Explore every chart, card, table, filter, and layout feature Lizard supports — plus a copy-paste IDE prompt and Claude Skill to
            generate importable dashboards from any codebase.
          </p>
        </div>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" nativeButton={false} render={<Link href="/dashboards/build" />}>
              <Wand2 className="size-3.5" /> Custom builder
            </Button>
            {config.features.ai && (
              <Button variant="secondary" size="sm" nativeButton={false} render={<Link href="/dashboards/generate" />}>
                <Sparkles className="size-3.5" /> Generate with AI
              </Button>
            )}
            <Button size="sm" nativeButton={false} render={<Link href="/dashboards/import" />}>
              <Upload className="size-3.5" /> Import JSON
            </Button>
          </div>
        )}
      </div>

      <Tabs defaultValue="samples">
        <TabsList>
          <TabsTrigger value="samples">
            <LayoutGrid className="size-3.5" /> Sample Dashboards
          </TabsTrigger>
          <TabsTrigger value="visualizations">
            <Sparkles className="size-3.5" /> All 16 Visualizations
          </TabsTrigger>
          <TabsTrigger value="prompt-spec">
            <Terminal className="size-3.5" /> IDE Prompt &amp; Import Spec
          </TabsTrigger>
        </TabsList>

        <TabsContent value="samples" className="space-y-4 pt-3">
          <div className="flex flex-wrap gap-2">
            {SAMPLE_DASHBOARDS.map((s) => (
              <Chip key={s.id} active={s.id === activeSample.id} onClick={() => setSelectedSampleId(s.id)}>
                {s.name}
              </Chip>
            ))}
          </div>
          <SampleDashboardViewer sample={activeSample} onInspectPanel={setInspected} />
        </TabsContent>

        <TabsContent value="visualizations" className="space-y-4 pt-3">
          <div className="flex flex-wrap gap-1.5">
            {CATEGORY_TABS.map((cat) => (
              <Chip key={cat.id} active={vizCategory === cat.id} onClick={() => setVizCategory(cat.id)}>
                {cat.label}
              </Chip>
            ))}
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {visibleVisualizations.map((viz) => {
              const previewSpec: BlockSpec = { ...viz.spec, linkTo: undefined };
              const panelExportJson = toPanelExport.json({ x: 0, y: 0, w: 6, h: 8, spec: viz.spec });
              return (
                <Card key={viz.id} className="overflow-hidden">
                  <CardContent className="p-4 flex flex-col gap-3 h-full">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="text-[14px] font-semibold">{viz.title}</h3>
                          <span className="tag" style={{ fontSize: 10 }}>
                            {viz.spec.view.kind === "chart" ? viz.spec.view.chartType : viz.spec.view.kind}
                          </span>
                        </div>
                        <p className="text-[12px] mt-0.5" style={{ color: "var(--muted-foreground)" }}>
                          {viz.description}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <CopyButton text={panelExportJson} label="Copy panel" size="xs" />
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          title="Inspect SQL & BlockSpec"
                          onClick={() => setInspected({ title: viz.title, spec: viz.spec, w: 6, h: 8 })}
                        >
                          <Code2 className="size-3.5" />
                        </Button>
                      </div>
                    </div>

                    <div className="panel p-2.5 h-60 overflow-hidden">
                      <BlockRenderer spec={previewSpec} result={viz.result} height="100%" />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] pt-1 border-t border-border">
                      <span className="code truncate" style={{ color: "var(--muted-foreground-faint)" }}>
                        {viz.fieldsSummary}
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {viz.interactions.map((item) => (
                          <span key={item} className="tag" style={{ fontSize: 10 }}>
                            {item}
                          </span>
                        ))}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </TabsContent>

        <TabsContent value="prompt-spec" className="space-y-4 pt-3">
          <Card>
            <CardContent className="p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-[15px] font-semibold flex items-center gap-1.5">
                    <Terminal className="size-4" /> Copy-Paste IDE Analysis Prompt
                  </h2>
                  <p className="text-[12.5px] mt-0.5" style={{ color: "var(--muted-foreground)" }}>
                    Paste this prompt into your IDE assistant inside any project repo. It analyzes your models, migrations, and APIs and
                    outputs a ready-to-import <code className="code">lizard-dashboard.json</code> file. Also saved at{" "}
                    <code className="code">docs/lizard-dashboard-ide-prompt.md</code>.
                  </p>
                </div>
                <CopyButton text={IDE_DASHBOARD_PROMPT} label="Copy IDE prompt" />
              </div>
              <pre
                className="code text-[11.5px] p-3 rounded-lg border overflow-auto max-h-96 whitespace-pre-wrap scrollbar-thin"
                style={{ background: "var(--background)", borderColor: "var(--border)" }}
              >
                {IDE_DASHBOARD_PROMPT}
              </pre>
            </CardContent>
          </Card>

          <div className="grid gap-3 md:grid-cols-2">
            <Card>
              <CardContent className="p-4 space-y-2.5">
                <h3 className="text-[14px] font-semibold flex items-center gap-1.5">
                  <BookOpen className="size-4" /> Claude Skill Included
                </h3>
                <p className="text-[12.5px]" style={{ color: "var(--muted-foreground)" }}>
                  A full Claude Code / Agent Skill is included at <code className="code">.claude/skills/lizard-dashboard/SKILL.md</code>{" "}
                  covering all creation methods, <code className="code">DashboardExport</code> v1 JSON schema, 12 chart types, 4 operational
                  block views, variable substitution, optional <code className="code">[[ ... ]]</code> SQL/Mongo blocks, and dialect rules.
                </p>
                <div className="space-y-1.5 text-[12px] pt-1">
                  <div className="font-medium">7 Ways to Create Dashboards in Lizard</div>
                  <ul className="list-disc pl-5 space-y-1" style={{ color: "var(--muted-foreground)" }}>
                    <li>
                      <strong>Blank + Panel Builder:</strong> AI “Describe it” or SQL/Mongo “Write a query”
                    </li>
                    <li>
                      <strong>Full AI Generation:</strong> <code className="code">/dashboards/generate</code> (outline + parallel panels)
                    </li>
                    <li>
                      <strong>JSON Import:</strong> <code className="code">/dashboards/import</code> or Settings → Import/export
                    </li>
                    <li>
                      <strong>Duplicate:</strong> Clone any readable dashboard in edit mode
                    </li>
                    <li>
                      <strong>Version History:</strong> Spawn a new dashboard from any of the 100 snapshots
                    </li>
                    <li>
                      <strong>Panel Copy/Paste:</strong> Copy panel JSON and <code className="code">Ctrl/Cmd+V</code> into another dashboard
                    </li>
                    <li>
                      <strong>REST APIs:</strong> <code className="code">/api/dashboards/import</code>,{" "}
                      <code className="code">/from-query</code>, <code className="code">/panels</code>
                    </li>
                  </ul>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4 space-y-2.5">
                <h3 className="text-[14px] font-semibold flex items-center gap-1.5">
                  <FileJson className="size-4" /> Variables, Filtering &amp; Interactions
                </h3>
                <div className="space-y-2 text-[12px]" style={{ color: "var(--muted-foreground)" }}>
                  <p>
                    <strong className="text-foreground">Variables (URL-synced):</strong> <code className="code">text</code>,{" "}
                    <code className="code">select</code> (static or query-backed, single or <code className="code">multi</code> +{" "}
                    <code className="code">includeAll</code>), <code className="code">autocomplete</code> (live{" "}
                    <code className="code">${"{q}"}</code> search), <code className="code">daterange</code>, and global{" "}
                    <code className="code">datetime</code> (<code className="code">${"{datetime.from}"}</code> /{" "}
                    <code className="code">${"{datetime.to}"}</code>).
                  </p>
                  <p>
                    <strong className="text-foreground">Optional Clauses:</strong> Wrap optional predicates in{" "}
                    <code className="code">[[AND status = &apos;${"{status}"}&apos;]]</code> or{" "}
                    <code className="code">[[ &#123; $match: &#123; status: &apos;${"{status}"}&apos; &#125; &#125;, ]]</code> — stripped
                    when empty or <code className="code">$__all</code>.
                  </p>
                  <p>
                    <strong className="text-foreground">Interactive Controls:</strong> Click bars/pie/donut slices to cross-filter matching
                    variables; drag-brush temporal line/area/scatter charts to zoom the date range; click table/kanban/gallery rows to drill
                    into record pages via <code className="code">linkTo</code>.
                  </p>
                  <p>
                    <strong className="text-foreground">Per-Panel &amp; Ops Tools:</strong> CSV export, 2× PNG export, fullscreen expand,
                    auto-refresh (<code className="code">5s</code>–<code className="code">5m</code>), server cache (
                    <code className="code">0</code>–<code className="code">3600s</code>), collapsible rows, and AI Index Doctor.
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>

      <Dialog open={!!inspected} onOpenChange={(o) => !o && setInspected(null)} title={inspected?.title ?? "Panel spec"} size="lg">
        {inspected && (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: "var(--muted-foreground-faint)" }}>
                  Query ({inspected.spec.query.dialect} · {inspected.spec.query.target})
                </span>
                <CopyButton text={inspected.spec.query.sql} label="Copy query" size="xs" />
              </div>
              <div
                className="rounded-lg border p-3 overflow-auto max-h-48"
                style={{ background: "var(--background)", borderColor: "var(--border)" }}
              >
                <SqlCode sql={inspected.spec.query.sql} className="text-[12px]" />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: "var(--muted-foreground-faint)" }}>
                  Panel Export JSON (paste into any dashboard in edit mode)
                </span>
                <CopyButton
                  text={toPanelExport.json({
                    x: 0,
                    y: 0,
                    w: inspected.w ?? 6,
                    h: inspected.h ?? 8,
                    spec: inspected.spec,
                  })}
                  label="Copy panel JSON"
                  size="xs"
                />
              </div>
              <pre
                className="code text-[11.5px] p-3 rounded-lg border overflow-auto max-h-64 scrollbar-thin"
                style={{ background: "var(--background)", borderColor: "var(--border)" }}
              >
                {toPanelExport.json({
                  x: 0,
                  y: 0,
                  w: inspected.w ?? 6,
                  h: inspected.h ?? 8,
                  spec: inspected.spec,
                })}
              </pre>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
