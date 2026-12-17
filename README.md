# Tavi

A small, typed experiment in readable native software. The compiler accepts a subset of JavaScript-style syntax and emits C11 for native programs and WebAssembly for the web.

```js
const text = await readText()
print("Words", text.words())
print("Line breaks", text.bytes().count("\n"))
```

With Node 22+ and a C compiler, run these from the project root.

```sh
./tavi build examples/text-stats.tavi --static
printf 'hello world\n' | out/app
node test.mjs
```

The static option targets Linux with static libc installed. The compiler needs Node. The output executable runs independently. This is a prototype. A 1.59× throughput target is a per-workload test, never a general performance guarantee.
