import SwiftUI
import WebKit

// Safari's Web Inspector can attach to the page of a debug build. Release builds stay closed.
func inspectable(_ view: WKWebView) {
    #if DEBUG
    if #available(iOS 16.4, macOS 13.3, *) { view.isInspectable = true }
    #endif
}

#if os(iOS)
struct HTMLScreen: UIViewRepresentable {
    func makeUIView(context: Context) -> WKWebView {
        let view = WKWebView()
        inspectable(view)
        view.loadHTMLString(String(cString: tavi_html()), baseURL: nil)
        return view
    }
    func updateUIView(_ view: WKWebView, context: Context) {}
}
#else
struct HTMLScreen: NSViewRepresentable {
    func makeNSView(context: Context) -> WKWebView {
        let view = WKWebView()
        inspectable(view)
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
