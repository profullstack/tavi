# Tavi 0.1

Write small, typed programs with familiar JavaScript syntax. Compile to a native executable or an import-free WebAssembly module. This is an experimental language for single-input numeric and text utilities.

```js
function lineBreaks(text: string): number {
  return text.bytes().count("\n")
}

const text = await readText()
print("Words", text.words())
print("Line breaks", lineBreaks(text))
```

## Start on Linux

The release ZIP includes a portable static x86-64 CLI and a GTK3 desktop binary. No Node installation is needed to run either binary.

```sh
printf 'one two\n' | bin/text-stats
bin/text-stats-desktop
```

To build from source, use Node 22.18+ or 24+ and a C11 compiler. The compiler has no npm dependencies. The optional static build requires static libc. The default output directory is out. Use --out to select another directory. Generated projects are overwritten on export, so keep any native edits elsewhere.

```sh
./tavi check examples/text-stats.tavi
printf 'Hello world\n' | ./tavi run examples/text-stats.tavi
./tavi build examples/count.tavi --static
printf 'first\nsecond\n' | out/app
./tavi export examples/text-stats.tavi
node test.mjs
node web-test.mjs
```

## Targets

| Target | Build and run |
| --- | --- |
| Native CLI | The build command emits kernel.c, kernel.h and app. Use --native only for the local CPU. Default builds favor portability. |
| Linux desktop | Run out/desktop/build.sh with GTK3 installed, then run out/desktop/tavi-desktop. |
| macOS and iOS | Open out/apple/Tavi.xcodeproj in Xcode. Select a Mac or iOS simulator, then Run. Set a development team and a unique bundle ID for devices. |
| Android | Open out/android in Android Studio with Java 17, Gradle 8.9, SDK 35, NDK and CMake. Run gradle :app:assembleDebug from the project, or use Android Studio. |
| PWA | Run python3 -m http.server 8080 --directory out/web and open http://localhost:8080. Use HTTPS for remote installation. The service worker caches the program and app shell. |
| MCP | Use an absolute path to the tavi executable with argument mcp as a local stdio server. The tools tavi_check and tavi_run accept source and optional input. Execution uses WebAssembly with no host imports. |

The ZIP includes generated projects under generated/. The Apple and Android projects require their respective toolchains, testing and signing before distribution. Each native shell calls the same C interface. The web UI and native apps have one text editor and numeric output fields. The preview has no general UI layout language.

## Semantics and current limits

- Use const, optional annotations, simple functions with a single return expression, +, -, *, / and parentheses. Arguments and return types can be inferred at each call. Unused function bodies are parsed but checked on use. Functions cannot capture globals or recurse.
- number means a 64-bit float. Use double-quoted JSON strings for print labels and one-byte count literals. Print takes a number with an optional label. Up to 64 outputs.
- One top-level await readText() or await readBytes() binds the host input. The browser host awaits input. Native CLI reads standard input into memory until EOF and calls the generated computation synchronously. GUI hosts call it after edits. No general promises, arbitrary async functions, networking, or concurrent tasks yet.
- string assumes valid UTF-8. Its length counts Unicode code points, not grapheme clusters or JS UTF-16 units. words() separates on ASCII space and bytes 9 through 13. bytes() views the UTF-8 bytes. For arbitrary binary stdin use readBytes(). A byte buffer supports length and count(0) through count(255). Line breaks count LF bytes, including a trailing LF.
- No arbitrary JS, imports, mutation, loops, collections, user-defined types or garbage collector. The native CLI buffers the whole input. The browser is for small interactive examples. Avoid untrusted or extremely large programs.

## Benchmark results

The table gives Tavi throughput divided by the listed implementation's throughput. Values above 1 favor Tavi. The target is 1.59× against C and more than 1× against Rust, Go and .NET. The tuned C baseline misses the target on both tasks.

| Implementation | LF count | Word count |
| --- | ---: | ---: |
| C loop | 9.00× | 66.56× |
| C++ | 5.22× | 62.10× |
| Rust | 4.38× | 7.31× |
| Go | 2.10× | 131.57× |
| .NET | 3.29× | 145.52× |
| Tuned C | 1.21× | 1.00× |
| Java | 133.00× | 126.44× |
| Node.js | 120.06× | 171.77× |
| Python | 50.50× | 505.51× |

Measured on one Linux x86-64 VM reporting AMD EPYC 9V74. Three randomized process rounds on one logical CPU, five warmups and nine timed repetitions per process, 8 MiB repeated ASCII corpus. The median covers 27 warm-cache scans per implementation, excluding I/O, compilation, startup and UI. The harness checks every output. Virtualized clock and cache effects matter. Treat tiny differences as ties. The raw samples, corpus hash, commands and versions are in bench/results.json and bench/run.py.

Tavi emits C. For counting one byte it uses 64 small counters that widen every 255 steps. For words it counts whitespace transitions using vector masks when compiled for AVX2 or AVX-512. GCC compiles the native benchmark with -O3 -march=native. The portable binaries can be slower. Tuned C uses AVX-512 and population counts. C++ uses std::count for bytes. Go and .NET use library byte counts. Rust uses a native optimized iterator. Java, JavaScript and most word baselines use loops. Python splits into a list, adding allocations. This compares specific programs, not the performance limits of languages, UI, servers, I/O or complete applications.

```sh
python3 bench/run.py
python3 bench/gate.py
```

The Linux harness needs GCC, Node and Python. Install g++, rustc, Go, a Java 21 JDK and the .NET 10 SDK for the full matrix. The gate exits 1 on a missed performance target and 2 when required data is missing. Fresh results go to out/results.json. The published report uses a fixed snapshot and is not overwritten by a local run.

## Publishing

Run ./release.sh from a clean Git checkout on Linux x86-64 to build out/site, including a browser editor, the PWA, a Git bundle, binaries and SHA-256 checksums. Serve the directory via localhost for development. From a bundle, run git clone tavi.bundle tavi. To create a public c0mpute remote on a machine you control, run c0mpute git install and c0mpute git init tavi --remote network --public, then git push network main. Keep your owner key private.

The c0mpute.toml file defines test and benchmark jobs. Use c0mpute ci list and c0mpute ci run on a host with a configured builder. The default Node image supports the basic comparison. The full performance gate is separate and requires the extra toolchains. The deployment command is python3 publish.py after setting C0MPUTE_API_KEY. It uses only the free cloud MCP node and refuses to replace a site unless --update is supplied. A pit.world alias requires its own registry authorization.
