import Foundation
import Capacitor
import Photos

/// Opens PCAM inside the app and adds the native helpers the website can't have.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(PcamPhotosPlugin())
    }
}

/// Photos access for PCAM. Times from the web app are "wall time as filmed", stored as UTC milliseconds.
@objc(PcamPhotosPlugin)
public class PcamPhotosPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PcamPhotosPlugin"
    public let jsName = "PcamPhotos"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "access", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "count", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise)
    ]

    private func name(_ s: PHAuthorizationStatus) -> String {
        switch s {
        case .authorized: return "all"
        case .limited: return "limited"
        case .denied: return "denied"
        case .restricted: return "restricted"
        case .notDetermined: return "ask"
        @unknown default: return "unknown"
        }
    }

    /// { ask?: boolean } → { status: "all" | "limited" | "denied" | "restricted" | "ask" }
    @objc func access(_ call: CAPPluginCall) {
        let now = PHPhotoLibrary.authorizationStatus(for: .readWrite)
        if now != .notDetermined || !(call.getBool("ask") ?? true) {
            call.resolve(["status": name(now)])
            return
        }
        PHPhotoLibrary.requestAuthorization(for: .readWrite) { s in
            call.resolve(["status": self.name(s)])
        }
    }

    /// wall-time milliseconds (as the web app stores them) → the real moment on this phone's clock
    private func date(_ wallMs: Double) -> Date {
        let d = Date(timeIntervalSince1970: wallMs / 1000)
        return d.addingTimeInterval(-Double(TimeZone.current.secondsFromGMT(for: d)))
    }

    /// { from: ms, to: ms } → { videos, photos, screenshots }
    @objc func count(_ call: CAPPluginCall) {
        guard let from = call.getDouble("from"), let to = call.getDouble("to") else {
            call.reject("from and to are needed")
            return
        }
        let range = NSPredicate(format: "creationDate >= %@ AND creationDate <= %@", date(from) as NSDate, date(to) as NSDate)
        DispatchQueue.global(qos: .userInitiated).async {
            let o = PHFetchOptions()
            o.predicate = range
            o.includeAssetSourceTypes = [.typeUserLibrary, .typeCloudShared, .typeiTunesSynced]
            let videos = PHAsset.fetchAssets(with: .video, options: o).count
            let photos = PHAsset.fetchAssets(with: .image, options: o).count
            let s = PHFetchOptions()
            s.predicate = NSCompoundPredicate(andPredicateWithSubpredicates: [
                range, NSPredicate(format: "(mediaSubtypes & %d) != 0", PHAssetMediaSubtype.photoScreenshot.rawValue)
            ])
            let screenshots = PHAsset.fetchAssets(with: .image, options: s).count
            call.resolve(["videos": videos, "photos": photos, "screenshots": screenshots])
        }
    }

    @objc func openSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
            call.resolve()
        }
    }
}
