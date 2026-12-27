import UIKit
import WebKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession,
               options connectionOptions: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        let controller = GameController()
        window.rootViewController = controller
        self.window = window
        window.makeKeyAndVisible()
        #if targetEnvironment(simulator)
        // An external openurl displays an iOS confirmation sheet in CI.
        if ProcessInfo.processInfo.arguments.contains("--preview-room") {
            controller.open(Assets.home.appendingPathComponent("room.html"))
            return
        }
        #endif
        controller.open(connectionOptions.urlContexts.first?.url)
    }

    func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) {
        guard let controller = window?.rootViewController as? GameController,
              let url = contexts.first?.url, Assets.isPage(url) else { return }
        controller.open(url)
    }
}

final class GameController: UIViewController, WKNavigationDelegate {
    private var game: WKWebView!
    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }

    override func loadView() {
        let configuration = WKWebViewConfiguration()
        configuration.setURLSchemeHandler(Assets(), forURLScheme: Assets.scheme)
        configuration.websiteDataStore = .default()
        configuration.allowsInlineMediaPlayback = true
        let bridge = ShareBridge()
        bridge.presenter = self
        configuration.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "kuboLink")
        configuration.userContentController.addUserScript(ShareBridge.script)
        game = WKWebView(frame: .zero, configuration: configuration)
        game.navigationDelegate = self
        game.isOpaque = false
        game.backgroundColor = UIColor(named: "LaunchBackground")
        game.scrollView.contentInsetAdjustmentBehavior = .never
        game.scrollView.bounces = false
        game.allowsBackForwardNavigationGestures = false
        view = game
    }

    func open(_ url: URL?) {
        loadViewIfNeeded()
        let page = url.flatMap { Assets.isPage($0) ? $0 : nil } ?? Assets.home
        game.load(URLRequest(url: page))
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = action.request.url else { return .cancel }
        if Assets.isPage(url) && action.targetFrame?.isMainFrame == true {
            return .allow
        }
        if action.navigationType == .linkActivated && Assets.isPublicLink(url) {
            await UIApplication.shared.open(url)
        }
        return .cancel
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        // Reopen the exact deep link if iOS reclaimed the WebGL process in background.
        open(webView.url)
    }
}

// WKWebView may not expose Web Share or Clipboard on a local scheme.
// Only links back to the public Kubo site can leave this offline view.
private final class ShareBridge: NSObject, WKScriptMessageHandlerWithReply {
    weak var presenter: UIViewController?
    static let script = WKUserScript(source: """
        (() => {
          const send = (action, url) => window.webkit.messageHandlers.kuboLink.postMessage({action,url});
          if (!navigator.share) Object.defineProperty(navigator, 'share',
            {value:({url})=>send('share',url)});
          if (!navigator.clipboard) Object.defineProperty(navigator, 'clipboard',
            {value:{writeText:url=>send('copy',url)}});
        })();
        """, injectionTime: .atDocumentStart, forMainFrameOnly: true)

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage,
                               replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame,
              let page = message.webView?.url, Assets.isPage(page),
              let body = message.body as? [String: String],
              let raw = body["url"], let url = URL(string: raw), Assets.isPublicLink(url)
        else { return replyHandler(nil, "Invalid link") }
        if body["action"] == "copy" {
            UIPasteboard.general.string = raw
            return replyHandler(true, nil)
        }
        guard body["action"] == "share", let presenter, presenter.presentedViewController == nil
        else { return replyHandler(nil, "Sharing unavailable") }
        let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = presenter.view
        let bounds = presenter.view.bounds
        sheet.popoverPresentationController?.sourceRect = CGRect(x: bounds.midX, y: bounds.midY, width: 1, height: 1)
        sheet.completionWithItemsHandler = { _, completed, _, _ in
            if completed { replyHandler(true, nil) }
            else { replyHandler(nil, "Cancelled") }
        }
        presenter.present(sheet, animated: true)
    }
}
