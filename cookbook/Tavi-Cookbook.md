# The Tavi Cookbook

**Tavi 0.4.6 · Sixth edition · 132 recipes and 132 worked exercises**

[Read the documentation](https://tavi.pit.world/docs) · [Open the Playground](https://tavi.pit.world/playground) · [Browse modules](https://tavi.pit.world/lib)

## Getting started

### A first run

On Linux or macOS, use Node.js 22.18 or newer, curl and tar. Native runs need a C11 compiler. This edition covers Tavi 0.4.6. Start in a new working folder.

```sh
curl -fsSL https://tavi.pit.world/install.sh | sh
export PATH="$HOME/.local/bin:$PATH"
tavi --version
tavi demo
```

You should see Answer: 42. For future updates, run tavi upgrade.

#### Make one small program

Save these two lines as hello.tavi. The first line reads input. The second displays a word count.

```tavi
const text = await readText()
print("Words", text.words())
```

#### Check, then run

```sh
tavi check hello.tavi
tavi run hello.tavi
tavi run hello.tavi --input 'hello world'
```

At the Input prompt, type hello world and press Enter. Expect Words: 2. The last command supplies the same text without a prompt. Files and pipes keep every line ending.

To echo your input, add print(text). In the Playground, type into the Input box. For the recipes, run each command from the recipes folder in the ZIP.

### How to read Tavi

A Tavi program is a sequence of definitions and outputs. The compiler infers the type of a constant from its value. Use an annotation where an interface needs an explicit check.

#### Trace the values

```tavi
function total(n: number, unit: number) {
  return n * unit
}
const items = 3
print("Cost", total(items, 4))
```

The variables n and unit exist inside the function. The caller supplies 3 and 4. Multiplication returns 12, and the outer print adds the label. Functions in this preview have one return expression. Pass every needed value as an argument.

#### Know the boundaries

The three value types are number, string and bytes. Arithmetic uses 64-bit floating point. A decimal point is allowed in a number, while exponent notation and numeric separators are outside the grammar.

There are no user-defined loops or branches in 0.2. The compiler expands calls and emits the loops behind the built-in counters. Recursive functions are rejected. Use up to 64 print statements with text or numbers.

### Control the input

Choose one top-level input binding, then reuse that value. Use await with readText(), readBytes(), the CLI module’s readArgs() or the UI module’s textInput(). This preview supports a single input operation per program.

#### Text or binary

```tavi
const s = await readText()
print("Bytes", s.bytes().length)
```

Use readText for valid UTF-8. The character counter counts non-continuation bytes. It cannot validate a byte stream or tell how many symbols a font draws. Use readBytes when a file may contain arbitrary values.

#### Reproduce an exact sample

```tavi
const data = await readBytes()
print("Bytes", data.length)
```

Save this second program as size.tavi. Each pair of hex digits represents one byte. Here 41 is A, 00 is a zero byte, 42 is B and 0a is a line feed. The result is Bytes: 4.

```sh
tavi run size.tavi --hex 4100420a
```

Use --input for literal text without an added newline. Use --input-file for longer samples or arbitrary bytes. In the recipes folder, try the original input for recipe 19.

```sh
tavi run 19a.tavi --input-file 19a.in
```

### Use a module

Tavi ships with a local directory of typed functions. Search by name, inspect the example and pin a version in your project.

```sh
tavi search x402
tavi info x402-gateway
tavi install @profullstack/x402-gateway
tavi list
```

The short name x402-gateway works too. Keep tavi.json with the source. The compiler uses the closest manifest above each file.

#### Quote a week of access

```tavi
import { passCents, usdcUnits } from "x402-gateway"

const cents = passCents(100, 7)
print("USDC units", usdcUnits(cents))
```

Save as quote.tavi. At 100 cents per day, seven days cost 700 cents. One USDC has one million base units, so expect 7000000. Use positive whole cents and whole days. This example only calculates a quote.

```sh
tavi run quote.tavi
```

#### Draw a terminal dashboard

```sh
tavi install hqtui
tavi -m hqtui
```

Type a headline and press Enter. The native HQTUI demo shows your word count and two bars. Try this shorter version as a new Tavi program.

```tavi
import { meter } from "hqtui"
const text = await readText("Headline: ")
print("Budget", meter(text.length, 40))
```

### Build and serve an app

Use hello.tavi from page 3. The first command creates a native executable in out. The next builds the browser app with WebAssembly. Port 0 selects a free port. Tavi uses both loopback addresses when available.

```sh
tavi build hello.tavi
tavi web hello.tavi
tavi -m http-server 0 --directory out/web
```

Open the printed URL and enter two words. Stop the server with Ctrl+C before each new command. The service worker can cache the app after the first visit.

#### Try IPv6 or add a reverse proxy

```sh
tavi -m http-server -d out/web --bind ::1
tavi -m http-server -d out/web --proxy /api=http://127.0.0.1:3000
```

The first command serves IPv6 loopback only. The second forwards /api and its children to a service you run on port 3000. It preserves the path and query. Add --strip-prefix to drop /api.

#### Generate platform projects

```sh
tavi export hello.tavi
```

Export can overwrite generated files. To keep custom shells, use tavi new app and tavi sync as described in chapter 17. The native desktops use their own toolkits: GTK 3 for a plain Linux window or Xfce, Qt 6 for KDE and GTK 4 with libadwaita for GNOME. macOS, iOS and the Apple Watch build in Xcode, and Android and Wear OS in Android Studio. install.sh adds a Linux app to the menu; store uploads use tavi publish, and distribution may require signing.

### Check your results

All 264 numbered programs were run again with Tavi 0.4.6, and each output matches the page. The programs in chapters 1 to 15 fit the kernel and run natively. The ones in chapter 16 use the full language. Earlier programs were also checked in WebAssembly with Tavi 0.2.8. The HQTUI examples render bars in the terminal. Compare their numeric results in the browser.

```sh
tavi test --bundled
tavi bench
```

The test suite checks builds, packages, MCP and HTTP. The benchmarks cover four CLI workloads and two in-memory scans. Chapter 16 includes toolchain requirements, the full results and the performance targets.

#### Preview a crawler offer

```sh
tavi -m http-server 0 --x402-preview
```

No web build is required. Open the printed URL and select 7 days. The preview returns HTTP 402 with a placeholder destination. It rejects payment proofs and runs on loopback only. Stop with Ctrl+C.

#### Keep credentials on the server

The optional --x402 mode runs the bundled Profullstack gateway before static files and proxy routes. It charges selected crawlers and allows ordinary readers. A crawler policy cannot authenticate every visitor.

Live use requires an HTTPS origin in X402_SITE_URL, an EVM address in CRAWL_PAY_TO and a scoped COINPAY_X402_KEY in the server environment. Never put secrets in a web folder or a browser program.

## 01. First programs

Get a number out of a program. Check how precedence, naming and the place you put a type affect what the next reader can see.

### 01. Read an expression

A print shop charges a setup fee once and a unit price for each copy. Multiplication binds more tightly than addition, so the fee sits outside the product.

#### 01a.tavi

```tavi
print("Total", 12 + 3 * 20)
```

#### Run in the terminal

```sh
tavi run 01a.tavi
```

#### Expected output

```text
Total: 72
```

#### Try it before turning the page

How would you charge the same setup fee for each of three separate orders of twenty copies?

#### Worked exercise 01

#### 01b.tavi

```tavi
const order = 12 + 3 * 20
print("Three orders", 3 * order)
```

#### Run in the terminal

```sh
tavi run 01b.tavi
```

#### Expected output

```text
Three orders: 216
```

#### What to notice

Multiplying just the copy count leaves two setup fees out of the quote. Name the amount for one whole order before scaling it.

### 02. Name a quantity

A release ships in six boxes. Give the contents of one box a stable name so a reviewer can distinguish a box count from an item count.

#### 02a.tavi

```tavi
const perBox = 24
const boxes = 6
print("Items", boxes * perBox)
```

#### Run in the terminal

```sh
tavi run 02a.tavi
```

#### Expected output

```text
Items: 144
```

#### Try it before turning the page

Keep one box aside and reserve four individual items for inspection. How many can ship?

#### Worked exercise 02

#### 02b.tavi

```tavi
const perBox = 24
const ready = (6 - 1) * perBox
print("Shipped", ready - 4)
```

#### Run in the terminal

```sh
tavi run 02b.tavi
```

#### Expected output

```text
Shipped: 116
```

#### What to notice

Subtract quantities in matching units. A box belongs inside the parentheses and a loose item belongs outside them.

### 03. Put units in names

A log gives a duration in milliseconds. The explicit number annotation checks the type, while the suffix on the variable tells a reader what the number measures.

#### 03a.tavi

```tavi
const elapsedMs: number = 3750
print("Seconds", elapsedMs / 1000)
```

#### Run in the terminal

```sh
tavi run 03a.tavi
```

#### Expected output

```text
Seconds: 3.75
```

#### Try it before turning the page

A second stage takes 1.25 seconds. What is the combined duration in milliseconds?

#### Worked exercise 03

#### 03b.tavi

```tavi
const stageMs = 3750
const nextSec = 1.25
print("Total ms", stageMs + nextSec * 1000)
```

#### Run in the terminal

```sh
tavi run 03b.tavi
```

#### Expected output

```text
Total ms: 5000
```

#### What to notice

Tavi accepts both quantities as numbers. It cannot warn you about adding seconds to milliseconds, so normalize at the boundary.

### 04. Return a value

A contractor quotes hours at a flat hourly rate. Put the multiplication in a typed function so both the parameter order and the return value are visible.

#### 04a.tavi

```tavi
function fee(hours: number, rate: number): number {
  return hours * rate
}
print("Quote", fee(12, 150))
```

#### Run in the terminal

```sh
tavi run 04a.tavi
```

#### Expected output

```text
Quote: 1800
```

#### Try it before turning the page

Combine a design block and a review block billed at different rates.

#### Worked exercise 04

#### 04b.tavi

```tavi
function fee(hours: number, rate: number) {
  return hours * rate
}
const design = fee(8, 150)
const review = fee(4, 120)
print("Quote", design + review)
```

#### Run in the terminal

```sh
tavi run 04b.tavi
```

#### Expected output

```text
Quote: 1680
```

#### What to notice

Parameter names stay local. Each call receives its own values, so a second rate needs no change to the function.

### 05. Compose two functions

A resolution setting scales both dimensions of an image. Passing an expression to another function keeps the scale calculation next to the pixel count.

#### 05a.tavi

```tavi
function scale(n) { return n * 2 }
function pixels(w, h) { return w * h }
print("Pixels", pixels(scale(320), scale(180)))
```

#### Run in the terminal

```sh
tavi run 05a.tavi
```

#### Expected output

```text
Pixels: 230400
```

#### Try it before turning the page

Compare the high resolution pixel count with the original. Can you predict the factor before running it?

#### Worked exercise 05

#### 05b.tavi

```tavi
function pixels(w, h) { return w * h }
const original = pixels(320, 180)
const large = pixels(640, 360)
print("Factor", large / original)
```

#### Run in the terminal

```sh
tavi run 05b.tavi
```

#### Expected output

```text
Factor: 4
```

#### What to notice

Doubling width and height multiplies the pixel count by four. Image memory often grows faster than the control labelled scale suggests.

### 06. Track a signed change

A queue is draining when more tasks leave than arrive. Keep the difference signed so that the result preserves direction.

#### 06a.tavi

```tavi
const arrived = 19
const finished = 26
print("Change", arrived - finished)
```

#### Run in the terminal

```sh
tavi run 06a.tavi
```

#### Expected output

```text
Change: -7
```

#### Try it before turning the page

Begin with a backlog of 40. Report both the change and the remaining tasks.

#### Worked exercise 06

#### 06b.tavi

```tavi
const delta = 19 - 26
print("Change", delta)
print("Remaining", 40 + delta)
```

#### Run in the terminal

```sh
tavi run 06b.tavi
```

#### Expected output

```text
Change: -7
Remaining: 33
```

#### What to notice

A negative change reduces the starting level. Subtracting that change again would make a shrinking queue appear to grow.

### 07. Divide a batch

A worker takes 17 seconds to process four files. Division keeps fractional results, which makes a mean useful even for a very small batch.

#### 07a.tavi

```tavi
const secondsTotal = 17
print("Seconds per file", secondsTotal / 4)
```

#### Run in the terminal

```sh
tavi run 07a.tavi
```

#### Expected output

```text
Seconds per file: 4.25
```

#### Try it before turning the page

Estimate time for twelve files at the measured mean and report the inverse rate as files per minute.

#### Worked exercise 07

#### 07b.tavi

```tavi
const each = 17 / 4
print("Seconds", 12 * each)
print("Files per minute", 60 / each)
```

#### Run in the terminal

```sh
tavi run 07b.tavi
```

#### Expected output

```text
Seconds: 51
Files per minute: 14.1176470588235
```

#### What to notice

The projections assume sequential work and similar file sizes. A batch with zero files has no useful per-file mean.

### 08. Check a result twice

A task board reports completed and outstanding work. Print a difference that should be zero so an automated check can catch inconsistent totals.

#### 08a.tavi

```tavi
const total = 92
const done = 65
const pending = total - done
print("Pending", pending)
```

#### Run in the terminal

```sh
tavi run 08a.tavi
```

#### Expected output

```text
Pending: 27
```

#### Try it before turning the page

A second system reports 26 pending. How many tasks are missing from its breakdown?

#### Worked exercise 08

#### 08b.tavi

```tavi
const total = 92
const accounted = 65 + 26
print("Unaccounted", total - accounted)
```

#### Run in the terminal

```sh
tavi run 08b.tavi
```

#### Expected output

```text
Unaccounted: 1
```

#### What to notice

The two inputs must come from independent observations. Recomputing pending from total and done would make the check pass by construction.

## 02. Text and Unicode

Explore what a text tool actually counts. The same input can have different counts of UTF-8 bytes, Unicode code points, words and visible symbols.

### 09. Count a short note

A notification editor shows a character counter. Read the input once into a string and use its length for a code point count.

#### 09a.tavi

```tavi
const s = await readText()
print("Result", s.length)
```

#### Run in the terminal

```sh
tavi run 09a.tavi --input 'Hello Tavi'
```

#### Expected output

```text
Result: 10
```

#### Try it before turning the page

Show both the number of characters used and the space left in a 20-code-point budget.

#### Worked exercise 09

#### 09b.tavi

```tavi
const s = await readText()
const used = s.length
print("Used", used)
print("Remaining", 20 - used)
```

#### Run in the terminal

```sh
tavi run 09b.tavi --input 'Hello Tavi'
```

#### Expected output

```text
Used: 10
Remaining: 10
```

#### What to notice

A negative remainder signals an overrun. It does not truncate the text or decide whether a character can be split.

### 10. Compare bytes and letters

A short accented word fits a character limit but may occupy more space on disk. The bytes method exposes its UTF-8 encoding without reading the file again.

#### 10a.tavi

```tavi
const s = await readText()
print("Result", s.bytes().length)
```

#### Run in the terminal

```sh
tavi run 10a.tavi --input 'café'
```

#### Expected output

```text
Result: 5
```

#### Try it before turning the page

Compute the extra bytes beyond one byte per code point.

#### Worked exercise 10

#### 10b.tavi

```tavi
const s = await readText()
const encoded = s.bytes().length
print("Code points", s.length)
print("Extra bytes", encoded - s.length)
```

#### Run in the terminal

```sh
tavi run 10b.tavi --input 'café'
```

#### Expected output

```text
Code points: 4
Extra bytes: 1
```

#### What to notice

The precomposed accented letter uses two UTF-8 bytes. This difference measures extra bytes, not the number of accented letters.

### 11. Spot an emoji

A message includes a single rocket. An emoji outside the basic multilingual plane uses four UTF-8 bytes, while length still counts one code point for that rocket.

#### 11a.tavi

```tavi
const s = await readText()
print("Result", s.length)
```

#### Run in the terminal

```sh
tavi run 11a.tavi --input 'Fly 🚀'
```

#### Expected output

```text
Result: 5
```

#### Try it before turning the page

Measure the same message in bytes. How much of the total belongs to the three ASCII letters and the space?

#### Worked exercise 11

#### 11b.tavi

```tavi
const s = await readText()
print("Bytes", s.bytes().length)
print("Rocket bytes", s.bytes().length - 4)
```

#### Run in the terminal

```sh
tavi run 11b.tavi --input 'Fly 🚀'
```

#### Expected output

```text
Bytes: 8
Rocket bytes: 4
```

#### What to notice

Subtracting four is specific to this prefix. A general text tool would need a way to isolate a substring before measuring it.

### 12. Compare accent forms

Two strings can look identical while containing a different number of code points. The first input uses a precomposed e with an acute accent.

#### 12a.tavi

```tavi
const s = await readText()
print("Points", s.length)
print("Bytes", s.bytes().length)
```

#### Run in the terminal

```sh
tavi run 12a.tavi --input 'é'
```

#### Expected output

```text
Points: 1
Bytes: 2
```

#### Try it before turning the page

Try the visually similar form made of e followed by a combining acute accent. Why do the counts change?

#### Worked exercise 12

#### 12b.tavi

```tavi
const s = await readText()
print("Points", s.length)
print("Bytes", s.bytes().length)
```

#### Run in the terminal

```sh
tavi run 12b.tavi --hex 65cc81
```

#### Expected output

```text
Points: 2
Bytes: 3
```

#### What to notice

The compiler counts UTF-8 leading bytes and does no Unicode normalization. Normalize in the calling application if equivalent spellings must match.

### 13. Count space-separated words

A simple word counter recognizes transitions from whitespace into text. Several spaces in a row create only one boundary.

#### 13a.tavi

```tavi
const s = await readText()
print("Result", s.words())
```

#### Run in the terminal

```sh
tavi run 13a.tavi --input 'one   two  three'
```

#### Expected output

```text
Result: 3
```

#### Try it before turning the page

Compare the actual count with the shortcut of adding one to the number of spaces.

#### Worked exercise 13

#### 13b.tavi

```tavi
const s = await readText()
const gaps = s.bytes().count(" ")
print("Shortcut", gaps + 1)
print("Words", s.words())
```

#### Run in the terminal

```sh
tavi run 13b.tavi --input 'one   two  three'
```

#### Expected output

```text
Shortcut: 6
Words: 3
```

#### What to notice

The shortcut fails on repeated spaces and at either end of the input. The transition counter ignores all empty runs.

### 14. Read mixed whitespace

An exported table contains tabs between columns and a newline between rows. Both count as word separators in this preview.

#### 14a.tavi

```tavi
const s = await readText()
print("Result", s.words())
```

#### Run in the terminal

```sh
tavi run 14a.tavi --hex 69640970726963650a41370938300a
```

#### Expected output

```text
Result: 4
```

#### Try it before turning the page

Measure horizontal and vertical separators separately without reading a second input.

#### Worked exercise 14

#### 14b.tavi

```tavi
const s = await readText()
const data = s.bytes()
print("Tabs", data.count("\t"))
print("Feeds", data.count("\n"))
```

#### Run in the terminal

```sh
tavi run 14b.tavi --hex 69640970726963650a41370938300a
```

#### Expected output

```text
Tabs: 2
Feeds: 2
```

#### What to notice

A tab counts once regardless of its displayed width. A final newline affects the feed count but adds no word.

### 15. Preserve punctuation

A tokenizer for rough reading estimates can keep contractions and hyphenated terms together. Here the counter treats every non-whitespace run as a word.

#### 15a.tavi

```tavi
const s = await readText()
print("Result", s.words())
```

#### Run in the terminal

```sh
tavi run 15a.tavi --input 'well-read don'"'"'t re-enter'
```

#### Expected output

```text
Result: 3
```

#### Try it before turning the page

Count the hyphens separately and estimate pieces if every hyphen splits a compound.

#### Worked exercise 15

#### 15b.tavi

```tavi
const s = await readText()
const links = s.bytes().count("-")
print("Runs", s.words())
print("Pieces", s.words() + links)
```

#### Run in the terminal

```sh
tavi run 15b.tavi --input 'well-read don'"'"'t re-enter'
```

#### Expected output

```text
Runs: 3
Pieces: 5
```

#### What to notice

The estimate assumes a letter on either side of each hyphen. Repeated dashes and minus signs break that assumption.

### 16. Test a blank document

An empty text stream is a useful test. Its length, byte count and word count all have well-defined answers without any division.

#### 16a.tavi

```tavi
const s = await readText()
print("Words", s.words())
print("Length", s.length)
```

#### Run in the terminal

```sh
tavi run 16a.tavi --input ''
```

#### Expected output

```text
Words: 0
Length: 0
```

#### Try it before turning the page

Compare an empty document with a document containing a space, a tab and a line feed.

#### Worked exercise 16

#### 16b.tavi

```tavi
const s = await readText()
print("Words", s.words())
print("Bytes", s.bytes().length)
```

#### Run in the terminal

```sh
tavi run 16b.tavi --hex 20090a
```

#### Expected output

```text
Words: 0
Bytes: 3
```

#### What to notice

Whitespace takes space on disk even when it contributes no words. A zero word count alone cannot identify an empty file.

## 03. Byte inspection

Use readBytes for exact byte counts, including data that would make a poor text string. These measurements are useful probes before a real parser runs.

### 17. Count line feeds

A log collector wants to know how many record terminators arrived. The escape sequence inside count represents a single byte with decimal value ten.

#### 17a.tavi

```tavi
const b = await readBytes()
print("Result", b.count("\n"))
```

#### Run in the terminal

```sh
tavi run 17a.tavi --hex 6f6e650a74776f0a
```

#### Expected output

```text
Result: 2
```

#### Try it before turning the page

Compare the same bytes using the decimal spelling of the delimiter. Include an unterminated final record.

#### Worked exercise 17

#### 17b.tavi

```tavi
const b = await readBytes()
print("Feeds", b.count(10))
print("Bytes", b.length)
```

#### Run in the terminal

```sh
tavi run 17b.tavi --hex 6f6e650a74776f
```

#### Expected output

```text
Feeds: 1
Bytes: 7
```

#### What to notice

The last record has no terminator. Counting line feeds is a precise operation, but treating that count as the number of records needs an input contract.

### 18. Audit Windows endings

A file exported from a Windows editor may contain a carriage return before each line feed. Count both bytes independently.

#### 18a.tavi

```tavi
const b = await readBytes()
print("CR", b.count(13))
print("LF", b.count(10))
```

#### Run in the terminal

```sh
tavi run 18a.tavi --hex 610d0a620d0a
```

#### Expected output

```text
CR: 2
LF: 2
```

#### Try it before turning the page

Mix one CRLF pair with a lone LF. Report the difference between the delimiter counts.

#### Worked exercise 18

#### 18b.tavi

```tavi
const b = await readBytes()
const cr = b.count(13)
const lf = b.count(10)
print("Unmatched balance", lf - cr)
```

#### Run in the terminal

```sh
tavi run 18b.tavi --hex 610d0a620a
```

#### Expected output

```text
Unmatched balance: 1
```

#### What to notice

A positive balance proves there are more feeds than returns. Equal totals alone cannot prove that the bytes are adjacent or in order.

### 19. Find zero bytes

A binary export may contain embedded zeros that stop some string tools early. Tavi passes a buffer and an explicit length to the generated code.

#### 19a.tavi

```tavi
const b = await readBytes()
print("Result", b.count(0))
```

#### Run in the terminal

```sh
tavi run 19a.tavi --hex 4100420043
```

#### Expected output

```text
Result: 2
```

#### Try it before turning the page

Report the number of nonzero bytes and check the two counts against the file size.

#### Worked exercise 19

#### 19b.tavi

```tavi
const b = await readBytes()
const zeros = b.count(0)
print("Nonzero", b.length - zeros)
print("Total", b.length)
```

#### Run in the terminal

```sh
tavi run 19b.tavi --hex 4100420043
```

#### Expected output

```text
Nonzero: 3
Total: 5
```

#### What to notice

The byte after the first zero is still counted. Use --hex to preserve control bytes that a text field may strip.

### 20. Inspect a byte mask

A device writes 255 for an unset sample and zero for a known minimum. Read the raw values so invalid UTF-8 cannot change the stream.

#### 20a.tavi

```tavi
const b = await readBytes()
print("Result", b.count(255))
```

#### Run in the terminal

```sh
tavi run 20a.tavi --hex ff007fff11
```

#### Expected output

```text
Result: 2
```

#### Try it before turning the page

Count both sentinel values, then report how many samples remain if both are excluded.

#### Worked exercise 20

#### 20b.tavi

```tavi
const b = await readBytes()
const ends = b.count(0) + b.count(255)
print("Interior", b.length - ends)
```

#### Run in the terminal

```sh
tavi run 20b.tavi --hex ff007fff11
```

#### Expected output

```text
Interior: 2
```

#### What to notice

This only makes sense for one-byte samples. In a multibyte format the same byte may form part of an ordinary value.

### 21. Estimate CSV width

A single unquoted comma-separated row has one more field than commas, including an empty field between consecutive delimiters.

#### 21a.tavi

```tavi
const b = await readBytes()
print("Result", b.count(",") + 1)
```

#### Run in the terminal

```sh
tavi run 21a.tavi --input Ada,,42
```

#### Expected output

```text
Result: 3
```

#### Try it before turning the page

Add a quoted field containing a comma. Measure the naive width and count quote marks to flag a row for parsing.

#### Worked exercise 21

#### 21b.tavi

```tavi
const b = await readBytes()
print("Width guess", b.count(",") + 1)
print("Quotes", b.count(34))
```

#### Run in the terminal

```sh
tavi run 21b.tavi --input 'Ada,"San Jose, CA",42'
```

#### Expected output

```text
Width guess: 4
Quotes: 2
```

#### What to notice

The quoted sample has three fields despite its extra comma. A quote count can warn a caller, but only a CSV parser can decide which commas separate fields.

### 22. Check fixed-width records

An import spec says each binary record occupies four bytes. Dividing the exact buffer length gives a quick diagnostic for a partial record.

#### 22a.tavi

```tavi
const b = await readBytes()
print("Result", b.length / 4)
```

#### Run in the terminal

```sh
tavi run 22a.tavi --input ABCDwxyz
```

#### Expected output

```text
Result: 2
```

#### Try it before turning the page

A supplier promised three records. Calculate the missing byte count after a short transfer.

#### Worked exercise 22

#### 22b.tavi

```tavi
const b = await readBytes()
const expected = 3 * 4
print("Missing", expected - b.length)
```

#### Run in the terminal

```sh
tavi run 22b.tavi --input ABCDwxyz12
```

#### Expected output

```text
Missing: 2
```

#### What to notice

A multiple of four proves alignment only. It says nothing about the order or content of the records you received.

### 23. Count JSON braces

An incomplete diagnostic dump often ends mid-object. Start with a balance of opening and closing braces for a quick clue.

#### 23a.tavi

```tavi
const b = await readBytes()
print("Result", b.count("{") - b.count("}"))
```

#### Run in the terminal

```sh
tavi run 23a.tavi --input '{"a":{"b":2}'
```

#### Expected output

```text
Result: 1
```

#### Try it before turning the page

Feed a valid object containing a literal opening brace inside its string. Does the same test still identify a broken file?

#### Worked exercise 23

#### 23b.tavi

```tavi
const b = await readBytes()
print("Open", b.count(123))
print("Close", b.count(125))
```

#### Run in the terminal

```sh
tavi run 23b.tavi --input '{"message":"{"}'
```

#### Expected output

```text
Open: 2
Close: 1
```

#### What to notice

The second input is valid JSON. A byte counter sees a brace inside a string, while a parser would keep track of its quoting context.

### 24. Measure padding

A fixed-width ASCII field uses spaces for padding. A count of space bytes gives the potential saving from a variable-width representation.

#### 24a.tavi

```tavi
const b = await readBytes()
print("Result", b.count(32))
```

#### Run in the terminal

```sh
tavi run 24a.tavi --hex 534b552d343220202020
```

#### Expected output

```text
Result: 4
```

#### Try it before turning the page

Calculate the percentage of the original field occupied by spaces. Keep the sample nonempty.

#### Worked exercise 24

#### 24b.tavi

```tavi
const b = await readBytes()
const spaces = b.count(32)
print("Space percent", 100 * spaces / b.length)
```

#### Run in the terminal

```sh
tavi run 24b.tavi --hex 4e657720596f726b2020
```

#### Expected output

```text
Space percent: 30
```

#### What to notice

The counter includes internal spaces. Trimming a field named New York would remove fewer bytes than this estimate suggests.

## 04. The text toolkit

Build small measurements from the text and bytes packages. Use named imports to make the counting rule part of the program.

### 25. Estimate reading time

A script editor needs an approximate voiceover duration. Choose a trial speaking rate in words per minute, then time a real speaker to calibrate it.

#### 25a.tavi

```tavi
import { readingMinutes } from "text"

const s = await readText()
print("Result", readingMinutes(s, 150))
```

#### Run in the terminal

```sh
tavi run 25a.tavi --input-file 25a.in
```

#### Expected output

```text
Result: 0.06
```

#### Try it before turning the page

Convert that duration to seconds and include a two-second title pause.

#### Worked exercise 25

#### 25b.tavi

```tavi
import { readingMinutes } from "text"

const s = await readText()
const spoken = readingMinutes(s, 150) * 60
print("Seconds", spoken + 2)
```

#### Run in the terminal

```sh
tavi run 25b.tavi --input-file 25b.in
```

#### Expected output

```text
Seconds: 5.6
```

#### What to notice

Pauses are fixed costs. Folding a title pause into a rate measured from a short script would exaggerate the cost for longer recordings.

### 26. Budget a UTF-8 field

A storage limit specifies encoded bytes. Measure the value in its transport encoding, including spaces and punctuation.

#### 26a.tavi

```tavi
import { utf8Size } from "bytes"

const s = await readText()
print("Result", utf8Size(s))
```

#### Run in the terminal

```sh
tavi run 26a.tavi --input 'Montréal'
```

#### Expected output

```text
Result: 9
```

#### Try it before turning the page

How many bytes remain under a 32-byte limit after adding a line feed?

#### Worked exercise 26

#### 26b.tavi

```tavi
import { utf8Size } from "bytes"

const s = await readText()
const occupied = utf8Size(s) + 1
print("Left", 32 - occupied)
```

#### Run in the terminal

```sh
tavi run 26b.tavi --input 'Montréal'
```

#### Expected output

```text
Left: 22
```

#### What to notice

The line feed is part of the record even though the user did not type it. Two-byte line endings consume another byte.

### 27. Measure a title

An editor recommends a maximum title length in Unicode code points. Call a named function rather than reimplementing the counting convention.

#### 27a.tavi

```tavi
import { characters } from "text"

const s = await readText()
print("Result", characters(s))
```

#### Run in the terminal

```sh
tavi run 27a.tavi --input 'Small tools'
```

#### Expected output

```text
Result: 11
```

#### Try it before turning the page

Print the word count too. Which measure changes when an extra space is inserted between the same two words?

#### Worked exercise 27

#### 27b.tavi

```tavi
import { words, characters } from "text"

const s = await readText()
print("Words", words(s))
print("Points", characters(s))
```

#### Run in the terminal

```sh
tavi run 27b.tavi --input 'Small  tools'
```

#### Expected output

```text
Words: 2
Points: 12
```

#### What to notice

Run both versions through the same function when testing a UI. A word-based limit alone would accept a very long string of spaces.

### 28. Estimate mean word size

For a controlled corpus with one ASCII space between words, subtract the separators before dividing by the word count.

#### 28a.tavi

```tavi
import { words, characters } from "text"

const s = await readText()
const letters = characters(s) - s.bytes().count(32)
print("Mean", letters / words(s))
```

#### Run in the terminal

```sh
tavi run 28a.tavi --input 'red blue green'
```

#### Expected output

```text
Mean: 4
```

#### Try it before turning the page

Extend the calculation to a tab-separated sample with one final line feed.

#### Worked exercise 28

#### 28b.tavi

```tavi
import { words, characters } from "text"

const s = await readText()
const d = s.bytes()
const gaps = d.count(9) + d.count(10)
print("Mean", (characters(s) - gaps) / words(s))
```

#### Run in the terminal

```sh
tavi run 28b.tavi --hex 72656409626c756509677265656e0a
```

#### Expected output

```text
Mean: 4
```

#### What to notice

This counts punctuation as part of each word. Keep the accepted set of delimiters explicit and exclude empty samples.

### 29. Size a newline conversion

Changing Unix LF endings to CRLF adds one byte for every feed in a clean Unix file. Predict the output size before converting it.

#### 29a.tavi

```tavi
import { utf8Size } from "bytes"
import { lineBreaks } from "text"

const s = await readText()
print("Result", utf8Size(s) + lineBreaks(s))
```

#### Run in the terminal

```sh
tavi run 29a.tavi --hex 610a62620a
```

#### Expected output

```text
Result: 7
```

#### Try it before turning the page

Reverse the estimate for a file known to contain only CRLF endings.

#### Worked exercise 29

#### 29b.tavi

```tavi
import { utf8Size } from "bytes"

const s = await readText()
const removed = s.bytes().count(13)
print("Unix bytes", utf8Size(s) - removed)
```

#### Run in the terminal

```sh
tavi run 29b.tavi --hex 610d0a62620d0a
```

#### Expected output

```text
Unix bytes: 5
```

#### What to notice

The reverse calculation assumes every carriage return belongs to an ending. A standalone return may instead control how terminal text is drawn.

### 30. Profile a text payload

A monitoring panel can report both how much text arrived and how much storage it uses. Two named imports share the same immutable input.

#### 30a.tavi

```tavi
import { utf8Size } from "bytes"
import { words } from "text"

const s = await readText()
print("Words", words(s))
print("Bytes", utf8Size(s))
```

#### Run in the terminal

```sh
tavi run 30a.tavi --input 'ping 世界'
```

#### Expected output

```text
Words: 2
Bytes: 11
```

#### Try it before turning the page

Estimate the encoded payload of 500 identical messages, each with a four-byte length field.

#### Worked exercise 30

#### 30b.tavi

```tavi
import { utf8Size } from "bytes"

const s = await readText()
const record = utf8Size(s) + 4
print("Batch bytes", 500 * record)
```

#### Run in the terminal

```sh
tavi run 30b.tavi --input 'ping 世界'
```

#### Expected output

```text
Batch bytes: 7500
```

#### What to notice

The four bytes belong to each message. A single header for the entire batch would instead be added after multiplication.

### 31. Compare character density

A sample containing only ASCII averages one encoded byte per code point. Use a ratio to compare a multilingual sample of a different length.

#### 31a.tavi

```tavi
import { utf8Size } from "bytes"
import { characters } from "text"

const s = await readText()
print("Result", utf8Size(s) / characters(s))
```

#### Run in the terminal

```sh
tavi run 31a.tavi --input network
```

#### Expected output

```text
Result: 1
```

#### Try it before turning the page

Measure the count of UTF-8 continuation bytes in the second sample using only the two package functions.

#### Worked exercise 31

#### 31b.tavi

```tavi
import { utf8Size } from "bytes"
import { characters } from "text"

const s = await readText()
const extra = utf8Size(s) - characters(s)
print("Continuation bytes", extra)
```

#### Run in the terminal

```sh
tavi run 31b.tavi --input '東京 🐈'
```

#### Expected output

```text
Continuation bytes: 7
```

#### What to notice

The identity holds for valid UTF-8 because each code point has exactly one leading byte. Arbitrary binary data does not satisfy that premise.

### 32. Build a document summary

A compact shell report can show lines, words and encoded size together. Choose explicit labels so consumers know that the first number counts terminators.

#### 32a.tavi

```tavi
import { utf8Size } from "bytes"
import { words, lineBreaks } from "text"

const s = await readText()
print("LF", lineBreaks(s))
print("Words", words(s))
print("Bytes", utf8Size(s))
```

#### Run in the terminal

```sh
tavi run 32a.tavi --hex 6f6e652074776f0a74687265650a
```

#### Expected output

```text
LF: 2
Words: 3
Bytes: 14
```

#### Try it before turning the page

Estimate words per complete line for an input guaranteed to end with an LF and to contain at least one line.

#### Worked exercise 32

#### 32b.tavi

```tavi
import { words, lineBreaks } from "text"

const s = await readText()
const rows = lineBreaks(s)
print("Words per line", words(s) / rows)
```

#### Run in the terminal

```sh
tavi run 32b.tavi --hex 6f6e652074776f0a0a74687265650a
```

#### Expected output

```text
Words per line: 1
```

#### What to notice

An empty line contributes to the denominator and has no words. Decide whether empty lines belong in a readability metric.

## 05. Time and scheduling

Keep a common unit inside each formula. Convert at input and output, then distinguish elapsed time from accumulated worker time.

### 33. Compose a timeout

The time package converts components to milliseconds. A two-minute budget plus thirty seconds is easier to audit than a long numeric literal.

#### 33a.tavi

```tavi
import { minutes, seconds } from "time"

print("Result", minutes(2) + seconds(30))
```

#### Run in the terminal

```sh
tavi run 33a.tavi
```

#### Expected output

```text
Result: 150000
```

#### Try it before turning the page

Reserve five seconds of the deadline for cleanup and display the remaining execution allowance in seconds.

#### Worked exercise 33

#### 33b.tavi

```tavi
import { minutes, seconds, toSeconds } from "time"

const budget = minutes(2) + seconds(30)
print("Work seconds", toSeconds(budget - seconds(5)))
```

#### Run in the terminal

```sh
tavi run 33b.tavi
```

#### Expected output

```text
Work seconds: 145
```

#### What to notice

A cleanup reserve reduces the usable deadline. A timer set for the full budget might leave no time to finish writing results.

### 34. Price a retry schedule

Three waits double in duration after each failed attempt. Add the intervals to get the total waiting time before the fourth attempt.

#### 34a.tavi

```tavi
import { seconds } from "time"

print("Result", seconds(1) + seconds(2) + seconds(4))
```

#### Run in the terminal

```sh
tavi run 34a.tavi
```

#### Expected output

```text
Result: 7000
```

#### Try it before turning the page

Each of four attempts runs for 750 ms. Include the actual work and return total elapsed seconds.

#### Worked exercise 34

#### 34b.tavi

```tavi
import { seconds, toSeconds } from "time"

const waits = seconds(1 + 2 + 4)
const work = 4 * 750
print("Elapsed", toSeconds(waits + work))
```

#### Run in the terminal

```sh
tavi run 34b.tavi
```

#### Expected output

```text
Elapsed: 10
```

#### What to notice

Four attempts have three gaps. Counting another wait after the final attempt overstates the end-to-end deadline.

### 35. Plan a heartbeat

A status monitor samples every 15 seconds for an hour. Dividing durations expressed in the same unit gives a dimensionless interval count.

#### 35a.tavi

```tavi
import { hours, seconds } from "time"

print("Result", hours(1) / seconds(15))
```

#### Run in the terminal

```sh
tavi run 35a.tavi
```

#### Expected output

```text
Result: 240
```

#### Try it before turning the page

Count observations when the monitor emits one immediately and another at the exact end of the hour.

#### Worked exercise 35

#### 35b.tavi

```tavi
import { hours, seconds } from "time"

const intervals = hours(1) / seconds(15)
print("Samples", intervals + 1)
```

#### Run in the terminal

```sh
tavi run 35b.tavi
```

#### Expected output

```text
Samples: 241
```

#### What to notice

The extra sample belongs at time zero. With a half-open reporting window the last sample moves to the next window.

### 36. Budget animation frames

A display that refreshes 60 times a second leaves a small time window for each update. Write the frame duration in milliseconds.

#### 36a.tavi

```tavi
import { seconds } from "time"

print("Result", seconds(1) / 60)
```

#### Run in the terminal

```sh
tavi run 36a.tavi
```

#### Expected output

```text
Result: 16.6666666666667
```

#### Try it before turning the page

If layout consumes 5 ms and drawing consumes 8 ms, what remains for input processing at 60 Hz?

#### Worked exercise 36

#### 36b.tavi

```tavi
import { seconds } from "time"

const frame = seconds(1) / 60
print("Free ms", frame - 5 - 8)
```

#### Run in the terminal

```sh
tavi run 36b.tavi
```

#### Expected output

```text
Free ms: 3.66666666666667
```

#### What to notice

The remainder assumes the stages run in sequence. Repeat at 120 Hz and look for the negative value that signals a missed frame budget.

### 37. Locate a video cut

A whole-number frame rate gives a simple mapping from a time offset to a frame index. A two-minute clip runs at 24 frames per second.

#### 37a.tavi

```tavi
import { minutes, toSeconds } from "time"

print("Result", toSeconds(minutes(2)) * 24)
```

#### Run in the terminal

```sh
tavi run 37a.tavi
```

#### Expected output

```text
Result: 2880
```

#### Try it before turning the page

Find the last included frame when numbering starts at zero and the end time is excluded.

#### Worked exercise 37

#### 37b.tavi

```tavi
import { minutes, toSeconds } from "time"

const frames = toSeconds(minutes(2)) * 24
print("Last index", frames - 1)
```

#### Run in the terminal

```sh
tavi run 37b.tavi
```

#### Expected output

```text
Last index: 2879
```

#### What to notice

An index and a count differ by one. Fractional broadcast rates and drop-frame timecode require more careful rules.

### 38. Schedule a batch

One renderer needs 45 seconds per clip. Multiply by the clip count before converting the batch duration into minutes.

#### 38a.tavi

```tavi
import { minutes, seconds } from "time"

print("Result", seconds(45) * 16 / minutes(1))
```

#### Run in the terminal

```sh
tavi run 38a.tavi
```

#### Expected output

```text
Result: 12
```

#### Try it before turning the page

Split the clips evenly across four renderers and include one 12-second startup delay per renderer. All start together.

#### Worked exercise 38

#### 38b.tavi

```tavi
const perWorker = 16 / 4
print("Wall seconds", perWorker * 45 + 12)
```

#### Run in the terminal

```sh
tavi run 38b.tavi
```

#### Expected output

```text
Wall seconds: 192
```

#### What to notice

Each worker pays its startup delay at the same time. Summing those delays would measure accumulated worker time.

### 39. Compare two timers

A monotonic clock records a start and end tick in milliseconds. Subtract before converting to preserve the intended interval.

#### 39a.tavi

```tavi
import { toSeconds } from "time"

print("Result", toSeconds(18450 - 12900))
```

#### Run in the terminal

```sh
tavi run 39a.tavi
```

#### Expected output

```text
Result: 5.55
```

#### Try it before turning the page

A known 1.25-second pause lies entirely inside the interval. What was the active duration?

#### Worked exercise 39

#### 39b.tavi

```tavi
import { seconds } from "time"

const elapsed = 18450 - 12900
print("Active ms", elapsed - seconds(1.25))
```

#### Run in the terminal

```sh
tavi run 39b.tavi
```

#### Expected output

```text
Active ms: 4300
```

#### What to notice

Clock corrections can make wall-clock timestamps move backward. For a duration test, collect both readings from the same monotonic source.

### 40. Allow for drift

A periodic job runs 40 ms late on every cycle when its next delay starts after completion. Work out the lag after 300 cycles.

#### 40a.tavi

```tavi
import { toSeconds } from "time"

print("Result", toSeconds(40 * 300))
```

#### Run in the terminal

```sh
tavi run 40a.tavi
```

#### Expected output

```text
Result: 12
```

#### Try it before turning the page

Compare scheduling from completion with an ideal fixed 2-second cadence. How long does each series take?

#### Worked exercise 40

#### 40b.tavi

```tavi
import { seconds, toSeconds } from "time"

const ideal = 300 * seconds(2)
print("Ideal seconds", toSeconds(ideal))
print("Actual seconds", toSeconds(ideal + 300 * 40))
```

#### Run in the terminal

```sh
tavi run 40b.tavi
```

#### Expected output

```text
Ideal seconds: 600
Actual seconds: 612
```

#### What to notice

A deadline anchored to the original start can prevent cumulative drift. That approach still needs a policy for work that overruns its interval.

## 06. Percentages and rates

State the denominator before you calculate a percentage. Distinguish a share of a total from a change relative to an earlier value.

### 41. Calculate a tip

An order system suggests a tip on a subtotal. Pass the whole percentage to percentOf, which handles the division by one hundred.

#### 41a.tavi

```tavi
import { percentOf } from "percent"

print("Result", percentOf(80, 20))
```

#### Run in the terminal

```sh
tavi run 41a.tavi
```

#### Expected output

```text
Result: 16
```

#### Try it before turning the page

Divide the subtotal and tip evenly among four diners. Keep the tip calculation visible.

#### Worked exercise 41

#### 41b.tavi

```tavi
import { percentOf } from "percent"

const subtotal = 80
const tip = percentOf(subtotal, 20)
print("Per diner", (subtotal + tip) / 4)
```

#### Run in the terminal

```sh
tavi run 41b.tavi
```

#### Expected output

```text
Per diner: 24
```

#### What to notice

This example divides evenly. When cents do not divide evenly, an application needs a rule for assigning the leftover cents.

### 42. Apply a discount

The discount function returns the amount left after the reduction. Label the result as the sale price so it cannot be mistaken for the saving.

#### 42a.tavi

```tavi
import { discount } from "percent"

print("Result", discount(160, 25))
```

#### Run in the terminal

```sh
tavi run 42a.tavi
```

#### Expected output

```text
Result: 120
```

#### Try it before turning the page

Display the amount saved and check that the two parts add to the list price.

#### Worked exercise 42

#### 42b.tavi

```tavi
import { discount } from "percent"

const sale = discount(160, 25)
const saved = 160 - sale
print("Saved", saved)
print("Check", sale + saved)
```

#### Run in the terminal

```sh
tavi run 42b.tavi
```

#### Expected output

```text
Saved: 40
Check: 160
```

#### What to notice

Adding the saving back is an inverse check. A reduction of zero should leave the original amount unchanged.

### 43. Stack two offers

A second promotion applies to the reduced price. Feeding the first result into the second call keeps that order explicit.

#### 43a.tavi

```tavi
import { discount } from "percent"

print("Result", discount(discount(100, 20), 10))
```

#### Run in the terminal

```sh
tavi run 43a.tavi
```

#### Expected output

```text
Result: 72
```

#### Try it before turning the page

Find the effective percentage reduction relative to the original price.

#### Worked exercise 43

#### 43b.tavi

```tavi
import { discount, percentChange } from "percent"

const final = discount(discount(100, 20), 10)
print("Reduction", -percentChange(100, final))
```

#### Run in the terminal

```sh
tavi run 43b.tavi
```

#### Expected output

```text
Reduction: 28
```

#### What to notice

Adding both percentages uses the original base twice. The second offer acts on a smaller base.

### 44. Reverse a markup

A list price already includes a 25 percent markup. Divide by the growth factor to recover the amount before the markup.

#### 44a.tavi

```tavi
print("Result", 125 / 1.25)
```

#### Run in the terminal

```sh
tavi run 44a.tavi
```

#### Expected output

```text
Result: 100
```

#### Try it before turning the page

Prove that applying a 25 percent discount to the marked-up price does something different.

#### Worked exercise 44

#### 44b.tavi

```tavi
import { discount } from "percent"

print("Recovered", 125 / 1.25)
print("Discounted", discount(125, 25))
```

#### Run in the terminal

```sh
tavi run 44b.tavi
```

#### Expected output

```text
Recovered: 100
Discounted: 93.75
```

#### What to notice

The markup was calculated from a smaller base. The inverse of multiplication by 1.25 is division by the same factor.

### 45. Report conversion

An experiment sees 45 signups from 900 visits. Express the fraction as a rate per hundred visits.

#### 45a.tavi

```tavi
print("Result", 100 * 45 / 900)
```

#### Run in the terminal

```sh
tavi run 45a.tavi
```

#### Expected output

```text
Result: 5
```

#### Try it before turning the page

The next period brings 60 signups from 1,000 visits. Report both the percentage-point change and the relative improvement.

#### Worked exercise 45

#### 45b.tavi

```tavi
import { percentChange } from "percent"

const old = 100 * 45 / 900
const next = 100 * 60 / 1000
print("Points", next - old)
print("Relative percent", percentChange(old, next))
```

#### Run in the terminal

```sh
tavi run 45b.tavi
```

#### Expected output

```text
Points: 1
Relative percent: 20
```

#### What to notice

Percentage points compare the displayed rates directly. Relative change divides their difference by the starting rate.

### 46. Watch a shrinking backlog

A queue drops from 250 entries to 175. Preserve the sign of the change so a chart can distinguish growth from decline.

#### 46a.tavi

```tavi
import { percentChange } from "percent"

print("Result", percentChange(250, 175))
```

#### Run in the terminal

```sh
tavi run 46a.tavi
```

#### Expected output

```text
Result: -30
```

#### Try it before turning the page

What increase would restore the original level when the new starting point is 175?

#### Worked exercise 46

#### 46b.tavi

```tavi
import { percentChange } from "percent"

print("Recovery percent", percentChange(175, 250))
```

#### Run in the terminal

```sh
tavi run 46b.tavi
```

#### Expected output

```text
Recovery percent: 42.8571428571429
```

#### What to notice

The absolute change is 75 in both directions. Reversing the comparison also changes the denominator, so the magnitudes differ.

### 47. Set an error budget

A test plan permits a failure share of 0.5 percent. Calculate how many failures the target permits in a batch of 12,000 checks.

#### 47a.tavi

```tavi
import { percentOf } from "percent"

print("Result", percentOf(12000, 0.5))
```

#### Run in the terminal

```sh
tavi run 47a.tavi
```

#### Expected output

```text
Result: 60
```

#### Try it before turning the page

If 42 checks have already failed, what share of the allowance has been consumed?

#### Worked exercise 47

#### 47b.tavi

```tavi
import { percentOf } from "percent"

const allowed = percentOf(12000, 0.5)
print("Used percent", 100 * 42 / allowed)
print("Left", allowed - 42)
```

#### Run in the terminal

```sh
tavi run 47b.tavi
```

#### Expected output

```text
Used percent: 70
Left: 18
```

#### What to notice

Budget consumption and failure rate answer different questions. The first divides by the allowance and the second by total checks.

### 48. Combine regional rates

A region with a high rate and few visits should contribute fewer observations than a much larger region. Start with the raw counts.

#### 48a.tavi

```tavi
print("Result", 100 * (8 + 45) / (100 + 900))
```

#### Run in the terminal

```sh
tavi run 48a.tavi
```

#### Expected output

```text
Result: 5.3
```

#### Try it before turning the page

Use the stats package to reproduce the combined rate from the two percentages and their visit counts.

#### Worked exercise 48

#### 48b.tavi

```tavi
import { weightedMean } from "stats"

const result = weightedMean(8, 100, 5, 900)
print("Combined percent", result)
```

#### Run in the terminal

```sh
tavi run 48b.tavi
```

#### Expected output

```text
Combined percent: 5.3
```

#### What to notice

An ordinary average would give both regions equal influence. Visit counts supply the weights when the question concerns all visitors.

## 07. Storage and bandwidth

Size transfers and working sets. Use binary multiples for memory, decimal units for link rates, and make overhead visible.

### 49. Convert bytes to KiB

A trace logs an exact byte count. Report the corresponding binary kilobytes using the bytes package.

#### 49a.tavi

```tavi
import { kibibytes } from "bytes"

print("Result", kibibytes(15360))
```

#### Run in the terminal

```sh
tavi run 49a.tavi
```

#### Expected output

```text
Result: 15
```

#### Try it before turning the page

Compare the same file against a display that uses 1,000 bytes per kB.

#### Worked exercise 49

#### 49b.tavi

```tavi
import { kibibytes } from "bytes"

print("KiB", kibibytes(15360))
print("kB", 15360 / 1000)
```

#### Run in the terminal

```sh
tavi run 49b.tavi
```

#### Expected output

```text
KiB: 15
kB: 15.36
```

#### What to notice

Both labels can describe identical content. The unit choice explains why the two displays disagree.

### 50. Plan image memory

A decoded RGBA image requires four bytes per pixel. Multiplying by dimensions gives the raw footprint before row padding.

#### 50a.tavi

```tavi
import { mebibytes } from "bytes"

print("Result", mebibytes(1920 * 1080 * 4))
```

#### Run in the terminal

```sh
tavi run 50a.tavi
```

#### Expected output

```text
Result: 7.91015625
```

#### Try it before turning the page

Allow for a front buffer and a back buffer at twice the width and height.

#### Worked exercise 50

#### 50b.tavi

```tavi
import { mebibytes } from "bytes"

const frame = 3840 * 2160 * 4
print("Two buffers MiB", mebibytes(frame * 2))
```

#### Run in the terminal

```sh
tavi run 50b.tavi
```

#### Expected output

```text
Two buffers MiB: 63.28125
```

#### What to notice

The decoded buffers consume memory even if the downloaded image was compressed to a tiny file.

### 51. Count audio samples

A stereo recorder samples two channels 48,000 times per second. At two bytes per channel sample, the product is the raw byte rate.

#### 51a.tavi

```tavi
print("Result", 48000 * 2 * 2)
```

#### Run in the terminal

```sh
tavi run 51a.tavi
```

#### Expected output

```text
Result: 192000
```

#### Try it before turning the page

Estimate the size of a 90-second recording in MiB.

#### Worked exercise 51

#### 51b.tavi

```tavi
import { mebibytes } from "bytes"

const rate = 48000 * 2 * 2
print("PCM MiB", mebibytes(rate * 90))
```

#### Run in the terminal

```sh
tavi run 51b.tavi
```

#### Expected output

```text
PCM MiB: 16.4794921875
```

#### What to notice

This is a PCM payload estimate. File headers, metadata and codec compression belong in a separate calculation.

### 52. Size a video segment

A six-second segment uses a nominal rate in megabits per second. Divide by eight to convert bits into bytes.

#### 52a.tavi

```tavi
print("Result", 4 * 6 / 8)
```

#### Run in the terminal

```sh
tavi run 52a.tavi
```

#### Expected output

```text
Result: 3
```

#### Try it before turning the page

Add a 128 kilobit-per-second audio track and report decimal megabytes.

#### Worked exercise 52

#### 52b.tavi

```tavi
const mbps = 4 + 128 / 1000
print("Segment MB", mbps * 6 / 8)
```

#### Run in the terminal

```sh
tavi run 52b.tavi
```

#### Expected output

```text
Segment MB: 3.096
```

#### What to notice

A variable-rate encoder can exceed the nominal rate in complex scenes. Inspect actual segment sizes when choosing a buffer.

### 53. Estimate upload time

A 250 MB file crosses a link rated at 40 megabits per second. Convert the payload to megabits before dividing.

#### 53a.tavi

```tavi
print("Result", 250 * 8 / 40)
```

#### Run in the terminal

```sh
tavi run 53a.tavi
```

#### Expected output

```text
Result: 50
```

#### Try it before turning the page

Only 80 percent of the nominal capacity reaches the application. Adjust the denominator.

#### Worked exercise 53

#### 53b.tavi

```tavi
import { percentOf } from "percent"

const useful = percentOf(40, 80)
print("Seconds", 250 * 8 / useful)
```

#### Run in the terminal

```sh
tavi run 53b.tavi
```

#### Expected output

```text
Seconds: 62.5
```

#### What to notice

A loss of one fifth of the rate increases the time by one quarter. The relationship is reciprocal.

### 54. Reserve replica storage

A distributed system keeps three copies of each 64 MiB object. Express the physical footprint of 200 objects in GiB.

#### 54a.tavi

```tavi
print("Result", 64 * 200 * 3 / 1024)
```

#### Run in the terminal

```sh
tavi run 54a.tavi
```

#### Expected output

```text
Result: 37.5
```

#### Try it before turning the page

One replica is missing for 18 objects. How much data must the repair process transfer?

#### Worked exercise 54

#### 54b.tavi

```tavi
const repairMiB = 18 * 64
print("Repair GiB", repairMiB / 1024)
```

#### Run in the terminal

```sh
tavi run 54b.tavi
```

#### Expected output

```text
Repair GiB: 1.125
```

#### What to notice

Total capacity and repair traffic are separate quantities. A repair job only needs to replace missing copies.

### 55. Track compression

A release archive shrinks from 80 MiB to 20 MiB. Report original size divided by stored size as a compression factor.

#### 55a.tavi

```tavi
print("Result", 80 / 20)
```

#### Run in the terminal

```sh
tavi run 55a.tavi
```

#### Expected output

```text
Result: 4
```

#### Try it before turning the page

Show the percentage saved and the amount still transmitted for five downloads.

#### Worked exercise 55

#### 55b.tavi

```tavi
import { percentChange } from "percent"

print("Saved percent", -percentChange(80, 20))
print("Sent MiB", 5 * 20)
```

#### Run in the terminal

```sh
tavi run 55b.tavi
```

#### Expected output

```text
Saved percent: 75
Sent MiB: 100
```

#### What to notice

A factor of four means a quarter remains. Labeling the factor as a percentage could invert the meaning.

### 56. Budget request headers

Small messages can spend a large share of their transfer on per-request headers. Model 300 bytes of headers and 100 bytes of useful data.

#### 56a.tavi

```tavi
print("Result", 100 * 300 / (300 + 100))
```

#### Run in the terminal

```sh
tavi run 56a.tavi
```

#### Expected output

```text
Result: 75
```

#### Try it before turning the page

Send ten payloads in one request. Compare the new total with ten separate requests.

#### Worked exercise 56

#### 56b.tavi

```tavi
const separate = 10 * (300 + 100)
const batched = 300 + 10 * 100
print("Saved bytes", separate - batched)
```

#### Run in the terminal

```sh
tavi run 56b.tavi
```

#### Expected output

```text
Saved bytes: 2700
```

#### What to notice

Batching can reduce header costs at the expense of waiting for more items. Measure the latency tradeoff on your own traffic.

## 08. Statistics in small steps

Work with summaries when a program has no collection type. Carry enough information to combine samples without losing their relative weight.

### 57. Average a known total

A runner has already accumulated elapsed milliseconds. Pass that sum and the positive sample count to mean.

#### 57a.tavi

```tavi
import { mean } from "stats"

print("Result", mean(465, 5))
```

#### Run in the terminal

```sh
tavi run 57a.tavi
```

#### Expected output

```text
Result: 93
```

#### Try it before turning the page

Two additional samples took 80 and 85 ms. Update both the numerator and the denominator.

#### Worked exercise 57

#### 57b.tavi

```tavi
import { mean } from "stats"

const total = 465 + 80 + 85
print("Mean ms", mean(total, 7))
```

#### Run in the terminal

```sh
tavi run 57b.tavi
```

#### Expected output

```text
Mean ms: 90
```

#### What to notice

Increasing the count without adding the corresponding measurements silently biases the mean downward.

### 58. Update a running mean

A dashboard stores only an average and the number of samples behind it. nextMean folds in one more value.

#### 58a.tavi

```tavi
import { nextMean } from "stats"

print("Result", nextMean(24, 4, 34))
```

#### Run in the terminal

```sh
tavi run 58a.tavi
```

#### Expected output

```text
Result: 26
```

#### Try it before turning the page

Fold in a second value of 20. Which count belongs in the second call?

#### Worked exercise 58

#### 58b.tavi

```tavi
import { nextMean } from "stats"

const first = nextMean(24, 4, 34)
print("After six", nextMean(first, 5, 20))
```

#### Run in the terminal

```sh
tavi run 58b.tavi
```

#### Expected output

```text
After six: 25
```

#### What to notice

The count argument describes the history before the new sample. Increment it exactly once between updates.

### 59. Merge two batches

Two build agents report mean times for different numbers of builds. Weight the two means by their respective counts.

#### 59a.tavi

```tavi
import { weightedMean } from "stats"

print("Result", weightedMean(12, 3, 20, 7))
```

#### Run in the terminal

```sh
tavi run 59a.tavi
```

#### Expected output

```text
Result: 17.6
```

#### Try it before turning the page

Reconstruct each batch total and divide the combined work by the total number of observations.

#### Worked exercise 59

#### 59b.tavi

```tavi
import { mean } from "stats"

const total = 12 * 3 + 20 * 7
print("Combined", mean(total, 3 + 7))
```

#### Run in the terminal

```sh
tavi run 59b.tavi
```

#### Expected output

```text
Combined: 17.6
```

#### What to notice

The two paths should agree up to rounding. Keep unrounded means when passing summaries between workers.

### 60. Smooth a sensor value

A moving estimate can give a fixed fraction of its weight to the latest reading. Interpolation moves from the old estimate toward the sample.

#### 60a.tavi

```tavi
import { lerp } from "math"

print("Result", lerp(80, 100, 0.25))
```

#### Run in the terminal

```sh
tavi run 60a.tavi
```

#### Expected output

```text
Result: 85
```

#### Try it before turning the page

Apply the same update a second time with the same reading. How much does the estimate move now?

#### Worked exercise 60

#### 60b.tavi

```tavi
import { lerp } from "math"

const first = lerp(80, 100, 0.25)
const next = lerp(first, 100, 0.25)
print("Movement", next - first)
```

#### Run in the terminal

```sh
tavi run 60b.tavi
```

#### Expected output

```text
Movement: 3.75
```

#### What to notice

The remaining gap gets smaller each time. Fixed-fraction smoothing responds differently from a cumulative average.

### 61. Measure squared error

A signed error tells direction. Squaring it gives a nonnegative penalty that emphasizes larger misses.

#### 61a.tavi

```tavi
import { square } from "math"

print("Result", square(17 - 20))
```

#### Run in the terminal

```sh
tavi run 61a.tavi
```

#### Expected output

```text
Result: 9
```

#### Try it before turning the page

Compute mean squared error for predictions 17, 23 and 20 against the same target of 20.

#### Worked exercise 61

#### 61b.tavi

```tavi
import { square } from "math"
import { mean } from "stats"

const total = square(-3) + square(3) + square(0)
print("MSE", mean(total, 3))
```

#### Run in the terminal

```sh
tavi run 61b.tavi
```

#### Expected output

```text
MSE: 6
```

#### What to notice

The positive and negative errors would cancel in a signed mean. Their squared contributions reinforce each other.

### 62. Calculate a population variance

For three known values, subtract their mean and square each deviation. Average the three squared deviations to describe the entire set.

#### 62a.tavi

```tavi
import { square } from "math"
import { mean } from "stats"

const m = mean(2 + 4 + 6, 3)
print("Variance", (square(2-m) + square(6-m)) / 3)
```

#### Run in the terminal

```sh
tavi run 62a.tavi
```

#### Expected output

```text
Variance: 2.66666666666667
```

#### Try it before turning the page

Treat the same observations as an independent sample from a larger population. Use the sample variance denominator.

#### Worked exercise 62

#### 62b.tavi

```tavi
import { square } from "math"

const sumSq = square(-2) + square(0) + square(2)
print("Sample variance", sumSq / (3 - 1))
```

#### Run in the terminal

```sh
tavi run 62b.tavi
```

#### Expected output

```text
Sample variance: 4
```

#### What to notice

The middle observation equals the mean, so its contribution is zero. The sample correction requires at least two observations.

### 63. Average equal distances

A trip covers 60 km at 30 km/h and the same distance at 60 km/h. Add travel times before dividing total distance by total time.

#### 63a.tavi

```tavi
print("Result", 120 / (60 / 30 + 60 / 60))
```

#### Run in the terminal

```sh
tavi run 63a.tavi
```

#### Expected output

```text
Result: 40
```

#### Try it before turning the page

Now spend one hour at each speed. Which mean describes the new trip?

#### Worked exercise 63

#### 63b.tavi

```tavi
const distance = 30 * 1 + 60 * 1
print("Average speed", distance / 2)
```

#### Run in the terminal

```sh
tavi run 63b.tavi
```

#### Expected output

```text
Average speed: 45
```

#### What to notice

The slower leg occupies more time on an equal-distance trip. Equal times make the arithmetic mean of speeds appropriate.

### 64. Expose a slow outlier

Four quick requests and one very slow request can produce an unrepresentative average. Start with a mean across all five.

#### 64a.tavi

```tavi
import { mean } from "stats"

print("Result", mean(4 * 10 + 510, 5))
```

#### Run in the terminal

```sh
tavi run 64a.tavi
```

#### Expected output

```text
Result: 110
```

#### Try it before turning the page

Compare with the middle observation of the known sorted list 10, 10, 10, 10, 510.

#### Worked exercise 64

#### 64b.tavi

```tavi
import { mean } from "stats"

const median = 10
const average = mean(550, 5)
print("Mean minus median", average - median)
```

#### Run in the terminal

```sh
tavi run 64b.tavi
```

#### Expected output

```text
Mean minus median: 100
```

#### What to notice

The median here is supplied from the ordered sample. Tavi 0.2 has no built-in array sort. Keep the slow observation in the report.

## 09. Geometry and screens

Translate sketches into numbers. Track linear scale separately from area and volume, especially when a layout changes resolution.

### 65. Fit a rectangular panel

A preview panel measures 360 by 240 logical pixels. Call the geometry package to get the area of the layout box.

#### 65a.tavi

```tavi
import { rectangleArea } from "geometry"

print("Result", rectangleArea(360, 240))
```

#### Run in the terminal

```sh
tavi run 65a.tavi
```

#### Expected output

```text
Result: 86400
```

#### Try it before turning the page

Remove a 12-pixel inset on every side and compute the remaining drawing area.

#### Worked exercise 65

#### 65b.tavi

```tavi
import { rectangleArea } from "geometry"

const pad = 12 * 2
print("Inner area", rectangleArea(360-pad, 240-pad))
```

#### Run in the terminal

```sh
tavi run 65b.tavi
```

#### Expected output

```text
Inner area: 72576
```

#### What to notice

Two opposite edges each contribute padding. Subtracting the inset once produces a box that overflows the intended boundary.

### 66. Draw a round badge

A designer gives a diameter of 40 pixels. Convert to radius before calling the circular area helper.

#### 66a.tavi

```tavi
import { circleArea } from "geometry"

print("Result", circleArea(40 / 2))
```

#### Run in the terminal

```sh
tavi run 66a.tavi
```

#### Expected output

```text
Result: 1256.63706143592
```

#### Try it before turning the page

Cut a hole of radius 12 out of a disk of radius 20. How much of the disk remains?

#### Worked exercise 66

#### 66b.tavi

```tavi
import { circleArea } from "geometry"

const disk = circleArea(20)
const hole = circleArea(12)
print("Ring area", disk - hole)
```

#### Run in the terminal

```sh
tavi run 66b.tavi
```

#### Expected output

```text
Ring area: 804.247719318987
```

#### What to notice

Subtract the areas rather than the radii. A narrow ring near the rim covers more area than a small central disk.

### 67. Size a triangle

A triangular overlay has a 16-pixel base and a perpendicular height of 12 pixels. Use the height measured at right angles to the base.

#### 67a.tavi

```tavi
import { triangleArea } from "geometry"

print("Result", triangleArea(16, 12))
```

#### Run in the terminal

```sh
tavi run 67a.tavi
```

#### Expected output

```text
Result: 96
```

#### Try it before turning the page

What proportion of the enclosing 16 by 12 rectangle does the triangle occupy?

#### Worked exercise 67

#### 67b.tavi

```tavi
import { rectangleArea, triangleArea } from "geometry"

const tri = triangleArea(16, 12)
const box = rectangleArea(16, 12)
print("Fill percent", 100 * tri / box)
```

#### Run in the terminal

```sh
tavi run 67b.tavi
```

#### Expected output

```text
Fill percent: 50
```

#### What to notice

A diagonal cut through a rectangle creates two equal-area triangles. That gives a visual check independent of the program.

### 68. Keep an aspect ratio

An image must fit a 720-pixel-wide column while preserving a 16 by 9 aspect ratio. Scale height by the same factor as width.

#### 68a.tavi

```tavi
print("Result", 720 * 9 / 16)
```

#### Run in the terminal

```sh
tavi run 68a.tavi
```

#### Expected output

```text
Result: 405
```

#### Try it before turning the page

Place it inside a 720 by 480 area and center it vertically. Find the top margin.

#### Worked exercise 68

#### 68b.tavi

```tavi
const height = 720 * 9 / 16
print("Top margin", (480 - height) / 2)
```

#### Run in the terminal

```sh
tavi run 68b.tavi
```

#### Expected output

```text
Top margin: 37.5
```

#### What to notice

A fractional margin is legitimate in layout coordinates. A rasterizer must choose how to distribute any unmatched pixel.

### 69. Space a grid

A row has four cards and three 16-pixel gaps. Subtract the gaps before sharing the available width.

#### 69a.tavi

```tavi
print("Result", (1000 - 3 * 16) / 4)
```

#### Run in the terminal

```sh
tavi run 69a.tavi
```

#### Expected output

```text
Result: 238
```

#### Try it before turning the page

Allow 20 pixels on both outer edges. Write the formula in terms of the column count.

#### Worked exercise 69

#### 69b.tavi

```tavi
const cols = 4
const usable = 1000 - 2 * 20
print("Card width", (usable - (cols - 1) * 16) / cols)
```

#### Run in the terminal

```sh
tavi run 69b.tavi
```

#### Expected output

```text
Card width: 228
```

#### What to notice

A row has one fewer internal gap than cards. Outer margins are a separate part of the layout.

### 70. Interpolate a position

An animation travels from coordinate 20 to 220. A fraction of 0.4 puts the object partway along the segment.

#### 70a.tavi

```tavi
import { lerp } from "math"

print("Result", lerp(20, 220, 0.4))
```

#### Run in the terminal

```sh
tavi run 70a.tavi
```

#### Expected output

```text
Result: 100
```

#### Try it before turning the page

Derive the fraction from elapsed time and update a second axis in the opposite direction.

#### Worked exercise 70

#### 70b.tavi

```tavi
import { lerp } from "math"

const t = 200 / 500
print("X", lerp(20, 220, t))
print("Y", lerp(90, 40, t))
```

#### Run in the terminal

```sh
tavi run 70b.tavi
```

#### Expected output

```text
X: 100
Y: 70
```

#### What to notice

A fraction outside the unit interval extrapolates. A caller that needs a hard stop should bound the elapsed value.

### 71. Compare two volumes

A voxel grid with 24 cells on each axis has a cubic cell count. The math module exposes cube directly.

#### 71a.tavi

```tavi
import { cube } from "math"

print("Result", cube(24))
```

#### Run in the terminal

```sh
tavi run 71a.tavi
```

#### Expected output

```text
Result: 13824
```

#### Try it before turning the page

Double the resolution of each axis and measure the factor by which storage grows.

#### Worked exercise 71

#### 71b.tavi

```tavi
import { cube } from "math"

print("Storage factor", cube(48) / cube(24))
```

#### Run in the terminal

```sh
tavi run 71b.tavi
```

#### Expected output

```text
Storage factor: 8
```

#### What to notice

Unlike an image, a voxel grid adds a third dimension. Even a modest increase per axis has a large memory cost.

### 72. Test a circular hit area

A pointer sits three pixels horizontally and four vertically from the center of a circle. Compare squared distances to avoid a square root.

#### 72a.tavi

```tavi
import { square } from "math"

print("Result", square(3) + square(4))
```

#### Run in the terminal

```sh
tavi run 72a.tavi
```

#### Expected output

```text
Result: 25
```

#### Try it before turning the page

For a radius of six, return a signed margin in squared pixels. Positive values indicate an interior point.

#### Worked exercise 72

#### 72b.tavi

```tavi
import { square } from "math"

const d2 = square(3) + square(4)
print("Margin squared", square(6) - d2)
```

#### Run in the terminal

```sh
tavi run 72b.tavi
```

#### Expected output

```text
Margin squared: 11
```

#### What to notice

Zero lies exactly on the boundary. This margin is useful for a sign test, but it is not the linear distance to the edge.

## 10. Conversions and calibration

Give each conversion a direction and a unit. Test it against a known point, then check what happens when the input represents a difference.

### 73. Convert a temperature

A dashboard receives degrees Celsius and displays Fahrenheit. The imported function carries both the scale factor and the offset.

#### 73a.tavi

```tavi
import { fahrenheit } from "units"

print("Result", fahrenheit(25))
```

#### Run in the terminal

```sh
tavi run 73a.tavi
```

#### Expected output

```text
Result: 77
```

#### Try it before turning the page

Check the freezing and boiling reference points of water at standard pressure in the reverse direction.

#### Worked exercise 73

#### 73b.tavi

```tavi
import { celsius } from "units"

print("Low C", celsius(32))
print("High C", celsius(212))
```

#### Run in the terminal

```sh
tavi run 73b.tavi
```

#### Expected output

```text
Low C: 0
High C: 100
```

#### What to notice

A two-point check detects both an incorrect slope and a missing offset. Testing only the origin can hide a scale error.

### 74. Convert a temperature span

An oven display changed from 20 to 30 degrees Celsius. Subtract the two converted readings to obtain the Fahrenheit difference.

#### 74a.tavi

```tavi
import { fahrenheit } from "units"

print("Result", fahrenheit(30) - fahrenheit(20))
```

#### Run in the terminal

```sh
tavi run 74a.tavi
```

#### Expected output

```text
Result: 18
```

#### Try it before turning the page

Compare with converting a difference directly using only the scale factor.

#### Worked exercise 74

#### 74b.tavi

```tavi
import { fahrenheit } from "units"

const change = 30 - 20
print("Delta F", change * 9 / 5)
print("Reading F", fahrenheit(change))
```

#### Run in the terminal

```sh
tavi run 74b.tavi
```

#### Expected output

```text
Delta F: 18
Reading F: 50
```

#### What to notice

The offset belongs to an absolute reading. It cancels when two readings are subtracted.

### 75. Translate a route distance

A map gives a five-mile route. Report kilometers using the built-in distance convention.

#### 75a.tavi

```tavi
import { kilometers } from "units"

print("Result", kilometers(5))
```

#### Run in the terminal

```sh
tavi run 75a.tavi
```

#### Expected output

```text
Result: 8.04672
```

#### Try it before turning the page

Split a 10 km course into four equal legs and display the length of one leg in miles.

#### Worked exercise 75

#### 75b.tavi

```tavi
import { miles } from "units"

const legKm = 10 / 4
print("Leg miles", miles(legKm))
```

#### Run in the terminal

```sh
tavi run 75b.tavi
```

#### Expected output

```text
Leg miles: 1.55342798059333
```

#### What to notice

Distances scale linearly. The same factor applies before or after dividing the route into equal parts.

### 76. Check a round trip

A conversion pair should restore an original distance within floating-point tolerance. Measure the residual after two calls.

#### 76a.tavi

```tavi
import { kilometers, miles } from "units"

print("Result", miles(kilometers(13.1)) - 13.1)
```

#### Run in the terminal

```sh
tavi run 76a.tavi
```

#### Expected output

```text
Result: 0
```

#### Try it before turning the page

Quantify the impact of substituting the rounded factor 1.6 on a 100-mile trip.

#### Worked exercise 76

#### 76b.tavi

```tavi
import { kilometers } from "units"

const exact = kilometers(100)
const rough = 100 * 1.6
print("Error km", exact - rough)
```

#### Run in the terminal

```sh
tavi run 76b.tavi
```

#### Expected output

```text
Error km: 0.934400000000011
```

#### What to notice

Rounding a displayed distance differs from rounding a reusable conversion factor. The second error accumulates with distance.

### 77. Compute a pace

A five-kilometer run takes 26 minutes. Work in seconds to avoid reading a decimal minute as minutes and seconds.

#### 77a.tavi

```tavi
import { minutes, toSeconds } from "time"

print("Result", toSeconds(minutes(26)) / 5)
```

#### Run in the terminal

```sh
tavi run 77a.tavi
```

#### Expected output

```text
Result: 312
```

#### Try it before turning the page

Convert that result to seconds per mile without changing the measured duration.

#### Worked exercise 77

#### 77b.tavi

```tavi
import { miles } from "units"

const distance = miles(5)
print("Seconds per mile", 26 * 60 / distance)
```

#### Run in the terminal

```sh
tavi run 77b.tavi
```

#### Expected output

```text
Seconds per mile: 502.115328
```

#### What to notice

A mile is longer than a kilometer, so a consistent pace takes more seconds per mile. This direction check catches an inverted fraction.

### 78. Calibrate a linear scale

A slider maps raw values from 200 through 800 into a unit interval. Subtract the low endpoint before dividing by the span.

#### 78a.tavi

```tavi
print("Result", (350 - 200) / (800 - 200))
```

#### Run in the terminal

```sh
tavi run 78a.tavi
```

#### Expected output

```text
Result: 0.25
```

#### Try it before turning the page

Map that fraction into a display range from minus 10 through 30.

#### Worked exercise 78

#### 78b.tavi

```tavi
import { lerp } from "math"

const fraction = (350 - 200) / (800 - 200)
print("Reading", lerp(-10, 30, fraction))
```

#### Run in the terminal

```sh
tavi run 78b.tavi
```

#### Expected output

```text
Reading: 0
```

#### What to notice

Calibration fails when the two raw endpoints coincide. Extrapolated readings can also leave the display range.

### 79. Convert area units

A square plot has a side length of two miles. Convert the side into kilometers before squaring it.

#### 79a.tavi

```tavi
import { square } from "math"
import { kilometers } from "units"

print("Result", square(kilometers(2)))
```

#### Run in the terminal

```sh
tavi run 79a.tavi
```

#### Expected output

```text
Result: 10.359952441344
```

#### Try it before turning the page

Start with four square miles and apply the squared unit conversion. Check it against the first method.

#### Worked exercise 79

#### 79b.tavi

```tavi
import { square } from "math"
import { kilometers } from "units"

const factor = kilometers(1)
print("Square km", 4 * square(factor))
```

#### Run in the terminal

```sh
tavi run 79b.tavi
```

#### Expected output

```text
Square km: 10.359952441344
```

#### What to notice

Area carries two factors of length. Converting four square miles as if they were four linear miles drops one factor.

### 80. Read a scale drawing

On a 1 to 50 drawing, 36 millimeters represents a much larger real length. Expand the drawing measure before converting to meters.

#### 80a.tavi

```tavi
print("Result", 36 * 50 / 1000)
```

#### Run in the terminal

```sh
tavi run 80a.tavi
```

#### Expected output

```text
Result: 1.8
```

#### Try it before turning the page

A second edge is 24 mm on paper. Compute the real rectangle area in square meters.

#### Worked exercise 80

#### 80b.tavi

```tavi
import { rectangleArea } from "geometry"

function meters(mm) { return mm * 50 / 1000 }
print("Area", rectangleArea(meters(36), meters(24)))
```

#### Run in the terminal

```sh
tavi run 80b.tavi
```

#### Expected output

```text
Area: 2.16
```

#### What to notice

The named helper makes the conversion consistent on both axes. Changing the scale now requires editing one expression.

## 11. Benchmarks that travel

Use small calculations to audit performance claims. All timings in these exercises are illustrative. For actual measurements use the release harness and keep the full sample distribution.

### 81. Calculate speedup

A reference takes 159 ms and a candidate takes 100 ms for the same work. Speedup is baseline time divided by candidate time.

#### 81a.tavi

```tavi
print("Result", 159 / 100)
```

#### Run in the terminal

```sh
tavi run 81a.tavi
```

#### Expected output

```text
Result: 1.59
```

#### Try it before turning the page

Compute the throughput increase and the reduction in elapsed time side by side.

#### Worked exercise 81

#### 81b.tavi

```tavi
const ratio = 159 / 100
print("Faster percent", (ratio - 1) * 100)
print("Time saved percent", 100 * 59 / 159)
```

#### Run in the terminal

```sh
tavi run 81b.tavi
```

#### Expected output

```text
Faster percent: 59
Time saved percent: 37.1069182389937
```

#### What to notice

A 59 percent throughput gain saves about 37 percent of the time. Those percentages have different denominators.

### 82. Test a performance target

A team wants 1.59 times the throughput of a 318 ms baseline. Find the largest candidate duration that meets this goal.

#### 82a.tavi

```tavi
print("Result", 318 / 1.59)
```

#### Run in the terminal

```sh
tavi run 82a.tavi
```

#### Expected output

```text
Result: 200
```

#### Try it before turning the page

A measurement comes in at 205 ms. Return the signed remaining time budget.

#### Worked exercise 82

#### 82b.tavi

```tavi
const ceiling = 318 / 1.59
print("Margin ms", ceiling - 205)
```

#### Run in the terminal

```sh
tavi run 82b.tavi
```

#### Expected output

```text
Margin ms: -5
```

#### What to notice

A negative result misses the goal. Compare full precision readings before rounding a plotted ratio to two decimals.

### 83. Normalize throughput

A scanner processes 8 MiB in 2 ms. Report the throughput in decimal gigabytes per second.

#### 83a.tavi

```tavi
print("Result", 8 * 1048576 / 0.002 / 1000000000)
```

#### Run in the terminal

```sh
tavi run 83a.tavi
```

#### Expected output

```text
Result: 4.194304
```

#### Try it before turning the page

Express the same result in GiB per second. Which part of the formula changes?

#### Worked exercise 83

#### 83b.tavi

```tavi
const bytes = 8 * 1048576
print("GiB per second", bytes / 0.002 / 1073741824)
```

#### Run in the terminal

```sh
tavi run 83b.tavi
```

#### Expected output

```text
GiB per second: 3.90625
```

#### What to notice

The numerator represents the same file. A chart comparing two rates must label which unit is used on its axis.

### 84. Remove a fixed cost

A process spends time starting up and then pays a similar cost per scan. Two batch sizes help estimate the marginal cost.

#### 84a.tavi

```tavi
const ten = 35
const twenty = 55
print("Per scan ms", (twenty - ten) / 10)
```

#### Run in the terminal

```sh
tavi run 84a.tavi
```

#### Expected output

```text
Per scan ms: 2
```

#### Try it before turning the page

Use the slope to estimate the fixed cost and predict the cost of fifty scans.

#### Worked exercise 84

#### 84b.tavi

```tavi
const slope = (55 - 35) / (20 - 10)
const fixed = 35 - 10 * slope
print("Fixed", fixed)
print("Fifty scans", fixed + 50 * slope)
```

#### Run in the terminal

```sh
tavi run 84b.tavi
```

#### Expected output

```text
Fixed: 15
Fifty scans: 115
```

#### What to notice

A third measurement tests the linear assumption. Cache warming or memory pressure can make a straight line misleading.

### 85. Compare tuned code

The same candidate can look very different against two C baselines. Retain the tuned implementation alongside the simple loop.

#### 85a.tavi

```tavi
const candidate = 10
print("Simple ratio", 90 / candidate)
print("Tuned ratio", 12 / candidate)
```

#### Run in the terminal

```sh
tavi run 85a.tavi
```

#### Expected output

```text
Simple ratio: 9
Tuned ratio: 1.2
```

#### Try it before turning the page

What candidate time would beat the tuned example by a factor of 1.59?

#### Worked exercise 85

#### 85b.tavi

```tavi
const tuned = 12
print("Required ms", tuned / 1.59)
```

#### Run in the terminal

```sh
tavi run 85b.tavi
```

#### Expected output

```text
Required ms: 7.54716981132075
```

#### What to notice

Report the compiler flags and hardware with the ratio. Beating a scalar loop does not establish a universal advantage over C.

### 86. Separate end-to-end costs

A scan takes 10 ms inside a 100 ms request. Speeding up only the scan leaves the other 90 ms untouched.

#### 86a.tavi

```tavi
print("Result", 100 / (90 + 10 / 5))
```

#### Run in the terminal

```sh
tavi run 86a.tavi
```

#### Expected output

```text
Result: 1.08695652173913
```

#### Try it before turning the page

Estimate the upper bound if scanning became instantaneous. What time still remains?

#### Worked exercise 86

#### 86b.tavi

```tavi
const fixed = 100 - 10
print("Floor ms", fixed)
print("Max ratio", 100 / fixed)
```

#### Run in the terminal

```sh
tavi run 86b.tavi
```

#### Expected output

```text
Floor ms: 90
Max ratio: 1.11111111111111
```

#### What to notice

The unchanged portion limits the whole application. Measure input, startup and rendering before choosing the next optimization.

### 87. Audit sample spread

A sorted timing summary has a minimum, median and maximum. Divide the observed range by the median to express dispersion as a percentage.

#### 87a.tavi

```tavi
print("Result", 100 * (112 - 92) / 100)
```

#### Run in the terminal

```sh
tavi run 87a.tavi
```

#### Expected output

```text
Result: 20
```

#### Try it before turning the page

A competing implementation has a 98 ms median. Compare the median difference with the original range.

#### Worked exercise 87

#### 87b.tavi

```tavi
const range = 112 - 92
const gap = 100 - 98
print("Range over gap", range / gap)
```

#### Run in the terminal

```sh
tavi run 87b.tavi
```

#### Expected output

```text
Range over gap: 10
```

#### What to notice

A wide range invites more runs. This rough diagnostic cannot establish statistical significance or identify the source of noise.

### 88. Combine uneven workloads

A program spends 80 ms parsing and 20 ms counting. Weight each speedup by the original work it actually accelerates.

#### 88a.tavi

```tavi
print("Result", 100 / (80 / 2 + 20 / 10))
```

#### Run in the terminal

```sh
tavi run 88a.tavi
```

#### Expected output

```text
Result: 2.38095238095238
```

#### Try it before turning the page

A real workload reverses the two phase durations. Recompute overall speedup with identical kernel improvements.

#### Worked exercise 88

#### 88b.tavi

```tavi
const parse = 20 / 2
const count = 80 / 10
print("Overall ratio", 100 / (parse + count))
```

#### Run in the terminal

```sh
tavi run 88b.tavi
```

#### Expected output

```text
Overall ratio: 5.55555555555556
```

#### What to notice

A single average of kernel speedups would give both workloads the same answer. Add the new times first, then form the ratio.

## 12. Tools you can ship

Bring the recipes together in programs with explicit inputs and outputs. The final exercises add a command for inspecting each build artifact.

### 89. Build a log filter metric

A deployment pipeline needs a count of lines marked with a single exclamation point. The log producer guarantees one marker per alert and none elsewhere.

#### 89a.tavi

```tavi
const b = await readBytes()
print("Result", b.count("!"))
```

#### Run in the terminal

```sh
tavi run 89a.tavi --input-file 89a.in
```

#### Expected output

```text
Result: 2
```

#### Try it before turning the page

Also report the share of completed log lines marked as alerts. Use a file with one LF at the end of every record.

#### Worked exercise 89

#### 89b.tavi

```tavi
const b = await readBytes()
const alerts = b.count("!")
const lines = b.count(10)
print("Alert percent", 100 * alerts / lines)
```

#### Run in the terminal

```sh
tavi run 89b.tavi --input-file 89b.in
```

#### Expected output

```text
Alert percent: 50
```

#### What to notice

If a message body may contain punctuation, fix the producer or use a parser. The count depends on the marker guarantee.

```sh
tavi check 89b.tavi
```

### 90. Create a subtitle check

A subtitle editor wants the average reading rate for a fixed four-second cue. Read one caption as plain text.

#### 90a.tavi

```tavi
import { words } from "text"

const s = await readText()
print("Result", words(s) / 4)
```

#### Run in the terminal

```sh
tavi run 90a.tavi --input-file 90a.in
```

#### Expected output

```text
Result: 1.5
```

#### Try it before turning the page

Report the same rate in words per minute and include a character count for the display layer.

#### Worked exercise 90

#### 90b.tavi

```tavi
import { words, characters } from "text"

const s = await readText()
const minutesShown = 4 / 60
print("WPM", words(s) / minutesShown)
print("Characters", characters(s))
```

#### Run in the terminal

```sh
tavi run 90b.tavi --input-file 90b.in
```

#### Expected output

```text
WPM: 90
Characters: 31
```

#### What to notice

Test punctuation and spaces before tuning a threshold. This tool estimates load for a single cue and does not parse a subtitle file.

```sh
tavi build 90b.tavi
```

### 91. Estimate a message batch

A mobile app queues short UTF-8 updates offline. Each queued entry adds a timestamp and a small length field totaling twelve bytes.

#### 91a.tavi

```tavi
import { utf8Size } from "bytes"

const s = await readText()
print("Result", utf8Size(s) + 12)
```

#### Run in the terminal

```sh
tavi run 91a.tavi --input 'arrived ✓'
```

#### Expected output

```text
Result: 23
```

#### Try it before turning the page

Estimate the number of KiB used by 250 copies and print the payload-only size as a comparison.

#### Worked exercise 91

#### 91b.tavi

```tavi
import { utf8Size, kibibytes } from "bytes"

const s = await readText()
const size = utf8Size(s)
print("Payload KiB", kibibytes(250 * size))
print("Queued KiB", kibibytes(250 * (size + 12)))
```

#### Run in the terminal

```sh
tavi run 91b.tavi --input 'arrived ✓'
```

#### Expected output

```text
Payload KiB: 2.685546875
Queued KiB: 5.615234375
```

#### What to notice

The fixed overhead matters most when updates are short. The example ignores database pages and indexes.

```sh
tavi web 91b.tavi
```

### 92. Design a CLI report

A downstream script needs a predictable order. Emit one number per line and leave the labels to the consuming script.

#### 92a.tavi

```tavi
import { utf8Size } from "bytes"
import { words } from "text"

const s = await readText()
print(words(s))
print(utf8Size(s))
```

#### Run in the terminal

```sh
tavi run 92a.tavi --input 'Fast small tools'
```

#### Expected output

```text
3
16
```

#### Try it before turning the page

Build a human-facing version of the same report with meaningful labels, keeping the order stable.

#### Worked exercise 92

#### 92b.tavi

```tavi
import { utf8Size } from "bytes"
import { words } from "text"

const s = await readText()
print("Words", words(s))
print("UTF-8 bytes", utf8Size(s))
```

#### Run in the terminal

```sh
tavi run 92b.tavi --input 'Fast small tools'
```

#### Expected output

```text
Words: 3
UTF-8 bytes: 16
```

#### What to notice

Adding labels changes the output contract for a numeric parser. Use separate entry points if both interfaces need to remain stable.

```sh
tavi build 92b.tavi
```

### 93. Export a web calculator

A browser form can count the input text without a network round trip. Keep all derived values inside the same evaluation.

#### 93a.tavi

```tavi
import { characters } from "text"

const s = await readText()
print("Result", characters(s) * 2)
```

#### Run in the terminal

```sh
tavi run 93a.tavi --input 'Tea 茶'
```

#### Expected output

```text
Result: 10
```

#### Try it before turning the page

Replace the artificial double-count with real storage estimates for UTF-8 plus a two-byte prefix.

#### Worked exercise 93

#### 93b.tavi

```tavi
import { utf8Size } from "bytes"

const s = await readText()
const payload = utf8Size(s)
print("Payload", payload)
print("Framed", payload + 2)
```

#### Run in the terminal

```sh
tavi run 93b.tavi --input 'Tea 茶'
```

#### Expected output

```text
Payload: 7
Framed: 9
```

#### What to notice

The first calculation is only a hypothetical fixed cost per code point. A real encoding has its own rules. Check both ASCII and multilingual examples.

```sh
tavi web 93b.tavi
```

### 94. Prepare desktop fields

A desktop summary should fit a short panel. Group the two measures that identify whether an input is empty or merely blank.

#### 94a.tavi

```tavi
import { utf8Size } from "bytes"
import { words } from "text"

const s = await readText()
print("Words", words(s))
print("Bytes", utf8Size(s))
```

#### Run in the terminal

```sh
tavi run 94a.tavi --hex 6109620963
```

#### Expected output

```text
Words: 3
Bytes: 5
```

#### Try it before turning the page

Add a third field that counts horizontal tabs. Keep a short label so the panel remains readable.

#### Worked exercise 94

#### 94b.tavi

```tavi
import { utf8Size } from "bytes"
import { words } from "text"

const s = await readText()
print("Words", words(s))
print("Bytes", utf8Size(s))
print("Tabs", s.bytes().count(9))
```

#### Run in the terminal

```sh
tavi run 94b.tavi --hex 6109620963
```

#### Expected output

```text
Words: 3
Bytes: 5
Tabs: 2
```

#### What to notice

Labels are compiled into generated output. Regenerate the project after changing them and review any platform edits before overwriting a directory.

```sh
tavi export 94b.tavi
```

### 95. Check mobile parity

A mobile wrapper passes a UTF-8 buffer to native code. A mixed script sample makes it easy to catch wrappers that pass a character count as a byte length.

#### 95a.tavi

```tavi
import { utf8Size } from "bytes"
import { characters } from "text"

const s = await readText()
print("Points", characters(s))
print("Bytes", utf8Size(s))
```

#### Run in the terminal

```sh
tavi run 95a.tavi --input 'AΩ猫'
```

#### Expected output

```text
Points: 3
Bytes: 6
```

#### Try it before turning the page

Add a diagnostic for the number of bytes beyond the first byte of each code point.

#### Worked exercise 95

#### 95b.tavi

```tavi
import { utf8Size } from "bytes"
import { characters } from "text"

const s = await readText()
const size = utf8Size(s)
const points = characters(s)
print("Difference", size - points)
```

#### Run in the terminal

```sh
tavi run 95b.tavi --input 'AΩ猫'
```

#### Expected output

```text
Difference: 3
```

#### What to notice

Use exactly the same input on each platform. A keyboard may substitute a different symbol or append a line ending when you paste.

```sh
tavi export 95b.tavi
```

### 96. Ship a portable counter

A small release utility should answer one question reliably. Begin with a count of completed records and a known input fixture.

#### 96a.tavi

```tavi
import { lineBreaks } from "text"

const s = await readText()
print("Result", lineBreaks(s))
```

#### Run in the terminal

```sh
tavi run 96a.tavi --hex 7265640a677265656e0a626c75650a
```

#### Expected output

```text
Result: 3
```

#### Try it before turning the page

Combine a named helper with two package imports. Return completed records, encoded bytes and the fixed cost of storing three copies.

#### Worked exercise 96

#### 96b.tavi

```tavi
import { utf8Size } from "bytes"
import { lineBreaks } from "text"

const s = await readText()
function copies(n) { return n * 3 }
const bytes = utf8Size(s)
print("Records", lineBreaks(s))
print("Input", bytes)
print("Replicated", copies(bytes))
```

#### Run in the terminal

```sh
tavi run 96b.tavi --hex 7265640a677265656e0a626c75650a
```

#### Expected output

```text
Records: 3
Input: 15
Replicated: 45
```

#### What to notice

Compare the printed numbers before and after distribution. A static executable still depends on the target operating system and processor architecture.

```sh
tavi build 96b.tavi --static
```

## 13. Terminal apps with HQTUI

Build a terminal dashboard from a Tavi program. Each command renders one native frame. The examples use Tavi 0.2.2 or later and a C11 compiler.

### 97. Your first terminal panel

Run tavi install hqtui to pin the library. A meter compares a value with its capacity. Pass it directly to print to draw the bar. Here a cache holds 18 of 24 entries.

#### 97a.tavi

```tavi
import { meter } from "hqtui"
print("Cache used", meter(18, 24))
```

#### Run in the terminal

```sh
tavi run 97a.tavi
```

#### Expected output

```text
╭─ Tavi ─────────────────────────────────────────────────── HQTUI ─╮
│                                                                  │
│  Cache used                                                 75%  │
│  ███████████████████████████████████████████████░░░░░░░░░░░░░░░  │
│                                                                  │
╰──────────────────────────────────────────────────────────────────╯
```

#### Try it before turning the page

Show the free space beside the used space. Keep the capacity in one constant so the bars always use the same scale.

#### Worked exercise 97

#### 97b.tavi

```tavi
import { meter } from "hqtui"
const capacity = 24
const used = 18
print("Used", meter(used, capacity))
print("Free", meter(capacity - used, capacity))
```

#### Run in the terminal

```sh
tavi run 97b.tavi
```

#### Expected output

```text
╭─ Tavi ─────────────────────────────────────────────────── HQTUI ─╮
│                                                                  │
│  Used                                                       75%  │
│  ███████████████████████████████████████████████░░░░░░░░░░░░░░░  │
│  Free                                                       25%  │
│  ████████████████░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░  │
│                                                                  │
╰──────────────────────────────────────────────────────────────────╯
```

#### What to notice

The two values add up to 100%. The numbers and the bars are calculated from the same two inputs. Try changing used to 6.

### 98. Show work in progress

The progress widget draws a horizontal track. A publishing queue has rendered 21 of 28 pages. Put a count next to the bar so the reader can see how much work remains.

#### 98a.tavi

```tavi
import { progress } from "hqtui"
const pages = 28
const done = 21
print("Left", pages - done)
print("Rendered", progress(done, pages))
```

#### Run in the terminal

```sh
tavi run 98a.tavi
```

#### Expected output

```text
╭─ Tavi ─────────────────────────────────────────────────── HQTUI ─╮
│                                                                  │
│  Left                                                         7  │
│  Rendered                                                   75%  │
│  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━───────────────  │
│                                                                  │
╰──────────────────────────────────────────────────────────────────╯
```

#### Try it before turning the page

Three completed pages need another pass. Show the corrected count of remaining pages and the percentage accepted.

#### Worked exercise 98

#### 98b.tavi

```tavi
import { progress } from "hqtui"
const pages = 28
const accepted = 21 - 3
print("Left", pages - accepted)
print("Accepted", progress(accepted, pages))
```

#### Run in the terminal

```sh
tavi run 98b.tavi
```

#### Expected output

```text
╭─ Tavi ─────────────────────────────────────────────────── HQTUI ─╮
│                                                                  │
│  Left                                                        10  │
│  Accepted                                                64.29%  │
│  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━──────────────────────  │
│                                                                  │
╰──────────────────────────────────────────────────────────────────╯
```

#### What to notice

A completed job can still fail review. Count only accepted pages toward the finished total. This dashboard renders one snapshot each time it runs.

### 99. Ask for a headline

Build an interactive writing tool. Run tavi run 99a.tavi to see the prompt, enter a headline and press Enter. The command below supplies a fixed answer so you can reproduce the frame.

#### 99a.tavi

```tavi
import { meter } from "hqtui"
const s = await readText("Headline: ")
print("Characters", s.length)
print("Budget", meter(s.length, 30))
```

#### Run in the terminal

```sh
tavi run 99a.tavi --input 'Tavi ships today'
```

#### Expected output

```text
╭─ Tavi ─────────────────────────────────────────────────── HQTUI ─╮
│                                                                  │
│  Characters                                                  16  │
│  Budget                                                  53.33%  │
│  █████████████████████████████████░░░░░░░░░░░░░░░░░░░░░░░░░░░░░  │
│                                                                  │
╰──────────────────────────────────────────────────────────────────╯
```

#### Try it before turning the page

Keep the character budget and add a four-word target. Read the headline once and reuse it for both widgets.

#### Worked exercise 99

#### 99b.tavi

```tavi
import { meter, progress } from "hqtui"
const s = await readText("Headline: ")
print("Budget", meter(s.length, 30))
print("Word target", progress(s.words(), 4))
```

#### Run in the terminal

```sh
tavi run 99b.tavi --input 'Tavi ships today'
```

#### Expected output

```text
╭─ Tavi ─────────────────────────────────────────────────── HQTUI ─╮
│                                                                  │
│  Budget                                                  53.33%  │
│  █████████████████████████████████░░░░░░░░░░░░░░░░░░░░░░░░░░░░░  │
│  Word target                                                75%  │
│  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━───────────────  │
│                                                                  │
╰──────────────────────────────────────────────────────────────────╯
```

#### What to notice

The prompt goes to the terminal only when a person is typing. The Enter key adds no character to the total. Piped text can contain line endings.

### 100. Compare bytes and characters

A transport limits a message to 16 UTF-8 bytes. Display the submitted text and show how much of the allowance it uses. The sample contains a character outside ASCII.

#### 100a.tavi

```tavi
import { meter } from "hqtui"
const s = await readText("Message: ")
print("Message", s)
print("Wire size", meter(s.bytes().length, 16))
```

#### Run in the terminal

```sh
tavi run 100a.tavi --input 'café noir'
```

#### Expected output

```text
╭─ Tavi ─────────────────────────────────────────────────── HQTUI ─╮
│                                                                  │
│  Message                                              café noir  │
│  Wire size                                                62.5%  │
│  ███████████████████████████████████████░░░░░░░░░░░░░░░░░░░░░░░  │
│                                                                  │
╰──────────────────────────────────────────────────────────────────╯
```

#### Try it before turning the page

Compare character and byte usage against the same limit. Try plain ASCII and observe when both bars agree.

#### Worked exercise 100

#### 100b.tavi

```tavi
import { meter } from "hqtui"
const s = await readText("Message: ")
print("Characters", meter(s.length, 16))
print("Bytes", meter(s.bytes().length, 16))
```

#### Run in the terminal

```sh
tavi run 100b.tavi --input 'café noir'
```

#### Expected output

```text
╭─ Tavi ─────────────────────────────────────────────────── HQTUI ─╮
│                                                                  │
│  Characters                                              56.25%  │
│  ███████████████████████████████████░░░░░░░░░░░░░░░░░░░░░░░░░░░  │
│  Bytes                                                    62.5%  │
│  ███████████████████████████████████████░░░░░░░░░░░░░░░░░░░░░░░  │
│                                                                  │
╰──────────────────────────────────────────────────────────────────╯
```

#### What to notice

The accented letter occupies two UTF-8 bytes. A code point count can understate the space required to transmit the text.

### 101. Spot an overrun

The terminal has a fixed width. A bar fills at 100%, while its label can keep rising. Display the time spent on a request against a 200 millisecond budget.

#### 101a.tavi

```tavi
import { meter } from "hqtui"
const elapsed = 260
print("Latency budget", meter(elapsed, 200))
```

#### Run in the terminal

```sh
tavi run 101a.tavi
```

#### Expected output

```text
╭─ Tavi ─────────────────────────────────────────────────── HQTUI ─╮
│                                                                  │
│  Latency budget                                            130%  │
│  ██████████████████████████████████████████████████████████████  │
│                                                                  │
╰──────────────────────────────────────────────────────────────────╯
```

#### Try it before turning the page

Add the overrun in milliseconds. Then try a faster request and explain the sign of the difference.

#### Worked exercise 101

#### 101b.tavi

```tavi
import { meter } from "hqtui"
const elapsed = 260
const target = 200
print("Delta in ms", elapsed - target)
print("Latency budget", meter(elapsed, target))
```

#### Run in the terminal

```sh
tavi run 101b.tavi
```

#### Expected output

```text
╭─ Tavi ─────────────────────────────────────────────────── HQTUI ─╮
│                                                                  │
│  Delta in ms                                                 60  │
│  Latency budget                                            130%  │
│  ██████████████████████████████████████████████████████████████  │
│                                                                  │
╰──────────────────────────────────────────────────────────────────╯
```

#### What to notice

A positive delta is late and a negative delta is early. Give meter a positive capacity. With a zero denominator the dashboard displays n/a.

### 102. Count test results

A test runner emits one P for each pass and one F for each failure. Count each byte directly so spaces and line breaks in a saved report do not change the count.

#### 102a.tavi

```tavi
import { progress } from "hqtui"
const log = await readBytes()
const ran = log.count("P") + log.count("F")
print("Run complete", progress(ran, 8))
```

#### Run in the terminal

```sh
tavi run 102a.tavi --input PPFPPF
```

#### Expected output

```text
╭─ Tavi ─────────────────────────────────────────────────── HQTUI ─╮
│                                                                  │
│  Run complete                                               75%  │
│  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━───────────────  │
│                                                                  │
╰──────────────────────────────────────────────────────────────────╯
```

#### Try it before turning the page

Show how many tests passed out of the tests that finished. Use the actual total of recognized markers as the denominator.

#### Worked exercise 102

#### 102b.tavi

```tavi
import { progress } from "hqtui"
const log = await readBytes()
const ok = log.count("P")
const bad = log.count("F")
print("Failed", bad)
print("Passed", progress(ok, ok + bad))
```

#### Run in the terminal

```sh
tavi run 102b.tavi --input PPFPPF
```

#### Expected output

```text
╭─ Tavi ─────────────────────────────────────────────────── HQTUI ─╮
│                                                                  │
│  Failed                                                       2  │
│  Passed                                                  66.67%  │
│  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━─────────────────────  │
│                                                                  │
╰──────────────────────────────────────────────────────────────────╯
```

#### What to notice

Separate completion from success. Six tests ran, but only four passed. In the terminal, use --input-file followed by a filename to read a saved report.

### 103. Track a crawl pass

Combine the x402 quote helpers with an HQTUI meter. Estimate the cost of five days against a budget in cents. No payment or network request occurs.

#### 103a.tavi

```tavi
import { meter } from "hqtui"
import { passCents } from "x402-gateway"
const cents = passCents(100, 5)
print("Cost in cents", cents)
print("Budget", meter(cents, 800))
```

#### Run in the terminal

```sh
tavi run 103a.tavi
```

#### Expected output

```text
╭─ Tavi ─────────────────────────────────────────────────── HQTUI ─╮
│                                                                  │
│  Cost in cents                                              500  │
│  Budget                                                   62.5%  │
│  ███████████████████████████████████████░░░░░░░░░░░░░░░░░░░░░░░  │
│                                                                  │
╰──────────────────────────────────────────────────────────────────╯
```

#### Try it before turning the page

Display the USDC base units and compare the pass duration with a full week. Keep the day count in one place.

#### Worked exercise 103

#### 103b.tavi

```tavi
import { progress } from "hqtui"
import { passCents, usdcUnits, passMinutes } from "x402-gateway"
const days = 5
print("USDC units", usdcUnits(passCents(100, days)))
print("Week", progress(passMinutes(days), passMinutes(7)))
```

#### Run in the terminal

```sh
tavi run 103b.tavi
```

#### Expected output

```text
╭─ Tavi ─────────────────────────────────────────────────── HQTUI ─╮
│                                                                  │
│  USDC units                                             5000000  │
│  Week                                                    71.43%  │
│  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━──────────────────  │
│                                                                  │
╰──────────────────────────────────────────────────────────────────╯
```

#### What to notice

Costs and durations use different scales. Both widgets divide like units. Using minutes above and days below would inflate the time bar by a factor of 1440.

### 104. Ship a terminal binary

Use the same source for a terminal dashboard and a plain report. Run tavi run 104a.tavi --plain to inspect the percentage as a number. The normal build links HQTUI automatically.

#### 104a.tavi

```tavi
import { progress } from "hqtui"
print("Draft", progress(4, 10))
```

#### Run in the terminal

```sh
tavi run 104a.tavi
```

#### Expected output

```text
╭─ Tavi ─────────────────────────────────────────────────── HQTUI ─╮
│                                                                  │
│  Draft                                                      40%  │
│  ━━━━━━━━━━━━━━━━━━━━━━━━━─────────────────────────────────────  │
│                                                                  │
╰──────────────────────────────────────────────────────────────────╯
```

#### Try it before turning the page

Build a small word goal tracker. Ask for a draft, display the word count and show progress toward ten words. Compile it to a standalone executable.

#### Worked exercise 104

#### 104b.tavi

```tavi
import { progress } from "hqtui"
const draft = await readText("Draft: ")
const count = draft.words()
print("Words", count)
print("Draft", progress(count, 10))
```

#### Run in the terminal

```sh
tavi run 104b.tavi --input 'One line at a time'
```

#### Expected output

```text
╭─ Tavi ─────────────────────────────────────────────────── HQTUI ─╮
│                                                                  │
│  Words                                                        5  │
│  Draft                                                      50%  │
│  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━───────────────────────────────  │
│                                                                  │
╰──────────────────────────────────────────────────────────────────╯
```

#### What to notice

The last command creates out/app on Linux and macOS. Run it in a terminal to get the prompt. Recipients on a compatible system need neither the Tavi CLI nor Node.js. Rebuild for a different platform.

```sh
tavi build 104b.tavi
```

## 14. One app, five targets

Build a CLI and a shared screen. Reuse a known input to compare native and browser output. For platform builds, follow the field guide in chapter 17.

### 105. Read a command line

A notes utility should accept a title without asking twice. The CLI module joins words after the separator into one string. The separator belongs to tavi run and ends its own option list.

#### 105a.tavi

```tavi
import { readArgs } from "cli"

const title = await readArgs("Title: ")
print("Title", title)
```

#### Run in the terminal

```sh
tavi run 105a.tavi -- First field report
```

#### Expected output

```text
Title: First field report
```

#### Try it before turning the page

Show the number of words and the length of the title as well. Which characters contribute to the length?

#### Worked exercise 105

#### 105b.tavi

```tavi
import { readArgs } from "cli"

const title = await readArgs("Title: ")
print("Title", title)
print("Words", title.words())
print("Characters", title.length)
```

#### Run in the terminal

```sh
tavi run 105b.tavi -- First field report
```

#### Expected output

```text
Title: First field report
Words: 3
Characters: 18
```

#### What to notice

The three arguments become one line with two separating spaces. The terminal prints the title once. Build this file and pass the same words to ./out/app to check the standalone command.

### 106. Check the size of a title

A local catalog accepts a title of up to 16 UTF-8 bytes. Count the bytes before storing it. Keep the accented letter in the test so a character count alone cannot pass the test.

#### 106a.tavi

```tavi
import { readArgs, inputBytes } from "cli"

const title = await readArgs("Title: ")
print("Bytes", inputBytes(title))
```

#### Run in the terminal

```sh
tavi run 106a.tavi --input 'Café dispatch'
```

#### Expected output

```text
Bytes: 14
```

#### Try it before turning the page

Report the space left in the byte budget and compare bytes with characters. Keep a negative result when a longer title exceeds the limit.

#### Worked exercise 106

#### 106b.tavi

```tavi
import { readArgs, inputBytes } from "cli"

const title = await readArgs("Title: ")
const used = inputBytes(title)
print("Characters", title.length)
print("Bytes", used)
print("Bytes left", 16 - used)
```

#### Run in the terminal

```sh
tavi run 106b.tavi --input 'Café dispatch'
```

#### Expected output

```text
Characters: 13
Bytes: 14
Bytes left: 2
```

#### What to notice

The é in Café is a single code point written as two UTF-8 bytes. A title can fit a visual limit and still exceed a storage limit. A negative balance tells the editor how many bytes to remove.

### 107. Give a file and a pipe the same input

An exporter writes two records with a final line feed. The included .in file preserves the exact bytes. Use the CLI host to read the fixture and count separators.

#### 107a.tavi

```tavi
import { readArgs } from "cli"

const data = await readArgs("Paste records: ")
print("Line feeds", data.bytes().count(10))
```

#### Run in the terminal

```sh
tavi run 107a.tavi --input-file 107a.in
```

#### Expected output

```text
Line feeds: 2
```

#### Try it before turning the page

Report the file size and count the words. Compare your result with a version of the file that has no final newline.

#### Worked exercise 107

#### 107b.tavi

```tavi
import { readArgs, inputBytes } from "cli"

const data = await readArgs("Paste records: ")
print("Line feeds", data.bytes().count(10))
print("Words", data.words())
print("Bytes", inputBytes(data))
```

#### Run in the terminal

```sh
tavi run 107b.tavi --input-file 107b.in
```

#### Expected output

```text
Line feeds: 2
Words: 2
Bytes: 9
```

#### What to notice

The input is red, a line feed, blue and a final line feed. Removing the final byte drops both size and separator count by one while leaving the words unchanged. For a file path on a compiled CLI, use ./out/app --file 107b.in.

### 108. Build a shared word counter

Write a single screen for a caption editor. The UI module gives the program one text field. The terminal prints its metrics. The graphical shells recompute them on every edit.

#### 108a.tavi

```tavi
import { screen, textInput, metric } from "ui"

screen("Caption")
const text = await textInput("Caption text")
metric("Words", text.words())
```

#### Run in the terminal

```sh
tavi run 108a.tavi --input 'Sun over the bay'
```

#### Expected output

```text
Words: 4
```

#### Try it before turning the page

Add a subtitle and a second metric for the character count. Use the same input binding for both results.

#### Worked exercise 108

#### 108b.tavi

```tavi
import { screen, textInput, metric } from "ui"

screen("Caption", "Write a short description.")
const text = await textInput("Caption text")
metric("Words", text.words())
metric("Characters", text.length)
```

#### Run in the terminal

```sh
tavi run 108b.tavi --input 'Sun over the bay'
```

#### Expected output

```text
Words: 4
Characters: 16
```

#### What to notice

From the recipes folder, build 108b.tavi with tavi web, then serve out/web on port 0. The labels come from the same code you just ran in the terminal. The browser keeps the text on the device.

### 109. Turn a length into a progress bar

A notification editor has a 40-character goal. A progress bar needs a label, a current value and a positive literal maximum. The CLI reports its percentage as a number.

#### 109a.tavi

```tavi
import { textInput, progressBar } from "ui"

const line = await textInput("Notification")
progressBar("Characters", line.length, 40)
```

#### Run in the terminal

```sh
tavi run 109a.tavi --input 'One more thing'
```

#### Expected output

```text
Characters: 35
```

#### Try it before turning the page

Add a second bar for an eight-word target. Find an input that makes the two percentages differ.

#### Worked exercise 109

#### 109b.tavi

```tavi
import { textInput, progressBar } from "ui"

const line = await textInput("Notification")
progressBar("Characters", line.length, 40)
progressBar("Words", line.words(), 8)
```

#### Run in the terminal

```sh
tavi run 109b.tavi --input 'One more thing'
```

#### Expected output

```text
Characters: 35
Words: 37.5
```

#### What to notice

The phrase in the sample uses three words and fourteen characters. A single five-letter word makes both bars read 12.5 percent. That coincidence is a useful test of two independent calculations.

### 110. Make a repeatable demo

A new screen can look empty until someone types. Add a button that loads a known sentence. Pass the sample flag through the Tavi runner to test the button value without opening a window.

#### 110a.tavi

```tavi
import { textInput, sampleButton, metric } from "ui"

const note = await textInput("Note")
sampleButton("Try a note", "Walk before breakfast")
metric("Words", note.words())
```

#### Run in the terminal

```sh
tavi run 110a.tavi -- --sample
```

#### Expected output

```text
Words: 3
```

#### Try it before turning the page

Add a reset button and report both words and characters. In the web app, confirm that clearing the field returns both metrics to zero.

#### Worked exercise 110

#### 110b.tavi

```tavi
import { textInput, sampleButton,
  clearButton, metric } from "ui"

const note = await textInput("Note")
sampleButton("Try a note", "Walk before breakfast")
clearButton("Clear")
metric("Words", note.words())
metric("Characters", note.length)
```

#### Run in the terminal

```sh
tavi run 110b.tavi -- --sample
```

#### Expected output

```text
Words: 3
Characters: 21
```

#### What to notice

The first pair of dashes forwards the following option to the program. The sample comes from the Tavi source. The native binary accepts ./out/app --sample directly. Clear is a graphical action.

### 111. Estimate reading time on every screen

A writer wants to estimate the length of a spoken introduction. Start with a count, then use a pace in words per minute. Display seconds so that short samples give a meaningful value.

#### 111a.tavi

```tavi
import { textInput, metric } from "ui"

const script = await textInput("Introduction")
metric("Words", script.words())
```

#### Run in the terminal

```sh
tavi run 111a.tavi --input 'Welcome to our weekly engineering show'
```

#### Expected output

```text
Words: 6
```

#### Try it before turning the page

Use a typed function to compute seconds at 150 words per minute. Show the count and time in the same screen.

#### Worked exercise 111

#### 111b.tavi

```tavi
import { textInput, metric } from "ui"

function seconds(words: number, pace: number) {
  return words * 60 / pace
}
const script = await textInput("Introduction")
const n = script.words()
metric("Words", n)
metric("Seconds", seconds(n, 150))
```

#### Run in the terminal

```sh
tavi run 111b.tavi --input 'Welcome to our weekly engineering show'
```

#### Expected output

```text
Words: 6
Seconds: 2.4
```

#### What to notice

Dividing by a pace gives minutes. Multiplying by 60 converts to seconds. The example assumes a steady speaking pace. Try changing it to 120 and observe which metric changes.

### 112. Keep the screen and the CLI in sync

A draft screen has a 200-character goal. Use Hello Tavi as a stable input. Build one small check before changing the shared program under packages/shared/main.tavi.

#### 112a.tavi

```tavi
import { screen, textInput, metric } from "ui"

screen("Draft")
const text = await textInput("Your draft")
metric("Words", text.words())
metric("Characters", text.length)
```

#### Run in the terminal

```sh
tavi run 112a.tavi --input 'Hello Tavi'
```

#### Expected output

```text
Words: 2
Characters: 10
```

#### Try it before turning the page

Extend the screen to report UTF-8 bytes and the percentage of the 200-character goal. Compare the same input on the CLI and PWA.

#### Worked exercise 112

#### 112b.tavi

```tavi
import { screen, textInput, metric,
  progressBar } from "ui"

screen("Draft")
const text = await textInput("Your draft")
metric("Words", text.words())
metric("Characters", text.length)
metric("UTF-8 bytes", text.bytes().length)
progressBar("Goal", text.length, 200)
```

#### Run in the terminal

```sh
tavi run 112b.tavi --input 'Hello Tavi'
```

#### Expected output

```text
Words: 2
Characters: 10
UTF-8 bytes: 10
Goal: 5
```

#### What to notice

The four values should be 2, 10, 10 and 5. The browser draws a percent sign and a bar. The CLI exposes a raw number for scripts. If one surface shows old labels, return to the root of the monorepo and run tavi sync.

## 15. Tools and integrations

Expose MCP tools, process c0mpute snapshots, check a crawler offer and audit a performance target. The fixtures work offline.

### 113. Expose a word count as an MCP tool

An editor can ask for a word count through a named tool. Supply an identifier, a description and the computed value. The ordinary runner lets you inspect the result before connecting a client.

#### 113a.tavi

```tavi
import { tool } from "mcp"

const s = await readText()
tool("count_words", "Count words.", s.words())
```

#### Run in the terminal

```sh
tavi run 113a.tavi --input 'Open the window'
```

#### Expected output

```text
count_words: 3
```

#### Try it before turning the page

Give the client a second tool that counts code points. Keep one input binding for the entire program.

#### Worked exercise 113

#### 113b.tavi

```tavi
import { tool } from "mcp"

const s = await readText()
tool("count_words", "Count words.", s.words())
tool("count_chars", "Count code points.", s.length)
```

#### Run in the terminal

```sh
tavi run 113b.tavi --input 'Open the window'
```

#### Expected output

```text
count_words: 3
count_chars: 15
```

#### What to notice

Try tavi mcp 113b.tavi --list from the recipes folder. The two descriptions distinguish words from characters. In an MCP call the client asks for one named result. Running the file directly shows both.

### 114. Measure a tool request

For a translation tool, count the UTF-8 bytes of its input string. This is the size of the text alone. It excludes the JSON-RPC envelope, escaping and other protocol fields.

#### 114a.tavi

```tavi
import { tool, requestBytes } from "mcp"

const s = await readText()
tool("payload", "UTF-8 size.", requestBytes(s))
```

#### Run in the terminal

```sh
tavi run 114a.tavi --input 'naïve'
```

#### Expected output

```text
payload: 6
```

#### Try it before turning the page

Add a tool returning the number of extra bytes used beyond one byte per code point. Test the accented example.

#### Worked exercise 114

#### 114b.tavi

```tavi
import { tool, requestBytes } from "mcp"

const s = await readText()
const bytes = requestBytes(s)
tool("payload", "UTF-8 size.", bytes)
tool("overhead", "Extra UTF-8 bytes.", bytes - s.length)
```

#### Run in the terminal

```sh
tavi run 114b.tavi --input 'naïve'
```

#### Expected output

```text
payload: 6
overhead: 1
```

#### What to notice

The five code points in naïve require six bytes. For ASCII the overhead is zero. To request only the difference, use tavi mcp 114b.tavi --call overhead --input naïve.

### 115. Count workers from a snapshot

The c0mpute starter turns a snapshot into rows with four tab-separated fields. A row ends in LF. The included fixture contains two workers. Only one has a GPU.

#### 115a.tavi

```tavi
import { workers, gpuWorkers } from "c0mpute"

const rows = await readBytes()
print("Workers", workers(rows))
print("GPU workers", gpuWorkers(rows))
```

#### Run in the terminal

```sh
tavi run 115a.tavi --input-file 115a.in
```

#### Expected output

```text
Workers: 2
GPU workers: 1
```

#### Try it before turning the page

Show the number of gateway workers alongside the GPU count. Can one worker contribute to both?

#### Worked exercise 115

#### 115b.tavi

```tavi
import { workers, gpuWorkers,
  gateways } from "c0mpute"

const rows = await readBytes()
print("Workers", workers(rows))
print("GPU workers", gpuWorkers(rows))
print("Gateways", gateways(rows))
```

#### Run in the terminal

```sh
tavi run 115b.tavi --input-file 115b.in
```

#### Expected output

```text
Workers: 2
GPU workers: 1
Gateways: 1
```

#### What to notice

The first row marks both G and A. Those flags describe separate capabilities, so adding both totals double-counts this worker. Feed the counters normalized TSV from the plugin. Raw JSON has a different layout.

### 116. Compare two fleet snapshots

An operator wants to know whether a change in the active worker count means a change in GPU capacity. The first fixture contains three workers. Start by counting the rows without a GPU flag.

#### 116a.tavi

```tavi
import { workers, gpuWorkers } from "c0mpute"

const rows = await readBytes()
const gpu = gpuWorkers(rows)
print("Without GPU", workers(rows) - gpu)
```

#### Run in the terminal

```sh
tavi run 116a.tavi --input-file 116a.in
```

#### Expected output

```text
Without GPU: 2
```

#### Try it before turning the page

The next snapshot has four workers. Compare the number without a GPU and the fraction with a GPU. Assume this second snapshot is nonempty.

#### Worked exercise 116

#### 116b.tavi

```tavi
import { workers, gpuWorkers } from "c0mpute"

const rows = await readBytes()
const total = workers(rows)
const gpu = gpuWorkers(rows)
print("Without GPU", total - gpu)
print("GPU percent", 100 * gpu / total)
```

#### Run in the terminal

```sh
tavi run 116b.tavi --input-file 116b.in
```

#### Expected output

```text
Without GPU: 2
GPU percent: 50
```

#### What to notice

Both snapshots have two workers without GPUs. The fleet has gained one GPU worker. A nonempty snapshot is essential for the percentage. Use counts alone when the network reports no workers.

### 117. Reconcile a seven-day offer

A preview quotes one dollar per day. Work in whole cents to prevent conversion mistakes. Compute the total first, then compare it with the base-unit amount in the HTTP response.

#### 117a.tavi

```tavi
import { passCents } from "x402-gateway"

const days = 7
print("Cents", passCents(100, days))
```

#### Run in the terminal

```sh
tavi run 117a.tavi
```

#### Expected output

```text
Cents: 700
```

#### Try it before turning the page

Show the duration in minutes and the amount in USDC base units for the same seven-day pass.

#### Worked exercise 117

#### 117b.tavi

```tavi
import { passCents, passMinutes,
  usdcUnits } from "x402-gateway"

const days = 7
const price = passCents(100, days)
print("Minutes", passMinutes(days))
print("Base units", usdcUnits(price))
```

#### Run in the terminal

```sh
tavi run 117b.tavi
```

#### Expected output

```text
Minutes: 10080
Base units: 7000000
```

#### What to notice

Seven days contain 10,080 minutes. One USDC equals a million base units. The test offer should therefore contain 7000000 as its amount. A quote alone provides no evidence of payment.

### 118. Audit a crawler price change

A site is considering a change from 100 cents to 125 cents per day. Use a 30-day pass to make the effect clear before editing the gateway environment.

#### 118a.tavi

```tavi
import { passCents } from "x402-gateway"

const days = 30
print("Current cents", passCents(100, days))
print("Proposed cents", passCents(125, days))
```

#### Run in the terminal

```sh
tavi run 118a.tavi
```

#### Expected output

```text
Current cents: 3000
Proposed cents: 3750
```

#### Try it before turning the page

Compute the increase in cents and the proposed amount in base units. Keep all arithmetic in the Tavi program.

#### Worked exercise 118

#### 118b.tavi

```tavi
import { passCents, usdcUnits } from "x402-gateway"

const days = 30
const old = passCents(100, days)
const next = passCents(125, days)
print("Increase in cents", next - old)
print("Proposed units", usdcUnits(next))
```

#### Run in the terminal

```sh
tavi run 118b.tavi
```

#### Expected output

```text
Increase in cents: 750
Proposed units: 37500000
```

#### What to notice

An increase of 25 cents per day adds 750 cents to a 30-day pass. Editing this file only changes your calculation. The preview always uses its test price. Live prices come from the server configuration.

### 119. Count three events in a log

Each record in this fixture ends with LF. A tab separates the identifier from a status. A failed status begins with an exclamation mark. Count records and check the number of separators.

#### 119a.tavi

```tavi
const log = await readBytes()
print("Rows", log.count(10))
print("Tabs", log.count(9))
```

#### Run in the terminal

```sh
tavi run 119a.tavi --input-file 119a.in
```

#### Expected output

```text
Rows: 3
Tabs: 3
```

#### Try it before turning the page

Add the failure marker and total byte count. Keep the outputs as direct counts so a native filter can stream them in bounded chunks.

#### Worked exercise 119

#### 119b.tavi

```tavi
const log = await readBytes()
print("Rows", log.count(10))
print("Tabs", log.count(9))
print("Failures", log.count(33))
print("Bytes", log.length)
```

#### Run in the terminal

```sh
tavi run 119b.tavi --input-file 119b.in
```

#### Expected output

```text
Rows: 3
Tabs: 3
Failures: 1
Bytes: 20
```

#### What to notice

This input has one marker per failure. The trick would break if a free-text field could contain an exclamation mark. For the performance experiment, build with --native and feed a larger file to the same program.

### 120. Check a speed target

The access-log test has one median per implementation. The numbers below use milliseconds rounded to four decimal places. For equal work, dividing the reference time by Tavi time gives the throughput ratio.

#### 120a.tavi

```tavi
const tavi = 8.9430
const tuned = 14.3535
print("Throughput ratio", tuned / tavi)
```

#### Run in the terminal

```sh
tavi run 120a.tavi
```

#### Expected output

```text
Throughput ratio: 1.6049983227105
```

#### Try it before turning the page

A 59 percent throughput gain requires a ratio of 1.59. Calculate the slowest Tavi time that meets the goal against tuned C. Report the spare milliseconds.

#### Worked exercise 120

#### 120b.tavi

```tavi
const tavi = 8.9430
const tuned = 14.3535
const limit = tuned / 1.59
print("Limit in ms", limit)
print("Margin in ms", limit - tavi)
```

#### Run in the terminal

```sh
tavi run 120b.tavi
```

#### Expected output

```text
Limit in ms: 9.02735849056604
Margin in ms: 0.0843584905660375
```

#### What to notice

The margin is small enough for scheduling noise to change the result. Reproduce the test before drawing conclusions. A lead over the median of this comparison does not guarantee a lead on a different workload.

## 16. The full language

A program that outgrows the kernel compiles as TypeScript, with loops, classes, modules and async code. These recipes add what Tavi brings on top: rules on types, tests that try many inputs, services a test can replace, tasks that run together and a checker for designs. Each command prints the output shown, so you can run them from the recipes folder.

### 121. Count long lines with a loop

A reviewer wants to know how many lines of a note run past twenty characters. A loop and a variable that changes make this a full-language program, and Tavi compiles it as TypeScript without being asked.

#### 121a.tavi

```tavi
const text = await readText()
let long = 0
for (const line of text.split("\n")) {
  if (line.length > 20) long += 1
}
print("Long lines", long)
```

#### Run in the terminal

```sh
tavi run 121a.tavi --input-file 121a.in
```

#### Expected output

```text
Long lines: 2
```

#### Try it before turning the page

Report the width of the widest line as well, without reading the lines twice.

#### Worked exercise 121

#### 121b.tavi

```tavi
const text = await readText()
let long = 0
let widest = 0
for (const line of text.split("\n")) {
  if (line.length > 20) long += 1
  widest = Math.max(widest, line.length)
}
print("Long lines", long)
print("Widest", widest)
```

#### Run in the terminal

```sh
tavi run 121b.tavi --input-file 121a.in
```

#### Expected output

```text
Long lines: 2
Widest: 41
```

#### What to notice

Keep every running figure in its own let and update them in the same pass. In the full language length counts UTF-16 units, as in JavaScript. Use line.chars() when emoji and other astral characters must count once.

### 122. Keep a tally in a class

Count how often each word appears. A class keeps the map and the method that changes it together, so the rest of the program only says what to add.

#### 122a.tavi

```tavi
class Tally {
  counts = new Map<string, number>()
  add(word: string) {
    this.counts.set(word, (this.counts.get(word) ?? 0) + 1)
  }
}
const tally = new Tally()
for (const word of (await readText()).toLowerCase().split(/\s+/)) {
  if (word) tally.add(word)
}
for (const [word, n] of tally.counts) print(word, n)
```

#### Run in the terminal

```sh
tavi run 122a.tavi --input 'To be or not to be'
```

#### Expected output

```text
to: 2
be: 2
or: 1
not: 1
```

#### Try it before turning the page

Print only the most common word and how often it appears.

#### Worked exercise 122

#### 122b.tavi

```tavi
class Tally {
  counts = new Map<string, number>()
  add(word: string) {
    this.counts.set(word, (this.counts.get(word) ?? 0) + 1)
  }
  top() {
    return [...this.counts].sort((a, b) => b[1] - a[1])[0]
  }
}
const tally = new Tally()
for (const word of (await readText()).toLowerCase().split(/\s+/)) {
  if (word) tally.add(word)
}
const [word, n] = tally.top()
print("Most common", word)
print("Times", n)
```

#### Run in the terminal

```sh
tavi run 122b.tavi --input 'To be or not to be'
```

#### Expected output

```text
Most common: to
Times: 2
```

#### What to notice

A Map keeps the order in which keys arrived and sort is stable, so a tie goes to the word seen first. Here to and be both appear twice and to wins.

### 123. Split a program into modules

Move word splitting into its own file so another program can reuse it. The helper is a generator: it hands out one word at a time instead of building a whole list.

#### 123-words.tavi

```tavi
export function* words(text: string): Generator<string> {
  for (const [word] of text.toLowerCase().matchAll(/\p{L}+/gu)) yield word
}
```

#### 123a.tavi

```tavi
import { words } from "./123-words.tavi"
let count = 0
for (const _ of words(await readText())) count += 1
print("Words", count)
```

#### Run in the terminal

```sh
tavi run 123a.tavi --input 'Café, café! Naïve façade.'
```

#### Expected output

```text
Words: 4
```

#### Try it before turning the page

Count the distinct words instead, still using the helper.

#### Worked exercise 123

#### 123b.tavi

```tavi
import { words } from "./123-words.tavi"
const seen = new Set(words(await readText()))
print("Distinct", seen.size)
```

#### Run in the terminal

```sh
tavi run 123b.tavi --input 'Café, café! Naïve façade.'
```

#### Expected output

```text
Distinct: 3
```

#### What to notice

The pattern \p{L} treats accented letters as letters, so café and façade stay whole. Tavi checks the helper together with the program: a misspelled name in either file is reported with its own file and line.

### 124. Give a number a rule

A score must lie between 0 and 100. A refinement type writes the rule once. Percent.check returns the value when it obeys the rule and stops the program with a clear message when it does not.

#### 124a.tavi

```tavi
type Percent = number where self >= 0 && self <= 100
const raw = Number(await readText())
const score: Percent = Percent.check(raw)
print("Score", score)
```

#### Run in the terminal

```sh
tavi run 124a.tavi --input 64
```

#### Expected output

```text
Score: 64
```

#### Try it before turning the page

Report a score of 140 as out of range instead of stopping.

#### Worked exercise 124

#### 124b.tavi

```tavi
type Percent = number where self >= 0 && self <= 100
const raw = Number(await readText())
if (Percent.is(raw)) print("Score", raw)
else print("Out of range", raw)
```

#### Run in the terminal

```sh
tavi run 124b.tavi --input 140
```

#### Expected output

```text
Out of range: 140
```

#### What to notice

Use is to branch and check to insist. tavi check goes further: a literal such as const top: Percent = 140 is refused before the program runs, with the rule it breaks.

### 125. Build one rule on another

Summer months are months first. A refined type can be the base of another, and a value has to pass both rules.

#### 125a.tavi

```tavi
type Month = number where self >= 1 && self <= 12
type Summer = Month where self >= 6 && self <= 8
for (const m of [5, 7, 12]) print(String(m), Summer.is(m) ? "summer" : "not summer")
```

#### Run in the terminal

```sh
tavi run 125a.tavi
```

#### Expected output

```text
5: not summer
7: summer
12: not summer
```

#### Try it before turning the page

Check 13 as a summer month and print the message the program gives.

#### Worked exercise 125

#### 125b.tavi

```tavi
type Month = number where self >= 1 && self <= 12
type Summer = Month where self >= 6 && self <= 8
try {
  Summer.check(13)
} catch (e) {
  print((e as Error).message)
}
```

#### Run in the terminal

```sh
tavi run 125b.tavi
```

#### Expected output

```text
13 is not a valid Month (self >= 1 && self <= 12)
```

#### What to notice

The base rule is checked first, so the message names Month, the rule 13 actually breaks. Catch a RefinementError where bad input is expected and let it stop the program everywhere else.

### 126. Test a function on many inputs

Instead of choosing examples by hand, describe what must always be true and let Tavi try a hundred random inputs. --seed makes the run repeat exactly.

#### 126a.tavi

```tavi
import { test, equal } from "test"
export const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi)
test("clamp stays in range", t => {
  const v = clamp(t.int(-1000, 1000), 0, 10)
  equal(v >= 0 && v <= 10, true)
})
```

#### Run in the terminal

```sh
tavi test 126a.tavi --seed 1
```

#### Expected output

```text
126a.tavi
  ok    clamp stays in range (100 cases)
PASS • 1 passed
```

#### Try it before turning the page

Add a second property: a number already in range comes back unchanged.

#### Worked exercise 126

#### 126b.tavi

```tavi
import { test, equal } from "test"
export const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi)
test("clamp stays in range", t => {
  const v = clamp(t.int(-1000, 1000), 0, 10)
  equal(v >= 0 && v <= 10, true)
})
test("clamp keeps numbers in range", t => {
  const n = t.int(0, 10)
  equal(clamp(n, 0, 10), n)
})
```

#### Run in the terminal

```sh
tavi test 126b.tavi --seed 1
```

#### Expected output

```text
126b.tavi
  ok    clamp stays in range (100 cases)
  ok    clamp keeps numbers in range (100 cases)
PASS • 2 passed
```

#### What to notice

When a property fails, Tavi looks for a smaller input that still fails and prints it with the seed to repeat the run. Tests do nothing when the file runs as a program.

### 127. Test without touching the disk

A function counts the notes in a folder. In the test, provide hands it a folder that lives in memory, so the result never depends on the machine.

#### 127a.tavi

```tavi
import { files, provide, memoryFiles } from "effects"
import { test, equal } from "test"
export function countNotes(dir: string) {
  return files.list(dir).filter(name => name.endsWith(".md")).length
}
test("counts only notes", () => provide({ files: memoryFiles({ "notes/a.md": "", "notes/b.md": "", "notes/c.txt": "" }) }, () => {
  equal(countNotes("notes"), 2)
}))
```

#### Run in the terminal

```sh
tavi test 127a.tavi
```

#### Expected output

```text
127a.tavi
  ok    counts only notes
PASS • 1 passed
```

#### Try it before turning the page

Prove that a save which fails halfway leaves the earlier version intact.

#### Worked exercise 127

#### 127b.tavi

```tavi
import { files, provide, faultyFiles } from "effects"
import { test, equal, throws } from "test"
test("a failed save keeps the first version", () => provide({ files: faultyFiles({ failWrite: 2 }) }, () => {
  files.write("note.md", "first")
  throws(() => files.write("note.md", "second"), "I/O")
  equal(files.read("note.md"), "first")
}))
```

#### Run in the terminal

```sh
tavi test 127b.tavi
```

#### Expected output

```text
127b.tavi
  ok    a failed save keeps the first version
PASS • 1 passed
```

#### What to notice

faultyFiles fails the write you name, which is hard to arrange with a real disk. Run tavi check --effects on a file to list the services each function reaches, through every function it calls.

### 128. Run two jobs at once

Two steps each wait 200 milliseconds. all starts both and waits for both, so together they take about as long as one.

#### 128a.tavi

```tavi
import { all, sleep } from "tasks"
const started = Date.now()
const [a, b] = await all([
  async (s: AbortSignal) => { await sleep(200, s); return "fetched" },
  async (s: AbortSignal) => { await sleep(200, s); return "parsed" },
])
print("Results", a + " and " + b)
print("Ran together", Date.now() - started < 350 ? "yes" : "no")
```

#### Run in the terminal

```sh
tavi run 128a.tavi
```

#### Expected output

```text
Results: fetched and parsed
Ran together: yes
```

#### Try it before turning the page

Ask a mirror and the origin at the same time and keep whichever answers first.

#### Worked exercise 128

#### 128b.tavi

```tavi
import { raceOk, sleep } from "tasks"
const winner = await raceOk([
  async (s: AbortSignal) => { await sleep(300, s); return "mirror" },
  async (s: AbortSignal) => { await sleep(50, s); return "origin" },
])
print("First answer", winner)
```

#### Run in the terminal

```sh
tavi run 128b.tavi
```

#### Expected output

```text
First answer: origin
```

#### What to notice

The slower task is cancelled through its signal and waited for, so nothing keeps running after the answer. raceOk skips tasks that fail. race takes the first to finish, success or not.

### 129. Give up after a deadline

A step should never hold the program for more than a tenth of a second. timeout cancels it and throws a TimeoutError.

#### 129a.tavi

```tavi
import { timeout, sleep, TimeoutError } from "tasks"
try {
  await timeout(100, s => sleep(5000, s))
} catch (e) {
  print("Gave up", e instanceof TimeoutError ? "timeout" : "other")
}
```

#### Run in the terminal

```sh
tavi run 129a.tavi
```

#### Expected output

```text
Gave up: timeout
```

#### Try it before turning the page

Run five jobs, but never more than two at a time, and report the most that ran together.

#### Worked exercise 129

#### 129b.tavi

```tavi
import { scope, sleep } from "tasks"
let now = 0
let most = 0
await scope({ max: 2 }, async ({ fork }) => {
  for (let i = 0; i < 5; i++) fork(async () => {
    now += 1
    most = Math.max(most, now)
    await sleep(20)
    now -= 1
  })
})
print("Most at once", most)
```

#### Run in the terminal

```sh
tavi run 129b.tavi
```

#### Expected output

```text
Most at once: 2
```

#### What to notice

scope waits for every task it started before it returns, including ones still cleaning up. Use max to stay inside a rate limit.

### 130. Check a design before building it

An airlock has two doors that must never be open together. The model checker visits every state the doors can reach and proves the rule holds.

#### 130a.tavi

```tavi
import { prove } from "verify"
type Doors = { inner: boolean; outer: boolean }
const report = prove({
  init: { inner: false, outer: false },
  actions: ["inner", "outer"] as const,
  next(d: Doors, door: "inner" | "outer") {
    const other = door === "inner" ? "outer" : "inner"
    if (!d[door] && d[other]) return null
    d[door] = !d[door]
  },
  rules: { "never both open": (d: Doors) => !(d.inner && d.outer) },
})
print("States", report.states)
```

#### Run in the terminal

```sh
tavi run 130a.tavi
```

#### Expected output

```text
States: 3
```

#### Try it before turning the page

Remove the interlock and print the steps that break the rule.

#### Worked exercise 130

#### 130b.tavi

```tavi
import { explore } from "verify"
type Doors = { inner: boolean; outer: boolean }
const report = explore({
  init: { inner: false, outer: false },
  actions: ["inner", "outer"] as const,
  next(d: Doors, door: "inner" | "outer") { d[door] = !d[door] },
  rules: { "never both open": (d: Doors) => !(d.inner && d.outer) },
})
print("Broken rule", report.rule ?? "none")
for (const step of report.path) print("Step", step.action ?? "start")
```

#### Run in the terminal

```sh
tavi run 130b.tavi
```

#### Expected output

```text
Broken rule: never both open
Step: start
Step: inner
Step: outer
```

#### What to notice

The search goes nearest state first, so the path it reports is a shortest one. Returning null from next says an action cannot happen in that state, which is how the interlock is written.

### 131. Hand out values one at a time

A generator produces the names of the days from a starting day. Nothing is computed until the program asks for the next value.

#### 131a.tavi

```tavi
function* weekdays(start: number, count: number) {
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
  for (let i = 0; i < count; i++) yield names[(start + i) % 7]
}
print("Week", [...weekdays(1, 5)].join(" "))
```

#### Run in the terminal

```sh
tavi run 131a.tavi
```

#### Expected output

```text
Week: Mon Tue Wed Thu Fri
```

#### Try it before turning the page

Starting on a Thursday, list the working days in the next ten days.

#### Worked exercise 131

#### 131b.tavi

```tavi
function* workdays(start: number, count: number) {
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
  for (let i = 0; i < count; i++) {
    const day = (start + i) % 7
    if (day !== 0 && day !== 6) yield names[day]
  }
}
print("Workdays", [...workdays(4, 10)].join(" "))
```

#### Run in the terminal

```sh
tavi run 131b.tavi
```

#### Expected output

```text
Workdays: Thu Fri Mon Tue Wed Thu Fri
```

#### What to notice

Filtering inside the generator means the caller never sees a weekend. Spread a generator into an array only when it is finite.

### 132. Read a file line by line

Add up the amounts in a small CSV. readLine returns one line at a time and null at the end, so a large file never has to fit in memory at once.

#### 132a.tavi

```tavi
import { readLine } from "cli"
let total = 0
let line: string | null
while ((line = await readLine()) !== null) {
  const amount = Number(line.split(",")[1])
  if (!Number.isNaN(amount)) total += amount
}
print("Total", total)
```

#### Run in the terminal

```sh
tavi run 132a.tavi --input-file 132a.in
```

#### Expected output

```text
Total: 13.75
```

#### Try it before turning the page

The export gained a notes section after a blank line. Stop at the blank line.

#### Worked exercise 132

#### 132b.tavi

```tavi
import { readLine } from "cli"
let total = 0
let line: string | null
while ((line = await readLine()) !== null) {
  if (line === "") break
  const amount = Number(line.split(",")[1])
  if (!Number.isNaN(amount)) total += amount
}
print("Total", total)
```

#### Run in the terminal

```sh
tavi run 132b.tavi --input-file 132b.in
```

#### Expected output

```text
Total: 13.75
```

#### What to notice

The header row has no number in its second column, so Number gives NaN and the line is skipped. Without the break the notes line would add 99 to the total.

## 17. The Tavi field guide

Run the commands in each section from the directory specified there. The links point to the corresponding section of the online documentation.

### Start with the right executable

A working command can still point to an old release. If the compiler rejects an import, check the executable before editing your program. The commands in this chapter use Tavi 0.4.6 for Linux or macOS.

```sh
type -a tavi
tavi --version
tavi info ui
```

#### If you see Unknown package ui

Version 0.2.3 had twelve bundled packages. Tavi UI and c0mpute arrived in 0.2.4, live stats in 0.2.5 and automatic port selection by default in 0.2.6. Run tavi upgrade. If you only get usage text, reinstall and check the installed path directly.

```sh
curl -fsSL https://tavi.pit.world/install.sh | sh
export PATH="$HOME/.local/bin:$PATH"
"$HOME/.local/bin/tavi" --version
"$HOME/.local/bin/tavi" info ui
```

#### How to tell it worked

Look for ui@0.2.0 in the module details. The module and compiler have separate version numbers. If the bare command still shows an old release, inspect the aliases and executable paths reported by type -a. The absolute path above bypasses both.

[Online reference](https://tavi.pit.world/docs#unknown-package)

### Pick a starter kit

Choose one row and run its command from the parent folder where you want a new project. Tavi refuses to overwrite existing projects. The ZIPs at the link below provide the same starting points without running a generator.

```sh
tavi new --list
```

#### One repository or a single target

```sh
tavi new app my-app
tavi new form workshop
tavi new charts my-charts
tavi new ios my-ios
tavi new android my-android
tavi new desktop my-desktop
tavi new pwa my-pwa
```

#### Command-line and integration projects

```sh
tavi new cli my-cli
tavi new mcp my-tools
tavi new c0mpute fleet
```

The app includes five targets. The desktop folder has Linux and macOS shells. For the full kit, tavi install starter app my-app is an alternative spelling. Run only one of the creation commands for a given name.

If you downloaded the monorepo, unzip it and enter tavi-app. If you ran the first command above, enter my-app. For multi-field forms, see pages 278–281.

[Online reference](https://tavi.pit.world/docs#starters)

### Change one screen everywhere

Open packages/shared/main.tavi. Change the title passed to screen from Draft to Field Notes. Keep the metrics intact for your first test.

```sh
tavi sync
tavi run packages/shared/main.tavi -- Hello Tavi
```

```text
Words: 2
Characters: 10
UTF-8 bytes: 10
200 character goal: 5
```

#### Preview the browser version

```sh
tavi -m http-server 0 --directory apps/pwa
```

Follow the printed address. Verify the new title. Choose Try a sample and expect 12 words and 70 characters. Clear should reset every value. Press Ctrl+C in the terminal to stop serving.

#### What to edit

Keep the shared program and the platform shells under version control. Sync replaces kernel.c, kernel.h, config.h, Fields.java, app.json, app.wasm, app.webmanifest and sw.js where present. It preserves the hand-edited interface shells. Run sync again after changing PWA HTML, JavaScript or icons so the offline cache gets a new version.

[Online reference](https://tavi.pit.world/docs#sync)

### Read a whole Tavi screen

Here is the complete Draft starter. Open packages/shared/main.tavi in a fresh app, or save this listing as main.tavi in an empty folder.

```tavi
import { screen, textInput, metric, progressBar,
  sampleButton, clearButton } from "ui"

screen("Draft",
  "A quiet place to write. Everything stays on this device.")
const text = await textInput("Your draft")
sampleButton("Try a sample",
  "A short walk before breakfast always helps me find the first sentence.")
clearButton("Clear")

metric("Words", text.words())
metric("Characters", text.length)
metric("UTF-8 bytes", text.bytes().length)
progressBar("200 character goal", text.length, 200)
```

#### Follow one edit

The screen call sets the title and optional subtitle. Bind textInput once with await. Type Hello Tavi and each metric reads the same text. You get two words, ten Unicode code points and ten UTF-8 bytes. The bar divides ten by 200 and displays 5%.

Try a sample replaces the text with the supplied sentence. Clear replaces it with an empty string. Both actions update every result. You can use either button or both, once each.

#### Run the sample from a terminal

```sh
tavi run main.tavi -- Hello Tavi
tavi run main.tavi -- --sample
```

The second command passes --sample to the program. Expect 12 words, 70 characters, 70 bytes and 35 for the percentage. Clear is a graphical action.

[Online reference](https://tavi.pit.world/docs#ui)

### Turn a draft into a headline

Save this eight-word counter as goal.tavi.

```tavi
import { screen, textInput, sampleButton, clearButton } from "ui"
import { metric, progressBar, percentUsed } from "ui"
screen("Headline")
const title = await textInput("Your headline")
sampleButton("Try a title", "Hello Tavi")
clearButton("Clear")
const words = title.words()
metric("Words remaining", 8 - words)
metric("Goal percent", percentUsed(words, 8))
progressBar("Word goal", words, 8)
```

```sh
tavi run goal.tavi -- --sample
```

```text
Words remaining: 6
Goal percent: 25
Word goal: 25
```

#### Pick the output you need

metric shows text or a number. percentUsed accepts a computed, nonzero maximum. progressBar needs a positive number literal. Put labels in double quotes.

```sh
tavi web goal.tavi &&
tavi -m http-server 0 -d out/web
```

Type nine words. The count drops to −1 and the label reaches 112.5%. The goal does not limit typing. For custom events or navigation, edit the platform shells.

[Online reference](https://tavi.pit.world/docs#ui-controls)

### Build a form in Tavi

Start with Tavi 0.2.7 and ui 0.2.0. Save the following program as signup.tavi. Import each HTML element you use. Its first argument can be an object of attributes. Nested calls become child elements.

```tavi
import { screen, form, label, input, button } from "ui"

screen("Join the list")
form(
  label("Name", input({name: "name", required: true})),
  label("Email", input({type: "email", name: "email", required: true})),
  button({type: "submit"}, "Review"),
  button({type: "reset"}, "Reset")
)
```

```sh
tavi web signup.tavi &&
tavi -m http-server 0 -d out/web
```

Open the printed address. Choose Review with an empty name, then enter an invalid email. The browser checks each field before submitting. Try Ada and ada@example.org.

```text
{"name":"Ada","email":"ada@example.org"}
```

Without an action, the form displays its named fields as JSON locally. Change either field and the previous result disappears. Reset restores the original values. To make these controls accessible, keep the input inside its label.

[Online reference](https://tavi.pit.world/docs#forms)

### Group related controls

Save this as preferences.tavi. The legend labels a group of fields. The radio buttons share one name so selecting EPUB deselects PDF.

```tavi
import { form, fieldset, legend, label, input, select, option, button } from "ui"

form(
  fieldset(
    legend("Preferences"),
    label("Start", input({type: "date", name: "start", required: true})),
    label("Level", input({type: "range", name: "level", min: 0, max: 10})),
    label("Accent", input({type: "color", name: "accent"})),
    label("Plan", select({name: "plan"}, option("Free"), option("Pro"))),
    label(input({type: "radio", name: "format", value: "pdf", checked: true}), "PDF"),
    label(input({type: "radio", name: "format", value: "epub"}), "EPUB")
  ),
  button("Review")
)
```

```sh
tavi web preferences.tavi &&
tavi -m http-server 0 -d out/web
```

Select a date, a level and an accent color. Choose Pro and EPUB. Review displays each named value as text. Select Reset to return to the initial choices.

Use true for a boolean attribute and false to omit it. Quote keys such as "aria-label". Use HTML attribute names. An input takes attributes only.

[Online reference](https://tavi.pit.world/docs#input-types)

### Send a submission

For a real signup, set action to the URL of an endpoint you control and request POST. Save this listing as submit.tavi.

```tavi
import { form, label, input, button } from "ui"

form({action: "/api/signup", method: "post"},
  label("Email", input({name: "email", type: "email", required: true})),
  button("Sign up")
)
```

#### Test a backend you already run

Suppose your server accepts form submissions at /api/signup on port 3000. Build a web app and proxy the API from the same origin. Verify the response and the stored record on your server.

```sh
tavi web submit.tavi
tavi -m http-server 0 -d out/web \
  --proxy /api=http://127.0.0.1:3000
```

The static server does not save signups. Validate fields again on the backend and use HTTPS in production. File uploads need multipart/form-data. Test them in a browser. Mobile projects may require additional picker and permission code.

#### Inspect a submission locally

Omit action to display JSON instead. Repeated names become arrays. Unchecked checkboxes are omitted. The preview masks passwords and lists only file names. Use test data. The Playground disables network submission and user scripts.

[Online reference](https://tavi.pit.world/docs#submission)

### Design an HTML screen

Forms share the same syntax as tables, expandable panels and links. Save this screen as overview.tavi. The link jumps to a table and the summary toggles the meter.

```tavi
import { screen, nav, a, details, summary, p, meter, table, tr, th, td } from "ui"

screen("Build report")
nav(a({href: "#tests"}, "Jump to tests"))
details({open: true}, summary("Coverage"),
  p("92 percent"), meter({min: 0, max: 100, value: 92}, "92%")
)
table({id: "tests"},
  tr(th("Suite"), th("Passed")),
  tr(td("Forms"), td(12))
)
```

```sh
tavi run overview.tavi > report.html
```

Open report.html in a browser. The compiled command emits a standalone document. Use style with a CSS string to customize the presentation. Tavi escapes ordinary child text. The browser interprets the markup.

#### Ship the workshop example

```sh
tavi new form workshop
cd workshop
tavi -m http-server 0 -d apps/pwa
```

Edit packages/shared/main.tavi, stop the server and run tavi sync. The PWA uses your browser. Linux needs GTK 3 and WebKitGTK 4.1. Apple projects use WKWebView and Android uses WebView. Test the controls on each device. The native metric screen uses a separate renderer.

[Online reference](https://tavi.pit.world/docs#html-elements)

### Plot one series three ways

Save this store report as report.tavi. The charts module ships with Tavi 0.2.8. An array preserves point order. A named series attaches a label to every value.

```tavi
import { screen } from "ui"
import { lineChart, barChart, donutChart } from "charts"

screen("Store report", "Weekly orders and where they came from")
lineChart("Orders by week", [18, 32, 24, 46, 39, 58, 72])
barChart("Orders by day", { Mon: 9, Tue: 14, Wed: 11, Thu: 17, Fri: 21 })
donutChart("Orders by device", { Mobile: 42, Desktop: 24, Tablet: 6 })
```

```sh
tavi run report.tavi
tavi web report.tavi &&
tavi -m http-server 0 -d out/web
```

The last week totals 72 orders. Add the daily bars to get 72. The three device counts should also total 72. Change one value and check how the views disagree. Each chart only knows about its own series.

#### Choose the right chart

Use lineChart or areaChart for a trend, barChart for category comparisons and scatterChart to plot points by position. Use pieChart or donutChart for nonnegative parts of a total. Use sparkline for a compact trend.

The terminal prints a miniature plot and the point values. In the browser, open the data table under the chart to check the numbers.

[Online reference](https://tavi.pit.world/docs#charts)

### Update a chart as you type

Save this program as inspector.tavi. Each edit supplies the same text to three calculations. Importing @profullstack/charts selects the bundled charts module.

```tavi
import { screen, textInput, sampleButton, clearButton } from "ui"
import { barChart } from "@profullstack/charts"

screen("Text inspector", "Edit a sentence to compare its counts.")
const text = await textInput("Your text")
sampleButton("Try Unicode", "café 🌍")
clearButton("Clear")
barChart("Size", { Words: text.words(), Characters: text.length, Bytes: text.bytes().length })
```

```sh
tavi run inspector.tavi -- --sample
tavi web inspector.tavi &&
tavi -m http-server 0 -d out/web
```

Choose Try Unicode. The bars show 2 words, 6 code points and 10 UTF-8 bytes. Choose Clear and verify that all three values return to zero.

#### Build the five projects

```sh
tavi new charts my-charts
cd my-charts
tavi -m http-server 0 -d apps/pwa
```

Edit packages/shared/main.tavi and run tavi sync. The native screens use Cairo on Linux and Canvas on Apple and Android. The PWA bundles the browser library. Run tavi bench charts to time C layout for 1,024 points. This does not measure painting or frame rate.

[Online reference](https://tavi.pit.world/docs#live-charts)

### Build the CLI and desktop apps

Start at the root of the full app kit. Sync after each change to the Tavi program. A C11 compiler builds the native command. Once built, the executable runs without Node.js or Tavi on a compatible system.

```sh
tavi sync
sh apps/cli/build.sh
apps/cli/draft --sample
apps/cli/draft "Hello Tavi"
```

#### Linux desktop

With GTK 3 installed, build and open the window. Enter Hello Tavi, check for 2 words and compare the progress bar with the final number printed by the CLI.

```sh
sh apps/desktop/build.sh
apps/desktop/tavi-desktop
```

#### macOS desktop

On macOS 13 or newer, open apps/desktop/macos/Tavi.xcodeproj in Xcode. Select My Mac and run the app. Test the same text and the sample and clear buttons. Use your own signing identity for distribution.

#### Where the targets differ

The CLI prints 5 as the last value. Native windows display 5 percent. The shared program calculates the number. Each host decides how to present it. Apple project builds still require verification on a Mac.

#### What a native page can do

Since Tavi 0.4.6 a page in a native app uses the same web features as in a browser. `<input type="file">` opens the system file picker, and a click on `<a download="report.pdf" href="blob:...">` asks where to save a file of up to 50 MB. `fetch` reaches https addresses, localStorage and IndexedDB keep their data between runs, and WebAssembly works. Links to other sites, `target="_blank"` and `window.open` open the system browser. The page's origin is `https://app.tavi.invalid`, or `tavi://app` on KDE, so a remote server must allow it with CORS, for example `Access-Control-Allow-Origin: *`. Start one download per click, or wait a second between two: WebKit on GNOME, Xfce, macOS and iOS keeps only the last of several started together. `tavi sync` leaves the native shells alone, so to add these to a project made before 0.4.6, run `tavi new app` in a fresh folder and copy its app.c, app.cpp or App.swift over; for Android copy AndroidManifest.xml, the assets folder, MainActivity.java and PageHost.java.

[Online reference](https://tavi.pit.world/docs#desktop)

### Prepare iOS and Android builds

Run tavi sync at the monorepo root. The generated mobile projects contain source code and the shared kernel. Build and sign each app with the appropriate SDK. These projects still require verification on their target toolchains.

#### iOS with SwiftUI

Open apps/ios/Tavi.xcodeproj in Xcode. Select an iOS 16 or newer simulator and run. For a device, select your development team and set a unique bundle identifier in Signing & Capabilities. Check keyboard dismissal and text entry on a small display.

#### Android with native views

Open apps/android in Android Studio. Use JDK 17, Android SDK 35, NDK and CMake. Allow the Gradle sync to finish. With the SDK configured, run the wrapper from the project root.

```sh
(cd apps/android && ./gradlew :app:assembleDebug)
```

Find the debug APK in apps/android/app/build/outputs/apk/debug. The first build downloads dependencies. Set your application ID and release signing configuration before distribution.

#### Check character handling

Enter Café with a precomposed é. Expect one word, four code points and five UTF-8 bytes. Clear the field, rotate the device and try the sample again. Compare against the desktop result.

[Online reference](https://tavi.pit.world/docs#platforms)

### Install a native Linux app

The plain desktop target opens a window to try the program. The KDE, GNOME and Xfce targets go further: each builds a native app in that desktop's own toolkit and installs it into the application menu, with no root. Add them to a project with tavi new app, which generates all ten targets, or one at a time with tavi new kde, tavi new gnome or tavi new xfce. Run tavi sync after editing packages/shared/main.tavi.

#### KDE Plasma

```sh
sh apps/kde/build.sh
sh apps/kde/install.sh
```

A Qt 6 Widgets app in C++. Plasma supplies its Breeze style, colours, icons and title bar. Building needs a C++ compiler, pkg-config and the Qt 6 base development files: qt6-base-dev on Debian and Ubuntu, qt6-qtbase-devel on Fedora, qt6-base on Arch. An HTML screen also needs Qt WebEngine (qt6-webengine-dev, qt6-qtwebengine-devel or qt6-webengine).

#### GNOME

```sh
sh apps/gnome/build.sh
sh apps/gnome/install.sh
```

A GTK 4 and libadwaita app in C, with a header bar and rows that follow the light or dark style. Building needs a C compiler, pkg-config and libadwaita 1.4 or newer (libadwaita-1-dev on Ubuntu 24.04 or later). An HTML screen also needs WebKitGTK 6.0.

#### Xfce

```sh
sh apps/xfce/build.sh
sh apps/xfce/install.sh
```

A GTK 3 app in C, the toolkit Xfce itself uses. It needs a C11 compiler and the GTK 3 runtime.

#### What install.sh does

Nothing here needs root. The script puts the executable in ~/.local/bin, a .desktop launcher in ~/.local/share/applications and the icon under ~/.local/share/icons/hicolor. Each launcher names its desktop in OnlyShowIn, so the KDE entry shows in a Plasma session, the GNOME entry in a GNOME session and the Xfce entry in an Xfce session; install one from a different session and the script says so. Look for the app by name in the menu. Run the same script with --remove to take the binary, launcher and icon back out.

```sh
sh apps/kde/install.sh --remove
```

[Online reference](https://tavi.pit.world/docs#desktop)

### Make a watch app

A watch screen is the same shared program with a compact layout. Add it with tavi new watch.

#### Apple Watch

Open apps/watch/apple/Tavi.xcodeproj in Xcode 15 or newer, select a watchOS 10 or newer simulator and run. For a watch, select your team and a unique bundle identifier under Signing & Capabilities. The app runs without a companion iPhone app.

#### Wear OS

For Samsung Galaxy Watch, Google Pixel Watch and other Wear OS 3 or newer watches, open apps/watch/wear in Android Studio with JDK 17, SDK 35, NDK and CMake, then choose a Wear OS emulator or a watch.

```sh
(cd apps/watch/wear && ./gradlew :app:assembleDebug)
```

Both apps take input by dictation, handwriting or the on-watch keyboard.

[Online reference](https://tavi.pit.world/docs#platforms)

### Package a browser extension

Add the target with tavi new extension. The extension asks for no permissions and loads no remote code.

#### Load it unpacked

Chrome and Edge: open chrome://extensions, turn on Developer mode, choose Load unpacked and select apps/extension. Firefox: open about:debugging, choose This Firefox, then Load Temporary Add-on and select apps/extension/manifest.json. Click the toolbar button for the popup. Run tavi sync after edits and reload the extension.

#### Zip it for a store

```sh
(cd apps/extension && zip -qr ../../extension.zip .)
```

Upload extension.zip to the Chrome Web Store, Edge Add-ons or addons.mozilla.org.

[Online reference](https://tavi.pit.world/docs#platforms)

### Publish to a store

tavi publish sends a target to a store with that store's own upload tool. Credentials come from the environment and are read only for this command. Add --dry-run to print the command and see which variables are set, without uploading.

```sh
tavi publish chrome --dry-run
tavi publish firefox --unlisted
```

Chrome uses the Chrome Web Store and needs EXTENSION_ID, PUBLISHER_ID, CLIENT_ID, CLIENT_SECRET and REFRESH_TOKEN; --upload-only uploads a draft without publishing. Firefox uses addons.mozilla.org and needs WEB_EXT_API_KEY and WEB_EXT_API_SECRET; --unlisted signs for self-distribution. tavi publish runs tavi sync first, so it ships what the source says now.

#### The other surfaces

Google Play and the App Store are not driven by tavi publish: those uploads need your own signing keys and, for Apple, a Mac, so build and submit them from Android Studio and Xcode. The cli, api and mcp targets ship as a standalone binary or a server rather than a store package; apps/api/Dockerfile builds a container for c0mpute apps or any Docker host.

[Online reference](https://tavi.pit.world/docs#platforms)

### Choose the right web folder

A web build and a monorepo put their files in different places. Pick the path that matches what you created. Each server stays active until you press Ctrl+C.

#### You already have my-app

From its root, serve the existing PWA. If you edited the shared program, run tavi sync first.

```sh
tavi -m http-server 0 -d apps/pwa
```

#### You have one source file

From the recipes folder, use the UI program on page 232. Substitute ./main2.tavi for 112b.tavi if that is the name of your own source file.

```sh
tavi web 112b.tavi &&
tavi -m http-server 0 -d out/web
```

An ENOENT message for out/web means that folder was missing. Installing a package updates tavi.json. A native build produces out/app. The web command creates out/web. The double ampersand stops the shell if compilation fails.

#### Check offline use

Open the printed address. Wait for Offline ready and reload offline. The cache belongs to that origin, including the port. Pick an unused fixed port for repeat visits to the same installation. Use HTTPS for a remote PWA: served over an HTTPS origin, the browser offers Install or Add to Home Screen, and the installed app opens in its own window.

[Online reference](https://tavi.pit.world/docs#missing-web)

### Serve on a free port

If a server reports EADDRINUSE, another program already owns that address and port. Leave it running and pass 0. The OS chooses a free port. Tavi 0.2.6 also chooses one when you omit the port.

```sh
tavi -m http-server 0 -d out/web
```

Open the actual URL printed by Tavi. The two default loopback listeners share one port when IPv4 and IPv6 are both available. Press Ctrl+C before trying another example.

#### Use only IPv6 loopback

```sh
tavi -m http-server 0 -d out/web --bind ::1
```

The address ::1 stays local. Binding to :: can expose the site to other machines. Serve only a dedicated folder.

#### Proxy an API

```sh
tavi -m http-server 0 -d out/web \
  --proxy /api=http://127.0.0.1:3000
```

Start your API on port 3000 first. The proxy keeps paths and queries. Use --strip-prefix if the backend expects /items instead of /api/items. The longest matching prefix wins. WebSocket upgrades and CONNECT are unsupported. For TLS, provide --cert and --key PEM paths outside the served directory.

[Online reference](https://tavi.pit.world/docs#http-server)

### Pin and restore dependencies

Tavi includes fourteen modules. Search works offline. A named install records a pin in the closest tavi.json above the working directory. When building, Tavi searches for that file starting at the source directory.

```sh
tavi search
tavi info ui
tavi install ui math@0.1.0
tavi install plugin c0mpute
tavi list
```

#### Bring in reviewed source

Use a direct HTTPS URL to a source file. This example uses the published units module. A third-party file called double.tavi would be imported as "double".

```sh
tavi install https://tavi.pit.world/modules/units.tavi
```

External modules must fit in 64 KiB and contain only standalone functions. Review them before the first install. Redirects, URL credentials, query strings and install scripts are unsupported.

#### Move to a second machine

Commit tavi.json. Run tavi install without arguments in the new checkout. External source is restored under .tavi/modules and checked against its SHA-256 digest. Run tavi remove math to drop a pin. Bundled modules remain available.

[Online reference](https://tavi.pit.world/docs#modules)

### Watch your machine in real time

The short headline example in chapter 13 draws once. For live machine readings, run the stats demo in an interactive terminal. It needs a C11 compiler on Linux or macOS. Press q, Escape or Ctrl+C to exit.

```sh
tavi -m hqtui stats
```

#### Take one sample or a bounded series

```sh
tavi -m hqtui stats --once
tavi -m hqtui stats --interval 0.5 --count 5
```

Refresh intervals range from 0.1 to 60 seconds. The default is one second. A pipe receives a single frame unless you request a count. CPU is a busy percentage across logical CPUs. Disk here refers to the filesystem containing your working directory.

#### Build your own monitor

In a new folder, save the bundled Tavi source and edit the labels or remove unwanted metrics. Redirection overwrites an existing machine.tavi.

```sh
tavi -m hqtui stats --source > machine.tavi
tavi build machine.tavi && ./out/app --once
```

RAM and disk use GiB. Transfer rates use KiB/s and sum non-loopback interfaces. Load is a one-minute average. Containers can expose host counters. Native machine readings are unavailable in the browser.

[Online reference](https://tavi.pit.world/docs#stats)

### Connect a command to a client

Use the CLI starter to read arguments from a shell. Use the MCP starter to let a client request named values. Run these two examples from the same parent directory.

#### A command for people and scripts

```sh
tavi new cli my-cli
tavi run my-cli/main.tavi -- Hello Tavi
tavi build my-cli/main.tavi
./out/app Hello Tavi
```

Expect 2 words and 10 bytes. The compiled command also accepts --file followed by a path. With no arguments and an interactive terminal, it asks for a line.

#### A tool for an MCP client

```sh
tavi new mcp my-tools
cd my-tools
tavi mcp main.tavi --list
tavi mcp main.tavi --call count_words --input "Hello Tavi"
tavi mcp main.tavi
```

The call returns 2. The last command waits for JSON-RPC messages on stdio. A quiet terminal is normal. Copy the mcpServers entry from mcp.json into the client configuration. Check the absolute path after extracting or moving a project. Run tavi mcp without a filename to expose tavi_check and tavi_run instead.

[Online reference](https://tavi.pit.world/docs#mcp)

### Read the c0mpute network

Create the starter in a fresh directory and run the included fixture first. This command needs no credentials or live network. The program sees normalized rows rather than the original JSON.

```sh
tavi new c0mpute fleet
cd fleet
tavi -m c0mpute nodes --from sample.json --run main.tavi
```

```text
Workers: 2
GPU workers: 1
Gateways: 1
```

#### Read and replay a public snapshot

```sh
tavi -m c0mpute nodes --run main.tavi
tavi -m c0mpute nodes --json > snapshot.json
tavi -m c0mpute nodes --from snapshot.json --tsv
```

Keep a snapshot only after a successful fetch. Each tab-separated row has a GPU flag, a gateway flag, core count and RAM in bytes. Live totals change. HTTP 503 can interrupt a read. Use sample.json to continue locally.

#### Account operations

Git, CI, hosting, apps, storage and job commands use the official c0mpute CLI on PATH and its login. Try tavi -m c0mpute git --help. Account actions may incur charges. A Git gateway returning HTTP 507 lacks storage for the push. Keep your commit and retry with an available gateway.

[Online reference](https://tavi.pit.world/docs#c0mpute)

### Preview a crawler pass

You can test the gateway before creating a web app. In a project directory, pin the package and start a loopback demo on a free port. No payment credentials are needed.

```sh
tavi install @profullstack/x402-gateway
tavi -m http-server 0 --x402-preview
```

Open the printed URL. Choose 7 days. Append /crawl?days=7 to the origin to inspect the offer. Expect HTTP 402, an amount of 7000000 base units and PREVIEW_ONLY as the destination. The demo rejects proofs. Stop it with Ctrl+C.

#### Serve your own UI

```sh
tavi web ./main2.tavi &&
tavi -m http-server 0 -d out/web --x402-preview
```

Replace main2.tavi with your actual file. From a monorepo, serve apps/pwa directly. If out/web is missing in preview mode, Tavi can show the bundled demo with a warning.

#### Before accepting a payment

Live --x402 requires HTTPS, X402_SITE_URL, CRAWL_PAY_TO and a server-side COINPAY_X402_KEY with payments:create. X402_PRICE_CENTS defaults to 100 per day. Keep keys outside the web root. Use authentication for private content.

[Online reference](https://tavi.pit.world/docs#x402)

### Run the performance suite

Start with a correctness check. The full suite needs Linux, GCC, G++, Python 3, Node.js, Rust, Go, a Java 21 JDK and the .NET 10 SDK. A missing optional toolchain can leave a result unmeasured.

```sh
tavi test
tavi bench
```

#### Separate startup from scanning

Use tavi bench cli for four fresh-process tests. Those timings include pipes, initialization, execution, output and exit. Use tavi bench scans for just the two in-memory scans.

#### Keep the sample files

Clone the read-only mirror into a new directory. Use the harness scripts from that checkout when you need the raw timing data and the performance gate.

```sh
git clone https://tavi.pit.world/tavi.git
cd tavi
python3 bench/run.py
python3 bench/cli/run.py
python3 bench/gate.py
```

The two reports are out/results.json and out/cli-results.json. The gate checks 1.59 times the throughput of both C versions and a lead over C++, Rust, Go and .NET. Exit 1 signals a missed target. Exit 2 signals missing data. Check each result before interpreting the overall exit code.

[Online reference](https://tavi.pit.world/docs#benchmarks)

### Read the published medians

These measurements come from the Tavi 0.2.6 release on one Linux x86-64 machine reporting an AMD EPYC 9V74. Every value is a median in milliseconds. Lower times are faster.

#### Native commands and in-memory scans

```text
Workload        Tavi        C  Tuned C      C++     Rust
Startup       0.3567   0.9369   0.9033   0.8909   1.1648
UTF-8 text    1.5351   3.9171   2.3127   3.9969   4.3283
Access log    8.9430  14.9585  14.3535  13.9711  13.4446
Binary        4.5263   7.6033   6.1704   7.0415   7.1208
Line feeds    0.0939   0.8942   0.1097   0.4706   0.4105
Words         0.1280   8.8735   0.1603   8.9320   0.9762
```

#### The remaining five implementations

```text
Workload          Go     .NET     Java  Node.js   Python
Startup       0.9532  29.9235  58.3536  63.6817  11.4209
UTF-8 text    6.0501  38.5423  76.0680  95.4403  22.1495
Access log   20.3993  48.7098  90.9875 170.1051  36.2257
Binary       10.1483  41.0435  78.9951 119.0992  22.3470
Line feeds    0.1760   0.3172   9.1318  10.7722   4.4518
Words        19.6496  20.7942  17.2087  25.2789  71.2443
```

The four CLI rows use two warmups and 15 timed rounds. Each of the two scan rows uses 27 timings across three processes after five warmups per process. All jobs used one logical CPU and checked their results. Compare within each row.

[Online reference](https://tavi.pit.world/docs#method)

### Check a first-place result

Tavi had the lowest median in all six tests on the measured machine. It reached 1.59 times the throughput of ordinary C in six tests and tuned C in two. A first-place finish and a 59 percent speed target are different claims.

#### Throughput relative to C

```text
Workload           C    Tuned C    Target vs tuned C
Startup       2.627x    2.533x    met
UTF-8 text    2.552x    1.507x    missed
Access log    1.673x    1.605x    met
Binary        1.680x    1.363x    missed
Line feeds    9.525x    1.168x    missed
Words        69.323x    1.253x    missed
```

#### Know what the programs did

Eligible native Linux x86-64 filters use a small static runtime and stream 64 KiB chunks. AVX-512 can merge up to eight counts into one vector loop. The C and C++ CLI programs buffer the input. Tuned C calls optimized counters separately.

Those choices affect startup and I/O. The two scan tests isolate the hot loop. They do not predict UI latency, service response time, energy use or speed on another CPU. Check raw samples when differences are small.

[Online reference](https://tavi.pit.world/docs#benchmarks)

### Style a page with a house look

Import from css-tavi and the page takes the Profullstack house design in place of Tavi's default form styles. Save this program as themed.tavi. It is in the house folder of the ZIP.

```tavi
import { main, h1, p, form, label, input, button } from "ui"
import { look, corners } from "css-tavi"

look("midnight")
corners("squircle")
main({class: "container section stack"},
  h1("Join the list"),
  p({class: "muted"}, "One note a month."),
  form({class: "stack"},
    label("Email", input({type: "email", name: "email", required: true})),
    button("Review")))
```

```sh
tavi run themed.tavi > themed.html
tavi info css-tavi
```

Open themed.html in a browser. The second command lists all 27 looks, from bento and swiss to terminal and geocities.

#### Use the classes the stylesheet knows

Native elements are styled without classes. Add container, stack, grid, card, badge and alert for layout and components, and quote an attribute name that has a hyphen, such as "data-tone". theme("dark") and corners("squircle") are optional. Each may appear once.

#### What travels with the page

The stylesheet is inlined with only the look the page names, about 51 KB. The page loads nothing from the network, so it works the same in the PWA, the desktop and phone shells and the Playground. css and @profullstack/css are aliases for css-tavi.

[Online reference](https://tavi.pit.world/docs#themes)

### End a page with the house footer

siteFooter adds the Profullstack footer after the page content: your links, the house links, the webring row, a scrolling strip of launch-directory badges with their favicons, the newsletter form and the copyright line. Save this as footer.tavi.

```tavi
import { main, h1, p } from "ui"
import { look } from "css-tavi"
import { siteFooter } from "footer-tavi"

look("swiss")
main({class: "container section stack"},
  h1("Field notes"),
  p("A small site in the Profullstack ring."))
siteFooter({site: "https://example.com/", since: 2025}, {Docs: "/docs"})
```

```sh
tavi web footer.tavi
cat out/web/.well-known/openwebring.json
```

#### Why it is built in

Tavi renders the footer when it builds the page. The ring checks membership by reading the page source and runs no script, so a footer added in the browser would not count. The web build also writes the ring descriptor shown by the second command. Serve it from the site root.

#### Settings

site is required and is your homepage. since sets the first year of the copyright range, tagline follows it, and houseLinks: false or subscribe: false hide those parts. The second argument lists your own links as label and address. The function is named siteFooter because footer is an HTML element.

[Online reference](https://tavi.pit.world/docs#footer)

### Rank results on a leaderboard

A Tavi program has no network and no storage. A server feature is one line that turns on a house package in the API target, where a server already runs the program for each request. Put this in packages/shared/main.tavi of a new API project.

```tavi
import { leaderboard } from "leaderboard-tavi"

const text = await readText()
leaderboard({name: "Draft club"}, {Words: "Most words"})
print("Words", text.words())
print("Characters", text.length)
```

```sh
tavi new api club
cd club
tavi sync
TAVI_DATA_DIR=./data node apps/api/server.mjs
```

In a second terminal, post a run with a player and read the board.

```sh
curl -s localhost:8080/run -H 'content-type: application/json' \
  -d '{"input":"one two three","player":"ada","name":"Ada"}'
curl -s 'localhost:8080/leaderboard/words.json?period=all'
```

#### What you get

The first answer carries the score that was recorded and any badges. /leaderboard is the full page, with boards by week and month, share cards, RSS and an embed script. Scores are kept in SQLite under TAVI_DATA_DIR and survive a restart. tavi sync copied the package into apps/api, so there is nothing to install.

[Online reference](https://tavi.pit.world/docs#feature-leaderboard)

### Limit every route

throttle counts requests per caller on every route of the API target. Save this as the shared program of an API project and run tavi sync.

```tavi
import { throttle } from "throttle-tavi"

const text = await readText()
throttle({limit: 100}, {"/run": 20})
print("Words", text.words())
```

```sh
tavi sync
node apps/api/server.mjs
curl -s -o /dev/null -w '%{http_code}\n' localhost:8080/health
```

#### Read the numbers

limit is requests per caller per minute. headroom defaults to 5, so write the limit a normal visitor needs and only a caller five times past it is refused, with 429 and Retry-After. The second argument gives one path its own limit. A path that ends in a slash covers everything under it, and /health is never counted.

#### Sell the overage

Set X402_SITE_URL, CRAWL_PAY_TO and COINPAY_X402_KEY and a refused caller gets a 402 offer for a crawl pass, settled by CoinPay. Behind your own proxy, set TAVI_TRUST_PROXY=1 so each visitor is counted separately.

[Online reference](https://tavi.pit.world/docs#feature-throttle)

### Add accounts and protect the program

auth adds email and password accounts under /auth. With protect on, the program only runs for a signed-in caller, and a leaderboard in the same program ranks accounts.

```tavi
import { auth } from "auth-system-tavi"
import { leaderboard } from "leaderboard-tavi"

const text = await readText()
auth({protect: true})
leaderboard({name: "Draft club"}, {Words: "Most words"})
print("Words", text.words())
```

```sh
tavi sync
TAVI_DATA_DIR=./data node apps/api/server.mjs
```

Register, then send the access token with each run.

```sh
curl -s localhost:8080/auth/register -H 'content-type: application/json' \
  -d '{"email":"ada@example.com","password":"Correct-Horse-9","name":"Ada"}'
curl -s localhost:8080/run -H 'content-type: application/json' \
  -H 'authorization: Bearer ACCESS_TOKEN' -d '{"input":"one two three"}'
```

#### What is stored

Passwords are bcrypt hashes in auth.sqlite under TAVI_DATA_DIR. Set AUTH_SECRET to 32 or more random characters to sign tokens, or let the server keep its own secret in the data directory. /auth/login, /auth/refresh, /auth/logout, /auth/me and /auth/password complete the set.

#### Mail and HTTPS

The server sends no mail. Set AUTH_MAIL_WEBHOOK to an address you run for verification and password reset. Without it accounts are usable at once and reset is off. Serve the API over HTTPS, because passwords and tokens travel in the request.

[Online reference](https://tavi.pit.world/docs#feature-auth)

### Run TypeScript on the website

The Playground at tavi.pit.world runs kernel programs in your browser. A program the kernel refuses, such as one with a loop or a class, goes to tavi.pit.world and runs in a sandbox there. The hosted MCP tool tavi_run uses the same sandbox.

```sh
claude mcp add --transport http tavi https://tavi.pit.world/mcp
```

#### What the sandbox allows

A run gets 5 seconds, 48 MiB of memory and 64 KiB of output. It has no network and no files, and it cannot build code from strings with eval or Function. It may import Tavi packages such as stl, tasks, verify and test, but not node: modules or npm packages. A program that needs those runs on your own machine with tavi run.

#### How to tell it worked

The status above the output reads Ran in the sandbox. A loop that never ends stops with [Stopped after 5 s]. A misspelled name comes back as an error with its line and column, the same message tavi run prints.

[Online reference](https://tavi.pit.world/docs#full-language)

### Ship one small executable

tavi build puts a full-language program and its engine in one file that runs without Node. Use hello.tavi below, or any program from chapter 16.

```tavi
let total = 0
for (const word of (await readText()).split(" ")) total += word.length
print("Letters", total)
```

```sh
tavi build hello.tavi
echo "one two three" | ./out/app
```

```text
Letters: 12
```

#### Size and speed

The executable is about 1.4 MB. The first build compiles the engine, which takes about 20 seconds, and keeps it for later builds. The engine starts in about 2 ms and interprets your program, so a long computation runs several times slower than on Node. For those, build with Node inside: tavi build hello.tavi --engine node makes a file of over 100 MB. A program that uses fetch, node: modules or npm packages gets Node inside without being asked.

[Online reference](https://tavi.pit.world/docs#full-language)

### Make a page that responds

Elements from ui are values in the full language. state keeps a value between evaluations of the page, and setting it draws the page again. Save this as counter.tavi.

```tavi
import { main, h1, p, button, state } from "ui"
import { look } from "css-tavi"

look("clarity")
const count = state("count", 0)
main(
  h1("Counter"),
  p(`Pressed ${count.value} times`),
  button({ onclick: () => { count.value += 1 } }, "Press"))
```

```sh
tavi check counter.tavi
tavi web counter.tavi
tavi -m http-server 0 --directory out/web
```

#### How to tell it worked

Open the printed address and press the button. The count goes up and only the paragraph that changed is redrawn. In an app kit the same program runs in the desktop, iOS and Android shells, in the system web view. A watch has no web view, so a watch program has to fit the kernel.

[Online reference](https://tavi.pit.world/docs#interactive)

### Find what a function touches

Files, the clock, random numbers, the environment and the network are services from the effects package. tavi check --effects lists the ones each function reaches, through every function it calls. Save this as notes.tavi.

```tavi
import { files, clock } from "effects"

/** @needs files, clock */
export function saveNote(path: string, body: string) {
  files.write(path, body)
  return clock.now()
}

export const backup = (path: string) => saveNote(path + ".bak", files.read(path))
```

```sh
tavi check notes.tavi --effects
```

```text
notes.tavi:4:1  saveNote needs clock, files
notes.tavi:9:23  backup needs clock, files
OK notes.tavi • full language
```

#### Make it a promise

A @needs comment lists what a function may use. Delete clock from it and tavi check fails with saveNote uses clock, which its @needs line does not list. A test that wraps the call in provide with memoryFiles and fixedClock counts as supplying those services, so its function needs neither.

[Online reference](https://tavi.pit.world/docs#effects)

### Read JSON with its type

json<Order>() reads the declaration of Order when the program is compiled and checks every value against it. flags reads the command line, with each flag typed by its default. Save this as orders.tavi.

```tavi
import { json, flags, ShapeError } from "derive"

type Percent = number where self >= 0 && self <= 100
interface Order {
  id: string
  discount?: Percent
  lines: { name: string; price: number }[]
}

const opts = flags({ currency: "USD" })
try {
  const order = json<Order>().parse(await readText())
  print("Total " + opts.currency, order.lines.reduce((sum, l) => sum + l.price, 0))
} catch (e) {
  if (e instanceof ShapeError) print("Bad order", e.message)
  else throw e
}
```

```sh
tavi run orders.tavi --input '{"id":"A1","lines":[{"name":"tea","price":4},{"name":"cake","price":6}]}' -- --currency EUR
tavi run orders.tavi --input '{"id":"A1","lines":[{"name":"tea","price":"4"}]}'
tavi run orders.tavi --input '{"id":"A1","discount":140,"lines":[]}'
```

```text
Total EUR: 10
Bad order: lines[0].price: expected number, got "4"
Bad order: discount: 140 is not a valid Percent (self >= 0 && self <= 100)
```

#### What it accepts

Declare the type in the same file or import it from one of your own files. Fields may be strings, numbers, booleans, null, literals, unions, arrays, tuples, nested objects, Record and refined types, and may be optional. Unknown fields are dropped from the result. A function, a Date or a generic type is refused when the program is compiled. Run tavi run orders.tavi -- --help for the usage line flags writes.

#### Test only what changed

In a Git project, tavi test --changed runs only the test files that are, or import, a file changed since the last commit.

[Online reference](https://tavi.pit.world/docs#derive)

### Find a failing step

Start with the smallest example in the recipes folder. If one command fails, fix it before moving to the next.

```sh
tavi --version
tavi check 112b.tavi
tavi run 112b.tavi --input "Hello Tavi"
```

#### The compiler cannot find ui

Run tavi info ui. Confirm which installation is active and follow page 273. A project pin cannot add a missing built-in to an older compiler.

#### The server cannot find out/web

Run tavi web 112b.tavi first. Check your working directory and the build result. In a full starter project, run the server from the root with -d apps/pwa.

#### The default port is occupied

Use 0 in place of the occupied number. The server prints the actual URL. A new port also means a new browser cache.

#### The terminal looks idle

A readText binding waits for Enter, and it needs an output statement to display a value. A stdio MCP server waits for its client. A live HQTUI dashboard exits with q. Use --once to capture one reading in a script.

[Online reference](https://tavi.pit.world/docs#troubleshooting)
