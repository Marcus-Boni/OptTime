import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { AssistantActionView } from "@/components/ai/AssistantActions";
import { AssistantCardView } from "@/components/ai/AssistantCards";
import {
  AnimateIcon,
  Bot,
  Clock,
  Keyboard,
  PieChart,
  Radar,
  Rss,
  Sparkles,
  Square,
  SquareCheck,
  Tag,
} from "@/components/animate-ui/icons";
import {
  BklitChartTooltip,
  type BklitTooltipPayloadItem,
} from "@/components/ui/bklit-chart-tooltip";
import { Button } from "@/components/ui/button";
import { KokonutStepLoader } from "@/components/ui/kokonut-loader";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ActionTooltip } from "@/components/ui/tooltip";

function renderTooltip(item: BklitTooltipPayloadItem): string {
  return renderToStaticMarkup(
    <BklitChartTooltip active label="Segunda-feira" payload={[item]} />,
  );
}

const gradientTooltip = renderTooltip({
  name: "Registrado",
  value: 4,
  color: "url(#daily-gradient)",
  payload: { color: "var(--chart-1)" },
});
assert.ok(
  gradientTooltip.includes("background-color:var(--chart-1)"),
  "SVG paint references must fall back to a solid series color in HTML markers",
);
assert.ok(!gradientTooltip.includes("background-color:url("));
assert.ok(gradientTooltip.includes("Registrado"));
assert.ok(gradientTooltip.includes("4h"));

const solidTooltip = renderTooltip({
  name: "Reuniões",
  value: 1.5,
  color: "var(--chart-5)",
});
assert.ok(solidTooltip.includes("background-color:var(--chart-5)"));

const fallbackTooltip = renderTooltip({
  name: "Registrado",
  value: 0,
  color: "url('#daily-gradient')",
  fill: "none",
});
assert.ok(fallbackTooltip.includes("background-color:var(--primary)"));
assert.ok(fallbackTooltip.includes("0h"));

assert.equal(
  renderToStaticMarkup(<BklitChartTooltip active={false} payload={[]} />),
  "",
);

const meetingsTooltip = renderToStaticMarkup(
  <BklitChartTooltip
    active
    payload={[{ name: "Reuniões", value: 1.5, color: "url(#meetings)" }]}
    colorFormatter={() => "var(--chart-5)"}
    valueFormatter={() => ["1h 30min", "Reuniões"]}
  />,
);
assert.ok(meetingsTooltip.includes("background-color:var(--chart-5)"));
assert.ok(meetingsTooltip.includes("1h 30min"));

const loading = renderToStaticMarkup(
  <KokonutStepLoader
    label="Montando o plano do dia"
    description="Você poderá revisar as sugestões antes de registrar as horas."
  />,
);
assert.equal((loading.match(/aria-live="polite"/g) ?? []).length, 1);
assert.ok(loading.includes("Montando o plano do dia"));
assert.ok(loading.includes("revisar as sugestões"));
assert.ok(
  !/role="progressbar"|aria-valuenow/.test(loading) &&
    !/Etapa|\bOK\b|\d+\/\d+|\d+%|\d+\.\d+s/.test(
      loading.replace(/<[^>]*>/g, " "),
    ),
  "Indeterminate loading must not claim measured progress or completed operations",
);
const status = loading.match(/<output\b[\s\S]*?<\/output>/)?.[0] ?? "";
assert.ok(status.includes("Montando o plano do dia"));
assert.ok(!status.includes("revisar as sugestões"));

const segmentedTabs = renderToStaticMarkup(
  <Tabs defaultValue="week">
    <TabsList variant="pill">
      <TabsTrigger value="day">Dia</TabsTrigger>
      <TabsTrigger value="week">Semana</TabsTrigger>
      <TabsTrigger value="month">Mês</TabsTrigger>
    </TabsList>
  </Tabs>,
);
assert.equal(
  (segmentedTabs.match(/data-slot="tabs-indicator"/g) ?? []).length,
  1,
  "Exactly one active tab indicator pill must render for the active tab",
);
assert.ok(segmentedTabs.includes('data-variant="pill"'));

const animatedTooltipButton = renderToStaticMarkup(
  <ActionTooltip label="Registrar tempo" side="bottom">
    <AnimateIcon animateOnHover completeOnStop speed={1.25} asChild>
      <Button data-tour="header-quick-timer" aria-label="Registrar tempo">
        <Clock size={16} className="size-4" />
      </Button>
    </AnimateIcon>
  </ActionTooltip>,
);
assert.ok(
  animatedTooltipButton.includes('data-tour="header-quick-timer"'),
  "AnimateIcon asChild inside ActionTooltip must preserve data-tour anchors",
);
assert.ok(
  animatedTooltipButton.includes('aria-hidden="true"'),
  "Animated icons must remain aria-hidden by default for accessible buttons",
);

const animatedLinkButton = renderToStaticMarkup(
  <ActionTooltip label="Novidades" side="bottom">
    <AnimateIcon animateOnHover completeOnStop speed={1.25} asChild>
      <Button asChild data-tour="header-changelog">
        <a href="/dashboard/releases">
          <Sparkles size={18} />
          <Rss size={18} />
        </a>
      </Button>
    </AnimateIcon>
  </ActionTooltip>,
);
assert.ok(
  animatedLinkButton.includes('data-tour="header-changelog"') &&
    animatedLinkButton.includes('href="/dashboard/releases"'),
  "AnimateIcon asChild wrapping Button asChild must preserve link semantics and tour anchors",
);

const customAnimatedIcons = renderToStaticMarkup(
  <div>
    <Bot size={24} />
    <Keyboard size={16} />
    <PieChart size={20} />
    <Radar size={20} />
    <SquareCheck size={20} />
    <Square size={12} />
    <Tag size={16} />
  </div>,
);
assert.equal(
  (customAnimatedIcons.match(/<svg\b/g) ?? []).length,
  7,
  "All custom and shell Animate UI icons must render crisp SVG elements",
);

const smartSuggestionsCardMarkup = renderToStaticMarkup(
  <AssistantCardView
    card={{
      kind: "smart_suggestions",
      date: "2026-12-08",
      weekday: "terça-feira",
      targetMinutes: 480,
      existingMinutes: 60,
      gapMinutes: 420,
      planMinutes: 420,
      wasScaledDown: false,
      warnings: [],
      sources: {
        calendar: true,
        calls: false,
        documents: false,
        azureDevops: true,
        commits: true,
        patterns: true,
      },
      items: [
        {
          id: "sg_1",
          projectId: "sicoob-1",
          projectName: "SICOOB - Gestão de Projetos Sociais",
          projectColor: "#10b981",
          description: "Implementar fluxo de prestação de contas",
          minutes: 180,
          estimatedMinutes: 180,
          startsAt: "2026-12-08T14:00:00Z",
          billable: true,
          azureWorkItemId: 401,
          azureWorkItemTitle: null,
          source: "commits",
          confidence: "high",
          evidence: "3 commits em gestao-social-web",
        },
      ],
    }}
    onPrompt={() => undefined}
  />,
);
assert.ok(
  smartSuggestionsCardMarkup.includes("Sugestões inteligentes"),
  "SmartSuggestionsCard must render its heading",
);
assert.ok(
  smartSuggestionsCardMarkup.includes("Preparar cadastro"),
  "SmartSuggestionsCard must offer the 1-click prepare button",
);
assert.ok(
  smartSuggestionsCardMarkup.includes('role="progressbar"'),
  "SmartSuggestionsCard must expose accessible progressbar semantics",
);

const applyDayPlanMarkup = renderToStaticMarkup(
  <AssistantActionView
    action={{
      kind: "apply_day_plan",
      id: "plan-visual-test",
      date: "2026-12-08",
      weekday: "terça-feira",
      targetMinutes: 480,
      existingMinutes: 120,
      gapMinutes: 360,
      planMinutes: 360,
      wasScaledDown: true,
      requiresConfirmation: true,
      warnings: [
        'Não reconheci "livro", então pré-selecionei seu único projeto ativo (SICOOB - Gestão de Projetos Sociais).',
      ],
      warning:
        'Não reconheci "livro", então pré-selecionei seu único projeto ativo (SICOOB - Gestão de Projetos Sociais).',
      sources: {
        calendar: true,
        calls: false,
        documents: false,
        azureDevops: true,
        commits: true,
        patterns: true,
      },
      items: [
        {
          id: "sg_1",
          projectId: "sicoob-1",
          projectName: "SICOOB - Gestão de Projetos Sociais",
          projectColor: "#10b981",
          description: "Daily de alinhamento",
          minutes: 30,
          estimatedMinutes: 30,
          startsAt: "2026-12-08T13:00:00Z",
          billable: true,
          azureWorkItemId: null,
          azureWorkItemTitle: null,
          source: "calendar",
          confidence: "high",
          evidence: "Evento de 30min no calendário.",
        },
        {
          id: "sg_2",
          projectId: "sicoob-1",
          projectName: "SICOOB - Gestão de Projetos Sociais",
          projectColor: "#10b981",
          description: "Implementar fluxo de prestação de contas",
          minutes: 330,
          estimatedMinutes: 420,
          startsAt: "2026-12-08T14:00:00Z",
          billable: true,
          azureWorkItemId: 401,
          azureWorkItemTitle: null,
          source: "commits",
          confidence: "high",
          evidence: "3 commits em gestao-social-web.",
        },
      ],
    }}
  />,
);
assert.ok(
  applyDayPlanMarkup.includes("08/12/2026") &&
    applyDayPlanMarkup.includes("Confirmar (6h)") &&
    applyDayPlanMarkup.includes("ajustadas proporcionalmente"),
  "ApplyDayPlanCard must render formatted date, scaling transparency notice and confirm CTA",
);
assert.ok(
  applyDayPlanMarkup.includes("SICOOB - Gestão de Projetos Sociais") &&
    applyDayPlanMarkup.includes("#401"),
  "ApplyDayPlanCard must render resolved project and work item badge",
);

console.info(
  "Visual components: solid series colors, values, indeterminate status, sliding tabs, smart suggestion cards and animated icons verified.",
);
