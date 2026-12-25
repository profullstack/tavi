// Android's WebView cannot save a blob: address, so a click on <a download> is answered here. PageHost.java puts this
// first in the app's own page and hands it a private message port. It then asks for the file one piece at a time.
(token => {
  const PIECE = 1 << 20
  const blobs = new Map(), files = new Map(), armed = new WeakSet(), waiting = []
  let port, last = 0
  const send = message => port ? port.postMessage(message) : waiting.push(message)
  const encode = blob => new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(',') + 1))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
  async function answer({ data }) {
    const { id, at } = JSON.parse(data), blob = files.get(id)
    if (at < 0 || !blob) return files.delete(id)
    try { send(id + ' ' + await encode(blob.slice(at, at + PIECE))) }
    catch (error) { console.error(error); files.delete(id); send(JSON.stringify({ failed: id })) }
  }
  // Only the app knows the token, so a frame from another site cannot pose as it.
  addEventListener('message', function take(e) {
    if (e.data !== token || !e.ports[0]) return
    e.stopImmediatePropagation()
    port = e.ports[0]
    port.onmessage = answer
    waiting.splice(0).forEach(send)
  }, true)

  // Pages often revoke the address right after the click, so remember the blob behind it until then.
  const { createObjectURL, revokeObjectURL } = URL
  URL.createObjectURL = source => {
    const url = createObjectURL.call(URL, source)
    if (source instanceof Blob) blobs.set(url, source)
    return url
  }
  URL.revokeObjectURL = url => { blobs.delete(String(url)); revokeObjectURL.call(URL, url) }

  async function save(name, href) {
    try {
      const blob = blobs.get(href) ?? await (await fetch(href)).blob(), id = ++last
      files.set(id, blob)
      send(JSON.stringify({ save: id, name, type: blob.type, size: blob.size }))
    } catch (error) { console.error(error) }
  }
  // Added during the click, so it runs after the page's own handlers on the link. They may set the address or cancel.
  function arm(link) {
    if (!(link instanceof HTMLAnchorElement) || !link.hasAttribute('download') || armed.has(link)) return
    armed.add(link)
    link.addEventListener('click', e => {
      armed.delete(link)
      if (e.defaultPrevented || !/^(blob|data):/.test(link.href)) return
      e.preventDefault()
      save(link.download, link.href)
    }, { once: true })
  }
  addEventListener('click', e => arm(e.composedPath().find(el => el.localName === 'a')), true)
  // A link that is not in the page has no path through the window.
  const { click } = HTMLElement.prototype, { dispatchEvent } = EventTarget.prototype
  HTMLElement.prototype.click = function () {
    if (!this.isConnected) arm(this)
    return click.call(this)
  }
  EventTarget.prototype.dispatchEvent = function (event) {
    if (event?.type === 'click' && this instanceof HTMLAnchorElement && !this.isConnected) arm(this)
    return dispatchEvent.call(this, event)
  }
})('__TOKEN__')
