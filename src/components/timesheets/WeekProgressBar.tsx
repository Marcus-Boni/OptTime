"use client";

import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { cn, formatDuration } from "@/lib/utils";

interface WeekProgressBarProps {
  totalMinutes: number;
  targetMinutes: number | null;
  className?: string;
}

export function WeekProgressBar({
  totalMinutes,
  targetMinutes,
  className,
}: WeekProgressBarProps) {
  if (targetMinutes === null) return null;
  if (targetMinutes === 0) {
    return (
      <p className={cn("text-xs text-muted-foreground", className)}>
        Sem meta no período por falta de dias úteis.
      </p>
    );
  }

  const percentage = Math.min((totalMinutes / targetMinutes) * 100, 100);
  const isOver = totalMinutes > targetMinutes;
  const isComplete = !isOver && percentage === 100;

  const progressClass = cn(
    "h-1.5",
    isOver || isComplete
      ? "[&>div]:bg-green-500"
      : percentage >= 50
        ? "[&>div]:bg-amber-500"
        : "",
  );

  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">
          Meta do período · {formatDuration(targetMinutes)}
        </span>
        {isOver && (
          <Badge
            variant="outline"
            className="h-4 border-green-300 bg-green-500/10 px-1.5 text-[10px] text-green-700 dark:text-green-400"
          >
            Acima da meta
          </Badge>
        )}
      </div>
      <Progress
        aria-label="Progresso da meta do período"
        value={percentage}
        className={progressClass}
      />
    </div>
  );
}
