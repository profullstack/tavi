export interface Model<S, A> {
  init: S | readonly S[] | (() => S)
  actions: readonly A[] | ((state: S) => readonly A[])
  /** Change the state or return a new one. Return null when the action cannot happen. */
  next: (state: S, action: A) => S | null | void
  rules?: Record<string, (state: S) => unknown>
  /** Also fail on a state no action leaves. */
  deadlock?: boolean
  /** Stop after this many states. The default is 100000. */
  limit?: number
}
export interface Report<S, A> { ok: boolean; rule: string | null; states: number; complete: boolean; path: { action: A | null; state: S }[] }
export function explore<S, A>(model: Model<S, A>): Report<S, A>
export function prove<S, A>(model: Model<S, A>): Report<S, A>
export class ModelError extends Error { readonly report: Report<unknown, unknown> }
