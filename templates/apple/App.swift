import SwiftUI
import WebKit

// Safari's Web Inspector can attach to the page of a debug build. Release builds stay closed.
func inspectable(_ view: WKWebView) {
    #if DEBUG
    if #available(iOS 16.4, macOS 13.3, *) { view.isInspectable = true }
    #endif
}

// The page has a fixed secure origin of its own. Nothing is fetched from it: .invalid never resolves.
private let home = URL(string: "https://app.tavi.invalid/")!

// What a browser does around a page: other sites, new windows, the file picker and saved files.
final class PageHost: NSObject, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    private weak var view: WKWebView?
    private var loading = false, posting = false
    private var saving: [ObjectIdentifier: URL] = [:]
    private var ready: [URL] = []
    private var asking = false
    #if os(iOS)
    fileprivate var exported: URL?
    #endif

    func makeView() -> WKWebView {
        let config = WKWebViewConfiguration()
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        let view = WKWebView(frame: .zero, configuration: config)
        inspectable(view)
        view.navigationDelegate = self
        view.uiDelegate = self
        self.view = view
        load(home)
        return view
    }
    private func load(_ url: URL) {
        loading = true
        view?.loadHTMLString(String(cString: tavi_html()), baseURL: url)
    }
    // Only these schemes ever leave the app.
    private func openOutside(_ url: URL) {
        guard ["https", "http", "mailto", "tel"].contains(url.scheme?.lowercased() ?? "") else { return }
        #if os(iOS)
        UIApplication.shared.open(url)
        #else
        NSWorkspace.shared.open(url)
        #endif
    }

    func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        let web = url.scheme == "https" || url.scheme == "http"
        if action.shouldPerformDownload && !web { return decisionHandler(.download) }
        // A new window goes to createWebViewWith. Frames may show other sites.
        guard let frame = action.targetFrame else { return decisionHandler(.allow) }
        if !frame.isMainFrame && web { return decisionHandler(.allow) }
        if web && url.host == home.host {
            // The page lives in this program, so a reload or a form without an action loads it again from here.
            if loading || (url.fragment != nil && action.navigationType != .reload) { return decisionHandler(.allow) }
            decisionHandler(.cancel)
            if url.path.isEmpty || url.path == "/" { load(url) }
            return
        }
        // The app's window does not show other sites, except to answer a form the page posted.
        if web && (posting || action.request.httpMethod == "POST") { posting = true; return decisionHandler(.allow) }
        if ["about", "blob", "data"].contains(url.scheme ?? "") { return decisionHandler(.allow) }
        decisionHandler(.cancel)
        openOutside(url)
    }
    func webView(_ view: WKWebView, didCommit navigation: WKNavigation!) { loading = false }
    func webView(_ view: WKWebView, didFinish navigation: WKNavigation!) { posting = false }
    func webView(_ view: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { posting = false }
    func webView(_ view: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { loading = false; posting = false }
    func webViewWebContentProcessDidTerminate(_ view: WKWebView) { load(home) }
    func webView(_ view: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url, url.host != home.host { openOutside(url) }
        return nil
    }
    #if os(macOS)
    // iOS has a picker of its own for a file input.
    func webView(_ view: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.canChooseFiles = true
        panel.begin { completionHandler($0 == .OK ? panel.urls : nil) }
    }
    #endif

    // A download goes to a folder of its own first. Then the person chooses where the file goes.
    func webView(_ view: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ view: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        do { try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true) }
        catch { completionHandler(nil); return failed(error) }
        let file = folder.appendingPathComponent(PageHost.fileName(suggestedFilename), isDirectory: false)
        saving[ObjectIdentifier(download)] = file
        completionHandler(file)
    }
    func downloadDidFinish(_ download: WKDownload) {
        guard let file = saving.removeValue(forKey: ObjectIdentifier(download)) else { return }
        ready.append(file)
        askNext()
    }
    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        if let file = saving.removeValue(forKey: ObjectIdentifier(download)) { discard(file) }
        failed(error)
    }
    // A name from the page is only a suggestion for the last part of the path.
    static func fileName(_ name: String) -> String {
        let last = name.split(whereSeparator: { $0 == "/" || $0 == "\\" }).last.map(String.init) ?? ""
        let clean = String(last.map { $0.unicodeScalars.allSatisfy { $0.value >= 32 && $0.value != 127 } ? $0 : "_" })
        return ["", ".", ".."].contains(clean) ? "download" : clean
    }
    private func discard(_ file: URL) { try? FileManager.default.removeItem(at: file.deletingLastPathComponent()) }
    fileprivate func saved(_ file: URL) { discard(file); asking = false; askNext() }

    #if os(iOS)
    private var top: UIViewController? {
        var at = view?.window?.rootViewController
        while let next = at?.presentedViewController { at = next }
        return at
    }
    private func askNext() {
        guard !asking, let file = ready.first, let top else { return }
        ready.removeFirst()
        asking = true
        let picker = UIDocumentPickerViewController(forExporting: [file], asCopy: true)
        picker.delegate = self
        exported = file
        top.present(picker, animated: true)
    }
    private func failed(_ error: Error) {
        let alert = UIAlertController(title: "The file was not saved", message: error.localizedDescription, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default))
        top?.present(alert, animated: true)
    }
    #else
    private func askNext() {
        guard !asking, let file = ready.first else { return }
        ready.removeFirst()
        asking = true
        let panel = NSSavePanel()
        panel.nameFieldStringValue = file.lastPathComponent
        panel.begin { [self] answer in
            if answer == .OK, let place = panel.url {
                do { try PageHost.move(file, to: place) } catch { failed(error) }
            }
            saved(file)
        }
    }
    // The panel has already asked about replacing a file. The old one stays until the new one is complete.
    private static func move(_ file: URL, to place: URL) throws {
        let files = FileManager.default
        guard files.fileExists(atPath: place.path) else { return try files.moveItem(at: file, to: place) }
        let folder = try files.url(for: .itemReplacementDirectory, in: .userDomainMask, appropriateFor: place, create: true)
        defer { try? files.removeItem(at: folder) }
        let next = folder.appendingPathComponent(place.lastPathComponent)
        try files.moveItem(at: file, to: next)
        _ = try files.replaceItemAt(place, withItemAt: next)
    }
    private func failed(_ error: Error) {
        let alert = NSAlert()
        alert.messageText = "The file was not saved"
        alert.informativeText = error.localizedDescription
        alert.runModal()
    }
    #endif
}

#if os(iOS)
extension PageHost: UIDocumentPickerDelegate {
    // The picker closes itself. The next one waits until it is gone.
    private func closed(_ picker: UIDocumentPickerViewController) {
        guard let file = exported else { return }
        exported = nil
        picker.dismiss(animated: true)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { self.saved(file) }
    }
    func documentPicker(_ picker: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) { closed(picker) }
    func documentPickerWasCancelled(_ picker: UIDocumentPickerViewController) { closed(picker) }
}
struct HTMLScreen: UIViewRepresentable {
    func makeCoordinator() -> PageHost { PageHost() }
    func makeUIView(context: Context) -> WKWebView { context.coordinator.makeView() }
    func updateUIView(_ view: WKWebView, context: Context) {}
}
#else
struct HTMLScreen: NSViewRepresentable {
    func makeCoordinator() -> PageHost { PageHost() }
    func makeNSView(context: Context) -> WKWebView { context.coordinator.makeView() }
    func updateNSView(_ view: WKWebView, context: Context) {}
}
#endif


@main
struct TaviApp: App {
    var body: some Scene {
        WindowGroup {
            if tavi_html().pointee != 0 { HTMLScreen() }
            else { ContentView() }
        }
    }
}
struct ContentView: View {
    @State private var text = ""
    private var values: [Double] {
        var result = Array(repeating: 0.0, count: Int(tavi_values()))
        guard !result.isEmpty else { return [] }
        Array(text.utf8).withUnsafeBufferPointer { bytes in
            tavi_eval(bytes.baseAddress, bytes.count, &result)
        }
        return result
    }
    var body: some View {
        let result = values
        let action = String(cString: tavi_ui_action())
        let clear = String(cString: tavi_ui_clear())
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text(String(cString: tavi_ui_title())).font(.largeTitle.bold())
                Text(String(cString: tavi_ui_subtitle())).foregroundStyle(.secondary)
                if tavi_has_input() != 0 {
                Text(String(cString: tavi_ui_input())).font(.headline)
                TextEditor(text: $text).font(.body).padding(8).frame(height: 180)
                    .overlay(RoundedRectangle(cornerRadius: 10).stroke(.gray.opacity(0.35)))
                    .accessibilityLabel(String(cString: tavi_ui_input()))
                HStack {
                    if !action.isEmpty {
                        Button(action) { text = String(cString: tavi_ui_sample()) }.buttonStyle(.borderedProminent)
                    }
                    if !clear.isEmpty { Button(clear) { text = "" }.buttonStyle(.bordered) }
                }
                }
                ForEach(0..<Int(tavi_charts()), id: \.self) { i in
                    NativePlot(index: Int32(i), values: result)
                }
                ForEach(0..<Int(tavi_fields()), id: \.self) { i in
                    let bar = tavi_widget(Int32(i)) == 3
                    let label = String(cString: tavi_label(Int32(i)))
                    HStack {
                        Text(label)
                        Spacer()
                        if tavi_is_text(Int32(i)) != 0 { Text(text) }
                        else {
                            Text(result[i].formatted(.number.precision(.fractionLength(0...2))) + (bar ? "%" : ""))
                                .bold().monospacedDigit()
                        }
                    }
                    if bar {
                        ProgressView(value: min(100, max(0, result[i])), total: 100).accessibilityLabel(label)
                    }
                }
            }.padding(24)
        }.frame(minWidth: 280, minHeight: 360)
    }
}

struct NativePlot: View {
    let index: Int32
    let values: [Double]
    private let colors: [Color] = [.teal, .indigo, .orange, .blue, .pink, .yellow, .green]
    private func geometry(_ n: Int) -> [Double] {
        var data = Array(repeating: 0.0, count: n*2+1)
        values.withUnsafeBufferPointer { out in
            tavi_chart_layout(index, out.baseAddress, &data)
        }
        return data
    }
    var body: some View {
        let n = Int(tavi_chart_size(index))
        let kind = Int(tavi_chart_type(index))
        let data = geometry(n)
        let title = String(cString: tavi_chart_title(index))
        let summary = (0..<min(n,24)).map { j in
            let label = String(cString: tavi_chart_label(index, Int32(j)))
            return (label.isEmpty ? "" : label + " ") + data[j].formatted()
        }.joined(separator: " · ") + (n > 24 ? " …" : "")
        VStack(alignment: .leading, spacing: 8) {
            Text(title).font(.headline)
            Canvas { context, size in
                let w = max(1, size.width - 12), h = max(1, size.height - 12)
                let zero = 6 + h * CGFloat(1-data[2*n])
                let center = CGPoint(x: size.width/2, y: size.height/2)
                let radius = min(w,h)/2
                let ink = GraphicsContext.Shading.color(colors[0])
                if kind == 4 || kind == 5 {
                    var start = -90.0
                    for j in 0..<n {
                        let end = 360 * data[n+j] - 90
                        if end <= start { continue }
                        var arc = Path()
                        if kind == 4 { arc.move(to: center) }
                        arc.addArc(center: center, radius: kind == 5 ? radius * 0.8 : radius,
                                   startAngle: .degrees(start), endAngle: .degrees(end), clockwise: false)
                        let shade = GraphicsContext.Shading.color(colors[j % colors.count])
                        if kind == 5 { context.stroke(arc, with: shade, lineWidth: radius*0.4) }
                        else { context.fill(arc, with: shade) }
                        start = end
                    }
                    return
                }
                var axis = Path()
                axis.move(to: CGPoint(x: 6, y: zero))
                axis.addLine(to: CGPoint(x: 6+w, y: zero))
                context.stroke(axis, with: .color(.secondary.opacity(0.35)))
                var line = Path()
                for j in 0..<n {
                    let x = n == 1 ? center.x : 6 + w*CGFloat(j)/CGFloat(n-1)
                    let y = 6 + h*CGFloat(1-data[n+j])
                    if kind == 2 {
                        let step = w/CGFloat(n)
                        let rect = CGRect(x: 6 + step*(CGFloat(j)+0.14), y: min(y,zero),
                                          width: step*0.72, height: abs(zero-y))
                        context.fill(Path(rect), with: ink)
                        continue
                    }
                    if kind != 3 {
                        if j == 0 { line.move(to: CGPoint(x:x,y:y)) }
                        else { line.addLine(to: CGPoint(x:x,y:y)) }
                    }
                    if kind == 3 || n == 1 || (kind != 6 && n < 32) {
                        context.fill(Path(ellipseIn:CGRect(x:x-3,y:y-3,width:6,height:6)), with: ink)
                    }
                }
                if kind == 1 {
                    var fill = line
                    fill.addLine(to: CGPoint(x:6+w,y:zero))
                    fill.addLine(to: CGPoint(x:6,y:zero))
                    context.fill(fill, with: .color(colors[0].opacity(0.2)))
                }
                if kind != 2 && kind != 3 { context.stroke(line, with:ink, lineWidth:2.5) }
            }
            .frame(height: kind == 6 ? 60 : 180)
            .accessibilityHidden(true)
            Text(summary).font(.caption).monospacedDigit().textSelection(.enabled)
        }
    }
}
