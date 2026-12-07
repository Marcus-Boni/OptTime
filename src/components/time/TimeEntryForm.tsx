"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { format } from "date-fns";
import {
  type FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { MeetingPickerDrawer } from "@/components/collaboration/MeetingPickerDrawer";
import { TimeEntryDialogShell } from "@/components/time/TimeEntryDialogShell";
import {
  TimeEntryFormFields,
  type TimeEntryFormValues,
} from "@/components/time/TimeEntryFormFields";
import { Button } from "@/components/ui/button";
import { useSpeechRecognition } from "@/hooks/use-speech-recognition";
import type { TimeEntry } from "@/hooks/use-time-entries";
import { useTimesheetStatus } from "@/hooks/use-timesheet-status";
import { useUserTimePreferences } from "@/hooks/use-user-time-preferences";
import { describeTeamCall } from "@/lib/collaboration/calls";
import {
  DEFAULT_LOCAL_TIME_PREFERENCES,
  DEFAULT_PERSISTED_TIME_PREFERENCES,
  type TimePreferences,
} from "@/lib/time-preferences";
import { getTimesheetStatusLabel } from "@/lib/timesheet-status";
import { parseLocalDate } from "@/lib/utils";
import { TIME_ENTRY_DESCRIPTION_MAX_LENGTH } from "@/lib/validations/time-entry.schema";
import type { MeetingSignal, TeamCallSignal } from "@/types/collaboration";

const schema = z.object({
  projectId: z.string().min(1, "Selecione um projeto"),
  description: z
    .string()
    .min(1, "Adicione uma descrição")
    .max(
      TIME_ENTRY_DESCRIPTION_MAX_LENGTH,
      `A descrição deve ter no máximo ${TIME_ENTRY_DESCRIPTION_MAX_LENGTH} caracteres`,
    ),
  date: z.date(),
  duration: z.number().min(1, "Duração deve ser ao menos 1 minuto"),
  billable: z.boolean(),
});

interface Project {
  id: string;
  name: string;
  color: string;
  azureProjectId?: string | null;
  members?: { userId: string }[];
}

export interface TimeEntryFormInitialValues
  extends Partial<
    Pick<
      TimeEntry,
      | "azureWorkItemId"
      | "azureWorkItemTitle"
      | "billable"
      | "date"
      | "description"
      | "duration"
      | "projectId"
    >
  > {
  descriptionVariants?: {
    concise: string;
    packaged: string;
    defaultVariant?: "concise" | "packaged";
    sourceLabel?: string;
  };
}

interface TimeEntryFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (
    data: {
      projectId: string;
      description: string;
      date: string;
      duration: number;
      billable: boolean;
      azureWorkItemId?: number;
      azureWorkItemTitle?: string;
      startTime?: string;
      endTime?: string;
    },
    pickedActivity?: boolean,
  ) => Promise<void>;
  initialValues?: TimeEntryFormInitialValues;
  mode?: "create" | "edit";
  allowContinue?: boolean;
}

function getDefaultValues(
  initialValues?: TimeEntryFormInitialValues,
  preferences?: TimePreferences,
): TimeEntryFormValues {
  const resolvedPreferences =
    preferences ??
    ({
      ...DEFAULT_LOCAL_TIME_PREFERENCES,
      ...DEFAULT_PERSISTED_TIME_PREFERENCES,
    } satisfies TimePreferences);

  return {
    projectId:
      initialValues?.projectId ?? resolvedPreferences.lastProjectId ?? "",
    description: initialValues?.description ?? "",
    date: initialValues?.date ? parseLocalDate(initialValues.date) : new Date(),
    duration: initialValues?.duration ?? resolvedPreferences.defaultDuration,
    billable: initialValues?.billable ?? resolvedPreferences.defaultBillable,
  };
}

export function TimeEntryForm({
  open,
  onOpenChange,
  onSubmit,
  initialValues,
  mode = "create",
  allowContinue = true,
}: TimeEntryFormProps) {
  const {
    preferences,
    saveLastProjectId,
    saveAgendaProject,
    updatePreferences,
  } = useUserTimePreferences();
  const [projects, setProjects] = useState<Project[]>([]);
  const [workItem, setWorkItem] = useState<{
    id: number;
    title: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [outlookOpen, setOutlookOpen] = useState(false);
  const [activeDescriptionVariant, setActiveDescriptionVariant] = useState<
    "concise" | "packaged" | null
  >(initialValues?.descriptionVariants?.defaultVariant ?? null);
  const submitModeRef = useRef<"close" | "continue">(preferences.submitMode);
  const agendaSubjectRef = useRef<string | null>(null);
  const agendaTimeRangeRef = useRef<{
    startTime: string;
    endTime: string;
    callDate?: string;
  } | null>(null);

  const form = useForm<TimeEntryFormValues>({
    resolver: zodResolver(schema),
    defaultValues: getDefaultValues(initialValues, preferences),
  });

  function appendDictation(spoken: string) {
    const description = form.getValues("description");
    const separator = /\S$/u.test(description) ? " " : "";
    const available =
      TIME_ENTRY_DESCRIPTION_MAX_LENGTH - description.length - separator.length;

    if (spoken.length > available) {
      toast.warning(
        `A descrição atingiu o limite de ${TIME_ENTRY_DESCRIPTION_MAX_LENGTH} caracteres.`,
      );
    }
    if (available <= 0) return;

    const dictatedText = spoken
      .slice(0, available)
      .replace(/\p{Surrogate}$/u, "")
      .trimEnd();
    if (!dictatedText) return;

    setActiveDescriptionVariant(null);
    form.setValue("description", description + separator + dictatedText, {
      shouldDirty: true,
      shouldTouch: true,
      shouldValidate: true,
    });
  }

  const dictation = useSpeechRecognition({
    silenceTimeoutMs: 1800,
    preserveTranscriptOnNetworkError: true,
    onResult: appendDictation,
  });
  const cancelDictation = dictation.cancel;
  const dictationBusy =
    dictation.status === "starting" ||
    dictation.status === "listening" ||
    dictation.status === "stopping";

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) cancelDictation();
    onOpenChange(nextOpen);
  }

  const loadProjects = useCallback(async () => {
    try {
      const res = await fetch("/api/projects?status=active");
      if (!res.ok) return;

      const data = (await res.json()) as { projects?: Project[] };
      setProjects(data.projects ?? []);
    } catch {
      // ignore
    }
  }, []);

  const wasOpenRef = useRef(false);
  const initialValuesString = initialValues
    ? JSON.stringify(initialValues)
    : "null";
  const prevInitialValuesRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      if (wasOpenRef.current) {
        cancelDictation();
        setOutlookOpen(false);
        wasOpenRef.current = false;
        prevInitialValuesRef.current = null;
      }
      return;
    }

    const isFirstOpen = !wasOpenRef.current;
    const initialValuesChanged =
      prevInitialValuesRef.current !== null &&
      prevInitialValuesRef.current !== initialValuesString;

    // Initialize or reset form only when modal opens or initial values actually change
    if (isFirstOpen || initialValuesChanged) {
      cancelDictation();
      if (isFirstOpen) {
        wasOpenRef.current = true;
        void loadProjects();

        if (preferences.outlookDrawerDefaultOpen) {
          setOutlookOpen(true);
        }
      }

      prevInitialValuesRef.current = initialValuesString;

      submitModeRef.current = allowContinue ? preferences.submitMode : "close";
      form.reset(getDefaultValues(initialValues, preferences));
      setActiveDescriptionVariant(
        initialValues?.descriptionVariants?.defaultVariant ?? null,
      );
      agendaSubjectRef.current = null;
      agendaTimeRangeRef.current = null;

      if (initialValues?.azureWorkItemId && initialValues.azureWorkItemTitle) {
        setWorkItem({
          id: initialValues.azureWorkItemId,
          title: initialValues.azureWorkItemTitle,
        });
      } else {
        setWorkItem(null);
      }
    }
  }, [
    allowContinue,
    cancelDictation,
    form,
    initialValues,
    initialValuesString,
    loadProjects,
    open,
    preferences,
  ]);

  const selectedDate = form.watch("date");
  const selectedDateStr = format(selectedDate, "yyyy-MM-dd");
  const selectedDateTimesheetStatus = useTimesheetStatus(
    open ? selectedDateStr : null,
  );
  const selectedDateLocked = selectedDateTimesheetStatus.locked;
  const selectedDateStatusPending = selectedDateTimesheetStatus.checking;
  const saveDisabled =
    submitting ||
    dictationBusy ||
    selectedDateLocked ||
    selectedDateStatusPending;
  const selectedDateLockMessage = selectedDateTimesheetStatus.status
    ? `Não é possível registrar horas porque a semana desta data já foi ${getTimesheetStatusLabel(selectedDateTimesheetStatus.status)}.`
    : "Não é possível registrar horas nesta data.";

  useEffect(() => {
    if (
      !open ||
      mode !== "create" ||
      initialValues?.projectId ||
      projects.length !== 1 ||
      agendaTimeRangeRef.current?.callDate
    ) {
      return;
    }

    const onlyProjectId = projects[0]?.id;
    if (!onlyProjectId || form.getValues("projectId") === onlyProjectId) {
      return;
    }

    form.setValue("projectId", onlyProjectId, {
      shouldDirty: true,
      shouldValidate: true,
    });
  }, [form, initialValues?.projectId, mode, open, projects]);

  const handleMeetingPick = useCallback(
    (meeting: MeetingSignal) => {
      setActiveDescriptionVariant(null);
      setWorkItem(null);

      // The project memory is keyed on the calendar subject, which is stable
      // across occurrences; the description uses the generated title, which is
      // what a person recognises as their own work.
      const normalizedSubject = meeting.subject.trim().toLowerCase();
      agendaSubjectRef.current = normalizedSubject || null;

      const occurrenceStart = new Date(
        meeting.scheduledStartIso ?? meeting.startIso,
      );
      agendaTimeRangeRef.current = {
        startTime: new Date(
          meeting.measuredIntervals?.[0]?.startIso ?? meeting.startIso,
        ).toISOString(),
        endTime: new Date(
          meeting.measuredIntervals?.at(-1)?.endIso ?? meeting.endIso,
        ).toISOString(),
      };

      form.setValue("description", meeting.title, {
        shouldDirty: true,
        shouldValidate: true,
      });

      const mappedProjectId =
        normalizedSubject && preferences.agendaProjectMap
          ? preferences.agendaProjectMap[normalizedSubject]
          : null;
      const onlyProjectId = projects.length === 1 ? projects[0]?.id : null;

      form.setValue("projectId", mappedProjectId || onlyProjectId || "", {
        shouldDirty: true,
        shouldValidate: true,
      });

      form.setValue("date", occurrenceStart, {
        shouldDirty: true,
      });
      // `minutes` is already rounded and clipped for overlapping meetings —
      // the raw end-start span would double-count a double-booked hour.
      form.setValue("duration", Math.max(1, meeting.minutes), {
        shouldDirty: true,
        shouldValidate: true,
      });

      // The drawer stays open on purpose, for the "Criar e continuar" flow.
    },
    [form, preferences.agendaProjectMap, projects],
  );

  const handleCallPick = useCallback(
    (call: TeamCallSignal) => {
      setActiveDescriptionVariant(null);
      setWorkItem(null);
      agendaSubjectRef.current = null;
      agendaTimeRangeRef.current = {
        startTime: call.startIso,
        endTime: call.endIso,
        callDate: selectedDateStr,
      };

      const fieldOptions = { shouldDirty: true, shouldValidate: true };
      form.setValue("description", describeTeamCall(call), fieldOptions);
      form.setValue("duration", call.minutes, fieldOptions);
      form.setValue("projectId", "", { shouldDirty: true });
    },
    [form, selectedDateStr],
  );

  async function handleSubmit(values: TimeEntryFormValues): Promise<void> {
    setSubmitting(true);
    try {
      const latestTimesheetStatus = await selectedDateTimesheetStatus.refetch();
      if (latestTimesheetStatus.locked) return;

      cancelDictation();
      const date = format(values.date, "yyyy-MM-dd");
      const pickedRange = agendaTimeRangeRef.current;
      const matchesPickedDate =
        !pickedRange?.callDate || pickedRange.callDate === date;
      await onSubmit(
        {
          projectId: values.projectId,
          description: values.description,
          date,
          duration: values.duration,
          billable: values.billable,
          azureWorkItemId: workItem?.id,
          azureWorkItemTitle: workItem?.title,
          startTime: matchesPickedDate ? pickedRange?.startTime : undefined,
          endTime: matchesPickedDate ? pickedRange?.endTime : undefined,
        },
        mode === "create" && Boolean(pickedRange),
      );

      if (agendaSubjectRef.current && values.projectId) {
        saveAgendaProject(agendaSubjectRef.current, values.projectId);
      } else if (
        !pickedRange?.callDate &&
        values.description &&
        values.projectId
      ) {
        saveAgendaProject(values.description, values.projectId);
      }

      if (mode === "create") {
        saveLastProjectId(values.projectId);

        void updatePreferences(
          {
            timeDefaultBillable: values.billable,
            timeDefaultDuration: values.duration,
            timeSubmitMode: submitModeRef.current,
          },
          {
            errorMessage:
              "O registro foi salvo, mas não foi possível atualizar suas preferências padrão.",
          },
        );
      }

      if (
        mode === "create" &&
        allowContinue &&
        submitModeRef.current === "continue"
      ) {
        form.reset({
          projectId: values.projectId,
          description: "",
          date: values.date,
          duration: values.duration,
          billable: values.billable,
        });
        setActiveDescriptionVariant(null);
        agendaSubjectRef.current = null;
        agendaTimeRangeRef.current = null;
        setWorkItem(null);
        return;
      }

      handleOpenChange(false);
    } finally {
      setSubmitting(false);
    }
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    if (submitting || dictationBusy) {
      event.preventDefault();
      return;
    }

    void form.handleSubmit(handleSubmit)(event);
  }

  const outlookDrawer = (
    <MeetingPickerDrawer
      open={outlookOpen}
      onOpenChange={setOutlookOpen}
      selectedDate={selectedDateStr}
      onSelectMeeting={handleMeetingPick}
      onSelectCall={handleCallPick}
    />
  );

  return (
    <TimeEntryDialogShell
      open={open}
      onOpenChange={handleOpenChange}
      title={mode === "create" ? "Registrar horas trabalhadas" : "Editar horas"}
      description={
        mode === "create"
          ? "Preencha os dados abaixo para registrar seu tempo."
          : "Altere os dados do seu registro de tempo."
      }
      aside={outlookDrawer}
      asideOpen={outlookOpen}
    >
      <form
        onSubmit={handleFormSubmit}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.requestSubmit();
          }
        }}
        className="flex min-h-full flex-col"
      >
        <div className="flex-1">
          {selectedDateLocked ? (
            <div className="px-5 pb-0 pt-5 sm:px-6">
              <div className="rounded-2xl border border-amber-300/60 bg-amber-500/10 px-4 py-3 text-sm text-amber-700 dark:text-amber-300">
                {selectedDateLockMessage}
              </div>
            </div>
          ) : null}

          <TimeEntryFormFields
            form={form}
            projects={projects}
            workItem={workItem}
            dateStatusChecking={selectedDateStatusPending}
            dictation={dictation}
            submitting={submitting}
            onWorkItemChange={setWorkItem}
            onOpenAgenda={() => setOutlookOpen(true)}
            descriptionVariants={initialValues?.descriptionVariants}
            activeDescriptionVariant={activeDescriptionVariant}
            onDescriptionVariantChange={(variant) => {
              const variants = initialValues?.descriptionVariants;
              if (!variants) return;

              setActiveDescriptionVariant(variant);
              form.setValue("description", variants[variant], {
                shouldDirty: true,
                shouldValidate: true,
              });
            }}
          />
        </div>

        <div className="border-t border-border/60 bg-background/90 px-5 py-4 sm:px-6">
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <Button
              type="button"
              variant="outline"
              className="rounded-full"
              onClick={() => handleOpenChange(false)}
            >
              Cancelar
            </Button>

            {mode === "create" && allowContinue ? (
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button
                  type="submit"
                  disabled={saveDisabled}
                  variant="outline"
                  className="rounded-full"
                  title={
                    selectedDateLocked
                      ? selectedDateLockMessage
                      : selectedDateStatusPending
                        ? "Verificando disponibilidade da semana selecionada."
                        : undefined
                  }
                  onClick={() => {
                    submitModeRef.current = "continue";
                  }}
                >
                  {submitting && submitModeRef.current === "continue"
                    ? "Salvando..."
                    : "Criar e continuar"}
                </Button>
                <Button
                  type="submit"
                  disabled={saveDisabled}
                  className="rounded-full bg-brand-500 text-white hover:bg-brand-600"
                  title={
                    selectedDateLocked
                      ? selectedDateLockMessage
                      : selectedDateStatusPending
                        ? "Verificando disponibilidade da semana selecionada."
                        : undefined
                  }
                  onClick={() => {
                    submitModeRef.current = "close";
                  }}
                >
                  {submitting && submitModeRef.current === "close"
                    ? "Salvando..."
                    : "Criar lançamento"}
                </Button>
              </div>
            ) : (
              <Button
                type="submit"
                disabled={saveDisabled}
                className="rounded-full bg-brand-500 text-white hover:bg-brand-600"
                title={
                  selectedDateLocked
                    ? selectedDateLockMessage
                    : selectedDateStatusPending
                      ? "Verificando disponibilidade da semana selecionada."
                      : undefined
                }
                onClick={() => {
                  submitModeRef.current = "close";
                }}
              >
                {submitting
                  ? "Salvando..."
                  : mode === "create"
                    ? "Criar lançamento"
                    : "Salvar alterações"}
              </Button>
            )}
          </div>
        </div>
      </form>
    </TimeEntryDialogShell>
  );
}
