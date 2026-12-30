import AppKit
import SwiftUI

final class OverlayPanel: NSPanel {
    override var canBecomeKey: Bool { acceptsKeys }
    var acceptsKeys = false

    init<V: View>(_ view: V, size: CGSize, acceptsKeys: Bool) {
        super.init(contentRect: CGRect(origin: .zero, size: size), styleMask: [.borderless, .nonactivatingPanel],
                   backing: .buffered, defer: false)
        self.acceptsKeys = acceptsKeys
        isReleasedWhenClosed = false
        isFloatingPanel = true
        hidesOnDeactivate = false
        level = .floating
        isOpaque = false
        backgroundColor = .clear
        hasShadow = true
        isExcludedFromWindowsMenu = true
        collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
        let host = NSHostingView(rootView: view)
        host.sizingOptions = []
        host.frame = CGRect(origin: .zero, size: size)
        contentView = host
    }
}

@MainActor final class Desktop: NSObject, NSApplicationDelegate {
    let status = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
    let mic = NSMenuItem(title: "Enable Hey Tom", action: #selector(microphone), keyEquivalent: "")
    var session: Session!
    var pill: OverlayPanel!
    var chat: OverlayPanel!
    var dragFrame: CGRect?
    var bounds: CGRect { (pill.screen ?? NSScreen.main)!.visibleFrame.insetBy(dx: 10, dy: 10) }

    func applicationDidFinishLaunching(_ notification: Notification) {
        do { session = try Session() }
        catch {
            let alert = NSAlert()
            alert.messageText = "Tom couldn’t load the workspace configuration."
            alert.informativeText = "Check the app resources and rebuild."
            alert.runModal()
            NSApp.terminate(nil)
            return
        }
        session.toggle = { [weak self] in self?.toggleChat() }
        session.openChat = { [weak self] in self?.show() }
        session.dismiss = { [weak self] in self?.chat.orderOut(nil) }
        session.place = { [weak self] origin in self?.move(origin) }
        session.updateMenu = { [weak self] in self?.refresh() }
        pill = OverlayPanel(Pill(session: session), size: CGSize(width: 166, height: 54), acceptsKeys: false)
        chat = OverlayPanel(Chat(session: session), size: CGSize(width: 388, height: 590), acceptsKeys: true)
        let menu = NSMenu()
        menu.addItem(withTitle: "Open or close Tom", action: #selector(toggleChat), keyEquivalent: "")
        menu.addItem(mic)
        menu.addItem(withTitle: "Stop speaking", action: #selector(silence), keyEquivalent: "")
        menu.addItem(withTitle: "Move Tom to this display", action: #selector(recenter), keyEquivalent: "")
        menu.addItem(.separator())
        menu.addItem(withTitle: "Quit Tom", action: #selector(quit), keyEquivalent: "q")
        for item in menu.items { item.target = self }
        status.menu = menu
        refresh()
        let events = NSWorkspace.shared.notificationCenter
        for event in [NSWorkspace.willSleepNotification, NSWorkspace.screensDidSleepNotification,
                      NSWorkspace.sessionDidResignActiveNotification] {
            events.addObserver(self, selector: #selector(suspend), name: event, object: nil)
        }
        DistributedNotificationCenter.default().addObserver(self, selector: #selector(suspend),
            name: Notification.Name("com.apple.screenIsLocked"), object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(adjust),
            name: NSApplication.didChangeScreenParametersNotification, object: nil)
        recenter()
        #if TOM_QA
        DesktopTest.run(self)
        #endif
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        show()
        return true
    }

    func applicationWillTerminate(_ notification: Notification) { session?.reset() }
    @objc func suspend() { session.suspend() }
    @objc func quit() { NSApp.terminate(nil) }
    @objc func microphone() { session.mic() }
    @objc func silence() { session.voice.silence() }

    func refresh() {
        mic.title = session.voice.enabled ? "Turn off microphone" : "Enable Hey Tom"
        let symbol = session.voice.enabled ? "mic.fill" : "waveform"
        status.button?.image = NSImage(systemSymbolName: symbol, accessibilityDescription: "Tom, \(session.state.rawValue)")
        status.button?.toolTip = "Tom · \(session.state.rawValue)"
    }

    @objc func toggleChat() {
        if chat.isVisible { chat.orderOut(nil) } else { show() }
    }
    func show() {
        positionChat()
        chat.makeKeyAndOrderFront(nil)
    }
    func positionChat() {
        let b = bounds
        let f = pill.frame
        let w = min(388, b.width)
        let h = min(590, b.height - f.height - 12)
        var x = max(b.minX, min(b.maxX - w, f.maxX - w))
        var y = f.maxY + 12
        if y + h > b.maxY {
            if f.minY - h - 12 >= b.minY { y = f.minY - h - 12 }
            else {
                y = min(b.maxY - h, max(b.minY, f.midY - h / 2))
                if f.minX - w - 12 >= b.minX { x = f.minX - w - 12 }
                else if f.maxX + w + 12 <= b.maxX { x = f.maxX + 12 }
            }
        }
        chat.setFrame(CGRect(x: x, y: y, width: w, height: h), display: true)
    }
    @objc func recenter() {
        guard let screen = NSScreen.screens.first(where: { $0.frame.contains(NSEvent.mouseLocation) }) ?? NSScreen.main else { return }
        let area = screen.visibleFrame
        pill.setFrameOrigin(NSPoint(x: area.maxX - pill.frame.width - 24, y: area.minY + 22))
        pill.orderFrontRegardless()
        if chat.isVisible { positionChat() }
    }
    @objc func adjust() {
        if !NSScreen.screens.contains(where: { $0.visibleFrame.contains(pill.frame) }) { recenter() }
        else if chat.isVisible { positionChat() }
    }
    func move(_ origin: NSPoint?) {
        guard let origin else { dragFrame = nil; adjust(); return }
        if dragFrame == nil { dragFrame = pill.frame }
        let point = NSEvent.mouseLocation
        let frame = dragFrame!.offsetBy(dx: point.x - origin.x, dy: point.y - origin.y)
        let area = NSScreen.screens.first { $0.frame.contains(point) }?.visibleFrame ?? bounds
        pill.setFrameOrigin(NSPoint(x: min(max(frame.minX, area.minX), area.maxX - frame.width),
                                    y: min(max(frame.minY, area.minY), area.maxY - frame.height)))
        if chat.isVisible { positionChat() }
    }
}

MainActor.assumeIsolated {
    let application = NSApplication.shared
    let desktop = Desktop()
    application.setActivationPolicy(.accessory)
    application.delegate = desktop
    withExtendedLifetime(desktop) { application.run() }
}
