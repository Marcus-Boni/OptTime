import { z } from "zod";
import {
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_MESSAGE,
  MAX_EXTRACTED_TEXT_CHARS,
  MAX_IMAGE_DATA_URL_CHARS,
} from "@/lib/ai/attachments";

export const attachmentKindSchema = z.union([
  z.literal("image"),
  z.literal("spreadsheet"),
  z.literal("calendar"),
  z.literal("document"),
]);

export const chatAttachmentSchema = z.object({
  id: z.string().min(1).max(128),
  name: z.string().min(1).max(200),
  mimeType: z.string().min(1).max(140),
  size: z.number().int().nonnegative().max(MAX_ATTACHMENT_BYTES),
  kind: attachmentKindSchema,
  summary: z.string().max(120).optional(),
  imageDataUrl: z
    .string()
    .max(MAX_IMAGE_DATA_URL_CHARS)
    .regex(
      /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/,
      "Formato de imagem inválido",
    )
    .optional(),
  extractedText: z
    .string()
    .max(MAX_EXTRACTED_TEXT_CHARS + 2000)
    .optional(),
});

export type ChatAttachmentInput = z.infer<typeof chatAttachmentSchema>;

export const persistedAttachmentMetaSchema = z.object({
  id: z.string().min(1).max(128),
  name: z.string().min(1).max(200),
  mimeType: z.string().min(1).max(140),
  size: z.number().int().nonnegative().max(MAX_ATTACHMENT_BYTES),
  kind: attachmentKindSchema,
  summary: z.string().max(120).optional(),
});

export const chatMessageSchema = z.object({
  role: z.enum(["user", "assistant", "system"]),
  content: z.string().min(1).max(8000),
});

export type ChatMessage = z.infer<typeof chatMessageSchema>;

export const chatRequestSchema = z
  .object({
    message: z.string().max(2000).default(""),
    attachments: z
      .array(chatAttachmentSchema)
      .max(MAX_ATTACHMENTS_PER_MESSAGE)
      .optional()
      .default([]),
    history: z.array(chatMessageSchema).max(40).optional().default([]),
    context: z
      .object({
        activePath: z.string().max(200).optional(),
        timeZone: z.string().max(60).optional(),
        selectedDate: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
      })
      .optional(),
  })
  .refine(
    (data) => data.message.trim().length > 0 || data.attachments.length > 0,
    {
      message: "Envie uma mensagem ou anexe ao menos um arquivo.",
      path: ["message"],
    },
  );

export type ChatRequest = z.infer<typeof chatRequestSchema>;

export const parseEntryRequestSchema = z.object({
  input: z
    .string()
    .min(1, "Informe o texto com os detalhes das horas")
    .max(1000),
  timeZone: z.string().max(60).optional(),
});

export type ParseEntryRequest = z.infer<typeof parseEntryRequestSchema>;

export const parsedTimeEntrySchema = z.object({
  projectId: z.string().nullable().optional(),
  projectName: z.string().nullable().optional(),
  description: z.string(),
  durationMinutes: z.number().int().min(1).max(1440),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  azureWorkItemId: z.number().int().positive().nullable().optional(),
  confidence: z.number().min(0).max(1),
  explanation: z.string().optional(),
});

export type ParsedTimeEntry = z.infer<typeof parsedTimeEntrySchema>;

// ─── TimeBot Persisted Conversation Schemas ──────────────────────────

export const persistedTimeBotMessageSchema = z.object({
  id: z.string().min(1).max(128),
  role: z.union([z.literal("user"), z.literal("assistant")]),
  content: z.string().max(32000),
  cards: z.array(z.record(z.string(), z.unknown())).max(30).default([]),
  actions: z.array(z.record(z.string(), z.unknown())).max(30).default([]),
  attachments: z
    .array(persistedAttachmentMetaSchema)
    .max(MAX_ATTACHMENTS_PER_MESSAGE)
    .optional(),
  feedback: z.union([z.literal("up"), z.literal("down")]).optional(),
  provider: z
    .union([z.literal("foundry"), z.literal("local_fallback")])
    .optional(),
  error: z.string().max(1000).optional(),
  inputMode: z.union([z.literal("text"), z.literal("voice")]).optional(),
  createdAt: z.number().int().nonnegative(),
});

export type PersistedTimeBotMessageInput = z.infer<
  typeof persistedTimeBotMessageSchema
>;

export const persistedTimeBotThreadSchema = z.object({
  id: z.string().min(1).max(128),
  title: z.string().min(1).max(120),
  createdAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative(),
  messages: z.array(persistedTimeBotMessageSchema).max(60).default([]),
});

export type PersistedTimeBotThreadInput = z.infer<
  typeof persistedTimeBotThreadSchema
>;

export const syncTimeBotThreadsSchema = z.object({
  activeThreadId: z.string().max(128).optional().default(""),
  threads: z.array(persistedTimeBotThreadSchema).max(20),
  executedKeys: z
    .array(z.string().min(1).max(2000))
    .max(400)
    .optional()
    .default([]),
});

export type SyncTimeBotThreadsInput = z.infer<typeof syncTimeBotThreadsSchema>;

export const patchTimeBotThreadSchema = z
  .object({
    title: z.string().min(1).max(120).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => data.title !== undefined || data.isActive !== undefined, {
    message: "Informe ao menos um campo para atualizar",
  });

export type PatchTimeBotThreadInput = z.infer<typeof patchTimeBotThreadSchema>;
