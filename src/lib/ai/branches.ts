/**
 * Pure conversation branching & checkpoint state helpers — inspired by
 * `assistant-ui` BranchPicker, `kokonutui/ai-branches`, and
 * `elements.ai-sdk.dev/components/checkpoint`.
 *
 * Designed to stay 100% backwards-compatible with TimeBot's linear `messages`
 * array persisted in PostgreSQL and localStorage:
 * - Each fork point (`forkMessageId`) stores alternative tails (`branches`).
 * - The active branch always lives directly in `thread.messages`, so existing
 *   consumers (transcripts, history window, search previews) work untouched.
 */

export interface ConversationFork<TMessage extends { id: string }> {
  /** Index in `messages` where this fork begins. */
  atIndex: number;
  /** Every saved variant starting from `atIndex` (including the active one). */
  variants: TMessage[][];
  /** Currently visible variant index inside `variants`. */
  activeIndex: number;
}

export interface BranchInfo {
  forkKey: string;
  current: number;
  total: number;
  canPrev: boolean;
  canNext: boolean;
}

/**
 * Forks the conversation at `atIndex`: archives the current tail
 * (`messages.slice(atIndex)`) as a variant and swaps in `replacementTail` as
 * the newly active variant.
 */
export function forkConversationAt<TMessage extends { id: string }>(
  messages: TMessage[],
  forks: Record<string, ConversationFork<TMessage>>,
  atIndex: number,
  replacementTail: TMessage[],
): {
  messages: TMessage[];
  forks: Record<string, ConversationFork<TMessage>>;
} {
  const safeIndex = Math.max(0, Math.min(atIndex, messages.length));
  const prefix = messages.slice(0, safeIndex);
  const currentTail = messages.slice(safeIndex);

  // Drop deeper forks that belonged strictly to the replaced tail.
  const nextForks: Record<string, ConversationFork<TMessage>> = {};
  for (const [key, fork] of Object.entries(forks)) {
    if (fork.atIndex <= safeIndex) {
      nextForks[key] = fork;
    }
  }

  const forkKey = String(safeIndex);
  const existing = nextForks[forkKey];

  if (existing) {
    const variants = existing.variants.map((variant, idx) =>
      idx === existing.activeIndex ? currentTail : variant,
    );
    variants.push(replacementTail);
    nextForks[forkKey] = {
      atIndex: safeIndex,
      variants,
      activeIndex: variants.length - 1,
    };
  } else {
    nextForks[forkKey] = {
      atIndex: safeIndex,
      variants: [currentTail, replacementTail],
      activeIndex: 1,
    };
  }

  return {
    messages: [...prefix, ...replacementTail],
    forks: nextForks,
  };
}

/**
 * Switches a fork at `atIndex` to `targetVariantIndex`, saving any latest
 * updates on the currently active tail before swapping.
 */
export function switchConversationBranch<TMessage extends { id: string }>(
  messages: TMessage[],
  forks: Record<string, ConversationFork<TMessage>>,
  atIndex: number,
  targetVariantIndex: number,
): {
  messages: TMessage[];
  forks: Record<string, ConversationFork<TMessage>>;
} {
  const forkKey = String(atIndex);
  const existing = forks[forkKey];
  if (!existing) return { messages, forks };

  const clamped = Math.max(
    0,
    Math.min(targetVariantIndex, existing.variants.length - 1),
  );
  if (clamped === existing.activeIndex) return { messages, forks };

  const prefix = messages.slice(0, atIndex);
  const currentTail = messages.slice(atIndex);

  const updatedVariants = existing.variants.map((variant, idx) =>
    idx === existing.activeIndex ? currentTail : variant,
  );
  const nextTail = updatedVariants[clamped] ?? [];

  const nextForks: Record<string, ConversationFork<TMessage>> = {};
  for (const [key, fork] of Object.entries(forks)) {
    if (fork.atIndex < atIndex) {
      nextForks[key] = fork;
    }
  }

  nextForks[forkKey] = {
    atIndex,
    variants: updatedVariants,
    activeIndex: clamped,
  };

  return {
    messages: [...prefix, ...nextTail],
    forks: nextForks,
  };
}

/**
 * Synchronizes the currently active tail into any forks whose `atIndex` sits
 * before the end of `messages`, ensuring streamed deltas stay preserved when
 * switching branches later.
 */
export function syncActiveTailIntoForks<TMessage extends { id: string }>(
  messages: TMessage[],
  forks: Record<string, ConversationFork<TMessage>>,
): Record<string, ConversationFork<TMessage>> {
  const entries = Object.entries(forks);
  if (entries.length === 0) return forks;

  const next: Record<string, ConversationFork<TMessage>> = {};
  for (const [key, fork] of entries) {
    if (fork.atIndex > messages.length) continue;
    const activeTail = messages.slice(fork.atIndex);
    next[key] = {
      ...fork,
      variants: fork.variants.map((variant, idx) =>
        idx === fork.activeIndex ? activeTail : variant,
      ),
    };
  }
  return next;
}

/**
 * Resolves branch stepper metadata for a given message index, if a fork exists
 * at that point.
 */
export function getBranchInfoAt<TMessage extends { id: string }>(
  forks: Record<string, ConversationFork<TMessage>> | undefined,
  atIndex: number,
): BranchInfo | null {
  if (!forks) return null;
  const fork = forks[String(atIndex)];
  if (!fork || fork.variants.length < 2) return null;

  return {
    forkKey: String(atIndex),
    current: fork.activeIndex + 1,
    total: fork.variants.length,
    canPrev: fork.activeIndex > 0,
    canNext: fork.activeIndex < fork.variants.length - 1,
  };
}

/**
 * Rewinds a conversation to keep messages through `inclusiveEndIndex`
 * (Checkpoint restore from `elements.ai-sdk.dev/components/checkpoint`).
 */
export function restoreToCheckpoint<TMessage extends { id: string }>(
  messages: TMessage[],
  forks: Record<string, ConversationFork<TMessage>>,
  inclusiveEndIndex: number,
): {
  messages: TMessage[];
  forks: Record<string, ConversationFork<TMessage>>;
} {
  const nextMessages = messages.slice(0, inclusiveEndIndex + 1);
  const nextForks: Record<string, ConversationFork<TMessage>> = {};
  for (const [key, fork] of Object.entries(forks)) {
    if (fork.atIndex <= inclusiveEndIndex) {
      nextForks[key] = fork;
    }
  }
  return { messages: nextMessages, forks: nextForks };
}
