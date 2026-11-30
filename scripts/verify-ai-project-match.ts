/** Regressão: o Optbot deve resolver o projeto de forma consistente. */
import assert from "node:assert/strict";
import {
  expandProjectReferences,
  normalizeProjectText,
  resolveProjectReference,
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

console.log("verify-ai-project-match: ok");
