import AppKit

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 650, height: 245),
                      styleMask: [.titled, .closable], backing: .buffered, defer: false)
window.title = "PH26_CALENDAR_PAIR — ручной ввод · 120 с"
window.sharingType = .none
window.isRestorable = false
window.isReleasedWhenClosed = false
window.hidesOnDeactivate = false
let label = NSTextField(wrappingLabelWithString: "")
label.frame = NSRect(x: 20, y: 68, width: 610, height: 155)
label.font = .monospacedSystemFont(ofSize: 16, weight: .regular)
label.lineBreakMode = .byCharWrapping
label.maximumNumberOfLines = 0
label.isSelectable = false
label.isEditable = false
window.contentView?.addSubview(label)

@MainActor func finish(_ code: Int32) -> Never {
    label.stringValue = ""
    window.orderOut(nil)
    exit(code)
}
@MainActor final class Actions: NSObject, NSWindowDelegate {
    @objc func done(_ sender: Any) { finish(0) }
    @objc func timeout(_ timer: Timer) { finish(1) }
    func windowWillClose(_ notification: Notification) { finish(1) }
}
let actions = Actions()
window.delegate = actions
let button = NSButton(title: "Ввод завершён", target: actions, action: #selector(Actions.done(_:)))
button.frame = NSRect(x: 220, y: 16, width: 210, height: 36)
window.contentView?.addSubview(button)
@MainActor func loadPair() {
    var data = FileHandle.standardInput.readDataToEndOfFile()
    defer { data.resetBytes(in: 0..<data.count) }
    guard data.count > 0, data.count <= 256, let text = String(data: data, encoding: .utf8) else { exit(1) }
    label.stringValue = text
}
loadPair()
window.center()
window.makeKeyAndOrderFront(nil)
app.activate(ignoringOtherApps: true)
Timer.scheduledTimer(timeInterval: 120, target: actions, selector: #selector(Actions.timeout(_:)), userInfo: nil, repeats: false)
app.run()
exit(1)
