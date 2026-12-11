import { and, eq, inArray, isNull } from "drizzle-orm";
import { getActiveSession } from "@/lib/access-control";
import { db } from "@/lib/db";
import { operatorActionLog, timeEntry } from "@/lib/db/schema";
import { clearCachedSuggestionsByPrefix } from "@/lib/time-assistant/cache";
import { LockedTimesheetPeriodError } from "@/lib/time-entry-locks";
import { lockTimeEntryForMutation } from "@/lib/time-entry-timesheet";
import { undoOperatorLogSchema } from "@/lib/validations/operator.schema";

/** Actions we can genuinely put back the way they were. */
const UNDOABLE_KINDS = new Set([
  "create_time_entry",
  "apply_day_plan",
  "stop_timer",
  "delete_time_entry",
]);

function extractBatchEntryIds(
  paramsRaw: string | null,
  fallbackId: string | null,
): string[] {
  const ids = new Set<string>();
  if (paramsRaw) {
    try {
      const parsed: unknown = JSON.parse(paramsRaw);
      if (
        parsed &&
        typeof parsed === "object" &&
        "entryIds" in parsed &&
        Array.isArray((parsed as { entryIds?: unknown }).entryIds)
      ) {
        for (const item of (parsed as { entryIds: unknown[] }).entryIds) {
          if (typeof item === "string" && item.trim().length > 0) {
            ids.add(item);
          }
        }
      }
    } catch {
      // Ignore malformed historical params; fall back to resultId.
    }
  }
  if (ids.size === 0 && fallbackId) {
    ids.add(fallbackId);
  }
  return [...ids];
}

/**
 * PATCH - Undoes a logged action.
 *
 * Only entry-level changes are reversible: an entry the assistant created gets
 * soft-deleted, and one it deleted gets restored. Everything else is marked
 * non-reversible in the catalogue and never reaches this route.
 */
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await getActiveSession(req.headers);
  if (!session) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!undoOperatorLogSchema.safeParse(body).success) {
    return Response.json({ error: "Ação inválida" }, { status: 400 });
  }

  try {
    const { id } = await params;

    const log = await db.query.operatorActionLog.findFirst({
      where: and(
        eq(operatorActionLog.id, id),
        eq(operatorActionLog.userId, session.user.id),
      ),
    });

    if (!log) {
      return Response.json(
        { error: "Registro não encontrado" },
        { status: 404 },
      );
    }

    if (log.undoneAt) {
      return Response.json(
        { error: "Esta ação já foi desfeita" },
        { status: 409 },
      );
    }

    if (log.status !== "executed" || !log.resultId) {
      return Response.json(
        { error: "Esta ação não pode ser desfeita" },
        { status: 409 },
      );
    }

    if (!UNDOABLE_KINDS.has(log.kind)) {
      return Response.json(
        { error: "Esta ação não pode ser desfeita" },
        { status: 409 },
      );
    }

    if (log.kind === "apply_day_plan") {
      const batchIds = extractBatchEntryIds(log.params, log.resultId);
      if (batchIds.length === 0) {
        return Response.json(
          { error: "Nenhum lançamento associado para desfazer" },
          { status: 404 },
        );
      }

      const entries = await db.query.timeEntry.findMany({
        where: and(
          inArray(timeEntry.id, batchIds),
          eq(timeEntry.userId, session.user.id),
        ),
        columns: {
          id: true,
          userId: true,
          date: true,
          projectId: true,
          deletedAt: true,
          timesheetId: true,
        },
      });

      const activeEntries = entries.filter((item) => !item.deletedAt);
      if (activeEntries.length === 0) {
        return Response.json(
          { error: "Os lançamentos deste plano já foram excluídos" },
          { status: 409 },
        );
      }

      const activeIds = activeEntries.map((item) => item.id);

      const undone = await db.transaction(async (tx) => {
        for (const item of activeEntries) {
          if (!(await lockTimeEntryForMutation(tx, item))) return false;
        }

        const pending = await tx.query.operatorActionLog.findFirst({
          where: and(
            eq(operatorActionLog.id, log.id),
            eq(operatorActionLog.status, "executed"),
            isNull(operatorActionLog.undoneAt),
          ),
          columns: { id: true },
        });
        if (!pending) return false;

        const now = new Date();
        await tx
          .update(timeEntry)
          .set({ deletedAt: now })
          .where(inArray(timeEntry.id, activeIds));

        await tx
          .update(operatorActionLog)
          .set({ status: "undone", undoneAt: now })
          .where(eq(operatorActionLog.id, log.id));

        return true;
      });

      if (!undone) {
        return Response.json(
          {
            error:
              "Um ou mais apontamentos mudaram durante a operação. Atualize e tente novamente.",
          },
          { status: 409 },
        );
      }

      clearCachedSuggestionsByPrefix(`${session.user.id}:`);

      return Response.json({
        undone: true,
        restored: false,
        entryId: activeIds[0],
        entryIds: activeIds,
        removedCount: activeIds.length,
      });
    }

    const entry = await db.query.timeEntry.findFirst({
      where: and(
        eq(timeEntry.id, log.resultId),
        eq(timeEntry.userId, session.user.id),
      ),
      columns: {
        id: true,
        userId: true,
        date: true,
        projectId: true,
        deletedAt: true,
        timesheetId: true,
      },
    });

    if (!entry) {
      return Response.json(
        { error: "O lançamento não existe mais" },
        { status: 404 },
      );
    }

    const restoring = log.kind === "delete_time_entry";

    if (restoring && !entry.deletedAt) {
      return Response.json(
        { error: "O lançamento já está ativo" },
        { status: 409 },
      );
    }

    if (!restoring && entry.deletedAt) {
      return Response.json(
        { error: "O lançamento já foi excluído" },
        { status: 409 },
      );
    }

    const undone = await db.transaction(async (tx) => {
      if (!(await lockTimeEntryForMutation(tx, entry))) return false;

      const pending = await tx.query.operatorActionLog.findFirst({
        where: and(
          eq(operatorActionLog.id, log.id),
          eq(operatorActionLog.status, "executed"),
          isNull(operatorActionLog.undoneAt),
        ),
        columns: { id: true },
      });
      if (!pending) return false;

      await tx
        .update(timeEntry)
        .set({ deletedAt: restoring ? null : new Date() })
        .where(eq(timeEntry.id, entry.id));

      await tx
        .update(operatorActionLog)
        .set({ status: "undone", undoneAt: new Date() })
        .where(eq(operatorActionLog.id, log.id));

      return true;
    });

    if (!undone) {
      return Response.json(
        {
          error:
            "O apontamento mudou durante a operação. Atualize e tente novamente.",
        },
        { status: 409 },
      );
    }

    return Response.json({
      undone: true,
      restored: restoring,
      entryId: entry.id,
    });
  } catch (error) {
    if (error instanceof LockedTimesheetPeriodError) {
      return Response.json({ error: error.message }, { status: 409 });
    }
    console.error("[PATCH /api/operator/log/[id]]:", error);
    return Response.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
