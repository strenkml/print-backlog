import type { NotificationDTO } from "./types";

type Listener = (dto: NotificationDTO) => void;

// Shared through globalThis: Next bundles route handlers and server actions separately.
const g = globalThis as unknown as { __notifyListeners?: Map<string, Set<Listener>> };
const listeners = (g.__notifyListeners ??= new Map());

/** In-process pub/sub, keyed by recipient user id. */
export const bus = {
  emit(userId: string, dto: NotificationDTO): void {
    for (const fn of listeners.get(userId) ?? []) {
      try {
        fn(dto);
      } catch (e) {
        console.warn("notification listener failed", e);
      }
    }
  },
  subscribe(userId: string, fn: Listener): () => void {
    const set = listeners.get(userId) ?? new Set<Listener>();
    set.add(fn);
    listeners.set(userId, set);
    return () => {
      set.delete(fn);
      if (set.size === 0) listeners.delete(userId);
    };
  },
  listenerCount(userId: string): number {
    return listeners.get(userId)?.size ?? 0;
  },
};
