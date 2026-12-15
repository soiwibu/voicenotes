// VoiceNotes for Mac: one window with a WKWebView that opens the web app hosted on GitHub Pages,
// so the app always runs the latest version of the web app without being rebuilt.
// Native code only fills the gaps WKWebView has: microphone permission, file picker, saving files,
// alert/confirm/prompt, Share, Copy and keep-awake.

import AVFoundation
import Cocoa
import WebKit

let APP_URL = URL(string: "https://soiwibu.github.io/voicenotes/")!
let APP_HOST = "soiwibu.github.io"

// Gives the web app navigator.share (text), clipboard.writeText and wakeLock backed by macOS.
// Files are not "shared": canShare({files}) is false, so the web app falls back to a download,
// which opens a Save dialog here.
let POLYFILL = """
(function(){var H=window.webkit&&webkit.messageHandlers&&webkit.messageHandlers.vn;if(!H||window.__vn)return;window.__vn=1;
navigator.canShare=function(d){return !!d&&!(d.files&&d.files.length);};
navigator.share=function(d){d=d||{};if(d.files&&d.files.length)return Promise.reject(new DOMException('files','NotAllowedError'));
H.postMessage({op:'share',title:String(d.title||''),text:[d.text,d.url].filter(Boolean).join('\\n')});return Promise.resolve();};
var w=function(t){H.postMessage({op:'copy',text:String(t)});return Promise.resolve();};
try{if(navigator.clipboard)navigator.clipboard.writeText=w;else Object.defineProperty(navigator,'clipboard',{value:{writeText:w}});}catch(e){}
if(!('wakeLock' in navigator))navigator.wakeLock={request:function(){H.postMessage({op:'wake',on:true});
return Promise.resolve({released:false,release:function(){this.released=true;H.postMessage({op:'wake',on:false});return Promise.resolve();}});}};
})();
"""

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate,
    WKScriptMessageHandler, WKDownloadDelegate {
    var window: NSWindow!
    var web: WKWebView!
    var awake: NSObjectProtocol?

    func applicationDidFinishLaunching(_ note: Notification) {
        buildMenu()

        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = .default()  // keeps recordings (IndexedDB) and the model cache between launches
        cfg.applicationNameForUserAgent = "VoiceNotesMac"
        cfg.mediaTypesRequiringUserActionForPlayback = []
        cfg.userContentController.add(self, name: "vn")
        cfg.userContentController.addUserScript(
            WKUserScript(source: POLYFILL, injectionTime: .atDocumentStart, forMainFrameOnly: true))

        web = WKWebView(frame: .zero, configuration: cfg)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsMagnification = true
        if #available(macOS 13.3, *) { web.isInspectable = true }

        window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 1100, height: 780),
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered, defer: false)
        window.title = "VoiceNotes"
        window.minSize = NSSize(width: 380, height: 520)
        window.contentView = web
        window.center()
        window.setFrameAutosaveName("VoiceNotesMain")
        window.makeKeyAndOrderFront(nil)

        web.load(URLRequest(url: APP_URL))
        NSApp.activate(ignoringOtherApps: true)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ app: NSApplication) -> Bool { true }

    // MARK: Menu (Edit menu is needed for Cmd+C / Cmd+V / Cmd+A in text fields)

    func buildMenu() {
        let main = NSMenu()
        func sub(_ title: String, _ items: [NSMenuItem]) -> NSMenu {
            let m = NSMenu(title: title)
            items.forEach { m.addItem($0) }
            let holder = NSMenuItem()
            holder.submenu = m
            main.addItem(holder)
            return m
        }
        func item(_ t: String, _ a: Selector?, _ k: String, _ mods: NSEvent.ModifierFlags = .command) -> NSMenuItem {
            let i = NSMenuItem(title: t, action: a, keyEquivalent: k)
            i.keyEquivalentModifierMask = mods
            return i
        }
        _ = sub("VoiceNotes", [
            item("Giới thiệu VoiceNotes", #selector(NSApplication.orderFrontStandardAboutPanel(_:)), ""),
            .separator(),
            item("Ẩn VoiceNotes", #selector(NSApplication.hide(_:)), "h"),
            item("Ẩn ứng dụng khác", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]),
            item("Hiện tất cả", #selector(NSApplication.unhideAllApplications(_:)), ""),
            .separator(),
            item("Thoát VoiceNotes", #selector(NSApplication.terminate(_:)), "q"),
        ])
        _ = sub("Sửa", [
            item("Hoàn tác", Selector(("undo:")), "z"),
            item("Làm lại", Selector(("redo:")), "z", [.command, .shift]),
            .separator(),
            item("Cắt", #selector(NSText.cut(_:)), "x"),
            item("Sao chép", #selector(NSText.copy(_:)), "c"),
            item("Dán", #selector(NSText.paste(_:)), "v"),
            item("Chọn tất cả", #selector(NSText.selectAll(_:)), "a"),
        ])
        _ = sub("Xem", [
            item("Tải lại", #selector(reloadApp(_:)), "r"),
            .separator(),
            item("Phóng to chữ", #selector(zoomIn(_:)), "+"),
            item("Thu nhỏ chữ", #selector(zoomOut(_:)), "-"),
            item("Cỡ chữ gốc", #selector(zoomReset(_:)), "0"),
        ])
        let win = sub("Cửa sổ", [
            item("Thu nhỏ", #selector(NSWindow.performMiniaturize(_:)), "m"),
            item("Phóng to", #selector(NSWindow.performZoom(_:)), ""),
            item("Đóng", #selector(NSWindow.performClose(_:)), "w"),
        ])
        NSApp.mainMenu = main
        NSApp.windowsMenu = win
    }

    @objc func reloadApp(_ s: Any?) {
        if let u = web.url, u.host == APP_HOST { web.reload() } else { web.load(URLRequest(url: APP_URL)) }
    }
    @objc func zoomIn(_ s: Any?) { web.pageZoom = min(web.pageZoom + 0.1, 3) }
    @objc func zoomOut(_ s: Any?) { web.pageZoom = max(web.pageZoom - 0.1, 0.5) }
    @objc func zoomReset(_ s: Any?) { web.pageZoom = 1 }

    // MARK: Navigation: app pages stay inside, other links open in the browser

    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if a.shouldPerformDownload { decisionHandler(.download); return }
        let u = a.request.url
        if a.targetFrame?.isMainFrame == true, let u = u, let s = u.scheme, s == "http" || s == "https",
           u.host != APP_HOST {
            NSWorkspace.shared.open(u)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ w: WKWebView, decidePolicyFor r: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        decisionHandler(r.canShowMIMEType ? .allow : .download)
    }

    // target=_blank / window.open
    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction,
                 windowFeatures f: WKWindowFeatures) -> WKWebView? {
        if let u = a.request.url { NSWorkspace.shared.open(u) }
        return nil
    }

    func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) {
        let ns = e as NSError
        if ns.code == NSURLErrorCancelled || ns.code == 102 /* frame load interrupted (download) */ { return }
        w.loadHTMLString("""
            <html><body style="font:16px -apple-system;background:#0f172a;color:#e8edf7;display:flex;
            align-items:center;justify-content:center;height:100vh;margin:0;text-align:center">
            <div><p>Không mở được VoiceNotes.<br>Kiểm tra kết nối mạng rồi thử lại.</p>
            <p><a href="\(APP_URL.absoluteString)" style="color:#3b82f6">Thử lại</a></p></div></body></html>
            """, baseURL: nil)
    }

    // The page ran out of memory (e.g. a big model): start over instead of showing a blank window.
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) {
        setAwake(false)
        w.load(URLRequest(url: APP_URL))
    }

    // MARK: Microphone

    @available(macOS 12.0, *)
    func webView(_ w: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame f: WKFrameInfo, type: WKMediaCaptureType,
                 decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        guard origin.host == APP_HOST, type == .microphone else { decisionHandler(.deny); return }
        AVCaptureDevice.requestAccess(for: .audio) { ok in
            DispatchQueue.main.async { decisionHandler(ok ? .grant : .deny) }
        }
    }

    // MARK: File picker (Chọn file)

    func webView(_ w: WKWebView, runOpenPanelWith p: WKOpenPanelParameters, initiatedByFrame f: WKFrameInfo,
                 completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.canChooseFiles = true
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = p.allowsMultipleSelection
        panel.beginSheetModal(for: window) { r in completionHandler(r == .OK ? panel.urls : nil) }
    }

    // MARK: alert / confirm / prompt (rename, delete, re-transcribe)

    func webView(_ w: WKWebView, runJavaScriptAlertPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo,
                 completionHandler: @escaping () -> Void) {
        let a = NSAlert()
        a.messageText = m
        a.addButton(withTitle: "OK")
        a.beginSheetModal(for: window) { _ in completionHandler() }
    }

    func webView(_ w: WKWebView, runJavaScriptConfirmPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo,
                 completionHandler: @escaping (Bool) -> Void) {
        let a = NSAlert()
        a.messageText = m
        a.addButton(withTitle: "OK")
        a.addButton(withTitle: "Hủy")
        a.beginSheetModal(for: window) { r in completionHandler(r == .alertFirstButtonReturn) }
    }

    func webView(_ w: WKWebView, runJavaScriptTextInputPanelWithPrompt m: String, defaultText d: String?,
                 initiatedByFrame f: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let a = NSAlert()
        a.messageText = m
        a.addButton(withTitle: "OK")
        a.addButton(withTitle: "Hủy")
        let field = NSTextField(frame: NSRect(x: 0, y: 0, width: 300, height: 24))
        field.stringValue = d ?? ""
        a.accessoryView = field
        a.window.initialFirstResponder = field
        a.beginSheetModal(for: window) { r in completionHandler(r == .alertFirstButtonReturn ? field.stringValue : nil) }
    }

    // MARK: Saving files (Lưu .txt / .srt / audio): ask where with a Save dialog

    func webView(_ w: WKWebView, navigationAction a: WKNavigationAction, didBecome d: WKDownload) { d.delegate = self }
    func webView(_ w: WKWebView, navigationResponse r: WKNavigationResponse, didBecome d: WKDownload) { d.delegate = self }

    func download(_ d: WKDownload, decideDestinationUsing r: URLResponse, suggestedFilename name: String,
                  completionHandler: @escaping (URL?) -> Void) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = name
        panel.directoryURL = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first
        panel.beginSheetModal(for: window) { res in
            guard res == .OK, let url = panel.url else { completionHandler(nil); return }
            try? FileManager.default.removeItem(at: url)  // the user already agreed to replace it
            completionHandler(url)
        }
    }

    func download(_ d: WKDownload, didFailWithError e: Error, resumeData: Data?) {
        let a = NSAlert()
        a.messageText = "Không lưu được file"
        a.informativeText = e.localizedDescription
        a.beginSheetModal(for: window, completionHandler: nil)
    }

    // MARK: Share / Copy / keep-awake from the polyfill

    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        guard m.frameInfo.securityOrigin.host == APP_HOST, let b = m.body as? [String: Any],
              let op = b["op"] as? String else { return }
        switch op {
        case "copy":
            NSPasteboard.general.clearContents()
            NSPasteboard.general.setString(b["text"] as? String ?? "", forType: .string)
        case "share":
            let text = b["text"] as? String ?? ""
            let p = web.convert(window.mouseLocationOutsideOfEventStream, from: nil)
            let r = web.bounds.contains(p) ? NSRect(x: p.x - 1, y: p.y - 1, width: 2, height: 2)
                : NSRect(x: web.bounds.midX, y: web.bounds.midY, width: 1, height: 1)
            NSSharingServicePicker(items: [text]).show(relativeTo: r, of: web, preferredEdge: .minY)
        case "wake":
            setAwake(b["on"] as? Bool ?? false)
        default: break
        }
    }

    // Keeps the Mac (and screen) awake and stops App Nap while recording or transcribing.
    func setAwake(_ on: Bool) {
        if on, awake == nil {
            awake = ProcessInfo.processInfo.beginActivity(
                options: [.userInitiated, .idleDisplaySleepDisabled, .idleSystemSleepDisabled],
                reason: "VoiceNotes is recording or transcribing")
        } else if !on, let a = awake {
            ProcessInfo.processInfo.endActivity(a)
            awake = nil
        }
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
