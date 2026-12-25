# Tavi · One codebase: CLI, web, desktop and mobile

[Documentation](https://tavi.pit.world/docs) · [Showcase](https://tavi.pit.world/showcase) · [Troubleshooting](https://tavi.pit.world/docs#troubleshooting) · [Starter kits](https://tavi.pit.world/docs#starters)

This code is released from https://tavi.pit.world. The GitHub repository is a mirror that each release updates. Open issues there.

Run vanilla JavaScript and TypeScript with Node 22.18+ or use Tavi device imports for native apps. Connect Claude Code with the [MCP setup](https://tavi.pit.world/docs#agents). See [device limits and measured times](https://tavi.pit.world/docs#javascript).

~~~sh
tavi run app.js
tavi check app.ts
tavi build app.ts
tavi new ts field-notes
cd field-notes
tavi run packages/shared/main.ts -- Hello Tavi
~~~

General scripts use Node. Their executable embeds Node and a bundled entry. Device entries import from tavi: packages and compile the Tavi subset to C and WebAssembly. Use tavi setup js to prefetch pinned build and type-check tools. Set TAVI_OFFLINE=1 to prevent tool downloads. Use tavi bench js for measured process times. Set TAVI_TEST_JS_BUILD=1 when running node test.mjs to exercise standalone JS packaging too.

A .tavi file is TypeScript with a standard library and a few additions. Write one file or hundreds of modules, with classes, generators, async code, npm packages and any amount of state. `tavi build` makes a native executable of about 1.5 MB that needs no Node, and `tavi sync` puts the same program on ten targets.

Programs that only compute numbers from text also fit the *kernel*, a small part of the language that compiles to plain C and an import-free WebAssembly module. Tavi picks it by itself when a program fits. The benchmarks below measure the kernel.

```js
function lineBreaks(text: string): number {
  return text.bytes().count("\n")
}

const text = await readText()
print("Words", text.words())
print("Line breaks", lineBreaks(text))
```

## The full language in Tavi 0.4.0

[Reference](https://tavi.pit.world/docs#full-language)

```ts
import { tokens } from "./tokens.tavi"
import { test, assert } from "test"

type Percent = number where self >= 0 && self <= 100

class Tally {
  #counts = new Map<string, number>()
  add(word: string) { this.#counts.set(word, (this.#counts.get(word) ?? 0) + 1) }
  top(n: number) { return [...this.#counts].sort((a, b) => b[1] - a[1]).slice(0, n) }
}

const tally = new Tally()
for (const word of tokens(await readText())) tally.add(word)
for (const [word, count] of tally.top(3)) print(word, count)
```

~~~sh
tavi run main.tavi < notes.txt
tavi check main.tavi
tavi test
tavi build main.tavi
~~~

| Addition | What it does |
| --- | --- |
| `type Month = number where self >= 1 && self <= 12` | A refinement type. `tavi check` refuses `quarter(13)`, and `Month.check(value)` tests a value when the program runs. |
| `test("name", t => { ... })` from "test" | Tests, and property tests on random inputs. A failure is reduced to a small input and can be repeated with `--seed`. |
| `provide({files: memoryFiles()}, () => { ... })` from "effects" | Files, clock, random, env and net are services. A test replaces them, or makes the second write fail. `tavi check --effects` lists what each function reaches, and a `/** @needs files */` comment is enforced. |
| `all`, `race`, `raceOk`, `scope` from "tasks" | Structured concurrency. The tasks that lost are cancelled and waited for. |
| `json<Order>()` and `flags({...})` from "derive" | Typed JSON read from a type declared in the file or imported from your own files, with the path of the first bad value, and command-line flags from their defaults. |
| `tavi test --changed` | Runs only the tests that reach a file changed since the last commit. |
| `prove(model)` from "verify" | A model checker that visits every state and prints the shortest path to a broken rule. |
| `state("count", 0)` and `button({onclick: ...}, "Add")` from "ui" | Interactive pages. Elements are values, so loops and functions build them. |

These ideas come from [Blood](https://blood-lang.org), written again for TypeScript. No Blood code is included.

Where a full-language program runs: on Node with `tavi run`, on [QuickJS-ng](https://github.com/quickjs-ng/quickjs) inside the executable `tavi build` makes, and on the browser engine in web, desktop and phone apps. The first build compiles the engine, about 20 seconds, and keeps it. QuickJS interprets, so it starts in about 2 ms but runs long computations several times slower than Node. Use `tavi build --engine node` for those. Programs that import Node modules or npm packages, or use `fetch`, are built with Node inside automatically. That executable is over 100 MB.

A watch app has no web view, so its program has to fit the kernel. The Playground and the hosted MCP tool run full-language programs in a sandbox: QuickJS compiled to WebAssembly, with no network and no files, at most 5 seconds and 64 KiB of output, and no code built from strings. Only Tavi's own packages can be imported there.

## Share a snippet

Choose **Share link** in the [Playground](https://tavi.pit.world/playground), or share a file from a shell. No account is needed.

~~~sh
tavi share main.tavi
~~~

Anyone with the link can read the code and its input, and nobody can find it without the link. A shared program is shown first and runs only when the visitor chooses Run. Add `/raw` to the snippet's API address for plain text. Whoever made the link can delete it: the Playground keeps the key in that browser, and `tavi share` prints it. Links nobody has opened for a year are removed. Each side holds up to 16,384 characters, and one address can make 10 links a minute and 100 a day.

## Install the CLI

On Linux or macOS with Node.js 22.18+, curl and tar, run this from any directory.

```sh
curl -fsSL https://tavi.pit.world/install.sh | sh
```

The installer verifies the archive, runs the WebAssembly demo and installs the CLI at `~/.local/bin/tavi`. Expect `Answer: 42`. If your shell does not find tavi, run `export PATH="$HOME/.local/bin:$PATH"`. Run the installer again to update. It leaves your shell configuration alone.

Run `tavi test` in a project for its own tests, or `tavi test --bundled` for the tests that come with Tavi. Run `tavi bench` for all six benchmarks. Use tavi bench cli or tavi bench scans to select one suite. Tests and native builds require a C11 compiler. The scan benchmark also needs Linux, GCC and Python 3. Optional language toolchains add comparisons. These commands use temporary directories. To keep raw results, run the benchmark scripts from a source checkout.

## Upgrade

Run tavi upgrade from any directory. It downloads the release checksums over HTTPS and uses the installed shell installer to verify the new archive before switching the command. If the command only prints usage, rerun the installer above once.

From Tavi 0.3.7 an installed CLI also upgrades itself. At most once a day a command starts the same verified upgrade in the background, and the next command runs the new release. It never downgrades, never touches a source checkout and stays off when CI is set. Set TAVI_NO_AUTO_UPGRADE=1 to turn it off.

## One codebase for ten targets

The app kit creates ten targets from one shared program.

| Target | Folder | What it is |
| --- | --- | --- |
| CLI | apps/cli | A standalone C11 executable. |
| PWA | apps/pwa | An installable, offline web app running the Wasm program. |
| macOS | apps/desktop/macos | A SwiftUI project for Xcode. apps/desktop also holds a plain GTK 3 build that runs on any Linux desktop. |
| iOS | apps/ios | A SwiftUI project for Xcode. |
| Android | apps/android | A Gradle project with the program built by the NDK. |
| KDE | apps/kde | A Qt 6 Widgets app in C++ with Plasma's Breeze style, and a launcher shown only in KDE sessions. |
| GNOME | apps/gnome | A GTK 4 and libadwaita app in C, and a launcher shown only in GNOME sessions. |
| Xfce | apps/xfce | A GTK 3 app in C, the toolkit Xfce itself uses, and a launcher shown only in Xfce sessions. |
| API | apps/api | A dependency-free Node HTTP server with POST /run, an OpenAPI 3.1 document and a Dockerfile. |
| MCP | apps/mcp | A dependency-free Node stdio server with a run tool, plus each tool the program declares with the mcp module. |

From Tavi 0.3.8 each Linux desktop gets its own toolkit. KDE needs a C++ compiler and Qt 6 (qt6-base-dev on Debian and Ubuntu). GNOME needs libadwaita 1.4 or newer (libadwaita-1-dev on Ubuntu 24.04 or later). Xfce needs only the GTK 3 runtime. build.sh names the packages when one is missing. HTML screens also need Qt WebEngine on KDE, WebKitGTK 6.0 on GNOME and WebKitGTK 4.1 on Xfce. A kit made with an older Tavi keeps its GTK 3 shells and still syncs; for the new ones, run `tavi new app` in a fresh folder and copy packages/shared over. Each target has its own build.sh, install.sh, launcher and icon, so the app shows once per session and its window matches its launcher on X11 and Wayland. Create any single target with `tavi new kde`, `tavi new gnome`, `tavi new xfce` or `tavi new api`. `tavi new mcp` remains the single-file MCP starter served by `tavi mcp`.

[Download the monorepo](https://tavi.pit.world/starters/app.zip) · [Run Draft](https://tavi.pit.world/starter/) · [All starter kits](https://tavi.pit.world/lib#starters)

With Tavi 0.2.4+, create a project offline or use the ZIP. If you downloaded the ZIP, start inside the extracted tavi-app folder and skip the first two commands.

~~~sh
tavi new app my-app
cd my-app
tavi sync
tavi run packages/shared/main.tavi -- Hello Tavi
tavi -m http-server 0 --directory apps/pwa
~~~

Open the printed URL. Edit packages/shared/main.tavi and run tavi sync. The generated README includes native build and signing instructions. Each project includes the shared source and generated code. Sync preserves the platform UI shells. Use tavi new --list for individual starters. The command tavi install starter app my-app also creates the monorepo.

### Standard library and coding agents

[Try the standard library](https://tavi.pit.world/playground?package=stl) · [Reference](https://tavi.pit.world/docs#stl) · [Build and release with Claude Code or a shell](AGENTS.md)

```tavi
import { uniq, sortBy } from "stl"
const prices: number[] = [8, 15, 8, 20, 5]
print("Second lowest", sortBy(uniq(prices))[1])
print("Large sales", prices.filter(x => x >= 10).sum())
```

In a kernel program, arrays hold up to 128 numbers and record keys and array bounds are static. Beyond that the program compiles as the full language, where the same helpers work on arrays of any size and type. Helpers are immutable. The catalog lists the supported Lodash-style operations.

### Native charts in Tavi 0.2.8

[Live report](https://tavi.pit.world/charts/) · [Playground](https://tavi.pit.world/playground?package=charts) · [Reference](https://tavi.pit.world/docs#charts)

~~~js
import { lineChart, donutChart } from "charts"
lineChart("Orders", [18, 32, 24, 46, 39, 58, 72])
donutChart("Devices", { Mobile: 42, Desktop: 24, Tablet: 6 })
~~~

Run `tavi new charts my-charts` and edit packages/shared/main.tavi. Both charts and @profullstack/charts are bundled aliases. The browser includes the upstream 0.3.0 ESM renderer offline. Native apps use SwiftUI Canvas, Android Canvas and Cairo with a shared C layout function. The terminal shows a compact plot and prints values. See examples/chart-input.tavi for live data. Run `tavi bench charts` to measure native layout cost for 1,024 points.

### Forms and HTML in Tavi 0.2.7

[Open the workshop form](https://tavi.pit.world/forms/) · [Edit it](https://tavi.pit.world/playground?package=form) · [Browse all HTML controls](https://tavi.pit.world/docs#forms)

~~~js
import { form, label, input, button } from "ui"
form(
  label("Email", input({type: "email", name: "email", required: true})),
  button("Review")
)
~~~

~~~sh
tavi new form my-form
cd my-form
tavi -m http-server 0 -d apps/pwa
~~~

Edit packages/shared/main.tavi and run tavi sync. The browser validates named fields and shows a local JSON preview. Set an explicit action and method for browser submission. HTML screens use WebKitGTK on Linux (Qt WebEngine on KDE), WKWebView on Apple platforms and Android WebView. The CLI emits a standalone HTML document. Use tavi install ui to update an existing project pin. Older native shells need a fresh starter.

A page in a native app uses the same web features as in a browser. `<input type="file">` opens the system's file picker. A click on `<a download="report.pdf" href="blob:...">` asks where to save the file and works for files of 50 MB. `fetch` reaches https addresses, localStorage and IndexedDB keep their data between runs, and WebAssembly works. Links to other sites, `target="_blank"` and `window.open` open the system browser. The page's origin is `https://app.tavi.invalid`, or `tavi://app` on KDE, so a server has to allow it with CORS, for example with `Access-Control-Allow-Origin: *`. Start one download per click, or wait a second between two: WebKit on GNOME and Xfce keeps only the last of several started together, and macOS and iOS use WebKit as well. `tavi sync` leaves the shells alone, so for a project made before this, run `tavi new app` in a fresh folder and copy its app.c, app.cpp or App.swift over. For Android copy AndroidManifest.xml, the assets folder, MainActivity.java and PageHost.java.

### House themes in Tavi 0.3.2

[Edit a themed page](https://tavi.pit.world/playground?package=css) · [All 27 looks and the class list](https://tavi.pit.world/docs#themes)

~~~js
import { main, h1, form, label, input, button } from "ui"
import { look, theme } from "css-tavi"

look("midnight")
main({class: "container section stack"},
  h1("Join the list"),
  form({class: "stack"},
    label("Email", input({type: "email", name: "email", required: true})),
    button("Review")))
~~~

Importing from css styles the page with the Profullstack house design system instead of Tavi's default form styles: @profullstack/css 0.6.3 with its widgets, 27 looks, light and dark themes and TV mode, plus the @profullstack/modern-css 0.2.0 classes. css, @profullstack/css and @profullstack/modern-css are bundled aliases, so tavi install css uses no network. look, theme, corners and inputMode set the page. The stylesheet is inlined with only the look the page names, about 51 KB, so the page works offline on every target that shows HTML. Run tavi info css for the list of looks.

### House footer in Tavi 0.3.3

[Settings and the webring descriptor](https://tavi.pit.world/docs#footer)

~~~js
import { main, h1 } from "ui"
import { siteFooter } from "footer-tavi"

main(h1("Field notes"))
siteFooter({site: "https://example.com/", since: 2025}, {Docs: "/docs"})
~~~

siteFooter ends the page with the Profullstack footer: your links, the house links, the webring row, the newsletter form and the copyright line. It is @profullstack/footer 0.8.0 rendered at build time from the bundled template, so the ring's verifier finds it in the page source. footer and @profullstack/footer are bundled aliases. tavi web also writes .well-known/openwebring.json for the ring.

### Server features in Tavi 0.3.4

[Routes, settings and storage](https://tavi.pit.world/docs#server-features)

~~~js
import { leaderboard } from "leaderboard-tavi"
import { throttle } from "throttle-tavi"

const text = await readText()
throttle({limit: 100}, {"/run": 20})
leaderboard({name: "Draft club"}, {Words: "Most words"})
print("Words", text.words())
~~~

A server feature is one line that turns on a house package in the API target. tavi sync copies the feature and its packages into apps/api, so the server still runs with no npm install. leaderboard is @profullstack/leaderboard 0.3.1: POST /run with a player records the printed numbers, and /leaderboard serves the boards, RSS, share cards and the embed widget, kept in SQLite under TAVI_DATA_DIR. throttle is @profullstack/throttle 0.5.2: per-caller limits on every route, answered with 429 or with an x402 offer when the gateway is configured.

### Accounts in Tavi 0.3.5

[Routes and settings](https://tavi.pit.world/docs#feature-auth)

~~~js
import { auth } from "auth-system-tavi"

const text = await readText()
auth({protect: true})
print("Words", text.words())
~~~

auth-system-tavi is @profullstack/auth-system 0.8.4 as a server feature: register, sign in, refresh, sign out, profile and password change under /auth, with bcrypt hashes in SQLite under TAVI_DATA_DIR. With protect on, POST /run needs a bearer token. A leaderboard in the same program then ranks accounts. Ports of house npm packages are named NAME-tavi (css-tavi, footer-tavi, leaderboard-tavi, throttle-tavi, auth-system-tavi); the npm name is an alias and the npm packages are unchanged.

### More house packages in Tavi 0.3.6

[Every feature, its routes and settings](https://tavi.pit.world/docs#server-features)

Each is one statement in the program and runs in the API target with no npm install. The npm package is unchanged and its name is an alias.

| Package | Statement | What it adds |
| --- | --- | --- |
| api-key-manager-tavi | `apiKeys({protect: true})` | API keys for the owner and for accounts, stored hashed, with a per-key limit |
| keys-tavi | `keys({protect: true})` | Runs gated on a Profullstack Power Key |
| redeem-credits-tavi | `credits({perRun: 1})` | Credit codes, balances and a cost per run, with 402 when short |
| webhooks-tavi | `webhooks()` | A signed run.completed event to registered endpoints, with retries and a log |
| checkout-tavi | `checkout({}, {Pro: 2900})` | A plans page that opens a CoinPay payment at the server-side price |
| contact-form-tavi | `contactForm()` | A guarded contact form that mails the owner through Resend |
| affiliates-tavi | `affiliates({invites: 3})` | Invite codes, affiliate links, first-touch claims and commission quotes |
| profile-tavi | `profile({required: "email firstName"})` | A signup profile per account, OpenProfile import, CSV for the owner |
| sealed-secrets-tavi | `vault()` | A per-account vault that stores only ciphertext |
| notifications-tavi | `notifications()` | Web Push subscriptions and sends |
| cross-promo-tavi | `promo({site: "https://example.com"})` | A block of network links in an HTML page, built in |

### UI library

[Try Draft next to its source](https://tavi.pit.world/lib#ui) or [look up each UI control](https://tavi.pit.world/docs#ui-controls). Type Hello Tavi to see 2 words and 5% progress. In the app starter, run `tavi run packages/shared/main.tavi -- --sample` to use the sample button from a terminal.

Use tavi install ui to pin the library in an existing project. The first release supports one text field, two preset actions, metrics and percentage bars. The native shells use SwiftUI on iOS and macOS, Android views, and on Linux Qt 6 for KDE, libadwaita for GNOME and GTK 3 for Xfce. The browser runs WebAssembly. The CLI reads arguments or stdin and supports --sample. For event handlers and changing state, build an HTML page with `state` in the full language.

~~~js
import { screen, textInput, metric, progressBar, sampleButton, clearButton } from "ui"

screen("Draft", "A quiet place to write. Everything stays on this device.")
const text = await textInput("Your draft")
sampleButton("Try a sample", "A short walk before breakfast always helps me find the first sentence.")
clearButton("Clear")

metric("Words", text.words())
metric("Characters", text.length)
metric("UTF-8 bytes", text.bytes().length)
progressBar("200 character goal", text.length, 200)
~~~

### c0mpute plugin

Pin the module with tavi install plugin c0mpute or [download its starter](https://tavi.pit.world/starters/c0mpute.zip).

~~~sh
tavi new c0mpute fleet
cd fleet
tavi -m c0mpute nodes --from sample.json --run main.tavi
tavi -m c0mpute nodes --run main.tavi
tavi -m c0mpute nodes --json > snapshot.json
tavi -m c0mpute nodes --from snapshot.json --tsv
tavi -m c0mpute git --help
~~~

Live snapshots use curl to read https://c0mpute.com/api/nodes without credentials. The --run option pipes normalized TSV to a local Tavi program. Each LF-terminated row holds a GPU flag (G or -), gateway flag (A or -), cores and RAM bytes. Missing quantities become zero. The counters expect exactly this format. Total workers count rows in the snapshot.

~~~js
import { workers, gpuWorkers, gateways } from "c0mpute"

const rows = await readBytes()
print("Workers", workers(rows))
print("GPU workers", gpuWorkers(rows))
print("Gateways", gateways(rows))
~~~

The git, ci, hosting, apps, storage and job subcommands forward arguments to the official c0mpute executable on PATH. They use its account settings and can incur normal network charges. Generating a starter and querying public snapshots do not submit jobs.

### Deploy and build on c0mpute

Tavi 0.2.9 adds `tavi deploy`, builds on c0mpute CI, `tavi publish`, `tavi login`, `tavi pay`, the browser extension and watch starters, and a required benchmark for every module.

~~~sh
tavi deploy --dry-run
tavi deploy main.tavi --name my-app --domain app.example.org
tavi build main.tavi --ci
~~~

`tavi deploy` builds the web app for a program and publishes that folder with `c0mpute hosting publish`. It defaults to main.tavi and names the site after tavi.json or the folder. Use --dry-run to build and print the c0mpute command without publishing. Repeat --domain for custom domains.

`tavi build FILE.tavi --ci` compiles on a c0mpute builder. The first run adds a `[ci.jobs.tavi]` job to c0mpute.toml. Commit it. After that, every `tavi build` in the project runs that job with `c0mpute ci run` and copies the result into out/. Pass --local to compile on this machine. A build inside a CI job always compiles locally. The executable is built for the builder, which is Linux in a container. A project without the job compiles locally as before. Both commands use your installed c0mpute CLI, account and builders.

### Browser extension starter

~~~sh
tavi new extension my-extension
cd my-extension && tavi sync
~~~

This creates a Manifest V3 extension for Chrome, Edge and Firefox in apps/extension. The toolbar popup runs the shared program from packages/shared/main.tavi as WebAssembly. It asks for no permissions, loads no remote code and declares that it collects no data. `tavi sync` rebuilds the program and writes manifest.json from the screen title and the version in tavi.json. Firefox 140 or newer is required. The generated README covers loading it unpacked and zipping it for the stores.

### Watch starter

~~~sh
tavi new watch my-watch
cd my-watch && tavi sync
~~~

This creates two watch apps that share packages/shared/main.tavi. apps/watch/apple is a watch-only Apple Watch app for watchOS 10 or newer, built with Xcode 15 or newer. apps/watch/wear is a standalone Wear OS app for Samsung Galaxy Watch, Google Pixel Watch and other Wear OS 3 or newer watches, built with the Android SDK, NDK and CMake. Both take input by dictation, handwriting or the on-watch keyboard and show the same metrics. Garmin watches are not covered: Connect IQ runs Monkey C only and Tavi has no Monkey C output.

### Publish to stores

~~~sh
tavi publish chrome my-extension --dry-run
tavi publish chrome my-extension
tavi publish firefox my-extension
~~~

`tavi publish` syncs the project, then uploads its package with the store's own tool. Use --dry-run first: it prints the exact command and names any credentials still missing, and uploads nothing. Chrome Web Store needs EXTENSION_ID, PUBLISHER_ID, CLIENT_ID, CLIENT_SECRET and REFRESH_TOKEN. Add --upload-only to upload a draft without publishing it. Firefox Add-ons needs WEB_EXT_API_KEY and WEB_EXT_API_SECRET. Add --unlisted to sign for self-distribution. The signed file lands in out/firefox. The tools run through npx at a pinned major version. Google Play and the App Store are not supported yet. Those uploads need your signing keys and, for Apple, a Mac.

### Sign in and pay

~~~sh
tavi login coinpay
tavi login c0mpute
tavi whoami
tavi pay setup --budget 10 --per month --max 1
tavi pay https://example.org/crawl --dry-run
tavi pay fetch https://example.org/crawl
tavi pay status
~~~

`tavi login` hands sign-in to each service's own CLI. CoinPay uses OAuth 2.1 in a browser, or a device code with --device or over SSH. c0mpute prints a code to approve on c0mpute.com. Tavi never sees a password or token. `tavi pay login` is the same as `tavi login coinpay`.

`tavi pay` makes x402 payments under a budget that holds across runs. Setup needs a CoinPay sign-in. It creates a payer key in ~/.config/tavi/pay.key and prints its address. Send USDC on Base to that address from your CoinPay wallet. An x402 payment is signed by the paying address, so only what you send there can be spent. --budget is the limit per day, per month or in total, --max caps one payment, and --pay-to and --network limit who and where it pays. `tavi pay URL` pays one offer and records it. `tavi pay fetch URL` uses a pass on file and pays only when the site asks. Once the budget is used, nothing is sent. Payments are signed by @profullstack/x402-client through npx. The budget is enforced on this machine. CoinPay does not yet hold these limits on its side.

## Start a CLI or MCP project

Use Tavi 0.2.3 or newer. Both starters are bundled and work offline. Each creates a fresh directory with main.tavi, a pinned tavi.json, a README and a .gitignore. Existing directories are left untouched.

### Build a native CLI

~~~sh
tavi new cli my-cli
cd my-cli
tavi run main.tavi -- Hello Tavi
tavi build main.tavi
./out/app --help
./out/app Hello Tavi
~~~

~~~tavi
import { readArgs, inputBytes } from "cli"

const text = await readArgs("Text: ")
print("Words", text.words())
print("Bytes", inputBytes(text))
~~~

Expect 2 words and 10 bytes. The executable joins positional arguments with single spaces. Use --input for one literal value, --file PATH for a file, or -- before leading dashes. With no arguments it reads stdin, prompting when interactive. Use tavi -m cli Hello Tavi to try the example directly. Building requires a C11 compiler. The binary runs without Tavi or Node.js.

### Serve your own MCP tools

~~~sh
tavi new mcp my-tools
cd my-tools
tavi mcp main.tavi --list
tavi mcp main.tavi --call count_words --input "Hello Tavi"
tavi mcp main.tavi
~~~

~~~tavi
import { tool, requestBytes } from "mcp"

const text = await readText()
tool("count_words", "Count words in the supplied text.", text.words())
tool("count_bytes", "Measure the UTF-8 size in bytes.", requestBytes(text))
~~~

The last command starts a local stdio server. It waits for JSON-RPC messages until stdin closes. For a client that accepts mcpServers, copy the entry from the generated mcp.json. It points to the absolute path to main.tavi. Update it after moving the project. The client must find tavi on its PATH. Run tavi mcp without a filename to expose the built-in compiler tools instead.

The server evaluates the program with WebAssembly and returns the selected result as text. Each declaration exposes one tool with its own name and description. Programs that read input accept one string named input, up to 65,536 UTF-16 code units. Constant programs accept an empty object. Only declared tools are exposed. Ordinary builds and the Playground display all results. This starter uses Node.js and stdio, with no public HTTP listener.

To add either library to an existing project, run tavi install cli mcp. To test the generated MCP starter with the optional Python MCP SDK installed, run python3 scripts/integration/mcp-client.py my-tools/mcp.json from a source checkout with the matching tavi on PATH.

## Ask for input

Save this as echo.tavi and run tavi run echo.tavi. Type a line and press Enter.

~~~tavi
const text = await readText("Your name: ")
print("Hello", text)
~~~

Omit the prompt to get the default Input prompt. A binding alone reads silently after prompting. Add print(text) to display it. In the Playground, use the Input box. Piped input and --input-file preserve all bytes, including newlines.

## Native HQTUI dashboards

### Live machine monitor

Tavi 0.2.5+ and a C11 compiler on Linux or macOS are required. This demo reads local OS counters. No network service or account is needed.

~~~sh
tavi -m hqtui stats
tavi -m hqtui stats --once
tavi -m hqtui stats --interval 0.5 --count 5
~~~

Press q, Escape or Ctrl+C to quit. Refresh intervals range from 0.1 to 60 seconds. The default is one second. A pipe or redirected output gets one snapshot unless you specify a count. You can also run tavi demo stats.

Edit the bundled Tavi program to choose your own metrics and compile a standalone monitor.

~~~sh
tavi -m hqtui stats --source > machine.tavi
tavi build machine.tavi
./out/app
~~~

The native host takes a snapshot per refresh and evaluates the Tavi program once against that snapshot. CPU is the busy percentage across logical CPUs. Memory and disk readings use GiB. Linux uses MemAvailable, while macOS estimates available memory from free and inactive pages. Disk usage includes reserved blocks on the filesystem containing the working directory. Network rates sum non-loopback interfaces in KiB/s and can include virtual interfaces. Load is the one-minute average. uptime() returns seconds. Unavailable data appears as n/a. Containers may expose host counters. Machine readings are limited to native terminal programs.

### Headline meter

~~~sh
tavi install hqtui
tavi -m hqtui
~~~

The demo asks for a headline. The short name and @profullstack/hqtui pin the same bundled module. Try this as dashboard.tavi.

~~~tavi
import { meter, progress } from "hqtui"

const text = await readText("Write a headline: ")
print("Words", text.words())
print("Character budget", meter(text.length, 40))
print("Word target", progress(text.words(), 8))
~~~

Run tavi build dashboard.tavi for a standalone executable in out/app. Direct calls to meter and progress inside print link the [HQTUI C11 core](https://hqtui.com/) into native CLI builds. Each widget computes a percentage with a positive maximum. Bars clamp at full width and the value can exceed 100%. This initial binding renders one frame per run. Use --plain to print just the underlying results, or --hqtui to show an ordinary program as a dashboard. The HQTUI_THEME environment variable selects a theme. NO_COLOR disables colour. Browser and app targets use regular result fields.

## Serve a web build

Save the first example as hello.tavi. Open the printed URL after running these commands.

```sh
tavi run hello.tavi --input 'hello world'
tavi web hello.tavi
tavi -m http-server 0 --directory out/web
```

The server tries both IPv4 and IPv6 loopback by default. Stop with Ctrl+C. Each line below is a separate way to start it.

```sh
tavi -m http-server -d out/web --bind ::1
tavi -m http-server -d out/web --proxy /api=http://127.0.0.1:3000
tavi -m http-server -d out/web --cert cert.pem --key key.pem
```

Omit the port or pass 0 to select a free port. Use the printed IPv6 URL for IPv6. Pass a specific port to require that port. Binding to :: exposes the server to the network. Serve a dedicated folder with trusted files. Keep private keys outside that folder. Static responses support GET, HEAD, conditional requests, single byte ranges and WebAssembly. Add --spa for HTML navigation fallback.

Repeat --proxy for multiple fixed HTTP or HTTPS upstreams. The longest matching path prefix wins. Paths and queries are preserved by default. Use --strip-prefix to remove the matched prefix. The default upstream timeout is 30 seconds. WebSocket upgrades and CONNECT are unsupported. See `tavi -m http-server --help`.

## x402 crawler gateway

```sh
tavi install @profullstack/x402-gateway
tavi -m http-server --x402-preview
```

Tavi 0.2.6+ serves an isolated demo when no directory is provided in preview mode. Open the printed URL and choose a pass. To serve your own app, stop the demo with Ctrl+C, substitute your filename and run the following commands. The web build creates out/web. If this directory is missing, preview mode prints a warning and serves the bundled demo. Other missing directory names fail.

```sh
tavi web main.tavi &&
tavi -m http-server -d out/web --x402-preview
```

Both the scoped name and x402-gateway pin the bundled version in tavi.json. The preview works on loopback, uses a placeholder destination, rejects payment proofs and makes no network calls for payments. Append /crawl?days=7 to the printed origin to see the 402 offer. Stop the preview with Ctrl+C.

The native and browser helpers are arithmetic for estimates. Use whole days from 1 to 30 and whole cents. The server calculates and verifies its own offers.

```tavi
import { passCents, usdcUnits } from "x402-gateway"
print("USDC units", usdcUnits(passCents(100, 7)))
```

For live sales only, set X402_SITE_URL to your canonical HTTPS origin without a trailing slash, CRAWL_PAY_TO to your receiving EVM address and COINPAY_X402_KEY to a server-side scoped key with payments:create. X402_PRICE_CENTS defaults to 100 per day. Keep secrets outside the web root and use HTTPS or a trusted TLS terminator. Run `tavi -m http-server -d out/web --x402` to enable real payments. Configuration changes require a restart.

The optional server adapter loads [@profullstack/x402-gateway](https://github.com/profullstack/x402-gateway) 0.22.0 and its keys dependency from src/vendor. It screens static files and proxy routes before forwarding, with no initial free quota for recognized training bots. The hosted checkout is disabled. Ordinary readers and some public resources are free. Crawler recognition cannot enforce access control for confidential content. Use application authentication for that. The adapter takes the IP from the socket, so behind a reverse proxy it sees the proxy address. Disable shared caching for screened paths.

## Get the source (optional)

```sh
curl -fLO https://tavi.pit.world/tavi.bundle && git clone tavi.bundle tavi && cd tavi
```

## Start on Linux

The release ZIP includes a portable static x86-64 CLI and a GTK3 desktop binary. No Node installation is needed to run either binary.

```sh
printf 'one two\n' | bin/text-stats
bin/text-stats-desktop
```

To build from source, use Node 22.18+ or 24+ and a C11 compiler. The compiler needs no package installation. The optional static build requires static libc. The default output directory is out. Use --out to select another directory. Generated projects are overwritten on export, so keep any native edits elsewhere.

```sh
./tavi check examples/text-stats.tavi
printf 'Hello world\n' | ./tavi run examples/text-stats.tavi
./tavi build examples/count.tavi --static
printf 'first\nsecond\n' | out/app
./tavi export examples/text-stats.tavi
node test.mjs
node web-test.mjs
```

## Package manager and bundled modules

The package manager is built into the CLI: `tavi search`, `tavi info`, `tavi install`, `tavi list`, `tavi remove` and `tavi publish FILE.tavi`. Pins live in tavi.json. A registry is a Git repository of NAME.tavi files, like a Homebrew tap: after `tavi login c0mpute`, `tavi publish double.tavi --to GIT_URL` commits and pushes a module, and `tavi install GIT_URL#double` or `tavi install double` (public registry) pins its commit and SHA-256 digest. See [the docs](https://tavi.pit.world/docs#modules) for the manifest format and a Cargo command map.

[Browse modules](https://tavi.pit.world/lib) or [run a package](https://tavi.pit.world/playground?package=percent). The compiler includes bytes, c0mpute, cli, geometry, hqtui, math, mcp, percent, stats, text, time, ui, units and x402-gateway. Bundled functions are available offline. Machine counters require a native target.

```js
import { percentOf } from "percent"
print("Tip", percentOf(80, 20))
```

```sh
./tavi search
./tavi search square
./tavi info percent
./tavi run modules/percent/example.tavi
./tavi install percent@0.1.0 math
./tavi install plugin text
./tavi list
./tavi remove math
```

Adding a package optionally pins its bundled version in the nearest tavi.json, starting at the working directory. When compiling, Tavi finds that file starting at the source directory and checks imported packages against the pins. Commit tavi.json with your project. Removing a pin leaves the bundled module available. Each bundled module has one version. Install any public HTTPS file with `tavi install https://example.org/double.tavi` (substitute the actual file URL). The optional word `plugin` works before a name or URL. A file named double.tavi or double/index.tavi is imported with `import { twice } from "double"` if it defines a function named twice. Public files must contain only standalone Tavi functions and fit in 64 KiB. Redirects, URL credentials, query strings and install scripts are unsupported.

Tavi pins each external URL and SHA-256 digest in tavi.json. Review the source before trusting the first install. Run `tavi install` without arguments to restore missing files from a trusted manifest. Builds work offline using .tavi/modules and verify hashes before loading. Use `tavi uninstall double` to remove the import. To change an existing digest, remove its pin first. Hosted Playground examples use bundled packages only.

Each modules/ directory contains index.tavi with independent typed functions, example.tavi and package.json with the version, input and expected results. Run `node scripts/modules.mjs` after changes and `node test.mjs` to check native and WebAssembly results. Every module also needs benchmark.json for its current version. Run `python3 bench/modules/run.py --save` after adding a module or changing its version and commit the file. `node scripts/modules.mjs --check`, which the tests run, rejects a module with no benchmark or one measured for another version. The Modules page shows each benchmark on a card that opens the full results. Division uses floating point. Avoid zero denominators for means and percentage changes.

## Targets

| Target | Build and run |
| --- | --- |
| Native CLI | The build command emits kernel.c, kernel.h and app. Use --native only for the local CPU. Default builds favor portability. |
| Linux desktop | Run out/desktop/build.sh with GTK3 installed, then run out/desktop/tavi-desktop. |
| macOS and iOS | Open out/apple/Tavi.xcodeproj in Xcode. Select a Mac or iOS simulator, then Run. Set a development team and a unique bundle ID for devices. |
| Android | Open out/android in Android Studio with Java 17, Gradle 8.9, SDK 35, NDK and CMake. Run gradle :app:assembleDebug from the project, or use Android Studio. |
| KDE, GNOME, Xfce | In an app kit, run sh apps/kde/build.sh then sh apps/kde/install.sh (or gnome, xfce). KDE needs Qt 6 and a C++ compiler, GNOME needs libadwaita 1.4+, Xfce needs the GTK 3 runtime. install.sh --remove undoes it. |
| MCP in an app kit | Point a client at node apps/mcp/server.mjs, or copy the entry from apps/mcp/mcp.json. The run tool returns every printed result. Node 22+, no packages. |
| API | In an app kit, run node apps/api/server.mjs and POST JSON with an input string to /run. GET /openapi.json describes it. Node 22+, no packages. |
| PWA | Run tavi -m http-server 0 --directory out/web and open the printed URL. Use HTTPS for remote installation. The service worker caches the program and app shell. |
| MCP | Use an absolute path to the tavi executable with argument mcp as a local stdio server. The tools tavi_check and tavi_run accept source and optional input. Execution uses WebAssembly with no host imports. |

The ZIP includes generated projects under generated/. The Apple and Android projects require their respective toolchains, testing and signing before distribution. Each native shell calls the same C interface. The web UI and native apps have one text editor and numeric output fields. The preview has no general UI layout language.

## Semantics and current limits

The full language follows TypeScript and JavaScript. Three things differ between a kernel program and a full-language one, so check them when a program outgrows the kernel: `text.length` counts Unicode characters in the kernel and UTF-16 units in JavaScript (`text.chars()` always counts characters), `.sort()` with no callback is numeric in the kernel and alphabetical in JavaScript (`sortBy(xs)` is always numeric), and in the full language two statements on one line need a semicolon. `print` shows true as 1 in both.

The rest of this section describes the kernel. A program that goes past any of these limits compiles as the full language instead.

- Use const, optional annotations, simple functions with a single return expression, +, -, *, / and parentheses. Arguments and return types can be inferred at each call. Unused function bodies are parsed but checked on use. Functions cannot capture globals or recurse.
- number means a 64-bit float. Use double-quoted JSON strings for print labels and one-byte count literals. Print accepts a number or a text value with an optional label. Up to 64 outputs.
- One top-level await readText(), await readArgs() or await readBytes() binds the host input. The browser host awaits input. Interactive readText prompts for one line and drops its line ending. Pipes, files and readBytes read to EOF. GUI hosts call it after edits. Other async code belongs to the full language.
- string assumes valid UTF-8. Its length counts Unicode code points, not grapheme clusters or JS UTF-16 units. words() separates on ASCII space and bytes 9 through 13. bytes() views the UTF-8 bytes. For arbitrary binary stdin use readBytes(). A byte buffer supports length and count(0) through count(255). Line breaks count LF bytes, including a trailing LF.
- Numeric arrays of up to 128 slots work with map, filter, reduce and the stl helpers. Records need the stl helpers, such as get, and keys known when compiling. There is no r.name access. Loop statements, mutation, ternaries and user-defined types belong to the full language. The native CLI streams eligible counts from stdin on POSIX systems and buffers other programs. 

## Benchmark results

Tavi had the lowest median in 6 of 6 tests and reached 1.59× the speed of tuned C in 2 of 6. The table shows median milliseconds on one Linux x86-64 VM with an AMD EPYC 9V74. Node.js v24.24.0, Bun 1.3.5 and Deno 2.6.3 ran the same JavaScript. Tavi ran a compiled native program. These tests measure text and byte processing. Small differences may be noise.

| Test | Rank | Tavi | Node.js | Bun | Deno | C | Tuned C | C++ | Rust | Go | .NET | Java | Python |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Tiny input | 1/12 | 0.2558 | 58.9747 | 18.4062 | 25.5190 | 0.8015 | 0.9152 | 0.9405 | 1.1817 | 0.7762 | 25.7617 | 53.6401 | 10.1947 |
| UTF-8 text | 1/12 | 1.2547 | 83.8046 | 71.4160 | 48.4893 | 3.5131 | 2.0959 | 3.6100 | 3.6640 | 5.4885 | 35.5533 | 64.2580 | 20.2770 |
| Access logs | 1/12 | 8.4192 | 157.6946 | 189.1988 | 135.4257 | 13.5524 | 11.2694 | 12.2990 | 12.3489 | 19.3588 | 42.6216 | 81.7872 | 32.4462 |
| Binary data | 1/12 | 4.3839 | 114.0481 | 118.7895 | 83.1584 | 6.9839 | 5.9088 | 6.6326 | 6.4418 | 9.2950 | 34.4052 | 71.6751 | 20.6217 |
| Line feeds | 1/12 | 0.0943 | 10.4539 | 5.8521 | 7.8716 | 0.8709 | 0.1039 | 0.4657 | 0.3970 | 0.1730 | 0.3153 | 8.1667 | 4.2954 |
| Words | 1/12 | 0.1281 | 24.5895 | 18.2276 | 25.1046 | 8.7271 | 0.1462 | 8.6706 | 0.9972 | 17.6943 | 19.9951 | 17.0680 | 65.9359 |

The first four rows include process startup, pipes, computation, output and exit. We shuffled the jobs, ran two warmup rounds and timed 15 rounds. The last two rows measure just the scan of an 8 MiB input. Each of ten processes warmed up five times and supplied nine timed samples. Both suites use one logical CPU and verify all answers. The raw samples and input digests are in bench/cli-results.json and bench/results.json.

### Running the suite

~~~sh
tavi bench
tavi bench --with-runtimes
~~~

The first command uses runtimes on PATH. The second downloads and verifies pinned Bun and Deno binaries on Linux x64, caches them and uses them only for the benchmark. Run `tavi bench js` for the separate JavaScript and TypeScript startup comparison, `tavi bench http` for loopback HTTP or `tavi bench loop` for peak memory.

From a source checkout, preserve the raw samples and evaluate the performance target with these commands.

~~~sh
python3 bench/run.py
python3 bench/cli/run.py
python3 bench/loop/run.py
python3 bench/modules/run.py
python3 bench/http/run.py
python3 bench/report.py
python3 bench/gate.py
~~~

The Linux harness uses GCC, Node and Python. Install Bun, Deno, g++, rustc, Go, a Java 21 JDK and the .NET 10 SDK for all 12 implementations. Results go to out/. The gate checks all six tasks for 1.59× throughput against C and tuned C and a lead over Rust, Go, C++, .NET, Node.js, Bun and Deno. It judges each target by its interval. It exits 1 for a miss, 2 for missing data and 3 when an interval spans its target.

The report prints each workload with its median, fastest sample, spread and a 95% bootstrap interval on the ratio. A ratio whose interval spans 1 is a tie. Scan samples from one process are resampled together. Run python3 bench/report.py bench to read the published snapshot the same way. Set TAVI_BENCH_ROUNDS to change the 10 scan rounds or 15 CLI rounds. Each run records the load average. A sample killed by a signal is retried and listed. Wrong output always stops the run.

The loop suite measures the work before a program runs, which a person or an agent repeats on every edit. It counts lines, bytes and lexical tokens for the same three commands in each language. It times a check and an optimized build of the summary command in fresh processes. It records executable size and peak memory on 8 MiB of text. It also checks 17 broken programs in bench/loop/mistakes.json and reports how many the compiler rejects and how many it reports on the line of the mistake. Lexical tokens are not model tokens. Results go to out/loop-results.json.

The module suite measures every bundled module through its own example. It reads the list, inputs and expected numbers from src/modules.mjs, so a new module needs no changes. It checks each native result, then records check, build and run time, example size, executable size and WebAssembly size. The examples read a few bytes, so run time is mostly process startup. An empty C program gives that floor. Results go to out/module-results.json.

The HTTP suite compares tavi -m http-server with a shared node:http server running on Node.js, Bun and Deno, plus optional Fastify, nginx and Caddy for a small file, a 1 MiB file and a missing file. Each server uses one worker on loopback with request logs off. By default the suite installs Fastify into out/http with npm (set TAVI_OFFLINE=1 to skip it) and skips any server that is not installed. Its load client is one Node process on the same machine, so compare ratios, not absolute numbers. Results go to out/http-results.json.

### What is optimized

Tavi emits C. Single-byte scans use 64 counters widened every 255 steps. AVX-512 word scans classify ASCII whitespace with a shuffle and compare. Tavi combines up to eight compatible counts in a single vector loop on AVX-512BW with POPCNT. A 64 KiB streaming buffer carries word boundaries across reads for programs that print direct counts or lengths. On Linux x86-64, --native builds of these filters use a static PIE entry point with direct OS reads and writes. The standard C runtime is used for other programs and as a build fallback. Use portable builds for distribution to machines with different CPU features.

The C and C++ CLI implementations use the reference buffered reader and normal system startup. Tuned C uses optimized counters in separate passes. This comparison includes differences in startup and buffering. The standalone scan tests remove both. Tavi, C and C++ use GCC with -O3 -march=native -ffp-contract=off. Rust uses optimization level 3 and the native CPU target. Managed runtimes include initialization in CLI timings.

## Publishing

Edit docs/index.html, site/docs.css and site/docs.js to update /docs. Run node scripts/docs.mjs to validate the examples and regenerate out/site/docs/index.html. The release script runs this step automatically.

Run ./release.sh from a clean Git checkout on Linux x86-64 to build out/site, including a browser editor, the PWA, a Git bundle, binaries and SHA-256 checksums. Serve the directory via localhost for development. From a bundle, run git clone tavi.bundle tavi. To create a public c0mpute remote on a machine you control, run c0mpute git install and c0mpute git init tavi --remote network --public, then git push network main. Keep your owner key private.

The c0mpute.toml file defines test and benchmark jobs. Use c0mpute ci list and c0mpute ci run on a host with a configured builder. The default Node image supports the basic comparison. The full performance gate is separate and requires the extra toolchains.

## Cookbook, website and remote MCP

The [Tavi Cookbook](cookbook/Tavi-Cookbook.md) includes 132 recipes and 132 worked exercises for Tavi 0.4.5 and later, plus five HTML examples, two chart examples and five programs for the house packages. Rebuild all four formats with python3 scripts/cookbook.py after editing the Markdown, and run it with --verify to check every listing. Read the [PDF](cookbook/Tavi-Cookbook.pdf), [EPUB](cookbook/Tavi-Cookbook.epub) or [HTML](cookbook/Tavi-Cookbook.html), or get [all formats and code](cookbook/Tavi-Cookbook.zip). Chapters 13–15 cover HQTUI dashboards, shared user interfaces for five targets, CLI and MCP tools, c0mpute and x402. Chapter 16 covers the full language: classes, modules, refinement types, property tests, effects, tasks and the model checker. Chapter 17 starts on page 273 with a field guide to starter kits, serving on a free port, IPv6, proxies, live stats, benchmarks and troubleshooting. Try this dashboard from the repository root.

~~~sh
tavi run cookbook/recipes/99a.tavi
~~~

From a source clone on Linux x86-64, run ./release.sh and then node server.mjs with Node 24. Visit http://localhost:8080. The website asks for email on download. The repository contains the full book without sign-up. Subscriber data stays outside Git. Never publish the owner kit or the private data directory.

POST /api/cookbook expects JSON with an email property and optional format (pdf, epub, html, md or zip). Keep editions together in the cookbook directory as Tavi-Cookbook followed by the format extension. The server checks format, stores one lowercase email per requestor in SQLite, and returns the selected edition directly. This does not verify inbox ownership. The default retention is 90 days, with a daily purge. DATA_DIR selects private storage. The opt-in newsletter checkbox is separate and calls the Profullstack subscription service. The optional newsletter request needs a live delivery test.

The Dockerfile expects out/site and starts the same server. Mount writable private storage at /data for the node user. The image includes the book. For c0mpute Apps the example settings are in deploy.toml. Use c0mpute apps deploy . --name tavi --port 8080 --state /data --health /healthz on an authorized Docker host with a c0mpute owner identity. Limit hosts to trusted operators when handling personal data. Keep secrets and the PDF out of the public image. Check the running app and configure the authorized pit.world alias before promoting it.

If serving the frontend separately, set TAVI_STATIC_ORIGIN on the backend to the exact HTTPS origin. Set TAVI_COOKBOOK_URL to the backend HTTPS endpoint ending in /api/cookbook and C0MPUTE_API_KEY privately, then run python3 publish.py to use the MCP cloud node. The publisher will not replace an existing name without --update. Use a dedicated domain for the web app and its service worker. Avoid placing secrets on shared gateway origins.

The hosted MCP server is https://tavi.pit.world/mcp. It needs no account: add it to a client with `claude mcp add --transport http tavi https://tavi.pit.world/mcp`. It offers tavi_check and tavi_run, limited to 120 requests a minute per address. To run your own without sign-in, set TAVI_ORIGIN (the server's public HTTPS origin) and TAVI_MCP_PUBLIC=1; TAVI_MCP_RPM changes the limit. For OAuth instead: the remote MCP resource is POST /mcp. It returns 503 until configured with TAVI_ORIGIN (public HTTPS origin without trailing slash), TAVI_ISSUER (your OAuth issuer) and TAVI_ISSUER_PEM (file containing its public RSA verification key). Register the resource with your authorization server, using the exact origin plus /mcp as audience, tavi:run scope, authorization code with PKCE and RS256 access tokens of type at+jwt. Authorization, client registration and sign-in are handled by the issuer. Rotate the pinned public key with the issuer. No keys are included. Do not pass a c0mpute account token to Tavi. Run node remote-test.mjs to check token validation with ephemeral test keys.

This preview needs production rate limiting, domain setup and an end-to-end issuer test before public operation. No hosted service or credentials are provisioned by downloading the archive.

## License

Tavi is [MIT licensed](LICENSE). Bundled third-party code keeps its own license, next to the code: src/vendor, templates/android/gradle (Apache 2.0) and site/fonts (SIL Open Font License).
