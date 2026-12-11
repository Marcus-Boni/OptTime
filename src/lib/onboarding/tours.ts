import type { TourDefinition, TourId } from "@/lib/onboarding/types";
import type { UserRole } from "@/types/user";

const ALL_ROLES: readonly UserRole[] = ["member", "manager", "admin"];
const LEADERSHIP: readonly UserRole[] = ["manager", "admin"];
const ADMIN_ONLY: readonly UserRole[] = ["admin"];

/**
 * The guided product tours.
 *
 * Content contract — read before touching this file:
 *  1. Every step that points at the UI uses the `data-tour` attribute contract.
 *     Never anchor on a class name or on a DOM position.
 *  2. Steps are filtered by role before the tour runs, so a step visible only
 *     to managers just declares `roles`.
 *  3. A missing target never breaks a tour: the engine skips optional steps
 *     whose element does not appear. Mark a step `optional: false` only when
 *     the element is guaranteed to exist for every role.
 *  4. New screen or feature? Add it here. See `docs/onboarding.md`.
 */
export const TOURS: readonly TourDefinition[] = [
  {
    id: "welcome",
    title: "Boas-vindas ao OptSolv Time",
    description:
      "O tour essencial: navegação, registro rápido, busca universal e onde pedir ajuda.",
    icon: "compass",
    estimatedMinutes: 3,
    roles: ALL_ROLES,
    entryRoute: "/dashboard",
    steps: [
      {
        id: "intro",
        title: "Bem-vindo(a) ao OptSolv Time",
        description:
          "Em menos de três minutos você vai saber registrar horas, acompanhar sua semana e encontrar qualquer coisa na plataforma. Pode sair quando quiser com Esc — o tour continua de onde parou.",
        placement: "center",
        route: "/dashboard",
        hint: "Use as setas do teclado para navegar entre os passos.",
        optional: false,
      },
      {
        id: "sidebar",
        title: "Seu mapa da plataforma",
        description:
          "Tudo que você usa no dia a dia mora nesta barra lateral. Ela pode ser recolhida para ganhar espaço — sua preferência fica salva.",
        target: '[data-tour="sidebar-nav"]',
        placement: "right",
        optional: false,
      },
      {
        id: "nav-time",
        title: "Registrar Tempo",
        description:
          "O coração do produto. Aqui você lança horas por dia, semana ou mês, revisa o que já foi apontado e fecha o timesheet da semana.",
        target: '[data-tour="nav-time"]',
        placement: "right",
        hint: "Atalho: G depois T.",
      },
      {
        id: "profile-capacity",
        title: "A plataforma acompanha sua jornada",
        description:
          "No perfil, informe sua capacidade semanal: 20h para uma jornada de 4h por dia, 30h para 6h ou 40h para 8h, em cinco dias úteis. Metas, progresso e alertas usam sua capacidade, inclusive em jornadas de estágio.",
        target: '[data-tour="profile-capacity"]',
        route: "/dashboard/profile",
        placement: "bottom",
      },
      {
        id: "theme",
        title: "Escolha o tema da interface",
        description:
          "Em Experiência, escolha Claro, Escuro ou Sistema para acompanhar a aparência do dispositivo. Sua preferência fica salva neste navegador.",
        target: '[data-tour="settings-theme"]',
        route: "/dashboard/settings?tab=experience",
        placement: "bottom",
      },
      {
        id: "nav-journey",
        title: "Minha Jornada",
        description:
          "Constância, conquistas e insights pessoais. Nada aqui premia trabalhar mais — só registrar melhor e com equilíbrio.",
        target: '[data-tour="nav-journey"]',
        placement: "right",
      },
      {
        id: "nav-projects",
        title: "Projetos",
        description:
          "Consulte os projetos em que você está alocado, o consumo de budget e o escopo acordado com o cliente.",
        target: '[data-tour="nav-projects"]',
        placement: "right",
      },
      {
        id: "nav-management",
        title: "Área de Gestão",
        description:
          "Como líder, você também tem a Central de Gestão, aprovações da equipe, horas consolidadas e o cadastro de pessoas.",
        target: '[data-tour="sidebar-management"]',
        placement: "right",
        roles: LEADERSHIP,
      },
      {
        id: "quick-entry",
        title: "Registro em um clique",
        description:
          "O botão Novo Registro abre o formulário rápido de qualquer tela. Aceita horas em formato natural: 2, 2.5, 2h30 ou 150m.",
        target: '[data-tour="header-quick-entry"]',
        placement: "bottom",
        hint: "Atalho: N.",
      },
      {
        id: "quick-timer",
        title: "Ou deixe o timer contar",
        description:
          "Com Timer inicia um cronômetro persistido no servidor. Você pode fechar a aba ou trocar de máquina que ele continua rodando.",
        target: '[data-tour="header-quick-timer"]',
        placement: "bottom",
        hint: "Atalho: T.",
      },
      {
        id: "search",
        title: "Busca universal",
        description:
          "A paleta de comandos encontra páginas, dispara ações e ainda conversa com a IA quando você digita uma frase livre.",
        target: '[data-tour="header-search"]',
        placement: "bottom",
        hint: "Atalho: Ctrl/Cmd + K.",
      },
      {
        id: "timebot",
        title: "TimeBot, seu assistente",
        description:
          "Peça em português: lançar 2h no projeto X ontem, ou como está minha semana. Ele entende contexto e executa com a sua confirmação.",
        target: '[data-tour="timebot-launcher"]',
        placement: "left",
      },
      {
        id: "help",
        title: "Ajuda sempre por perto",
        description:
          "Este botão reúne todos os tours, os atalhos de teclado e as novidades de cada versão. Você pode repetir qualquer tour quando quiser.",
        target: '[data-tour="header-help"]',
        placement: "bottom",
        optional: false,
      },
      {
        id: "outro",
        title: "É isso. Bom trabalho!",
        description:
          "Na Central de Ajuda ficam seus Primeiros Passos — uma lista curta que marca sozinha o que você já fez — e todos os tours, para refazer quando quiser.",
        placement: "center",
        route: "/dashboard",
        optional: false,
      },
    ],
  },
  {
    id: "time-tracking",
    title: "Registrar horas em 2 minutos",
    description:
      "Visões de dia, semana e mês, timer persistente e o preenchimento assistido por IA.",
    icon: "clock",
    estimatedMinutes: 3,
    roles: ALL_ROLES,
    entryRoute: "/dashboard/time",
    steps: [
      {
        id: "intro",
        title: "A tela onde você passa 2 minutos por dia",
        description:
          "A meta do produto é essa: registrar o dia inteiro em menos de dois minutos. Vamos ver os quatro caminhos para chegar lá.",
        placement: "center",
        route: "/dashboard/time",
        optional: false,
      },
      {
        id: "views",
        title: "Dia, Semana, Mês e Timesheets",
        description:
          "Alterne a granularidade sem perder o contexto. A visão de semana é a mais usada para revisar tudo antes de submeter.",
        target: '[data-tour="time-view-tabs"]',
        placement: "bottom",
        route: "/dashboard/time",
      },
      {
        id: "fill-day",
        title: "Preencher meu dia",
        description:
          "A IA reconstrói seu dia a partir da agenda, presença real no Teams, documentos recentes do Microsoft 365, pull requests, commits, work items e do seu histórico. Revise a evidência, o projeto e a duração de cada item antes de salvar. Quando o projeto não for identificado, escolha-o no próprio item para liberar o lançamento.",
        target: '[data-tour="time-fill-day"]',
        placement: "bottom",
        hint: "Se faltar permissão do Microsoft 365, o próprio diálogo mostra o botão para autorizar e voltar direto para o plano.",
      },
      {
        id: "collaboration",
        title: "O que você fez hoje",
        description:
          "Revise as reuniões da agenda e o tempo de participação medido pelo Teams. Escolha o projeto e confirme o lançamento. No formulário manual, abra Reuniões e chamadas para preencher um registro com uma atividade do dia.",
        target: '[data-tour="time-collaboration"]',
        placement: "top",
        hint: "As sugestões evitam lançar duas vezes o mesmo horário de atividade.",
      },
      {
        id: "workspace",
        title: "Sua grade de lançamentos",
        description:
          "Edite inline, duplique o dia anterior e reorganize entradas entre dias. Lançamentos já submetidos ficam bloqueados para preservar a auditoria.",
        target: '[data-tour="time-workspace"]',
        placement: "top",
      },
      {
        id: "manual",
        title: "Lançamento manual",
        description:
          "Projeto, descrição, data e duração. Vincular um work item do Azure DevOps é opcional, mas garante o sync automático de Completed Work.",
        target: '[data-tour="header-quick-entry"]',
        placement: "bottom",
      },
      {
        id: "dictation",
        title: "Dite a descrição",
        description:
          "Abra Novo Registro e toque no microfone do campo Descrição. Fale sobre o trabalho realizado e revise o texto antes de salvar.",
        target: '[data-tour="header-quick-entry"]',
        placement: "bottom",
      },
      {
        id: "timer",
        title: "Timer em tempo real",
        description:
          "Ao parar o cronômetro, o lançamento é criado com a duração exata. Só um timer roda por vez — iniciar um novo encerra o anterior.",
        target: '[data-tour="header-quick-timer"]',
        placement: "bottom",
      },
      {
        id: "outro",
        title: "Regras que valem lembrar",
        description:
          "Você pode lançar horas em datas passadas enquanto o período estiver aberto. Cada lançamento deve ter de 1 minuto a 24 horas e usar uma data até hoje.",
        placement: "center",
        optional: false,
      },
    ],
  },
  {
    id: "my-time",
    title: "Descobrir para onde seu tempo foi",
    description:
      "O raio-X do período: onde as horas foram, o que fazer a respeito e o que cada número significa.",
    icon: "pie-chart",
    estimatedMinutes: 3,
    roles: ALL_ROLES,
    entryRoute: "/dashboard/my-time",
    steps: [
      {
        id: "intro",
        title: "Onde suas horas realmente foram parar",
        description:
          "Registrar horas responde quanto. Esta tela responde onde — cruzando a sua agenda, o Microsoft 365, o Azure DevOps e o que você já apontou. Nada aqui pede permissão nova, e nada aqui premia trabalhar mais.",
        placement: "center",
        route: "/dashboard/my-time",
        optional: false,
      },
      {
        id: "sources",
        title: "Quando uma integração não responde",
        description:
          "Se a agenda, o Viva ou o Azure DevOps ficarem fora do ar, aparece um aviso aqui no topo dizendo qual foi e o que fazer — com o botão junto. Nada quebra: a tela segue funcionando com as fontes que responderam, e os números que dependem da fonte ausente aparecem como traço em vez de zero.",
        target: '[data-tour="my-time-sources"]',
        placement: "bottom",
        hint: "Quem não usa Azure DevOps pode ignorar o aviso dele — o resto da tela não depende disso.",
      },
      {
        id: "distribution",
        title: "O seu tempo comprometido, numa barra só",
        description:
          "Três fatias que não se sobrepõem: o que você apontou fora de reunião, as reuniões que já viraram apontamento e as que ainda não viraram. O total é lido contra a jornada configurada no seu perfil, nunca contra a janela do Outlook, que pode incluir almoço.",
        target: '[data-tour="my-time-distribution"]',
        placement: "bottom",
      },
      {
        id: "kpis",
        title: "Quatro números, um quadro",
        description:
          "Horas registradas, reuniões e chamadas, o trabalho efetivo dedicado a projetos e o que ainda não virou apontamento. Números claros que refletem exatamente onde o seu tempo foi investido.",
        target: '[data-tour="my-time-kpis"]',
        placement: "bottom",
        hint: "Passe o mouse em qualquer célula para ver de onde o número sai.",
      },
      {
        id: "assistant",
        title: "O assistente sugere, e resolve",
        description:
          "Cada cartão traz um achado com a etiqueta do que ele é: Ação, Atenção, Conquista ou Contexto. Os de Ação têm botão — o principal lança todas as reuniões pendentes de uma vez, bastando escolher o projeto.",
        target: '[data-tour="my-time-assistant"]',
        placement: "top",
        hint: "O resumo escrito fica guardado: reabrir a tela não gasta uma nova geração.",
      },
      {
        id: "daily",
        title: "Clique num dia para investigar",
        description:
          "Barra laranja é o que você apontou, a roxa é o que a agenda tinha e a linha tracejada é o previsto. Clicar em um dia filtra o resto da tela para ele; clicar de novo volta ao período inteiro.",
        target: '[data-tour="my-time-daily"]',
        placement: "top",
      },
      {
        id: "tabs",
        title: "O detalhe, por contexto",
        description:
          "Projetos & Entregas responde o que saiu do seu tempo. Agenda & Foco mostra o que aconteceu com cada convite. Pessoas & Rituais mostra com quem o tempo foi dividido e quanto custa cada recorrente.",
        target: '[data-tour="my-time-tabs"]',
        placement: "bottom",
      },
      {
        id: "activity",
        title: "Revisar chamadas antes de apontar",
        description:
          "A linha do tempo mistura reuniões, chamadas, PRs, commits e work items. Chamadas do Teams aparecem como participação medida e têm ação de revisar antes de virar apontamento, para você escolher o projeto sem duplicar o que já foi lançado.",
        target: '[data-tour="my-time-activity"]',
        placement: "left",
      },
      {
        id: "portrait",
        title: "Reunião, chamada e conversa não são a mesma coisa",
        description:
          'Reunião tem convite e hora marcada; chamada é ligação do Teams sem convite; conversa é o chat. No rodapé, o "espaço livre na agenda" soma TODAS as janelas de 2h+ da semana contra a janela do Outlook — fica aqui embaixo justamente porque diz pouco: uma semana com poucas reuniões deixa quase tudo livre. Tudo isso é medido pela Microsoft de madrugada, por isso hoje costuma vir vazio.',
        target: '[data-tour="my-time-portrait"]',
        placement: "top",
        hint: 'Em dúvida em qualquer ponto da tela, use "O que significa cada número" lá em cima.',
      },
      {
        id: "outro",
        title: "Para que serve na prática",
        description:
          "Use antes de fechar a semana para lançar de uma vez as reuniões que ficaram para trás, e antes de um 1:1 para mostrar com dados onde o seu tempo está indo.",
        placement: "center",
        optional: false,
      },
    ],
  },
  {
    id: "timesheets",
    title: "Fechar e submeter a semana",
    description:
      "O fluxo de aprovação de ponta a ponta: rascunho, submissão, aprovação e correção.",
    icon: "check-square",
    estimatedMinutes: 2,
    roles: ALL_ROLES,
    entryRoute: "/dashboard/time?view=timesheets",
    steps: [
      {
        id: "intro",
        title: "Sua semana precisa ser fechada",
        description:
          "Horas registradas só viram horas pagas depois de submetidas e aprovadas. É um fluxo de quatro estados, todo auditável.",
        placement: "center",
        route: "/dashboard/time?view=timesheets",
        optional: false,
      },
      {
        id: "tab",
        title: "A aba Timesheets",
        description:
          "Aqui ficam todas as suas semanas, com total de horas, status e o histórico de quem aprovou o quê e quando.",
        target: '[data-tour="time-view-tabs"]',
        placement: "bottom",
      },
      {
        id: "list",
        title: "Semana a semana",
        description:
          "Cada cartão mostra o período, as horas e alertas proporcionais à sua capacidade. Quando a semana cruza a virada do mês, cada mês tem seu próprio envio e aprovação: fechar um não bloqueia os dias do outro.",
        target: '[data-tour="timesheets-list"]',
        placement: "top",
      },
      {
        id: "submit",
        title: "Submeter",
        description:
          "Ao submeter, somente os lançamentos do período escolhido são travados e enviados ao gestor. Confira as datas antes de confirmar. Se houver rejeição, você recebe o motivo e pode editar e reenviar.",
        target: '[data-tour="timesheets-submit"]',
        placement: "left",
      },
      {
        id: "outro",
        title: "Aberto, Submetido, Aprovado",
        description:
          "Rejeitado devolve o período para edição com o motivo em destaque. Aprovado mantém os registros bloqueados; quando uma correção for necessária, um gestor autorizado ou administrador pode reabrir o período para nova conferência.",
        placement: "center",
        optional: false,
      },
    ],
  },
  {
    id: "journey",
    title: "Sua jornada e conquistas",
    description:
      "Constância, insights de bem-estar e o mural da equipe — sem premiar excesso de horas.",
    icon: "trophy",
    estimatedMinutes: 2,
    roles: ALL_ROLES,
    entryRoute: "/dashboard/journey",
    steps: [
      {
        id: "intro",
        title: "Uma gamificação que não pede horas extras",
        description:
          "Regra de produto: nenhum XP é dado por trabalhar mais. Tudo aqui premia registrar em dia, com constância e equilíbrio.",
        placement: "center",
        route: "/dashboard/journey",
        optional: false,
      },
      {
        id: "level",
        title: "Nível e sequência",
        description:
          "Sua sequência conta semanas fechadas sem pular nenhuma. Fechar a semana no prazo é o que move o ponteiro.",
        target: '[data-tour="journey-level"]',
        placement: "bottom",
      },
      {
        id: "insights",
        title: "Insights pessoais",
        description:
          "Padrões do seu registro nas últimas semanas: distribuição por projeto, dias mais fortes e o que costuma ficar para trás.",
        target: '[data-tour="journey-insights"]',
        placement: "top",
      },
      {
        id: "balance",
        title: "Equilíbrio",
        description:
          "Um termômetro de bem-estar. Se ele apontar sobrecarga, é um sinal para conversar com seu gestor — não uma meta a superar.",
        target: '[data-tour="journey-balance"]',
        placement: "left",
      },
      {
        id: "achievements",
        title: "Conquistas",
        description:
          "Medalhas de bronze a platina por constância, detalhamento e pontualidade. Elas se desbloqueiam sozinhas conforme você usa o produto.",
        target: '[data-tour="journey-achievements"]',
        placement: "top",
      },
      {
        id: "mural",
        title: "Mural da equipe",
        description:
          "Aparecer no mural é opt-in. Você controla isso em Configurações e pode sair a qualquer momento sem perder suas conquistas.",
        target: '[data-tour="journey-mural"]',
        placement: "top",
      },
    ],
  },
  {
    id: "ai-assistant",
    title: "IA, voz e automações",
    description:
      "TimeBot, comandos de voz, resumo semanal e os níveis de autonomia do Operador.",
    icon: "bot",
    estimatedMinutes: 2,
    roles: ALL_ROLES,
    entryRoute: "/dashboard",
    steps: [
      {
        id: "intro",
        title: "A IA trabalha para você, com a sua permissão",
        description:
          "Nada é executado sem confirmação, a menos que você mesmo eleve o nível de autonomia. Toda ação fica registrada no histórico.",
        placement: "center",
        route: "/dashboard",
        optional: false,
      },
      {
        id: "timebot",
        title: "TimeBot",
        description:
          "Converse em português, use /sugestoes para organizar e cadastrar as sugestões inteligentes do dia até fechar sua meta, anexe prints de agenda ou planilhas CSV/Excel e peça painéis visuais sob medida com /painel. Você pode editar mensagens criando ramificações e continuar digitando na fila enquanto ele responde.",
        target: '[data-tour="timebot-launcher"]',
        placement: "left",
        hint: "Atalho: Ctrl/Cmd + J. Cole prints direto no chat com Ctrl+V.",
      },
      {
        id: "timebot-attach",
        title: "Anexar capturas e planilhas no TimeBot",
        description:
          "Arraste arquivos para o painel, cole um print com Ctrl+V ou use o botão de clipe para o TimeBot ler imagens, Excel, CSV e agendas .ics.",
        target: '[data-tour="timebot-composer-attach"]',
        placement: "top",
        optional: true,
      },
      {
        id: "voice",
        title: "Comando de voz",
        description:
          "Fale o lançamento em vez de digitar. Útil quando você está saindo de uma reunião e precisa registrar antes de esquecer.",
        target: '[data-tour="header-voice"]',
        placement: "bottom",
        hint: "Atalho: Shift + Ctrl/Cmd + V.",
      },
      {
        id: "digest",
        title: "Resumo semanal",
        description:
          "Uma narrativa curta do que você fez na semana, gerada por IA. Também chega por e-mail nas segundas, se você quiser.",
        target: '[data-tour="header-digest"]',
        placement: "bottom",
        hint: "Gerado uma vez por semana e reaproveitado — use Gerar novamente quando quiser refazer.",
      },
      {
        id: "teams-app",
        title: "Registre horas pelo Teams",
        description:
          "Escreva “registre 1h de reunião com meu líder” no chat do app OptSolv Time, mencione o app em um grupo, ou use + → Registrar horas em qualquer conversa — inclusive no chat consigo mesmo. Um card pede sua confirmação antes de lançar.",
        target: '[data-tour="teams-app"]',
        placement: "bottom",
        route: "/dashboard/settings/integrations/teams",
        hint: "Suas horas só aparecem no seu chat privado com o app, nunca em grupos.",
      },
      {
        id: "teams-automatic-messages",
        title: "Controle as mensagens automáticas",
        description:
          "Pause os avisos de reunião e o resumo de fim de dia de uma vez. Ao reativar, suas escolhas individuais continuam salvas.",
        target: '[data-tour="teams-automatic-messages"]',
        placement: "top",
        route: "/dashboard/settings/integrations/teams",
      },
      {
        id: "teams-meeting-nudge",
        title: "Lembrete ao fim de cada reunião",
        description:
          "Quando uma reunião da sua agenda termina, o app pergunta no Teams se você quer registrá-la — com a duração real e o título já preenchidos. Um clique em Registrar e pronto; Ignorar ou silenciar uma série também é um clique.",
        target: '[data-tour="teams-meeting-nudge"]',
        placement: "bottom",
        route: "/dashboard/settings/integrations/teams",
        hint: "O projeto só vem preenchido quando a agenda deixa claro qual é.",
      },
      {
        id: "personal-assistant",
        title: "Conecte um assistente pessoal",
        description:
          "Gere um token com o preset “Assistente pessoal (ISPer)” para que um assistente no seu computador leia a sua agenda do Outlook, os seus work items e as sugestões do dia, e lance horas por você — sem pedir nenhuma permissão nova no Microsoft. O token aparece uma única vez.",
        target: '[data-tour="mcp-tokens"]',
        placement: "top",
        route: "/dashboard/settings/integrations/mcp",
        hint: "Cole o token só no aplicativo do assistente; ele não deve ser enviado em chats.",
        optional: true,
      },
      {
        id: "settings",
        title: "Você define os limites",
        description:
          "Em Configurações, na aba Operador IA, você escolhe entre sempre perguntar, modo inteligente ou piloto automático — ação por ação.",
        target: '[data-tour="nav-settings"]',
        placement: "right",
      },
    ],
  },
  {
    id: "management",
    title: "Central de Gestão",
    description:
      "Radar de risco dos projetos, capacidade da equipe, aprovação em lote e portais de cliente.",
    icon: "radar",
    estimatedMinutes: 3,
    roles: LEADERSHIP,
    entryRoute: "/dashboard/hq",
    steps: [
      {
        id: "intro",
        title: "Tudo que um líder precisa, em uma tela",
        description:
          "A Central de Gestão junta saúde de projeto, capacidade, aprovações e transparência com o cliente. Vamos por abas.",
        placement: "center",
        route: "/dashboard/hq",
        optional: false,
      },
      {
        id: "radar",
        title: "Radar de Projetos",
        description:
          "Compare orçamento contratado, horas consumidas, saldo e excedente. Projetos sem orçamento aparecem separados para não distorcer o percentual. Abra o projeto para revisar o planejamento.",
        target: '[data-tour="hq-tab-radar"]',
        placement: "bottom",
      },
      {
        id: "budget-overview",
        title: "Orçamento em primeiro plano",
        description:
          "Saldo soma as horas ainda disponíveis em cada projeto. Excedente soma os estouros individuais: a folga de um projeto não esconde o excesso de outro. As previsões usam semanas completas e são estimativas.",
        target: '[data-tour="hq-budget-overview"]',
        placement: "bottom",
        route: "/dashboard/hq?tab=radar",
        roles: LEADERSHIP,
      },
      {
        id: "radar-filters",
        title: "Encontre onde agir",
        description:
          "Busque projeto ou cliente, filtre o risco e ordene por prioridade, consumo ou nome. Revise os projetos sem orçamento para habilitar suas previsões.",
        target: '[data-tour="hq-radar-filters"]',
        placement: "bottom",
        route: "/dashboard/hq?tab=radar",
        roles: LEADERSHIP,
      },
      {
        id: "capacity",
        title: "Capacidade",
        description:
          "A matriz mostra horas planejadas versus registradas por pessoa e semana — sobrecarga e ociosidade aparecem antes de virarem problema.",
        target: '[data-tour="hq-tab-capacity"]',
        placement: "bottom",
      },
      {
        id: "capacity-summary",
        title: "Planeje com a capacidade real",
        description:
          "Confira a capacidade semanal configurada, as horas planejadas e os conflitos de alocação. Histórico registrado não é previsão de disponibilidade. Busque uma pessoa e ajuste suas semanas futuras na matriz.",
        target: '[data-tour="hq-capacity-summary"]',
        placement: "bottom",
        route: "/dashboard/hq?tab=capacity",
        roles: LEADERSHIP,
      },
      {
        id: "capacity-matrix",
        title: "Do diagnóstico à alocação",
        description:
          "As semanas passadas e a atual mostram registros; as futuras mostram planejamento. Selecione uma célula futura para distribuir horas por projeto e revisar sobrecargas.",
        target: '[data-tour="hq-capacity-matrix"]',
        placement: "top",
        route: "/dashboard/hq?tab=capacity",
        roles: LEADERSHIP,
      },
      {
        id: "approvals",
        title: "Aprovações inteligentes",
        description:
          "Timesheets conformes podem ser aprovados em lote; os que têm exceção ficam separados para revisão individual. Rejeição sempre exige motivo.",
        target: '[data-tour="hq-tab-approvals"]',
        placement: "bottom",
      },
      {
        id: "approval-summary",
        title: "Uma fila com contexto",
        description:
          "Veja o volume pendente e os alertas antes de decidir. Ausência de alertas não garante a correção: revise os lançamentos quando necessário e confirme quais timesheets entrarão no lote.",
        target: '[data-tour="hq-approvals-summary"]',
        placement: "bottom",
        route: "/dashboard/hq?tab=approvals",
        roles: LEADERSHIP,
      },
      {
        id: "approval-queue",
        title: "Revise antes de aprovar",
        description:
          "Busque pessoa, projeto ou período e revise os lançamentos. Semanas na virada do mês são aprovadas por mês. Aprovar um período ainda em andamento exige confirmação individual; períodos aprovados podem ser reabertos por quem tem permissão.",
        target: '[data-tour="hq-approvals-queue"]',
        placement: "top",
        route: "/dashboard/hq?tab=approvals",
        roles: LEADERSHIP,
      },
      {
        id: "timesheets-approvals-filters",
        title: "Fila completa e histórico de aprovações",
        description:
          "Na tela de Aprovações você filtra por colaborador, mês, status ou semanas fracionadas, e alterna para a aba Aprovados / Histórico para reabrir períodos já aprovados quando precisar ajustar lançamentos.",
        target: '[data-tour="approvals-filters"]',
        placement: "bottom",
        route: "/dashboard/timesheets/approvals",
        roles: LEADERSHIP,
      },
      {
        id: "portal",
        title: "Portal do Cliente",
        description:
          "Gere um link somente-leitura, com senha opcional, para o cliente acompanhar horas e escopo sem precisar de conta.",
        target: '[data-tour="hq-tab-portal"]',
        placement: "bottom",
      },
      {
        id: "team-hours",
        title: "Horas da Equipe",
        description:
          "A visão consolidada para conferência e exportação: filtre por pessoa, projeto e período e leve para Excel ou PDF.",
        target: '[data-tour="nav-team-hours"]',
        placement: "right",
      },
      {
        id: "team-hours-period",
        title: "Comece pelo período",
        description:
          "Os atalhos 7d, 30d e 90d cobrem a maioria das conferências; o calendário abre um intervalo livre. Todo o resto da tela responde a esta escolha.",
        target: '[data-tour="team-hours-period"]',
        placement: "bottom",
        route: "/dashboard/team-hours",
        hint: "Períodos mais curtos carregam mais rápido.",
      },
      {
        id: "team-hours-filters",
        title: "Refine sem perder o total",
        description:
          "Busca, projeto, pessoa e ordenação rodam no banco — os indicadores acima recalculam junto e a tabela nunca carrega mais que uma página.",
        target: '[data-tour="team-hours-filters"]',
        placement: "bottom",
        route: "/dashboard/team-hours",
      },
      {
        id: "team-hours-views",
        title: "Duas leituras da mesma seleção",
        description:
          "Por colaborador mostra a semana e a divisão por projeto de quem você selecionar na lista. Registros detalhados é a conferência linha a linha.",
        target: '[data-tour="team-hours-views"]',
        placement: "bottom",
        route: "/dashboard/team-hours",
      },
      {
        id: "project-phases",
        title: "Projetos do Azure e novas fases",
        description:
          "Importe projetos do Azure DevOps por aqui. Cliente renovou com novo orçamento no mesmo DevOps? Abra o projeto e use Nova fase: a fase anterior é encerrada com o histórico intacto e o orçamento recomeça do zero.",
        target: '[data-tour="projects-import-azure"]',
        placement: "bottom",
        route: "/dashboard/projects",
        hint: "As fases ficam lado a lado no card Fases do projeto.",
      },
      {
        id: "people",
        title: "Equipe",
        description:
          "Cadastro de pessoas: papel, gestor direto, capacidade semanal e status. Admins também convidam novos usuários por aqui.",
        target: '[data-tour="nav-people"]',
        placement: "right",
      },
      {
        id: "outro",
        title: "Uma regra importante",
        description:
          "Gestores não aprovam o próprio timesheet — ele sobe para o nível acima. Admins podem aprovar qualquer um, inclusive o próprio.",
        placement: "center",
        optional: false,
      },
    ],
  },
  {
    id: "admin-setup",
    title: "Configuração da plataforma",
    description:
      "Integrações, convites, automações e publicação de novidades para toda a empresa.",
    icon: "settings",
    estimatedMinutes: 3,
    roles: ADMIN_ONLY,
    entryRoute: "/dashboard/settings?tab=integrations",
    steps: [
      {
        id: "intro",
        title: "O que só o admin enxerga",
        description:
          "Integrações, automações e comunicação com a empresa inteira. Vale conferir tudo antes do primeiro ciclo de fechamento.",
        placement: "center",
        route: "/dashboard/settings?tab=integrations",
        optional: false,
      },
      {
        id: "tabs",
        title: "Configurações por área",
        description:
          "Experiência, produtividade, Operador IA, integrações e operações. A aba Operações é exclusiva de gestores e admins.",
        target: '[data-tour="settings-tabs"]',
        placement: "bottom",
      },
      {
        id: "integrations",
        title: "Azure DevOps, editor, Teams e MCP",
        description:
          "Conecte o Azure DevOps para vincular work items, a extensão do editor para o cronômetro no rodapé do VS Code, o Teams para notificações e digests, e o MCP para operar o tracker conversando com seu agente de IA.",
        target: '[data-tour="settings-integrations"]',
        placement: "top",
      },
      {
        id: "teams-app-admin",
        title: "Publicar o app do Teams",
        description:
          "Registre um Azure Bot (plano gratuito), cole App ID e segredo, teste as credenciais e baixe o pacote do app para publicar no Teams admin center. A partir daí, todos registram horas por chat.",
        target: '[data-tour="teams-app-admin"]',
        placement: "top",
        route: "/dashboard/settings/integrations/teams",
        roles: ADMIN_ONLY,
      },
      {
        id: "teams-central-pilot",
        title: "Testar o bot central",
        description:
          "Quando o piloto estiver configurado, envie um card de teste para seu chat no Teams e consulte a entrega pelo OptNotifications.",
        target: '[data-tour="teams-central-pilot"]',
        placement: "top",
        route: "/dashboard/settings/integrations/teams",
        roles: ADMIN_ONLY,
        optional: true,
      },
      {
        id: "teams-meeting-watch",
        title: "Lembrete de reunião instantâneo",
        description:
          "Com a permissão OnlineMeetings.Read.All concedida no Entra, o card “Sua reunião terminou” chega segundos após a pessoa sair da chamada do Teams, com o tempo real que ela ficou. Este indicador mostra se a permissão já está valendo.",
        target: '[data-tour="teams-meeting-watch"]',
        placement: "top",
        route: "/dashboard/settings/integrations/teams",
        roles: ADMIN_ONLY,
        optional: true,
      },
      {
        id: "people",
        title: "Convidar pessoas",
        description:
          "Convites saem por e-mail e criam a conta no primeiro acesso. O papel padrão é membro — promova a gestor ou admin quando necessário.",
        target: '[data-tour="nav-people"]',
        placement: "right",
      },
      {
        id: "changelog",
        title: "Publicar novidades",
        description:
          "Cada versão publicada vira um aviso único para a equipe. Bem usado, é o canal mais eficiente para elevar a adesão do produto.",
        target: '[data-tour="header-changelog"]',
        placement: "bottom",
      },
      {
        id: "release-video",
        title: "Notas e vídeo da versão",
        description:
          "Em Nova Versão, registre as notas e escolha o showcase Remotion correspondente. O preset v1.10.0 já está disponível. Revise o rascunho antes de publicar para a equipe.",
        target: '[data-tour="release-create"]',
        placement: "bottom",
        route: "/dashboard/releases",
        roles: ADMIN_ONLY,
        allowInteraction: true,
      },
      {
        id: "operations-holidays",
        title: "Calendário de feriados e emendas",
        description:
          "Na aba Operações, sincronize os feriados nacionais (BrasilAPI) junto aos feriados do Espírito Santo e de Vila Velha (como 23 de maio e Nossa Senhora da Penha), ou cadastre emendas da empresa. Feriados ativos zeram a meta do dia e silenciam cobranças.",
        target: '[data-tour="operations-holidays"]',
        placement: "top",
        route: "/dashboard/settings?tab=operations",
        roles: ADMIN_ONLY,
      },
      {
        id: "outro",
        title: "Antes de liberar para todos",
        description:
          "Confira o agendamento de lembretes, o digest semanal e o remetente de e-mail em Configurações, na aba Operações.",
        placement: "center",
        optional: false,
      },
    ],
  },
];

const TOUR_BY_ID = new Map<TourId, TourDefinition>(
  TOURS.map((tour) => [tour.id, tour]),
);

export function getTour(id: string): TourDefinition | null {
  return TOUR_BY_ID.get(id as TourId) ?? null;
}

export function isTourId(value: unknown): value is TourId {
  return typeof value === "string" && TOUR_BY_ID.has(value as TourId);
}

/** Tours the role is allowed to run, in catalogue order. */
export function getToursForRole(role: UserRole): TourDefinition[] {
  return TOURS.filter((tour) => tour.roles.includes(role));
}

/** Steps of a tour that apply to the role, in order. */
export function getStepsForRole(
  tour: TourDefinition,
  role: UserRole,
): TourDefinition["steps"] {
  return tour.steps.filter((step) => !step.roles || step.roles.includes(role));
}
