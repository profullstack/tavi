export type Task<T> = (signal: AbortSignal) => T | Promise<T>
export function all<T extends readonly Task<any>[] | []>(tasks: T): Promise<{ -readonly [K in keyof T]: T[K] extends Task<infer R> ? Awaited<R> : never }>
export function all<T extends Record<string, Task<any>>>(tasks: T): Promise<{ [K in keyof T]: T[K] extends Task<infer R> ? Awaited<R> : never }>
export function race<T>(tasks: readonly Task<T>[]): Promise<T>
export function raceOk<T>(tasks: readonly Task<T>[]): Promise<T>
export interface Scope { fork<T>(task: Task<T>): Promise<T>; readonly signal: AbortSignal }
export function scope<T>(body: (s: Scope) => T | Promise<T>): Promise<T>
export function scope<T>(options: { max?: number }, body: (s: Scope) => T | Promise<T>): Promise<T>
export function sleep(ms: number, signal?: AbortSignal): Promise<void>
export function timeout<T>(ms: number, task: Task<T>): Promise<T>
export class TimeoutError extends Error {}
