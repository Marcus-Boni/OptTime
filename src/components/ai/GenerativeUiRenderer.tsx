"use client";

/**
 * Guardrailed Generative UI Renderer inspired by Vercel Labs' `json-render`.
 *
 * Takes a Zod-validated `GenerativeUiSpec` (`root` + flat `elements` map) and
 * renders native OptSolv components: KPI metrics, Recharts Bar/Area charts
 * with `BklitChartTooltip`, progress breakdowns, sortable/exportable tables,
 * semantic callouts, badges, key-value summaries, and interactive actions.
 */

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  Info,
  Layers,
  Sparkles,
  XCircle,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  Area,
  Bar,
  CartesianGrid,
  AreaChart as RechartsAreaChart,
  BarChart as RechartsBarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";
import { BklitChartTooltip } from "@/components/ui/bklit-chart-tooltip";
import { Button } from "@/components/ui/button";
import {
  type GenerativeTone,
  type GenerativeUiElement,
  type GenerativeUiSpec,
  validateGenerativeUiSpec,
} from "@/lib/ai/generative-ui/catalog";
import { cn } from "@/lib/utils";

const TONE_VALUE_CLASS: Record<GenerativeTone, string> = {
  default: "text-foreground",
  brand: "text-orange-600 dark:text-orange-400",
  positive: "text-emerald-600 dark:text-emerald-400",
  warning: "text-amber-600 dark:text-amber-400",
  danger: "text-red-600 dark:text-red-400",
  info: "text-blue-600 dark:text-blue-400",
};

const TONE_BAR_CLASS: Record<GenerativeTone, string> = {
  default: "bg-neutral-500 dark:bg-neutral-400",
  brand: "bg-orange-500",
  positive: "bg-emerald-500",
  warning: "bg-amber-500",
  danger: "bg-red-500",
  info: "bg-blue-500",
};

const TONE_BADGE_CLASS: Record<GenerativeTone, string> = {
  default:
    "border-border/70 bg-neutral-100 text-neutral-700 dark:border-white/10 dark:bg-white/[0.06] dark:text-neutral-200",
  brand:
    "border-orange-500/30 bg-orange-500/12 text-orange-700 dark:text-orange-300",
  positive:
    "border-emerald-500/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  warning:
    "border-amber-500/30 bg-amber-500/12 text-amber-700 dark:text-amber-300",
  danger: "border-red-500/30 bg-red-500/12 text-red-700 dark:text-red-300",
  info: "border-blue-500/30 bg-blue-500/12 text-blue-700 dark:text-blue-300",
};

const CALLOUT_STYLES = {
  info: {
    icon: Info,
    box: "border-blue-500/25 bg-blue-500/10 text-blue-800 dark:text-blue-200",
    iconColor: "text-blue-600 dark:text-blue-400",
  },
  warning: {
    icon: AlertTriangle,
    box: "border-amber-500/25 bg-amber-500/10 text-amber-800 dark:text-amber-200",
    iconColor: "text-amber-600 dark:text-amber-400",
  },
  positive: {
    icon: CheckCircle2,
    box: "border-emerald-500/25 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200",
    iconColor: "text-emerald-600 dark:text-emerald-400",
  },
  danger: {
    icon: XCircle,
    box: "border-red-500/25 bg-red-500/10 text-red-800 dark:text-red-200",
    iconColor: "text-red-600 dark:text-red-400",
  },
} as const;

// ─── Interactive DataTable block ─────────────────────────────────────

function GenerativeDataTable({
  props,
}: {
  props: Extract<GenerativeUiElement, { type: "DataTable" }>["props"];
}) {
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [copied, setCopied] = useState(false);

  const sortedRows = useMemo(() => {
    if (!sortKey) return props.rows;
    return [...props.rows].sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (typeof av === "number" && typeof bv === "number") {
        return sortDir === "asc" ? av - bv : bv - av;
      }
      const sa = String(av ?? "");
      const sb = String(bv ?? "");
      return sortDir === "asc" ? sa.localeCompare(sb) : sb.localeCompare(sa);
    });
  }, [props.rows, sortDir, sortKey]);

  function handleSort(key: string): void {
    if (sortKey === key) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  }

  function toDelimited(delimiter: string): string {
    const header = props.columns.map((col) => col.label);
    const body = sortedRows.map((row) =>
      props.columns.map((col) => {
        const val = String(row[col.key] ?? "");
        if (
          delimiter === "," &&
          (val.includes(",") || val.includes('"') || val.includes("\n"))
        ) {
          return `"${val.replace(/"/g, '""')}"`;
        }
        return val;
      }),
    );
    return [header, ...body].map((row) => row.join(delimiter)).join("\n");
  }

  async function handleCopy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(toDelimited("\t"));
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
      toast.success("Tabela copiada para a área de transferência.");
    } catch (error: unknown) {
      console.error("[GenerativeDataTable] handleCopy:", error);
      toast.error("Não foi possível copiar a tabela.");
    }
  }

  function handleCsv(): void {
    try {
      const blob = new Blob([`\uFEFF${toDelimited(",")}`], {
        type: "text/csv;charset=utf-8;",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `timebot-visao-${Date.now()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (error: unknown) {
      console.error("[GenerativeDataTable] handleCsv:", error);
      toast.error("Não foi possível exportar o CSV.");
    }
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border/60 bg-background/60 dark:border-white/10 dark:bg-neutral-950/60">
      <div className="flex items-center justify-between gap-2 border-border/50 border-b bg-neutral-100/70 px-3 py-1.5 dark:border-white/[0.07] dark:bg-white/[0.03]">
        <span className="truncate font-semibold text-[11px] text-foreground">
          {props.title ?? `Registros (${props.rows.length})`}
        </span>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={handleCopy}
            aria-label="Copiar tabela"
            className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-[10px] text-neutral-600 transition-colors hover:bg-black/5 hover:text-foreground dark:text-neutral-300 dark:hover:bg-white/10"
          >
            {copied ? (
              <Check className="h-3 w-3 text-emerald-500" aria-hidden="true" />
            ) : (
              <Copy className="h-3 w-3" aria-hidden="true" />
            )}
            <span>{copied ? "Copiada" : "Copiar"}</span>
          </button>
          <button
            type="button"
            onClick={handleCsv}
            aria-label="Exportar CSV"
            className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-[10px] text-neutral-600 transition-colors hover:bg-black/5 hover:text-foreground dark:text-neutral-300 dark:hover:bg-white/10"
          >
            <Download className="h-3 w-3" aria-hidden="true" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {sortedRows.length === 0 ? (
        <p className="px-3 py-3 text-[11px] text-neutral-500 dark:text-neutral-400">
          Nenhum dado disponível para exibir.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[11px]">
            <thead className="bg-neutral-100/50 dark:bg-neutral-900/70">
              <tr>
                {props.columns.map((col) => {
                  const isSorted = sortKey === col.key;
                  return (
                    <th
                      key={col.key}
                      className={cn(
                        "px-2.5 py-1.5 font-semibold text-foreground",
                        col.align === "right" ? "text-right" : "text-left",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => handleSort(col.key)}
                        className={cn(
                          "inline-flex cursor-pointer items-center gap-1 transition-colors hover:text-orange-600 dark:hover:text-orange-400",
                          col.align === "right" && "flex-row-reverse",
                        )}
                      >
                        <span>{col.label}</span>
                        {isSorted ? (
                          sortDir === "asc" ? (
                            <ArrowUp className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <ArrowDown className="h-3 w-3" aria-hidden="true" />
                          )
                        ) : (
                          <ArrowUpDown
                            className="h-2.5 w-2.5 opacity-40"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {sortedRows.map((row, rowIndex) => (
                <tr
                  key={`grow-${rowIndex}-${String(row[props.columns[0]?.key ?? ""] ?? "")}`}
                  className="border-border/40 border-t transition-colors hover:bg-black/[0.02] dark:border-white/[0.05] dark:hover:bg-white/[0.02]"
                >
                  {props.columns.map((col) => {
                    const value = row[col.key];
                    const isNumeric = typeof value === "number";
                    return (
                      <td
                        key={col.key}
                        className={cn(
                          "px-2.5 py-1.5 text-neutral-700 dark:text-neutral-300",
                          col.align === "right" &&
                            "text-right font-mono tabular-nums",
                          isNumeric && "font-mono tabular-nums",
                        )}
                      >
                        {value === null || value === undefined
                          ? "—"
                          : typeof value === "boolean"
                            ? value
                              ? "Sim"
                              : "Não"
                            : String(value)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ─── Recursive Node Renderer ─────────────────────────────────────────

interface RenderNodeProps {
  nodeId: string;
  spec: GenerativeUiSpec;
  depth: number;
  prefersReducedMotion: boolean;
  onPrompt?: (prompt: string) => void;
  onNavigate: (href: string) => void;
}

function RenderNode({
  nodeId,
  spec,
  depth,
  prefersReducedMotion,
  onPrompt,
  onNavigate,
}: RenderNodeProps): React.ReactNode {
  if (depth > 6) return null;
  const element = spec.elements[nodeId];
  if (!element) return null;

  const renderChildren = () =>
    (element.children ?? []).map((childId) => (
      <RenderNode
        key={childId}
        nodeId={childId}
        spec={spec}
        depth={depth + 1}
        prefersReducedMotion={prefersReducedMotion}
        onPrompt={onPrompt}
        onNavigate={onNavigate}
      />
    ));

  switch (element.type) {
    case "Stack": {
      const gapClass =
        element.props.gap === "sm"
          ? "gap-2"
          : element.props.gap === "lg"
            ? "gap-4"
            : "gap-3";
      return (
        <div
          className={cn(
            "flex",
            element.props.direction === "horizontal"
              ? "flex-wrap items-stretch"
              : "flex-col",
            gapClass,
          )}
        >
          {renderChildren()}
        </div>
      );
    }

    case "Grid": {
      return (
        <div
          className={cn(
            "grid",
            element.props.gap === "md" ? "gap-3" : "gap-2",
            element.props.columns === 3
              ? "grid-cols-1 sm:grid-cols-3"
              : "grid-cols-2",
          )}
        >
          {renderChildren()}
        </div>
      );
    }

    case "Metric": {
      const tone = element.props.tone ?? "default";
      return (
        <div className="rounded-xl border border-border/60 bg-neutral-50/70 px-3 py-2.5 dark:border-white/[0.08] dark:bg-white/[0.03]">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-medium text-[10.5px] text-neutral-600 dark:text-neutral-400">
              {element.props.label}
            </span>
            {element.props.delta && (
              <span
                className={cn(
                  "shrink-0 rounded-full border px-1.5 py-0.5 font-mono text-[9.5px] tabular-nums",
                  TONE_BADGE_CLASS[tone],
                )}
              >
                {element.props.delta}
              </span>
            )}
          </div>
          <p
            className={cn(
              "mt-1 font-bold font-mono text-lg tracking-tight tabular-nums",
              TONE_VALUE_CLASS[tone],
            )}
          >
            {element.props.value}
          </p>
          {element.props.hint && (
            <p className="mt-0.5 truncate text-[10px] text-neutral-500 dark:text-neutral-400">
              {element.props.hint}
            </p>
          )}
        </div>
      );
    }

    case "BarChart": {
      const hasSecondary = element.props.data.some(
        (item) => typeof item.secondaryValue === "number",
      );
      const unit = element.props.valueUnit ?? "h";
      return (
        <div className="rounded-xl border border-border/60 bg-neutral-50/60 p-3 dark:border-white/[0.08] dark:bg-white/[0.02]">
          {element.props.title && (
            <p className="mb-2 font-semibold text-[11.5px] text-foreground">
              {element.props.title}
            </p>
          )}
          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <RechartsBarChart
                data={element.props.data}
                margin={{ top: 6, right: 6, left: -18, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="var(--border)"
                  opacity={0.5}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: "var(--accent)", opacity: 0.35 }}
                  content={
                    <BklitChartTooltip
                      valueFormatter={(val, name) => [`${val}${unit}`, name]}
                    />
                  }
                />
                <Bar
                  dataKey="value"
                  name={element.props.seriesLabel ?? "Horas"}
                  fill="var(--chart-1)"
                  radius={[6, 6, 0, 0]}
                  isAnimationActive={!prefersReducedMotion}
                />
                {hasSecondary && (
                  <Bar
                    dataKey="secondaryValue"
                    name={element.props.secondaryLabel ?? "Comparativo"}
                    fill="var(--chart-2)"
                    radius={[6, 6, 0, 0]}
                    isAnimationActive={!prefersReducedMotion}
                  />
                )}
              </RechartsBarChart>
            </ResponsiveContainer>
          </div>
        </div>
      );
    }

    case "AreaChart": {
      const unit = element.props.valueUnit ?? "h";
      const gradientId = `gen-area-${nodeId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
      return (
        <div className="rounded-xl border border-border/60 bg-neutral-50/60 p-3 dark:border-white/[0.08] dark:bg-white/[0.02]">
          {element.props.title && (
            <p className="mb-2 font-semibold text-[11.5px] text-foreground">
              {element.props.title}
            </p>
          )}
          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <RechartsAreaChart
                data={element.props.data}
                margin={{ top: 6, right: 6, left: -18, bottom: 0 }}
              >
                <defs>
                  <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="5%"
                      stopColor="var(--chart-1)"
                      stopOpacity={0.35}
                    />
                    <stop
                      offset="95%"
                      stopColor="var(--chart-1)"
                      stopOpacity={0.02}
                    />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="var(--border)"
                  opacity={0.5}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  content={
                    <BklitChartTooltip
                      colorFormatter={() => "var(--chart-1)"}
                      valueFormatter={(val, name) => [`${val}${unit}`, name]}
                    />
                  }
                />
                <Area
                  type="monotone"
                  dataKey="value"
                  name={element.props.seriesLabel ?? "Horas"}
                  stroke="var(--chart-1)"
                  strokeWidth={2}
                  fill={`url(#${gradientId})`}
                  isAnimationActive={!prefersReducedMotion}
                />
              </RechartsAreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      );
    }

    case "ProgressList": {
      return (
        <div className="space-y-2.5">
          {element.props.title && (
            <p className="font-semibold text-[11.5px] text-foreground">
              {element.props.title}
            </p>
          )}
          <ul className="space-y-2">
            {element.props.items.map((item, index) => {
              const tone = item.tone ?? "brand";
              const pct = Math.max(
                0,
                Math.min(100, Math.round(item.percentage)),
              );
              return (
                <li key={`${item.label}-${index}`}>
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="min-w-0 truncate font-medium text-foreground">
                      {item.label}
                    </span>
                    <span className="shrink-0 font-mono text-neutral-600 tabular-nums dark:text-neutral-300">
                      {item.valueLabel} · {pct}%
                    </span>
                  </div>
                  <div
                    className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-neutral-200/80 dark:bg-neutral-800"
                    role="progressbar"
                    aria-valuenow={pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={item.label}
                  >
                    <div
                      className={cn(
                        "h-full rounded-full transition-all duration-500",
                        TONE_BAR_CLASS[tone],
                      )}
                      style={{ width: `${Math.max(pct, 2)}%` }}
                    />
                  </div>
                  {item.detail && (
                    <p className="mt-0.5 text-[10px] text-neutral-500 dark:text-neutral-400">
                      {item.detail}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      );
    }

    case "DataTable":
      return <GenerativeDataTable props={element.props} />;

    case "Callout": {
      const style = CALLOUT_STYLES[element.props.tone];
      const Icon = style.icon;
      return (
        <div
          className={cn(
            "flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-[11.5px]",
            style.box,
          )}
        >
          <Icon
            className={cn("mt-0.5 h-4 w-4 shrink-0", style.iconColor)}
            aria-hidden="true"
          />
          <div className="min-w-0 space-y-0.5">
            <p className="font-semibold leading-snug">{element.props.title}</p>
            <p className="text-[11px] leading-relaxed opacity-90">
              {element.props.body}
            </p>
          </div>
        </div>
      );
    }

    case "BadgeList":
      return (
        <div className="flex flex-wrap gap-1.5">
          {element.props.items.map((item, idx) => (
            <span
              key={`${item.label}-${idx}`}
              className={cn(
                "inline-flex items-center rounded-full border px-2.5 py-0.5 font-medium text-[10.5px]",
                TONE_BADGE_CLASS[item.tone ?? "default"],
              )}
            >
              {item.label}
            </span>
          ))}
        </div>
      );

    case "KeyValueList":
      return (
        <div className="rounded-xl border border-border/60 bg-neutral-50/60 p-3 dark:border-white/[0.08] dark:bg-white/[0.02]">
          {element.props.title && (
            <p className="mb-2 font-semibold text-[11.5px] text-foreground">
              {element.props.title}
            </p>
          )}
          <dl className="divide-y divide-border/40 text-[11px] dark:divide-white/[0.06]">
            {element.props.items.map((item, idx) => (
              <div
                key={`${item.label}-${idx}`}
                className="flex items-center justify-between gap-3 py-1.5 first:pt-0 last:pb-0"
              >
                <dt className="text-neutral-500 dark:text-neutral-400">
                  {item.label}
                </dt>
                <dd
                  className={cn(
                    "font-medium font-mono tabular-nums",
                    TONE_VALUE_CLASS[item.tone ?? "default"],
                  )}
                >
                  {item.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      );

    case "ActionRow":
      return (
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {element.props.actions.map((action, idx) => (
            <Button
              key={`${action.label}-${idx}`}
              type="button"
              size="sm"
              variant={action.variant === "primary" ? "default" : "outline"}
              onClick={() => {
                if (action.href) {
                  onNavigate(action.href);
                } else if (action.prompt && onPrompt) {
                  onPrompt(action.prompt);
                }
              }}
              className={cn(
                "h-8 cursor-pointer gap-1.5 text-[11px]",
                action.variant === "primary"
                  ? "bg-orange-500 text-white hover:bg-orange-600"
                  : "border-border/70 hover:border-orange-500/40 hover:bg-orange-500/10 hover:text-orange-600 dark:border-white/15 dark:hover:text-orange-300",
              )}
            >
              {action.variant === "primary" && (
                <Sparkles className="h-3 w-3" aria-hidden="true" />
              )}
              <span>{action.label}</span>
              {action.href && (
                <ArrowUpRight
                  className="h-3 w-3 opacity-70"
                  aria-hidden="true"
                />
              )}
            </Button>
          ))}
        </div>
      );

    default:
      return null;
  }
}

// ─── Public Renderer Surface ─────────────────────────────────────────

export interface GenerativeUiRendererProps {
  spec: GenerativeUiSpec;
  onPrompt?: (prompt: string) => void;
}

export function GenerativeUiRenderer({
  spec,
  onPrompt,
}: GenerativeUiRendererProps) {
  const router = useRouter();
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [showSpec, setShowSpec] = useState(false);
  const [copiedSpec, setCopiedSpec] = useState(false);

  // Re-validate defensively on render in case an older persisted spec is loaded.
  const validated = useMemo(() => validateGenerativeUiSpec(spec), [spec]);

  if (!validated.ok) {
    return null;
  }

  const safeSpec = validated.spec;

  async function handleCopySpec(): Promise<void> {
    try {
      await navigator.clipboard.writeText(JSON.stringify(safeSpec, null, 2));
      setCopiedSpec(true);
      setTimeout(() => setCopiedSpec(false), 1600);
      toast.success("Spec JSON copiado.");
    } catch (error: unknown) {
      console.error("[GenerativeUiRenderer] handleCopySpec:", error);
      toast.error("Não foi possível copiar o spec.");
    }
  }

  return (
    <section
      aria-label={safeSpec.title}
      className="overflow-hidden rounded-2xl border border-border/70 bg-card dark:border-white/10 dark:bg-neutral-900/90"
    >
      <header className="flex items-center justify-between gap-2 border-border/60 border-b bg-neutral-50/70 px-3.5 py-2.5 dark:border-white/[0.08] dark:bg-white/[0.02]">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-orange-500/12 text-orange-600 dark:bg-orange-500/15 dark:text-orange-400"
            aria-hidden="true"
          >
            <Layers className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0">
            <h4 className="truncate font-semibold font-sora text-foreground text-xs tracking-tight">
              {safeSpec.title}
            </h4>
            {safeSpec.subtitle && (
              <p className="truncate text-[10.5px] text-neutral-500 dark:text-neutral-400">
                {safeSpec.subtitle}
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowSpec((prev) => !prev)}
          aria-expanded={showSpec}
          aria-label="Inspecionar especificação JSON desta visualização"
          className={cn(
            "inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 rounded-md border px-2 font-mono text-[10px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/50",
            showSpec
              ? "border-orange-500/40 bg-orange-500/12 text-orange-700 dark:text-orange-300"
              : "border-border/60 bg-background/70 text-neutral-500 hover:text-foreground dark:border-white/10 dark:bg-white/[0.04] dark:text-neutral-400",
          )}
        >
          <Code2 className="h-3 w-3" aria-hidden="true" />
          <span>Spec</span>
        </button>
      </header>

      <div className="p-3.5">
        <RenderNode
          nodeId={safeSpec.root}
          spec={safeSpec}
          depth={0}
          prefersReducedMotion={prefersReducedMotion}
          onPrompt={onPrompt}
          onNavigate={(href) => router.push(href)}
        />

        {safeSpec.caption && (
          <p className="mt-3 border-border/50 border-t pt-2 text-[10.5px] text-neutral-500 dark:border-white/[0.07] dark:text-neutral-400">
            {safeSpec.caption}
          </p>
        )}

        <AnimatePresence initial={false}>
          {showSpec && (
            <motion.div
              initial={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
              animate={prefersReducedMotion ? undefined : { opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              className="mt-3 overflow-hidden rounded-xl border border-border/60 bg-neutral-100/90 dark:border-white/10 dark:bg-neutral-950"
            >
              <div className="flex items-center justify-between border-border/50 border-b px-3 py-1.5 dark:border-white/[0.08]">
                <span className="font-mono text-[10px] text-neutral-500 dark:text-neutral-400">
                  json-render · {Object.keys(safeSpec.elements).length} blocos
                </span>
                <button
                  type="button"
                  onClick={handleCopySpec}
                  className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 font-medium text-[10px] text-neutral-600 transition-colors hover:bg-black/5 hover:text-foreground dark:text-neutral-300 dark:hover:bg-white/10"
                >
                  {copiedSpec ? (
                    <Check
                      className="h-3 w-3 text-emerald-500"
                      aria-hidden="true"
                    />
                  ) : (
                    <Copy className="h-3 w-3" aria-hidden="true" />
                  )}
                  <span>{copiedSpec ? "Copiado" : "Copiar JSON"}</span>
                </button>
              </div>
              <pre className="max-h-56 overflow-auto p-3 font-mono text-[10.5px] text-neutral-700 dark:text-orange-300">
                <code>{JSON.stringify(safeSpec, null, 2)}</code>
              </pre>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}
