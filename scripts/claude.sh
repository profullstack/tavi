#!/bin/sh
# Install the Tavi preview and register a local, user-scoped MCP server.
tavi_claude() (
  set -eu
  command -v claude >/dev/null || { echo 'Install Claude Code or use the tavi-next mcp command with your client.' >&2; exit 1; }
  umask 077
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  curl -fsSL --proto '=https' --proto-redir '=https' https://tavi.pit.world/next/install.sh -o "$tmp/install.sh"
  sh "$tmp/install.sh"
  cmd="$HOME/.local/bin/tavi-next"
  printf '%s\n' '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"tavi_run","arguments":{"source":"print([1,2,2].uniq().sum())"}}}' | "$cmd" mcp > "$tmp/reply"
  node -e 'if(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).result.content[0].text!=="3")process.exit(1)' "$tmp/reply"
  if claude mcp get tavi-next > "$tmp/existing" 2>/dev/null; then
    echo "Existing tavi-next registration left in place. Inspect it with claude mcp get tavi-next."
    exit 0
  fi
  claude mcp add --transport stdio --scope user tavi-next -- "$cmd" mcp
  echo 'Open Claude Code and run /mcp to confirm tavi-next is connected.'
)
tavi_claude
