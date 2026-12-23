import Foundation
import Capacitor
import WebKit
import UIKit

/// Hayato Browser iPad/iPhone版の本体。
/// ページ表示を iframe ではなく本物の WKWebView（トップレベル遷移・自分のIP・
/// ログイン保持）で行うため、ChatGPT などプロキシを弾くサイトも Safari と同じように開く。
/// JS 側（app.js）からは Capacitor.Plugins.HayatoWebView として呼ばれる。
@objc(HayatoWebViewPlugin)
public class HayatoWebViewPlugin: CAPPlugin, CAPBridgedPlugin, WKNavigationDelegate, WKUIDelegate {
    public let identifier = "HayatoWebViewPlugin"
    public let jsName = "HayatoWebView"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "show", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hide", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setFrame", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "goBack", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "goForward", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "reload", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "find", returnType: CAPPluginReturnPromise),
    ]

    private var ownWebView: WKWebView?
    private var currentURL: String = ""

    private func ensureWebView() -> WKWebView? {
        if let ownWebView = ownWebView { return ownWebView }
        guard let host = bridge?.viewController?.view else { return nil }
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default() // ログインCookieを保持
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        let wv = WKWebView(frame: host.bounds, configuration: config)
        wv.navigationDelegate = self
        wv.uiDelegate = self
        wv.allowsBackForwardNavigationGestures = true
        wv.isHidden = true
        host.addSubview(wv)
        ownWebView = wv
        return wv
    }

    private func applyFrame(_ call: CAPPluginCall) {
        guard let wv = ownWebView else { return }
        let x = call.getDouble("x") ?? 0
        let y = call.getDouble("y") ?? 0
        let width = call.getDouble("width") ?? Double(wv.superview?.bounds.width ?? 0)
        let height = call.getDouble("height") ?? Double(wv.superview?.bounds.height ?? 0)
        wv.frame = CGRect(x: x, y: y, width: max(width, 0), height: max(height, 0))
    }

    @objc func show(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let wv = self.ensureWebView() else {
                call.reject("画面を初期化できませんでした")
                return
            }
            self.applyFrame(call)
            wv.isHidden = false
            wv.superview?.bringSubviewToFront(wv)
            if let urlString = call.getString("url"), urlString != self.currentURL,
               let url = URL(string: urlString) {
                self.currentURL = urlString
                wv.load(URLRequest(url: url))
            }
            call.resolve()
        }
    }

    @objc func hide(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.ownWebView?.isHidden = true
            call.resolve()
        }
    }

    @objc func setFrame(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.applyFrame(call)
            call.resolve()
        }
    }

    @objc func goBack(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if self.ownWebView?.canGoBack == true { self.ownWebView?.goBack() }
            call.resolve()
        }
    }

    @objc func goForward(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if self.ownWebView?.canGoForward == true { self.ownWebView?.goForward() }
            call.resolve()
        }
    }

    @objc func reload(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.ownWebView?.reload()
            call.resolve()
        }
    }

    @objc func find(_ call: CAPPluginCall) {
        let query = call.getString("query") ?? ""
        let forward = call.getBool("forward") ?? true
        DispatchQueue.main.async {
            let js = "window.find(\(Self.jsString(query)), false, \(forward ? "false" : "true"), true, false, true, false)"
            self.ownWebView?.evaluateJavaScript(js) { _, _ in call.resolve() }
        }
    }

    private static func jsString(_ s: String) -> String {
        let data = try? JSONSerialization.data(withJSONObject: [s])
        let text = data.flatMap { String(data: $0, encoding: .utf8) } ?? "[\"\"]"
        return String(text.dropFirst().dropLast())
    }

    // MARK: - WKNavigationDelegate

    public func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        let url = webView.url?.absoluteString ?? currentURL
        currentURL = url
        notifyListeners("navigation", data: ["url": url, "title": webView.title ?? ""])
    }

    public func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        reportError(error)
    }

    public func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        reportError(error)
    }

    private func reportError(_ error: Error) {
        let ns = error as NSError
        if ns.code == NSURLErrorCancelled { return }
        notifyListeners("loadError", data: [
            "message": "読み込めませんでした（\(error.localizedDescription)）。通信を確認してもう一度試してください。",
            "code": ns.code,
        ])
    }

    public func webView(_ webView: WKWebView,
                        decidePolicyFor navigationAction: WKNavigationAction,
                        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else {
            decisionHandler(.cancel)
            return
        }
        let scheme = (url.scheme ?? "").lowercased()
        if ["http", "https", "about", "data", "blob"].contains(scheme) {
            if navigationAction.targetFrame == nil {
                // target=_blank はアプリ内タブで開く
                notifyListeners("newWindow", data: ["url": url.absoluteString])
                decisionHandler(.cancel)
                return
            }
            decisionHandler(.allow)
            return
        }
        // mailto: tel: などはOSのアプリへ
        if UIApplication.shared.canOpenURL(url) {
            UIApplication.shared.open(url)
        }
        decisionHandler(.cancel)
    }

    // MARK: - WKUIDelegate

    public func webView(_ webView: WKWebView,
                        createWebViewWith configuration: WKWebViewConfiguration,
                        for navigationAction: WKNavigationAction,
                        windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url {
            notifyListeners("newWindow", data: ["url": url.absoluteString])
        }
        return nil
    }
}
