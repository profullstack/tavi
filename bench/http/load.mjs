// Keep-alive HTTP/1.1 load client with no dependencies. Prints one JSON line.
//   node bench/http/load.mjs PORT PATH CONNECTIONS SECONDS STATUS [BYTES]
// Every response is checked for its status and, when BYTES is given, its length.
import net from 'node:net'
const [port, path, connections, seconds, status, length = '-1'] = process.argv.slice(2)
const request = 'GET ' + path + ' HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n'
const last = Buffer.from('0\r\n\r\n'), end7 = Buffer.from('\r\n0\r\n\r\n')
const latencies = []
let bytes = 0, open = Number(connections)
const began = performance.now(), deadline = began + Number(seconds) * 1000
function fail(message) { console.error(message); process.exit(1) }
function finish() {
  if (--open) return
  const elapsed = (performance.now() - began) / 1000
  latencies.sort((a, b) => a - b)
  const at = q => latencies[Math.min(latencies.length - 1, Math.floor(q * latencies.length))]
  console.log(JSON.stringify({requests: latencies.length, seconds: elapsed, rps: latencies.length / elapsed,
    mib_per_second: bytes / elapsed / 1048576, p50_ms: at(.5), p99_ms: at(.99)}))
}
for (let i = 0; i < open; i++) {
  const socket = net.connect(Number(port), '127.0.0.1')
  let head = Buffer.alloc(0), body = -1, start = 0, chunked = false
  const send = () => { start = performance.now(); socket.write(request) }
  socket.setNoDelay(true)
  socket.on('connect', send)
  socket.on('error', e => fail('Connection failed: ' + e.message))
  socket.on('close', finish)
  socket.on('data', chunk => {
    for (;;) {
      if (body < 0) {
        if (!chunk.length) return
        head = head.length ? Buffer.concat([head, chunk]) : chunk
        const end = head.indexOf('\r\n\r\n')
        if (end < 0) return
        const text = head.latin1Slice(0, end), size = /\r\ncontent-length: *(\d+)/i.exec(text)
        if (text.slice(9, 12) !== status) fail('Expected status ' + status + ', got ' + text.slice(0, 15))
        chunked = !size && /\r\ntransfer-encoding: *chunked/i.test(text)
        if (!size && !chunked) fail('Response has neither Content-Length nor chunked encoding')
        if (length !== '-1' && size?.[1] !== length) fail('Expected ' + length + ' bytes, got ' + (size?.[1] ?? 'a chunked body'))
        body = chunked ? Infinity : Number(size[1])
        chunk = head.subarray(end + 4)
        head = Buffer.alloc(0)
      }
      if (chunked) {
        // Small bodies only: keep the encoded body until its final empty chunk arrives.
        head = Buffer.concat([head, chunk])
        if (head.length > 65536) fail('Chunked body too large for this client')
        if (!head.equals(last) && !head.subarray(-7).equals(end7)) return
        bytes += head.length
        chunk = head = Buffer.alloc(0)
        body = 0
      }
      const take = Math.min(body, chunk.length)
      body -= take
      bytes += take
      chunk = chunk.subarray(take)
      if (body) return
      latencies.push(performance.now() - start)
      body = -1
      if (performance.now() >= deadline) { socket.end(); return }
      send()
    }
  })
}
