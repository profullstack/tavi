import SwiftUI

// Apple Watch app. The same kernel.c as every other target does the work.
@main
struct TaviWatchApp: App {
    var body: some Scene {
        WindowGroup { ContentView() }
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
            VStack(alignment: .leading, spacing: 8) {
                Text(String(cString: tavi_ui_title())).font(.headline)
                // Dictation, Scribble or the keyboard fill this field on the watch.
                TextField(String(cString: tavi_ui_input()), text: $text)
                HStack {
                    if !action.isEmpty {
                        Button(action) { text = String(cString: tavi_ui_sample()) }.buttonStyle(.borderedProminent)
                    }
                    if !clear.isEmpty { Button(clear) { text = "" }.buttonStyle(.bordered) }
                }.font(.footnote)
                ForEach(result.indices, id: \.self) { i in
                    let bar = tavi_widget(Int32(i)) == 3
                    let label = String(cString: tavi_label(Int32(i)))
                    HStack {
                        Text(label).font(.footnote).foregroundStyle(.secondary)
                        Spacer()
                        if tavi_is_text(Int32(i)) != 0 { Text(text).lineLimit(2) }
                        else {
                            Text(result[i].formatted(.number.precision(.fractionLength(0...2))) + (bar ? "%" : ""))
                                .bold().monospacedDigit()
                        }
                    }
                    if bar {
                        ProgressView(value: min(100, max(0, result[i])), total: 100).accessibilityLabel(label)
                    }
                }
            }.padding(.horizontal, 4)
        }
    }
}
