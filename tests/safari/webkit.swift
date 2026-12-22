// Opens the site in WebKit, the engine Safari uses, and runs the steps in steps.js. Usage: swift webkit.swift <steps.js> <site address> <width> <height> <picture.png>
import Cocoa
import WebKit

let a = CommandLine.arguments, steps = try! String(contentsOfFile: a[1], encoding: .utf8)
let size = NSRect(x: 0, y: 0, width: Double(a[3])!, height: Double(a[4])!)
final class Run: NSObject, WKNavigationDelegate, WKUIDelegate {
  let view: WKWebView, window: NSWindow
  override init() {
    let c = WKWebViewConfiguration(); c.websiteDataStore = .nonPersistent()
    let early = "window.__errors=[];addEventListener('error',e=>__errors.push(String(e.message)));addEventListener('unhandledrejection',e=>__errors.push(String(e.reason)));const _e=console.error;console.error=(...x)=>{__errors.push(x.map(String).join(' '));_e(...x)};document.addEventListener('securitypolicyviolation',e=>__errors.push('blocked by policy: '+e.blockedURI));"
    c.userContentController.addUserScript(WKUserScript(source: early, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    view = WKWebView(frame: size, configuration: c)
    window = NSWindow(contentRect: size, styleMask: [.borderless], backing: .buffered, defer: false)
    super.init()
    // The window stays off the screen, so WebKit is told not to slow it down as hidden.
    let visible = Selector(("_setWindowOcclusionDetectionEnabled:")); if view.responds(to: visible) { view.perform(visible, with: nil) }
    window.contentView = view; window.setFrameOrigin(NSPoint(x: -5000, y: -5000)); window.orderBack(nil)
  }
  @MainActor func js(_ s: String) async -> String {
    do { return (try await view.callAsyncJavaScript(s, arguments: [:], in: nil, contentWorld: .page)) as? String ?? "" } catch { return "STOPPED: \((error as NSError).userInfo["WKJavaScriptExceptionMessage"] ?? error.localizedDescription)" }
  }
  @MainActor func go() async {
    view.load(URLRequest(url: URL(string: a[2] + "login/")!)); try? await Task.sleep(nanoseconds: 2_500_000_000)
    let parts = steps.components(separatedBy: "\n//# "), help = parts[0]; var bad = 0
    for p in parts.dropFirst() {
      let name = p.components(separatedBy: "\n")[0], body = p.dropFirst(name.count)
      var r = "ok"
      // A step that changes the page never answers, so it isn't waited for. The next step checks where it led.
      if name.hasSuffix("(leaves the page)") { _ = try? await view.evaluateJavaScript("(async () => {" + help + body + "\n})(); 0"); try? await Task.sleep(nanoseconds: 4_000_000_000) } else { r = await js(help + body + "\n;return 'ok'") }
      let left = name.hasSuffix("(leaves the page)"), skipped = r.contains("SKIPPED")
      if left || skipped { print(left ? "    " : "SKIP", name); fflush(stdout); continue }
      if r != "ok" { bad += 1 }
      print(r == "ok" ? "PASS" : "FAIL", name, r == "ok" ? "" : r); fflush(stdout)
    }
    if a.count > 5, let i = try? await view.takeSnapshot(configuration: nil), let t = i.tiffRepresentation, let b = NSBitmapImageRep(data: t) { try? b.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: a[5])) }
    exit(bad == 0 ? 0 : 1)
  }
}
NSApplication.shared.setActivationPolicy(.accessory)
let run = Run()
Task { @MainActor in await run.go() }
NSApplication.shared.run()
