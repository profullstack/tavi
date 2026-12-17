import SwiftUI
import WebKit

#if os(iOS)
struct HTMLScreen: UIViewRepresentable {
    func makeUIView(context: Context) -> WKWebView {
        let view = WKWebView()
        view.loadHTMLString(String(cString: tavi_html()), baseURL: nil)
        return view
    }
    func updateUIView(_ view: WKWebView, context: Context) {}
}
#else
struct HTMLScreen: NSViewRepresentable {
    func makeNSView(context: Context) -> WKWebView {
        let view = WKWebView()
        view.loadHTMLString(String(cString: tavi_html()), baseURL: nil)
        return view
    }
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
        var result = Array(repeating: 0.0, count: Int(tavi_fields()))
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
                ForEach(result.indices, id: \.self) { i in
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
