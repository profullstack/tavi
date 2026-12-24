export interface Json<T> {
  /** Parse JSON text. Throws a ShapeError that names the path of the first value that does not fit. */
  parse(text: string): T
  /** Check a value that is already parsed. Returns a copy with only the declared fields. */
  check(value: unknown): T
  stringify(value: T, space?: number | string): string
  is(value: unknown): value is T
}
/** Write json<Order>() with Order declared in the file or imported from your own files. The compiler supplies the description of Order. */
export function json<T>(types?: unknown, name?: string): Json<T>
export class ShapeError extends TypeError { readonly path: string }
export function flags<T extends Record<string, string | number | boolean>>(defaults: T, options?: {
  short?: Partial<Record<keyof T, string>>
  help?: Partial<Record<keyof T, string>>
  usage?: string
  args?: string[]
}): T & { _: string[] }
