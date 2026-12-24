export interface Draw {
  int(min?: number, max?: number): number
  float(min?: number, max?: number): number
  bool(): boolean
  pick<T>(choices: readonly T[]): T
  list<T>(make: (t: Draw) => T, size?: { min?: number; max?: number }): T[]
  string(options?: { min?: number; max?: number; from?: string }): string
  assume(condition: unknown): void
}
export function test(name: string, fn: (t: Draw) => unknown): void
export function test(name: string, options: { runs?: number; seed?: number }, fn: (t: Draw) => unknown): void
export function assert(value: unknown, message?: string): asserts value
export function equal<T>(actual: T, expected: T, message?: string): void
export function near(actual: number, expected: number, within?: number): void
export function throws(fn: () => Promise<unknown>, match?: RegExp | string | (new (...a: any[]) => Error)): Promise<unknown>
export function throws(fn: () => unknown, match?: RegExp | string | (new (...a: any[]) => Error)): unknown
