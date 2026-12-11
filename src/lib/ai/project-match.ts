/**
 * Resolução tolerante de referências de projeto escritas em texto livre.
 *
 * Pura e sem I/O: o modelo costuma reescrever o nome/código do projeto de forma
 * ligeiramente diferente a cada chamada (acento, travessão, typo no código),
 * então a comparação precisa ser normalizada e tolerar erros pequenos.
 */

import { isLiveProjectStatus } from "@/lib/projects/phases";

export interface MatchableProject {
  id: string;
  name: string;
  code: string;
}

export interface ReadableMatchableProject extends MatchableProject {
  status?: string | null;
  clientName?: string | null;
}

export type ProjectMatchTier =
  | "id"
  | "exact"
  | "contains"
  | "fuzzy"
  | "ambiguous"
  | "none";

export interface ProjectMatchResult<T extends MatchableProject> {
  project: T | null;
  tier: ProjectMatchTier;
  /** Candidatos plausíveis quando não houve vencedor único. */
  candidates: T[];
}

/** minúsculas, sem acento, pontuação vira espaço (— – - _ / etc.). */
export function normalizeProjectText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function tokenize(value: string): string[] {
  return normalizeProjectText(value)
    .split(" ")
    .filter((token) => token.length > 0);
}

function editDistance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + cost,
      );
    }
    previous = current;
  }
  return previous[b.length];
}

function tokensMatch(needle: string, candidate: string): boolean {
  if (needle === candidate) return true;
  // Tokens curtos (ex.: "f2", "376") só casam exatamente.
  if (needle.length < 5 || candidate.length < 5) return false;
  const limit = needle.length >= 9 ? 2 : 1;
  return editDistance(needle, candidate, limit) <= limit;
}

/** Fração (0..1) dos tokens da referência encontrados no nome+código. */
function tokenCoverage(
  needleTokens: string[],
  project: MatchableProject,
): number {
  if (needleTokens.length === 0) return 0;
  const haystack = [...tokenize(project.name), ...tokenize(project.code)];
  const hits = needleTokens.filter((token) =>
    haystack.some((candidate) => tokensMatch(token, candidate)),
  ).length;
  return hits / needleTokens.length;
}

const FUZZY_MIN_COVERAGE = 0.6;

export function resolveProjectReference<T extends MatchableProject>(
  reference: string | undefined | null,
  projects: T[],
): ProjectMatchResult<T> {
  const none: ProjectMatchResult<T> = {
    project: null,
    tier: "none",
    candidates: [],
  };
  if (!reference) return none;
  const needle = normalizeProjectText(reference);
  if (!needle) return none;

  const byId = projects.find((p) => p.id === reference.trim());
  if (byId) return { project: byId, tier: "id", candidates: [byId] };

  const exact = projects.filter(
    (p) =>
      normalizeProjectText(p.name) === needle ||
      normalizeProjectText(p.code) === needle,
  );
  if (exact.length === 1) {
    return { project: exact[0], tier: "exact", candidates: exact };
  }

  const contains = projects.filter((p) => {
    const name = normalizeProjectText(p.name);
    const code = normalizeProjectText(p.code);
    return (
      (name !== "" && (name.includes(needle) || needle.includes(name))) ||
      (code !== "" && (code.includes(needle) || needle.includes(code)))
    );
  });
  if (contains.length === 1) {
    return { project: contains[0], tier: "contains", candidates: contains };
  }
  if (contains.length > 1) {
    // Prefere o mais específico (nome mais longo contido na referência).
    const ranked = [...contains].sort(
      (a, b) =>
        normalizeProjectText(b.name).length -
        normalizeProjectText(a.name).length,
    );
    const best = ranked[0];
    const bestLen = normalizeProjectText(best.name).length;
    const tied = ranked.filter(
      (p) => normalizeProjectText(p.name).length === bestLen,
    );
    if (tied.length === 1 && needle.includes(normalizeProjectText(best.name))) {
      return { project: best, tier: "contains", candidates: contains };
    }
    return { project: null, tier: "ambiguous", candidates: contains };
  }

  const needleTokens = tokenize(reference);
  const scored = projects
    .map((project) => ({
      project,
      score: tokenCoverage(needleTokens, project),
    }))
    .filter((entry) => entry.score >= FUZZY_MIN_COVERAGE)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) return none;
  const candidates = scored.slice(0, 5).map((entry) => entry.project);
  const [first, second] = scored;
  if (!second || first.score > second.score) {
    return { project: first.project, tier: "fuzzy", candidates };
  }
  return { project: null, tier: "ambiguous", candidates };
}

const MULTI_REFERENCE_SEPARATOR = /\s*(?:,|;|\+|\||\be\b|\band\b|\n)\s*/i;

/**
 * Normaliza a lista de referências pedida ao modelo. Quando uma referência
 * não casa inteira mas parece conter vários projetos ("A, B e C"), divide em
 * partes — o modelo às vezes junta tudo em um único texto.
 * Sempre devolve ao menos um item (undefined = projeto não informado).
 */
export function expandProjectReferences<T extends MatchableProject>(
  references: Array<string | undefined>,
  projects: T[],
): Array<string | undefined> {
  const expanded: Array<string | undefined> = [];
  for (const reference of references) {
    const text = reference?.trim();
    if (!text) continue;
    if (resolveProjectReference(text, projects).project) {
      expanded.push(text);
      continue;
    }
    const parts = text
      .split(MULTI_REFERENCE_SEPARATOR)
      .map((part) => part.trim())
      .filter((part) => part.length > 0);
    if (parts.length > 1) expanded.push(...parts);
    else expanded.push(text);
  }
  return expanded.length > 0 ? expanded : [undefined];
}

/**
 * Filtro para listagens: aceita vários termos ("A, B e C") e tolera acento,
 * pontuação e erros pequenos. Um projeto entra se qualquer termo o encontra
 * (por texto contido ou por cobertura de palavras).
 */
export function filterProjectsByQuery<T extends MatchableProject>(
  query: string | undefined | null,
  projects: T[],
): T[] {
  const text = query?.trim();
  if (!text) return projects;
  const terms = text
    .split(MULTI_REFERENCE_SEPARATOR)
    .map((term) => normalizeProjectText(term))
    .filter((term) => term.length > 0);
  if (terms.length === 0) return projects;

  return projects.filter((project) => {
    const name = normalizeProjectText(project.name);
    const code = normalizeProjectText(project.code);
    return terms.some(
      (term) =>
        name.includes(term) ||
        code.includes(term) ||
        tokenCoverage(tokenize(term), project) >= FUZZY_MIN_COVERAGE,
    );
  });
}

const LEADING_PROJECT_FILLER =
  /^(?:(?:n[oa]s?|d[oa]s?|em|para|pelo|pela)\s+)?(?:projetos?|clientes?|setor(?:es)?(?:\s+d[eo])?)\s+/i;

function stripLeadingProjectFiller(reference: string): string {
  return reference.trim().replace(LEADING_PROJECT_FILLER, "").trim();
}

/**
 * Resolução de projeto para ferramentas de escrita/planejamento: aplica o
 * casamento tolerante padrão e, se não houver acerto direto, remove prefixos
 * conversacionais como "no projeto ..." ou "projeto ...".
 */
export function resolveLoggableProjectReference<T extends MatchableProject>(
  reference: string | undefined | null,
  projects: T[],
): ProjectMatchResult<T> {
  const direct = resolveProjectReference(reference, projects);
  if (direct.tier !== "none" || !reference) return direct;

  const stripped = stripLeadingProjectFiller(reference);
  if (stripped && stripped.toLowerCase() !== reference.trim().toLowerCase()) {
    return resolveProjectReference(stripped, projects);
  }

  return direct;
}

function resolveWithClientNameFallback<T extends ReadableMatchableProject>(
  reference: string,
  pool: T[],
): ProjectMatchResult<T> {
  const withClient = pool.filter((project) =>
    Boolean(project.clientName?.trim()),
  );
  if (withClient.length === 0) {
    return { project: null, tier: "none", candidates: [] };
  }

  const originalById = new Map(
    withClient.map((project) => [project.id, project]),
  );
  const projected = withClient.map((project) => ({
    id: project.id,
    name: `${project.clientName ?? ""} ${project.name}`.trim(),
    code: project.code,
  }));

  const matched = resolveProjectReference(reference, projected);
  return {
    project: matched.project
      ? (originalById.get(matched.project.id) ?? null)
      : null,
    tier: matched.tier,
    candidates: matched.candidates
      .map((candidate) => originalById.get(candidate.id))
      .filter((candidate): candidate is T => Boolean(candidate)),
  };
}

function resolvePoolForRead<T extends ReadableMatchableProject>(
  reference: string,
  pool: T[],
): ProjectMatchResult<T> {
  const direct = resolveProjectReference(reference, pool);
  if (direct.tier !== "none") return direct;

  const stripped = stripLeadingProjectFiller(reference);
  if (stripped && stripped.toLowerCase() !== reference.toLowerCase()) {
    const strippedMatch = resolveProjectReference(stripped, pool);
    if (strippedMatch.tier !== "none") return strippedMatch;

    const strippedClientMatch = resolveWithClientNameFallback(stripped, pool);
    if (strippedClientMatch.tier !== "none") return strippedClientMatch;
  }

  return resolveWithClientNameFallback(reference, pool);
}

/**
 * Resolução de projeto para ferramentas de leitura (resumo de horas e listagem
 * de lançamentos). Aceita UUID, código, nome parcial/completo, frases com
 * prefixos ("projeto X", "setor de X") e `clientName`, priorizando projetos
 * ativos/abertos em consultas parciais sem perder projetos arquivados/históricos.
 */
export function resolveReadableProjectReference<
  T extends ReadableMatchableProject,
>(reference: string | undefined | null, projects: T[]): ProjectMatchResult<T> {
  const none: ProjectMatchResult<T> = {
    project: null,
    tier: "none",
    candidates: [],
  };
  const trimmed = reference?.trim();
  if (!trimmed || projects.length === 0) return none;

  // 1. Exact ID match across every accessible project (any status).
  const byId = projects.find((project) => project.id === trimmed);
  if (byId) return { project: byId, tier: "id", candidates: [byId] };

  // 2. Exact name/code match across every accessible project (preserves
  // explicit queries for an archived phase over fuzzy matches on a live phase).
  const needle = normalizeProjectText(trimmed);
  if (needle) {
    const exact = projects.filter(
      (project) =>
        normalizeProjectText(project.name) === needle ||
        normalizeProjectText(project.code) === needle,
    );
    if (exact.length === 1) {
      return { project: exact[0], tier: "exact", candidates: exact };
    }
  }

  // 3. Prefer live (active/open) projects for partial/fuzzy queries so an old
  // archived phase does not cause false ambiguity against the active project.
  const liveProjects = projects.filter(
    (project) => !project.status || isLiveProjectStatus(project.status),
  );
  if (liveProjects.length > 0 && liveProjects.length < projects.length) {
    const liveMatch = resolvePoolForRead(trimmed, liveProjects);
    if (liveMatch.tier !== "none") return liveMatch;
  }

  // 4. Fall back to every accessible project (including archived/completed).
  return resolvePoolForRead(trimmed, projects);
}
