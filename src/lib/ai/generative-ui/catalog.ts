/**
 * OptSolv Generative UI Catalog — inspired by Vercel Labs' `json-render`.
 *
 * Instead of allowing arbitrary HTML/JSX, TimeBot composes a flat, declarative
 * UI specification (`root` + `elements` map) constrained to this Zod-validated
 * catalog. Every element renders natively using OptSolv design tokens,
 * Recharts, and accessible interactive controls.
 */

import { z } from "zod";
import type { JsonSchemaObject } from "@/lib/ai/types";

export const GENERATIVE_UI_MAX_ELEMENTS = 28;
export const GENERATIVE_UI_MAX_DEPTH = 6;

export type GenerativeTone =
  | "default"
  | "brand"
  | "positive"
  | "warning"
  | "danger"
  | "info";

const toneSchema = z.union([
  z.literal("default"),
  z.literal("brand"),
  z.literal("positive"),
  z.literal("warning"),
  z.literal("danger"),
  z.literal("info"),
]);

// ─── Component Prop Schemas ──────────────────────────────────────────

export const stackPropsSchema = z.object({
  direction: z
    .union([z.literal("vertical"), z.literal("horizontal")])
    .default("vertical"),
  gap: z
    .union([z.literal("sm"), z.literal("md"), z.literal("lg")])
    .default("md"),
});

export const gridPropsSchema = z.object({
  columns: z.union([z.literal(2), z.literal(3)]).default(2),
  gap: z.union([z.literal("sm"), z.literal("md")]).default("sm"),
});

export const metricPropsSchema = z.object({
  label: z.string().min(1).max(80),
  value: z.string().min(1).max(60),
  delta: z.string().max(40).optional(),
  hint: z.string().max(120).optional(),
  tone: toneSchema.optional().default("default"),
});

export const chartDatumSchema = z.object({
  label: z.string().min(1).max(48),
  value: z.number().finite(),
  secondaryValue: z.number().finite().optional(),
});

export const barChartPropsSchema = z.object({
  title: z.string().max(100).optional(),
  seriesLabel: z.string().max(40).default("Horas"),
  secondaryLabel: z.string().max(40).optional(),
  valueUnit: z.string().max(16).default("h"),
  data: z.array(chartDatumSchema).min(1).max(24),
});

export const areaChartPropsSchema = z.object({
  title: z.string().max(100).optional(),
  seriesLabel: z.string().max(40).default("Horas"),
  valueUnit: z.string().max(16).default("h"),
  data: z.array(chartDatumSchema).min(2).max(31),
});

export const progressItemSchema = z.object({
  label: z.string().min(1).max(80),
  valueLabel: z.string().min(1).max(40),
  percentage: z.number().min(0).max(100),
  detail: z.string().max(100).optional(),
  tone: toneSchema.optional().default("brand"),
});

export const progressListPropsSchema = z.object({
  title: z.string().max(100).optional(),
  items: z.array(progressItemSchema).min(1).max(12),
});

export const tableColumnSchema = z.object({
  key: z.string().min(1).max(40),
  label: z.string().min(1).max(60),
  align: z
    .union([z.literal("left"), z.literal("right")])
    .optional()
    .default("left"),
});

export const dataTablePropsSchema = z.object({
  title: z.string().max(100).optional(),
  columns: z.array(tableColumnSchema).min(1).max(8),
  rows: z
    .array(
      z.record(
        z.string(),
        z.union([z.string(), z.number(), z.boolean(), z.null()]),
      ),
    )
    .max(50),
});

export const calloutPropsSchema = z.object({
  title: z.string().min(1).max(120),
  body: z.string().min(1).max(500),
  tone: z
    .union([
      z.literal("info"),
      z.literal("warning"),
      z.literal("positive"),
      z.literal("danger"),
    ])
    .default("info"),
});

export const badgeListPropsSchema = z.object({
  items: z
    .array(
      z.object({
        label: z.string().min(1).max(60),
        tone: toneSchema.optional().default("default"),
      }),
    )
    .min(1)
    .max(12),
});

export const keyValueListPropsSchema = z.object({
  title: z.string().max(100).optional(),
  items: z
    .array(
      z.object({
        label: z.string().min(1).max(80),
        value: z.string().min(1).max(120),
        tone: toneSchema.optional().default("default"),
      }),
    )
    .min(1)
    .max(12),
});

export const actionButtonSchema = z
  .object({
    label: z.string().min(1).max(64),
    prompt: z.string().min(1).max(400).optional(),
    href: z
      .string()
      .regex(/^\/dashboard(\/[a-zA-Z0-9\-_/?=&]+)?$/, "Rota interna inválida")
      .optional(),
    variant: z
      .union([z.literal("primary"), z.literal("secondary")])
      .optional()
      .default("secondary"),
  })
  .refine((item) => Boolean(item.prompt || item.href), {
    message: "Cada ação precisa informar prompt ou href.",
  });

export const actionRowPropsSchema = z.object({
  actions: z.array(actionButtonSchema).min(1).max(4),
});

// ─── Discriminated Element Union ─────────────────────────────────────

const childrenSchema = z.array(z.string().min(1).max(64)).max(24).optional();

export const generativeUiElementSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("Stack"),
    props: stackPropsSchema.default({ direction: "vertical", gap: "md" }),
    children: childrenSchema,
  }),
  z.object({
    type: z.literal("Grid"),
    props: gridPropsSchema.default({ columns: 2, gap: "sm" }),
    children: childrenSchema,
  }),
  z.object({
    type: z.literal("Metric"),
    props: metricPropsSchema,
    children: childrenSchema,
  }),
  z.object({
    type: z.literal("BarChart"),
    props: barChartPropsSchema,
    children: childrenSchema,
  }),
  z.object({
    type: z.literal("AreaChart"),
    props: areaChartPropsSchema,
    children: childrenSchema,
  }),
  z.object({
    type: z.literal("ProgressList"),
    props: progressListPropsSchema,
    children: childrenSchema,
  }),
  z.object({
    type: z.literal("DataTable"),
    props: dataTablePropsSchema,
    children: childrenSchema,
  }),
  z.object({
    type: z.literal("Callout"),
    props: calloutPropsSchema,
    children: childrenSchema,
  }),
  z.object({
    type: z.literal("BadgeList"),
    props: badgeListPropsSchema,
    children: childrenSchema,
  }),
  z.object({
    type: z.literal("KeyValueList"),
    props: keyValueListPropsSchema,
    children: childrenSchema,
  }),
  z.object({
    type: z.literal("ActionRow"),
    props: actionRowPropsSchema,
    children: childrenSchema,
  }),
]);

export type GenerativeUiElement = z.infer<typeof generativeUiElementSchema>;
export type GenerativeUiElementType = GenerativeUiElement["type"];

export const generativeUiSpecSchema = z.object({
  title: z.string().min(1).max(120),
  subtitle: z.string().max(180).optional(),
  caption: z.string().max(240).optional(),
  root: z.string().min(1).max(64),
  elements: z
    .record(z.string().min(1).max(64), generativeUiElementSchema)
    .refine(
      (record) => Object.keys(record).length >= 1,
      "O spec precisa conter ao menos um elemento.",
    )
    .refine(
      (record) => Object.keys(record).length <= GENERATIVE_UI_MAX_ELEMENTS,
      `O spec pode conter no máximo ${GENERATIVE_UI_MAX_ELEMENTS} elementos.`,
    ),
});

export type GenerativeUiSpec = z.infer<typeof generativeUiSpecSchema>;

export interface GenerativeUiValidationResult {
  ok: true;
  spec: GenerativeUiSpec;
}

export interface GenerativeUiValidationFailure {
  ok: false;
  errors: string[];
}

/**
 * Validates both schema shape and tree integrity (root exists, no unknown
 * child refs, no cycles, bounded depth).
 */
export function validateGenerativeUiSpec(
  raw: unknown,
): GenerativeUiValidationResult | GenerativeUiValidationFailure {
  const parsed = generativeUiSpecSchema.safeParse(raw);
  if (!parsed.success) {
    const errors = parsed.error.issues.map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join(".") : "spec";
      return `${path}: ${issue.message}`;
    });
    return { ok: false, errors: errors.slice(0, 8) };
  }

  const spec = parsed.data;
  const errors: string[] = [];

  if (!(spec.root in spec.elements)) {
    errors.push(`root "${spec.root}" não existe em elements.`);
    return { ok: false, errors };
  }

  const stack = new Set<string>();

  function walk(nodeId: string, depth: number): void {
    if (depth > GENERATIVE_UI_MAX_DEPTH) {
      errors.push(
        `Profundidade máxima (${GENERATIVE_UI_MAX_DEPTH}) excedida em "${nodeId}".`,
      );
      return;
    }

    if (stack.has(nodeId)) {
      errors.push(`Referência cíclica detectada em "${nodeId}".`);
      return;
    }

    const node = spec.elements[nodeId];
    if (!node) {
      errors.push(`Elemento filho "${nodeId}" não existe em elements.`);
      return;
    }

    stack.add(nodeId);
    for (const childId of node.children ?? []) {
      walk(childId, depth + 1);
    }
    stack.delete(nodeId);
  }

  walk(spec.root, 0);

  if (errors.length > 0) {
    return { ok: false, errors: errors.slice(0, 8) };
  }

  return { ok: true, spec };
}

/**
 * JSON Schema (draft-07 subset) exposed to the LLM for the
 * `present_visual_view` tool so it can compose specs reliably.
 */
export const GENERATIVE_UI_TOOL_PARAMETERS: JsonSchemaObject = {
  type: "object",
  properties: {
    title: {
      type: "string",
      description: "Título objetivo do painel visual (em pt-BR).",
    },
    subtitle: {
      type: "string",
      description: "Subtítulo curto com período ou escopo dos dados reais.",
    },
    caption: {
      type: "string",
      description:
        "Nota curta de rodapé explicando cobertura dos dados ou método (opcional).",
    },
    root: {
      type: "string",
      description: "Chave do elemento raiz dentro de `elements` (ex.: 'root').",
    },
    elements: {
      type: "object",
      description:
        "Mapa plano `{ [id]: { type, props, children? } }` seguindo o catálogo: Stack(direction,gap), Grid(columns:2|3,gap), Metric(label,value,delta?,hint?,tone?), BarChart(title?,seriesLabel,secondaryLabel?,valueUnit,data:[{label,value,secondaryValue?}]), AreaChart(title?,seriesLabel,valueUnit,data:[{label,value}]), ProgressList(title?,items:[{label,valueLabel,percentage,detail?,tone?}]), DataTable(title?,columns:[{key,label,align?}],rows:[...]), Callout(title,body,tone), BadgeList(items:[{label,tone?}]), KeyValueList(title?,items:[{label,value,tone?}]), ActionRow(actions:[{label,prompt?,href?,variant?}]).",
      properties: {},
    },
  },
  required: ["title", "root", "elements"],
};
