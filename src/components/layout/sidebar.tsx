"use client";

import { AnimatePresence, motion } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ComponentType, useMemo, useState } from "react";
import {
  AnimateIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  Folder,
  House,
  Lightbulb,
  Pause,
  PieChart,
  Play,
  Radar,
  Settings,
  Square,
  SquareCheck,
  Trophy,
  Users,
} from "@/components/animate-ui/icons";
import { FocusModeButton } from "@/components/focus";
import { StreakPill } from "@/components/gamification/StreakPill";
import { VersionBadge } from "@/components/layout/version-badge";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { KokonutOrbitalLoader } from "@/components/ui/kokonut-loader";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useTimer } from "@/hooks/use-timer";
import { useTimesheets } from "@/hooks/use-timesheets";
import { useSession } from "@/lib/auth-client";
import { getTimesheetPeriodForDate } from "@/lib/timesheet-periods";
import { cn } from "@/lib/utils";
import { useUIStore } from "@/stores/ui.store";
import type { User as UserType } from "@/types/user";

type SidebarNavIcon = ComponentType<{
  size?: number;
  className?: string;
}>;

interface NavigationItem {
  name: string;
  href: string;
  icon: SidebarNavIcon;
  badge?: number;
}

/**
 * Anchor id used by the guided tours (`data-tour="nav-time"`).
 * Derived from the route so a renamed label never breaks a tour step.
 */
function getNavTourId(href: string): string {
  const slug = href.replace("/dashboard", "").replace(/^\//, "");
  return slug ? `nav-${slug.split("/")[0]}` : "nav-dashboard";
}

const JOURNEY_HREF = "/dashboard/journey";

const baseNavigation: NavigationItem[] = [
  { name: "Dashboard", href: "/dashboard", icon: House },
  { name: "Registrar Tempo", href: "/dashboard/time", icon: Clock },
  { name: "Meu Tempo", href: "/dashboard/my-time", icon: PieChart },
  { name: "Minha Jornada", href: JOURNEY_HREF, icon: Trophy },
  { name: "Projetos", href: "/dashboard/projects", icon: Folder },
  {
    name: "Sugestões",
    href: "/dashboard/suggestions",
    icon: Lightbulb,
  },
  {
    name: "Configurações",
    href: "/dashboard/settings",
    icon: Settings,
  },
];

const managementNav: NavigationItem[] = [
  { name: "Central de Gestão", href: "/dashboard/hq", icon: Radar },
  {
    name: "Aprovações",
    href: "/dashboard/timesheets/approvals",
    icon: SquareCheck,
  },
  {
    name: "Horas da Equipe",
    href: "/dashboard/team-hours",
    icon: Clock,
  },
  { name: "Equipe", href: "/dashboard/people", icon: Users },
  { name: "Configurações", href: "/dashboard/settings", icon: Settings },
];

function getPendingSubmitWeeksLabel(count: number): string {
  return count === 1
    ? "1 Semana pendente de submit"
    : `${count} Semanas pendentes de submit`;
}

function PendingSubmitWeeksBadge({ count }: { count: number }) {
  if (count <= 0) return null;

  const label = getPendingSubmitWeeksLabel(count);

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge
          variant="secondary"
          className="h-5 min-w-5 cursor-help justify-center bg-brand-500 px-1.5 text-[10px] font-bold text-white"
          aria-label={label}
        >
          {count}
        </Badge>
      </TooltipTrigger>
      <TooltipContent side="top">
        <span>{label}</span>
      </TooltipContent>
    </Tooltip>
  );
}

function TimerWidget({ collapsed }: { collapsed: boolean }) {
  const {
    displayTime,
    isPaused,
    hasTimer,
    pauseTimer,
    resumeTimer,
    stopTimer,
    timer,
  } = useTimer();
  const [isStopping, setIsStopping] = useState(false);

  async function handleStop(): Promise<void> {
    setIsStopping(true);
    try {
      await stopTimer();
    } finally {
      setIsStopping(false);
    }
  }

  if (!hasTimer) return null;

  if (collapsed) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <div className="pulse-glow mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-lg bg-brand-500">
            <Image src="/logo-white.svg" alt="Timer" width={14} height={21} />
          </div>
        </TooltipTrigger>
        <TooltipContent side="right">
          <p className="font-mono font-semibold">{displayTime}</p>
          <p className="text-xs text-muted-foreground">
            {timer?.project?.name}
          </p>
        </TooltipContent>
      </Tooltip>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      className="mx-3 mb-2 overflow-hidden rounded-xl border border-brand-500/20 bg-brand-500/5 p-3"
      data-tour="sidebar-timer"
    >
      <div className="flex items-center gap-2 text-brand-500">
        <div className="flex h-5 w-5 items-center justify-center rounded-md bg-brand-500">
          <Image src="/logo-white.svg" alt="Logo" width={9} height={13} />
        </div>
        <span className="text-xs font-medium uppercase tracking-wider">
          Timer Ativo
        </span>
      </div>
      <p className="mt-1 font-mono text-xl font-bold text-foreground">
        {displayTime}
      </p>
      <p className="truncate text-xs text-muted-foreground">
        {timer?.project?.name}
      </p>
      <div className="mt-2 flex gap-1">
        <AnimateIcon animateOnHover animateOnTap completeOnStop speed={1.25} asChild>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 flex-1 text-xs"
            onClick={isPaused ? resumeTimer : pauseTimer}
            aria-label={isPaused ? "Retomar timer" : "Pausar timer"}
          >
            {isPaused ? (
              <Play size={12} className="mr-1 size-3" />
            ) : (
              <Pause size={12} className="mr-1 size-3" />
            )}
            {isPaused ? "Retomar" : "Pausar"}
          </Button>
        </AnimateIcon>
        <AnimateIcon animateOnHover animateOnTap completeOnStop speed={1.25} asChild>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 flex-1 text-xs text-destructive hover:text-destructive"
            onClick={handleStop}
            disabled={isStopping}
            aria-busy={isStopping}
            aria-label="Parar timer"
          >
            {isStopping ? (
              <KokonutOrbitalLoader size="sm" className="mr-1 text-destructive" />
            ) : (
              <Square size={12} className="mr-1 size-3" />
            )}
            Parar
          </Button>
        </AnimateIcon>
      </div>

      <div className="mt-1 border-t border-brand-500/15 pt-1">
        <FocusModeButton compact className="w-full" />
      </div>
    </motion.div>
  );
}

interface UserProfileWidgetProps {
  user: UserType | null;
  collapsed: boolean;
}

function UserProfileWidget({ user, collapsed }: UserProfileWidgetProps) {
  if (!user) return null;

  const profileContent = (
    <motion.div
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.98 }}
      transition={{ type: "spring", stiffness: 400, damping: 25 }}
    >
      <Link
        href="/dashboard/profile"
        className={cn(
          "group relative flex items-center gap-3 rounded-xl border border-transparent p-2 transition-all duration-200 hover:border-brand-500/20 hover:bg-accent/80 hover:shadow-md hover:shadow-brand-500/5",
          collapsed && "justify-center px-1.5",
        )}
        aria-label={`Ver perfil de ${user.name}`}
      >
        <div className="relative shrink-0">
          <motion.div
            whileHover={{ scale: 1.08 }}
            transition={{ type: "spring", stiffness: 400, damping: 25 }}
            className="relative rounded-full transition-all duration-300 group-hover:ring-2 group-hover:ring-brand-500/80 group-hover:ring-offset-2 group-hover:ring-offset-sidebar"
          >
            <UserAvatar
              name={user.name ?? ""}
              image={user.image}
              size="default"
            />
          </motion.div>
          <span
            className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-sidebar transition-all duration-200 group-hover:scale-110 group-hover:bg-emerald-400"
            aria-hidden="true"
          />
        </div>

        {!collapsed ? (
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-foreground transition-colors duration-200 group-hover:text-brand-500">
              {user.name}
            </p>
            <p className="truncate text-xs text-muted-foreground capitalize">
              {user.role}
            </p>
          </div>
        ) : null}
      </Link>
    </motion.div>
  );

  if (collapsed) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>{profileContent}</TooltipTrigger>
        <TooltipContent side="right" className="flex flex-col gap-0.5">
          <p className="font-medium">{user.name}</p>
          <p className="text-xs text-muted-foreground capitalize">
            {user.role}
          </p>
          <span className="mt-1 text-[10px] font-semibold text-brand-500">
            Ver Perfil
          </span>
        </TooltipContent>
      </Tooltip>
    );
  }

  return profileContent;
}

export function Sidebar() {
  const pathname = usePathname();
  const { data: session, isPending } = useSession();
  const {
    sidebarCollapsed,
    toggleSidebar,
    mobileSidebarOpen,
    setMobileSidebarOpen,
  } = useUIStore();

  const user: UserType | null = isPending
    ? null
    : ((session?.user as unknown as UserType) ?? null);
  const { timesheets } = useTimesheets(undefined, {
    enabled: !isPending && !!user,
  });
  const isManager =
    !isPending && (user?.role === "manager" || user?.role === "admin");

  const currentPeriod = useMemo(() => {
    return getTimesheetPeriodForDate(new Date());
  }, []);

  const pendingSubmitWeeksCount = timesheets.filter(
    (timesheet) =>
      (timesheet.status === "open" || timesheet.status === "rejected") &&
      timesheet.period < currentPeriod,
  ).length;

  const navigation = baseNavigation.map((item) =>
    item.href === "/dashboard/time"
      ? {
          ...item,
          badge:
            pendingSubmitWeeksCount > 0 ? pendingSubmitWeeksCount : undefined,
        }
      : item,
  );
  const appNavigation: NavigationItem[] = [
    ...navigation.filter((item) => item.href !== "/dashboard/settings"),
    { name: "Configurações", href: "/dashboard/settings", icon: Settings },
  ];

  return (
    <TooltipProvider>
      <AnimatePresence>
        {mobileSidebarOpen ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
            onClick={() => setMobileSidebarOpen(false)}
          />
        ) : null}
      </AnimatePresence>

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex flex-col border-r border-border bg-sidebar transition-all duration-300",
          sidebarCollapsed ? "w-18" : "w-[260px]",
          mobileSidebarOpen
            ? "translate-x-0"
            : "-translate-x-full lg:translate-x-0",
        )}
      >
        <div
          className={cn(
            "relative flex h-16 items-center px-4",
            sidebarCollapsed
              ? "justify-center"
              : "justify-between border-b border-border",
          )}
        >
          <Link href="/dashboard" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-500 shadow-lg shadow-brand-500/20">
              <Image
                src="/logo-white.svg"
                alt="OptSolv Logo"
                width={14}
                height={21}
              />
            </div>
            {!sidebarCollapsed ? (
              <motion.div
                initial={{ opacity: 0, width: 0 }}
                animate={{ opacity: 1, width: "auto" }}
                exit={{ opacity: 0, width: 0 }}
                className="overflow-hidden"
              >
                <span className="font-display text-lg font-bold text-foreground">
                  OptSolv
                </span>
                <span className="font-display text-lg font-light text-brand-500">
                  {" "}
                  Time
                </span>
              </motion.div>
            ) : null}
          </Link>

          <AnimateIcon animateOnHover completeOnStop speed={1.25} asChild>
            <Button
              variant="outline"
              size="icon"
              onClick={toggleSidebar}
              className={cn(
                "absolute z-50 hidden h-6 w-6 rounded-full border border-border bg-sidebar p-0 shadow-sm transition-all hover:bg-accent lg:flex",
                sidebarCollapsed
                  ? "-right-3 top-1/2 -translate-y-1/2"
                  : "relative right-0 translate-x-0",
              )}
              aria-label={
                sidebarCollapsed ? "Expandir sidebar" : "Colapsar sidebar"
              }
            >
              {sidebarCollapsed ? (
                <ChevronRight size={14} className="size-3.5" />
              ) : (
                <ChevronLeft size={14} className="size-3.5" />
              )}
            </Button>
          </AnimateIcon>
        </div>

        <div className="min-h-0 flex-1 overflow-hidden">
          <ScrollArea className="h-full py-3">
            <TimerWidget collapsed={sidebarCollapsed} />

            <nav
              className="px-2"
              aria-label="Navegação principal"
              data-tour="sidebar-nav"
            >
              <ul className="space-y-1">
                {appNavigation.map((item) => {
                  const isActive = pathname === item.href;
                  const linkContent = (
                    <AnimateIcon
                      animateOnHover
                      completeOnStop
                      speed={1.25}
                      asChild
                    >
                      <Link
                        href={item.href}
                        className={cn(
                          "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-200",
                          isActive
                            ? "bg-brand-500/10 text-brand-500"
                            : "text-muted-foreground hover:bg-accent hover:text-foreground",
                          sidebarCollapsed && "justify-center px-2",
                        )}
                        aria-current={isActive ? "page" : undefined}
                        data-tour={getNavTourId(item.href)}
                      >
                        <item.icon
                          size={20}
                          className={cn(
                            "size-5 shrink-0",
                            isActive ? "text-brand-500" : "",
                          )}
                        />
                        {!sidebarCollapsed ? (
                          <>
                            <span className="flex-1">{item.name}</span>
                            {item.href === JOURNEY_HREF ? (
                              <StreakPill enabled={!isPending && !!user} />
                            ) : null}
                            {item.badge ? (
                              <PendingSubmitWeeksBadge count={item.badge} />
                            ) : null}
                          </>
                        ) : null}
                      </Link>
                    </AnimateIcon>
                  );

                  return (
                    <li key={item.href}>
                      {sidebarCollapsed ? (
                        <Tooltip>
                          <TooltipTrigger asChild>{linkContent}</TooltipTrigger>
                          <TooltipContent side="right">
                            <span>{item.name}</span>
                            {item.badge ? (
                              <p className="mt-1 text-xs text-muted-foreground">
                                {getPendingSubmitWeeksLabel(item.badge)}
                              </p>
                            ) : null}
                          </TooltipContent>
                        </Tooltip>
                      ) : (
                        linkContent
                      )}
                    </li>
                  );
                })}
              </ul>
            </nav>

            {isManager ? (
              <>
                <Separator className="mx-4 my-3" />
                {!sidebarCollapsed ? (
                  <p className="px-5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/50">
                    Gestão
                  </p>
                ) : null}
                <nav
                  className="mt-1 px-2"
                  aria-label="Navegação de gestão"
                  data-tour="sidebar-management"
                >
                  <ul className="space-y-1">
                    {managementNav
                      .filter((item) => item.href !== "/dashboard/settings")
                      .map((item) => {
                        const isActive =
                          pathname === item.href ||
                          pathname.startsWith(`${item.href}/`);
                        const linkContent = (
                          <AnimateIcon
                            animateOnHover
                            completeOnStop
                            speed={1.25}
                            asChild
                          >
                            <Link
                              href={item.href}
                              className={cn(
                                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-200",
                                isActive
                                  ? "bg-brand-500/10 text-brand-500"
                                  : "text-muted-foreground hover:bg-accent hover:text-foreground",
                                sidebarCollapsed && "justify-center px-2",
                              )}
                              aria-current={isActive ? "page" : undefined}
                              data-tour={getNavTourId(item.href)}
                            >
                              <item.icon
                                size={20}
                                className={cn(
                                  "size-5 shrink-0",
                                  isActive ? "text-brand-500" : "",
                                )}
                              />
                              {!sidebarCollapsed ? (
                                <span>{item.name}</span>
                              ) : null}
                            </Link>
                          </AnimateIcon>
                        );

                        return (
                          <li key={item.href}>
                            {sidebarCollapsed ? (
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  {linkContent}
                                </TooltipTrigger>
                                <TooltipContent side="right">
                                  {item.name}
                                </TooltipContent>
                              </Tooltip>
                            ) : (
                              linkContent
                            )}
                          </li>
                        );
                      })}
                  </ul>
                </nav>
              </>
            ) : null}
          </ScrollArea>
        </div>

        <div className="border-t border-border p-3">
          {isPending ? (
            <div
              className={cn(
                "flex items-center gap-3 px-2 py-2",
                sidebarCollapsed && "justify-center px-0",
              )}
            >
              <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
              {!sidebarCollapsed ? (
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3 w-24 rounded" />
                  <Skeleton className="h-3 w-16 rounded" />
                </div>
              ) : null}
            </div>
          ) : (
            <UserProfileWidget user={user} collapsed={sidebarCollapsed} />
          )}

          <div
            className={cn(
              "mt-2 pt-2 border-t border-border/40",
              sidebarCollapsed && "flex justify-center",
            )}
          >
            <VersionBadge
              variant="sidebar-footer"
              collapsed={sidebarCollapsed}
            />
          </div>
        </div>
      </aside>
    </TooltipProvider>
  );
}
