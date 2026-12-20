// Portable program declarations. The device compiler validates package
// exports, supported expressions and widget limits after TypeScript parsing.
declare module 'tavi:ui' {
  export function screen(title: string, subtitle?: string): void
  export function textInput(label: string): Promise<string>
  export function metric(label: string, value: number): void
  export function progressBar(label: string, value: number, max: number): void
  export function sampleButton(label: string, text: string): void
  export function clearButton(label: string): void
}
declare module 'tavi:text' {
  export function words(text: string): number
  export function characters(text: string): number
  export function lineBreaks(text: string): number
  export function readingMinutes(text: string, wpm: number): number
}
declare module 'tavi:cli' {
  export function readArgs(prompt?: string): Promise<string>
  export function inputBytes(text: string): number
}
declare module 'tavi:*'
