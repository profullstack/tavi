export interface Files {
  read(path: string): string
  readBytes(path: string): Uint8Array
  write(path: string, data: string | Uint8Array): void
  exists(path: string): boolean
  remove(path: string): void
  list(path?: string): string[]
}
export interface Clock { now(): number; sleep(ms: number): Promise<void> }
export interface RandomSource { next(): number }
export interface Env { get(name: string): string | undefined }
export interface Net { fetch(input: string | URL | Request, init?: RequestInit): Promise<Response> }
export interface Services { files?: Files; clock?: Clock; random?: RandomSource; env?: Env; net?: Net }
export const files: Files
export const clock: Clock
export const env: Env
export const net: Net
export const random: RandomSource & { int(min: number, max: number): number; pick<T>(choices: readonly T[]): T }
export function provide<T>(services: Services, fn: () => T): T
export function memoryFiles(initial?: Record<string, string | Uint8Array>): Files
export function faultyFiles(options?: { failRead?: number; failWrite?: number; on?: Files }): Files
export function fixedClock(ms?: number): Clock
export function seededRandom(seed?: number): RandomSource
export function fixedEnv(values?: Record<string, string>): Env
