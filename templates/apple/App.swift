import SwiftUI

@main
struct TaviApp: App {
    var body: some Scene {
        WindowGroup { ContentView() }
    }
}
struct ContentView: View {
    @State private var text = ""
    private var values: [Double] {
        var results = Array(repeating: 0.0, count: Int(tavi_fields()))
        Array(text.utf8).withUnsafeBufferPointer { bytes in
            if !results.isEmpty { tavi_eval(bytes.baseAddress, bytes.count, &results) }
        }
        return results
    }
    var body: some View {
        let result = values
        VStack(alignment: .leading, spacing: 16) {
            Text("Tavi").font(.largeTitle.bold())
            Text("Type or paste text to calculate locally").foregroundStyle(.secondary)
            TextEditor(text: $text)
                .font(.body)
                .padding(6)
                .overlay(RoundedRectangle(cornerRadius: 10).stroke(.gray.opacity(0.35)))
                .frame(minHeight: 100)
            ScrollView {
                VStack(spacing: 14) {
                    ForEach(result.indices, id: \.self) { i in
                        HStack {
                            Text(String(cString: tavi_label(Int32(i))))
                            Spacer()
                            if tavi_is_text(Int32(i)) != 0 { Text(text) } else {
                            Text(result[i], format: .number.precision(.significantDigits(1...15)))
                                .bold().monospacedDigit()
                            }
                        }
                    }
                }
            }
        }.padding(24)
    }
}
