import AppKit
import QuickLookUI

// Standalone native harness; no arbitrary path from a WebView or shell.
final class Harness: NSObject, NSApplicationDelegate {
    let root: URL
    let names = ["sample.txt", "sample.png", "sample.pdf", "sample.docx", "sample.unknown"]
    var window: NSWindow!
    var preview: QLPreviewView!
    var titleLabel = NSTextField(labelWithString: "")
    var index = 0
    var showing = false
    var monitor: Any?
    init(root: URL) { self.root = root }
    func applicationDidFinishLaunching(_ notification: Notification) {
        window = NSWindow(contentRect: NSRect(x: 0,y: 0,width: 780,height: 560),
                          styleMask: [.titled,.closable,.miniaturizable,.resizable],
                          backing: .buffered,defer: false)
        window.title = "AIFO — Native Quick Look fixture"
        window.center()
        let content = NSView(frame: NSRect(x:0,y:0,width:780,height:560))
        window.contentView = content
        titleLabel.frame = NSRect(x:16,y:510,width:748,height:32)
        titleLabel.autoresizingMask = [.width,.minYMargin]
        content.addSubview(titleLabel)
        guard let view = QLPreviewView(frame: NSRect(x:16,y:16,width:748,height:480)) else {
            titleLabel.stringValue = "Quick Look 初始化失敗"; window.makeKeyAndOrderFront(nil); return
        }
        preview = view
        preview.autoresizingMask = [.width,.height]
        content.addSubview(preview)
        refresh()
        monitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] event in
            guard let self = self, event.window == self.window,
                  event.modifierFlags.intersection([.command,.control,.option]).isEmpty else { return event }
            switch event.keyCode {
            case 49: if !event.isARepeat { self.showing.toggle() }
            case 53: self.showing = false
            case 125,124: self.index = min(self.names.count-1,self.index+1)
            case 126,123: self.index = max(0,self.index-1)
            default: return event
            }
            self.refresh()
            return nil
        }
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }
    func refresh() {
        let name = names[index]
        titleLabel.stringValue = "\(index+1)/\(names.count)  \(name)    | Space 預覽 · ↑↓ 切換 · Esc 關閉"
        preview.previewItem = nil
        preview.isHidden = !showing
        guard showing else { return }
        let url = root.appendingPathComponent(name)
        do {
            let info = try url.resourceValues(forKeys: [.isRegularFileKey,.isSymbolicLinkKey])
            guard info.isRegularFile == true, info.isSymbolicLink != true else {
                titleLabel.stringValue += " | 非普通檔案"; return
            }
            preview.previewItem = url as NSURL
        } catch {
            titleLabel.stringValue += " | fixture 不存在或無法讀取"
        }
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationWillTerminate(_ notification: Notification) {
        if let monitor = monitor { NSEvent.removeMonitor(monitor) }
    }
}
guard CommandLine.arguments.count == 2 else { fatalError("usage: quicklook-spike SYNTHETIC_FIXTURE_DIR") }
let app = NSApplication.shared
app.setActivationPolicy(.regular)
let harness = Harness(root: URL(fileURLWithPath:CommandLine.arguments[1],isDirectory:true))
app.delegate = harness
app.run()
