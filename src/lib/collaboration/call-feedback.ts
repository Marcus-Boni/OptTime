import { and, eq, gte, inArray, isNull, like, lte } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  teamsBotAction,
  teamsMeetingNudge,
  timeEntry,
  timeSuggestionFeedback,
} from "@/lib/db/schema";

/** Accepted evidence stays consumed even if its editable description changes. */
export async function getAcceptedCallIds(
  userId: string,
  from: string,
  to: string,
): Promise<Set<string>> {
  const [feedback, botEntries] = await Promise.all([
    db
      .select({ fingerprint: timeSuggestionFeedback.suggestionFingerprint })
      .from(timeSuggestionFeedback)
      .where(
        and(
          eq(timeSuggestionFeedback.userId, userId),
          gte(timeSuggestionFeedback.date, from),
          lte(timeSuggestionFeedback.date, to),
          inArray(timeSuggestionFeedback.action, ["accepted", "edited"]),
          like(timeSuggestionFeedback.suggestionFingerprint, "teams_call:%"),
        ),
      ),
    db
      .select({ fingerprint: teamsMeetingNudge.meetingId })
      .from(teamsMeetingNudge)
      .innerJoin(
        teamsBotAction,
        and(
          eq(teamsBotAction.id, teamsMeetingNudge.proposalId),
          eq(teamsBotAction.userId, teamsMeetingNudge.userId),
        ),
      )
      .innerJoin(timeEntry, eq(timeEntry.id, teamsBotAction.entryId))
      .where(
        and(
          eq(teamsMeetingNudge.userId, userId),
          gte(teamsMeetingNudge.meetingDate, from),
          lte(teamsMeetingNudge.meetingDate, to),
          eq(teamsBotAction.status, "logged"),
          isNull(timeEntry.deletedAt),
          like(teamsMeetingNudge.meetingId, "teams_call:%"),
        ),
      ),
  ]);
  return new Set(
    [...feedback, ...botEntries].map((row) =>
      row.fingerprint.slice("teams_call:".length),
    ),
  );
}
