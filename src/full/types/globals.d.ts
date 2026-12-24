// Names every .tavi file has without an import.
declare function print(value: unknown): void
declare function print(label: string | number, ...values: unknown[]): void
declare function readText(prompt?: string): Promise<string>
declare function readBytes(): Promise<Uint8Array>
declare interface TaviRefinement<T, Base> {
  /** Return the value when it satisfies the rule. Throw a RefinementError when it does not. */
  check(value: Base): T
  is(value: Base): value is T & Base
  readonly rule: string
  readonly typeName: string
}
declare function __refine<T, Base>(name: string, rule: string, test: (self: Base) => unknown, parent?: unknown): TaviRefinement<T, Base>
interface String {
  /** Words separated by ASCII white space. */
  words(): number
  /** The UTF-8 bytes. */
  bytes(): Uint8Array
  /** Unicode characters. length counts UTF-16 units. */
  chars(): number
}
interface Uint8Array { count(byte: number | string): number; text(): string }
