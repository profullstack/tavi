# Tavi development and delivery

The CLI is the executable file ./tavi in this checkout. Run ./tavi --version and node test.mjs from the repository root. Node 24, a C11 compiler and Python 3 are recommended. No npm install is needed. Edit modules/ and refresh module benchmarks with python3 bench/modules/run.py --save and check the catalog with node scripts/modules.mjs --check. Keep native, WebAssembly and MCP behavior aligned.

For a local MCP server, run ./tavi mcp. In Claude Code, register the clone once with the following command.

```sh
claude mcp add --transport stdio --scope user tavi -- "$PWD/tavi" mcp
```

For a single-command setup, use curl -fsSL https://tavi.pit.world/claude.sh | sh. It installs tavi and registers the local server at user scope. Other MCP clients can launch $HOME/.local/bin/tavi with the argument mcp. The ChatGPT plugin uses its own managed authentication.

## JavaScript and TypeScript

Run trusted scripts with ./tavi run FILE. Use ./tavi check FILE.ts for strict defaults. Create a device project with ./tavi new ts field-notes or ./tavi new js field-notes. The shared source is packages/shared/main.ts or main.js. Edit that file and run tavi sync from the project. Static tavi: imports opt into the portable grammar. In local MCP calls, set language to ts or js for portable entries only. Keep general scripts outside the agent's WebAssembly tool. Use tavi bench js to compare process times.

## The full language

A .tavi file that does not fit the kernel in src/compiler.mjs compiles as TypeScript through src/full.mjs. The runtime and packages are in src/full, the engine for native executables is src/vendor/quickjs (unmodified). Use tavi check FILE for types, tavi test for test() blocks, and tavi check FILE --effects for the services each function reaches. Change the kernel and the full language together when a package function changes: scripts/full-test.mjs checks that both export the same names. The full-language build tests need the cached tools from tavi setup js.

## Move a release between machines

Work from a complete clone. Commit changes, review the history for secrets, and run the following command. The output directory must be new.

```sh
sh scripts/agent-release.sh --bundle-only --output /tmp/tavi-handoff
```

Transfer tavi.bundle and SHA256SUMS through a trusted channel. The bundle includes the complete branch and history. The receiver can run git clone /path/to/tavi.bundle tavi without access to the sending machine. Compare git rev-parse HEAD with COMMIT. For a smaller transfer from a repository that lacks these scripts, run git format-patch --stdout BASE..HEAD > /tmp/tavi-changes.mbox with the actual base commit.

## Build and run independently

On x86-64 Linux, install Node 24, Git, a C11 toolchain, Python 3, zip, GTK 3 and Cairo. The builder runs the release tests in an isolated clone and assembles a Docker context. Only build trusted, reviewed revisions. To apply an existing patch series, append --ref BASE --patches /absolute/path/to/patch-directory-or-mbox. On conflicts, the original branch remains untouched.

```sh
sh scripts/agent-release.sh --output /tmp/tavi-release
cd /tmp/tavi-release
sha256sum -c SHA256SUMS
mkdir server && tar xzf tavi-server.tar.gz -C server
docker build -t "tavi:$(cat COMMIT)" server
docker run --rm -p 127.0.0.1::8080 -v tavi-data:/data --name tavi-preview "tavi:$(cat COMMIT)"
```

Use docker port tavi-preview 8080 in another terminal for the assigned port. For an authorized remote Docker host, set DOCKER_HOST=ssh://your-host before the Docker commands. The server includes the Playground, docs, catalog and cookbook form. /mcp on the standalone server requires the OAuth settings in README.md. Keep the data volume private. The installer defaults to tavi.pit.world. To serve downloads from a different domain, set TAVI_RELEASE_ORIGIN to your HTTPS origin before running the release builder.

The public /tavi.git endpoint is a read-only mirror. Set up a separate, authorized writable Git remote for collaboration. The builder never changes DNS, deploys to the public domain, or pushes to a remote. Only the account's deployment service can promote a build to the managed site.
