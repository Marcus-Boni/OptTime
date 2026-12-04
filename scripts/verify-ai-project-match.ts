/** Regressão: o Optbot deve resolver o projeto de forma consistente. */
import assert from "node:assert/strict";
import {
  expandProjectReferences,
  filterProjectsByQuery,
  normalizeProjectText,
  resolveProjectReference,
  resolveReadableProjectReference,
} from "@/lib/ai/project-match";

const projects = [
  {
    id: "p1",
    name: "ARCELORMITTAL - Diagnóstico Pátio de Sucatas — Fase 2",
    code: "ARCELORMITTAL-376-F2",
  },
  {
    id: "p2",
    name: "ARCELORMITTAL - Diagnóstico Pátio de Sucatas — Fase 1",
    code: "ARCELORMITTAL-376-F1",
  },
  { id: "p3", name: "OptSolv Web", code: "OPT-WEB" },
  { id: "p4", name: "OptSolv Mobile", code: "OPT-MOB" },
];

function pick(reference: string): string | null {
  return resolveProjectReference(reference, projects).project?.id ?? null;
}

assert.equal(normalizeProjectText("Diagnóstico — Pátio"), "diagnostico patio");

// Caso real reportado: mesmo pedido, três grafias do projeto.
assert.equal(
  pick("ARCELORMITTAL - Diagnóstico Pátio de Sucatas — Fase 2"),
  "p1",
);
assert.equal(
  pick("ARCELORMITTAL - Diagnostico Patio de Sucatas - Fase 2"),
  "p1",
);
assert.equal(pick("ARCELORMITTAL-376-F2"), "p1");
// Código com typo gerado pelo modelo (MITTEL em vez de MITTAL).
assert.equal(pick("ARCELORMITTEL-376-F2"), "p1");
assert.equal(pick("arcelormittal 376 f2"), "p1");

// Nome/código exato e por id.
assert.equal(pick("opt-web"), "p3");
assert.equal(pick("p4"), "p4");

// Ambíguo: nunca escolhe por conta própria.
const ambiguous = resolveProjectReference("ARCELORMITTAL", projects);
assert.equal(ambiguous.project, null);
assert.equal(ambiguous.tier, "ambiguous");
assert.equal(ambiguous.candidates.length, 2);
assert.equal(pick("OptSolv"), null);

// Sem relação: não casa.
assert.equal(pick("Projeto Inexistente XYZ"), null);
assert.equal(pick(""), null);

// Vários projetos no mesmo prompt.
assert.deepEqual(
  expandProjectReferences(
    ["OptSolv Web, OptSolv Mobile e ARCELORMITTAL-376-F2"],
    projects,
  ),
  ["OptSolv Web", "OptSolv Mobile", "ARCELORMITTAL-376-F2"],
);
assert.deepEqual(
  expandProjectReferences(["OptSolv Web", "OPT-MOB"], projects),
  ["OptSolv Web", "OPT-MOB"],
);
assert.deepEqual(expandProjectReferences([undefined], projects), [undefined]);

// list_projects: vários termos e tolerância no filtro.
{
  // Listagem é mais permissiva que a resolução: inclui também a Fase 1 parecida.
  const ids = filterProjectsByQuery(
    "OptSolv Web, ARCELORMITTAL-376-F2",
    projects,
  ).map((p) => p.id);
  assert.ok(ids.includes("p1") && ids.includes("p3") && !ids.includes("p4"));
}
assert.equal(filterProjectsByQuery("Diagnostico Patio", projects).length, 2);
assert.equal(filterProjectsByQuery("", projects).length, projects.length);
assert.equal(filterProjectsByQuery("inexistente xyz", projects).length, 0);

// Leitura (get_work_summary / list_time_entries): nome parcial, frase com
// prefixo ("projeto ...", "setor de ..."), clientName e prioridade para ativos.
const readableProjects = [
  {
    id: "ce-active",
    name: "Cidade Engenharia – Painel Estratégico",
    code: "CIDENG-PE",
    status: "active",
    clientName: "Cidade Engenharia",
  },
  {
    id: "ce-archived",
    name: "Cidade Engenharia – Fase 1",
    code: "CIDENG-F1",
    status: "archived",
    clientName: "Cidade Engenharia",
  },
  {
    id: "sicoob",
    name: "SICOOB – Gestão de Projetos Sociais",
    code: "SICOOB-GPS",
    status: "active",
    clientName: "SICOOB",
  },
  {
    id: "acme-portal",
    name: "Portal de Vendas",
    code: "PV-01",
    status: "active",
    clientName: "Acme Corp",
  },
  {
    id: "legacy",
    name: "Legado Financeiro 2024",
    code: "LEG-24",
    status: "archived",
    clientName: null,
  },
];

// Nome parcial prioriza projeto ativo em vez de gerar ambiguidade com arquivado.
assert.equal(
  resolveReadableProjectReference("Cidade Engenharia", readableProjects).project
    ?.id,
  "ce-active",
);
// Frases naturais do usuário ("projeto ...", "setor de ...").
assert.equal(
  resolveReadableProjectReference(
    "no projeto cidade engenharia",
    readableProjects,
  ).project?.id,
  "ce-active",
);
assert.equal(
  resolveReadableProjectReference("setor de engenharia", readableProjects)
    .project?.id,
  "ce-active",
);
// Referência explícita (nome exato ou ID) ainda alcança projeto arquivado.
assert.equal(
  resolveReadableProjectReference(
    "Cidade Engenharia – Fase 1",
    readableProjects,
  ).project?.id,
  "ce-archived",
);
assert.equal(
  resolveReadableProjectReference("ce-archived", readableProjects).project?.id,
  "ce-archived",
);
// Histórico: projeto apenas arquivado continua encontrável por nome parcial.
assert.equal(
  resolveReadableProjectReference("Legado Financeiro", readableProjects).project
    ?.id,
  "legacy",
);
// Fallback por clientName quando o nome do projeto não contém o cliente.
assert.equal(
  resolveReadableProjectReference("Acme Corp", readableProjects).project?.id,
  "acme-portal",
);
// Dois projetos ativos com o mesmo prefixo retornam ambíguo (nunca 0min silencioso).
const twoLiveProjects = [
  ...readableProjects,
  {
    id: "ce-mobile",
    name: "Cidade Engenharia – App Mobile",
    code: "CIDENG-MOB",
    status: "active",
    clientName: "Cidade Engenharia",
  },
];
const ambiguousLive = resolveReadableProjectReference(
  "Cidade Engenharia",
  twoLiveProjects,
);
assert.equal(ambiguousLive.project, null);
assert.equal(ambiguousLive.tier, "ambiguous");
assert.equal(ambiguousLive.candidates.length, 2);

// Projeto inexistente retorna none (ferramentas reportam project_not_found).
assert.equal(
  resolveReadableProjectReference("Projeto Fantasma", readableProjects).tier,
  "none",
);

console.log("verify-ai-project-match: ok");
