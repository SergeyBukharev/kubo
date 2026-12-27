import Foundation
import WebKit

final class Assets: NSObject, WKURLSchemeHandler {
    static let scheme = "kubo"
    static let home = URL(string: "kubo://localhost/")!
    private static let pages: Set<String> = ["", "/", "/index.html", "/editor.html", "/room.html", "/licenses.html"]
    private let mime = [
        "html": "text/html; charset=utf-8", "css": "text/css; charset=utf-8",
        "js": "text/javascript; charset=utf-8", "mjs": "text/javascript; charset=utf-8",
        "svg": "image/svg+xml", "png": "image/png", "webp": "image/webp", "jpg": "image/jpeg",
        "mp3": "audio/mpeg", "woff2": "font/woff2", "json": "application/json"
    ]

    static func isPage(_ url: URL) -> Bool {
        valid(url) && pages.contains(url.path)
    }

    static func isPublicLink(_ url: URL) -> Bool {
        url.scheme == "https" && url.host == "buharev.site" && url.port == nil &&
            url.user == nil && url.password == nil && (url.path == "/kubo" || url.path.hasPrefix("/kubo/"))
    }

    private static func valid(_ url: URL) -> Bool {
        url.scheme == scheme && url.host == "localhost" && url.port == nil &&
            url.user == nil && url.password == nil
    }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, Self.valid(url), task.request.httpMethod == "GET",
              let root = Bundle.main.resourceURL?.appendingPathComponent("Web", isDirectory: true)
        else { return task.didFailWithError(URLError(.badURL)) }

        // Match the exact path. A missing JS chunk must never fall back to index.html.
        let route = url.path == "/" || url.path.isEmpty ? "index.html" : String(url.path.dropFirst())
        let file = root.appendingPathComponent(route).standardizedFileURL
        guard file.path.hasPrefix(root.path + "/"),
              let type = mime[file.pathExtension],
              let bytes = try? Data(contentsOf: file, options: .mappedIfSafe)
        else { return task.didFailWithError(URLError(.fileDoesNotExist)) }

        var headers = [
            "Content-Type": type, "Content-Length": String(bytes.count),
            "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store"
        ]
        if file.pathExtension == "html" {
            headers["Content-Security-Policy"] = "default-src 'self' kubo:; style-src 'self' kubo: 'unsafe-inline'; img-src 'self' kubo: data: blob:; frame-src 'none'; object-src 'none'; base-uri 'self'"
        }
        guard let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)
        else { return task.didFailWithError(URLError(.badServerResponse)) }
        task.didReceive(response)
        task.didReceive(bytes)
        task.didFinish()
    }

    // Bundle reads finish synchronously on the main actor, with no queued callbacks.
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}
