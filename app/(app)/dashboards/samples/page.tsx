"use client";

import { useMemo, useState, type CSSProperties } from "react";
import Link from "next/link";
import { BookOpen, CalendarRange, Check, Copy, LayoutGrid, Plug, Rows3, Sparkles, Terminal, Upload } from "lucide-react";
import { toast } from "sonner";
import type { BlockSpec, QueryResult } from "@/lib/types";
import { blockViewLabel } from "@/lib/types";
import { config } from "@/config/client";
import { copyText } from "@/lib/clipboard";
import { type PanelExport } from "@/lib/dashboard-export";
import { usePermission } from "@/hooks/permission";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BlockRenderer } from "@/components/charts/block-renderer";
import {
  ALL_VISUALIZATION_EXAMPLES,
  CLAUDE_SKILL_CONTENT,
  IDE_DASHBOARD_PROMPT,
  SAMPLE_DASHBOARDS,
  type SampleDashboardTemplate,
  type VisualizationCategory,
} from "./sample-data";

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

function SamplePanelCard({ panel, result }: { panel: PanelExport; result: QueryResult }) {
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
      </div>
      <div className="flex-1 min-h-0 min-w-0 overflow-hidden">
        <BlockRenderer spec={previewSpec} result={result} height="100%" />
      </div>
    </div>
  );
}

function SampleDashboardViewer({ sample }: { sample: SampleDashboardTemplate }) {
  const referenced = useMemo(() => [...new Set(sample.exportData.panels.flatMap((p) => p.spec.query.connections))], [sample]);
  const rows = sample.exportData.rows ?? [];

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
          <div className="space-y-1">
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
                <span key={conn} className="tag gap-1">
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
                  <SamplePanelCard key={panel.spec.title} panel={panel} result={result} />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-12 gap-2.5">
          {sample.exportData.panels.map((panel, i) => (
            <SamplePanelCard key={panel.spec.title} panel={panel} result={sample.results[i]!} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function SampleDashboardsPage() {
  const { canEdit } = usePermission();
  const [selectedSampleId, setSelectedSampleId] = useState<string>(SAMPLE_DASHBOARDS[0]!.id);
  const [vizCategory, setVizCategory] = useState<VisualizationCategory>("all");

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
            See everything you can show in a Lizard dashboard, plus the copy-paste IDE analysis prompt and Claude Skill.
          </p>
        </div>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            {config.features.ai && (
              <Button variant="secondary" size="sm" nativeButton={false} render={<Link href="/dashboards/generate" />}>
                <Sparkles className="size-3.5" /> Generate with AI
              </Button>
            )}
            <Button size="sm" nativeButton={false} render={<Link href="/dashboards/import" />}>
              <Upload className="size-3.5" /> Import dashboard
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
          <TabsTrigger value="prompt-skill">
            <Terminal className="size-3.5" /> IDE Prompt &amp; Claude Skill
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
          <SampleDashboardViewer sample={activeSample} />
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
              return (
                <Card key={viz.id} className="overflow-hidden">
                  <CardContent className="p-4 flex flex-col gap-3 h-full">
                    <div>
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

        <TabsContent value="prompt-skill" className="space-y-4 pt-3">
          <Card>
            <CardContent className="p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-[15px] font-semibold flex items-center gap-1.5">
                    <Terminal className="size-4" /> Copy-Paste IDE Analysis Prompt
                  </h2>
                  <p className="text-[12.5px] mt-0.5" style={{ color: "var(--muted-foreground)" }}>
                    Paste this prompt into your IDE assistant inside any project repo to analyze your schemas and generate an importable{" "}
                    <code className="code">lizard-dashboard.json</code> file. Also saved at{" "}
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

          <Card>
            <CardContent className="p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-[15px] font-semibold flex items-center gap-1.5">
                    <BookOpen className="size-4" /> Claude Skill (<code className="code">.claude/skills/lizard-dashboard/SKILL.md</code>)
                  </h2>
                  <p className="text-[12.5px] mt-0.5" style={{ color: "var(--muted-foreground)" }}>
                    Complete reference for dashboard creation methods and Lizard&apos;s <code className="code">DashboardExport</code>{" "}
                    <code className="code">version: 1</code> import structure.
                  </p>
                </div>
                <CopyButton text={CLAUDE_SKILL_CONTENT} label="Copy Claude skill" />
              </div>
              <pre
                className="code text-[11.5px] p-3 rounded-lg border overflow-auto max-h-96 whitespace-pre-wrap scrollbar-thin"
                style={{ background: "var(--background)", borderColor: "var(--border)" }}
              >
                {CLAUDE_SKILL_CONTENT}
              </pre>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
