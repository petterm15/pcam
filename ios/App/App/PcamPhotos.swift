import Foundation
import Capacitor
import Photos
import AVFoundation
import Vision
import UIKit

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
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "list", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "albums", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "frames", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "file", returnType: CAPPluginReturnPromise)
    ]

    override public func load() {
        _ = screenSizes   // read the screen size on the main thread, once
    }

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

    // MARK: - step 2: search the library, look at clips, load the chosen ones

    /// the real moment → wall-time milliseconds, the way the web app stores "when it was filmed"
    private func wall(_ d: Date) -> Double {
        return (d.timeIntervalSince1970 + Double(TimeZone.current.secondsFromGMT(for: d))) * 1000
    }

    /// screen recordings are videos exactly the size of an iPhone screen
    private lazy var screenSizes: Set<String> = {
        let b = UIScreen.main.nativeBounds
        let w = Int(b.width), h = Int(b.height)
        var s: Set<String> = ["\(w)x\(h)", "\(h)x\(w)"]
        // common iPhone screen sizes, in case the clip came from another phone
        for (a, c) in [(1170, 2532), (1179, 2556), (1290, 2796), (1284, 2778), (1125, 2436), (1242, 2688), (828, 1792), (750, 1334), (1080, 2340), (1206, 2622), (1320, 2868)] {
            s.insert("\(a)x\(c)"); s.insert("\(c)x\(a)")
        }
        return s
    }()

    private func info(_ a: PHAsset) -> [String: Any] {
        let video = a.mediaType == .video
        var d: [String: Any] = [
            "id": a.localIdentifier,
            "wall": wall(a.creationDate ?? Date()),
            "video": video,
            "dur": video ? a.duration : 0,
            "w": a.pixelWidth, "h": a.pixelHeight,
            "fav": a.isFavorite
        ]
        if a.mediaSubtypes.contains(.photoScreenshot) { d["screenshot"] = true }
        if video && screenSizes.contains("\(a.pixelWidth)x\(a.pixelHeight)") { d["screen"] = true }
        if a.mediaSubtypes.contains(.videoHighFrameRate) { d["slomo"] = true }
        if a.mediaSubtypes.contains(.videoTimelapse) { d["timelapse"] = true }
        return d
    }

    private func collection(named name: String) -> PHAssetCollection? {
        let want = name.lowercased().trimmingCharacters(in: .whitespaces)
        var exact: PHAssetCollection?, part: PHAssetCollection?
        for type in [PHAssetCollectionType.album, .smartAlbum] {
            PHAssetCollection.fetchAssetCollections(with: type, subtype: .any, options: nil).enumerateObjects { c, _, stop in
                let t = (c.localizedTitle ?? "").lowercased()
                if t == want { exact = c; stop.pointee = true }
                else if part == nil && !t.isEmpty && (t.contains(want) || want.contains(t)) { part = c }
            }
            if exact != nil { break }
        }
        return exact ?? part
    }

    /// { from?: ms, to?: ms, album?: name, limit?: n } → { items: [...], album?: name, total }
    @objc func list(_ call: CAPPluginCall) {
        let from = call.getDouble("from"), to = call.getDouble("to"), albumName = call.getString("album")
        let limit = call.getInt("limit") ?? 4000
        DispatchQueue.global(qos: .userInitiated).async {
            let o = PHFetchOptions()
            var preds: [NSPredicate] = [NSPredicate(format: "mediaType == %d OR mediaType == %d", PHAssetMediaType.video.rawValue, PHAssetMediaType.image.rawValue)]
            if let f = from { preds.append(NSPredicate(format: "creationDate >= %@", self.date(f) as NSDate)) }
            if let t = to { preds.append(NSPredicate(format: "creationDate <= %@", self.date(t) as NSDate)) }
            o.predicate = NSCompoundPredicate(andPredicateWithSubpredicates: preds)
            o.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: true)]
            var found: PHAssetCollection?
            let result: PHFetchResult<PHAsset>
            if let n = albumName {
                guard let c = self.collection(named: n) else {
                    call.resolve(["items": [], "total": 0, "noAlbum": n])
                    return
                }
                found = c
                result = PHAsset.fetchAssets(in: c, options: o)
            } else {
                o.includeAssetSourceTypes = [.typeUserLibrary, .typeCloudShared, .typeiTunesSynced]
                result = PHAsset.fetchAssets(with: o)
            }
            var items: [[String: Any]] = []
            // spread evenly when there are more than the limit
            let n = result.count, step = max(1, Int(ceil(Double(n) / Double(max(1, limit)))))
            var i = 0
            while i < n { items.append(self.info(result.object(at: i))); i += step }
            var r: [String: Any] = ["items": items, "total": n]
            if let c = found { r["album"] = c.localizedTitle ?? "" }
            call.resolve(r)
        }
    }

    /// → { albums: [{ name, count }] } — your own albums first, then Favourites, Selfies…
    @objc func albums(_ call: CAPPluginCall) {
        DispatchQueue.global(qos: .userInitiated).async {
            var out: [[String: Any]] = []
            let o = PHFetchOptions()
            o.predicate = NSPredicate(format: "mediaType == %d OR mediaType == %d", PHAssetMediaType.video.rawValue, PHAssetMediaType.image.rawValue)
            let skip: Set<PHAssetCollectionSubtype> = [.smartAlbumAllHidden, .smartAlbumRecentlyAdded, .smartAlbumUserLibrary, .smartAlbumScreenshots]
            for type in [PHAssetCollectionType.album, .smartAlbum] {
                PHAssetCollection.fetchAssetCollections(with: type, subtype: .any, options: nil).enumerateObjects { c, _, _ in
                    if skip.contains(c.assetCollectionSubtype) { return }
                    let n = PHAsset.fetchAssets(in: c, options: o).count
                    if n > 0, let t = c.localizedTitle { out.append(["name": t, "count": n, "smart": type == .smartAlbum]) }
                }
            }
            call.resolve(["albums": out])
        }
    }

    private func asset(_ id: String?) -> PHAsset? {
        guard let id = id else { return nil }
        return PHAsset.fetchAssets(withLocalIdentifiers: [id], options: nil).firstObject
    }

    private func jpeg(_ img: CGImage) -> String {
        return UIImage(cgImage: img).jpegData(compressionQuality: 0.7)?.base64EncodedString() ?? ""
    }

    /// small frames to judge a clip without loading it: { id, times: [s], size } → { frames: [base64 jpeg | ""], dur }
    @objc func frames(_ call: CAPPluginCall) {
        guard let a = asset(call.getString("id")) else { call.reject("not found"); return }
        let size = CGFloat(call.getInt("size") ?? 96)
        let classify = call.getBool("classify") ?? false   // step 3: what's in the shot
        var times: [Double] = (call.getArray("times") ?? []).compactMap { v in (v as? NSNumber)?.doubleValue }
        if times.isEmpty { times = [0] }
        if a.mediaType == .image {
            let o = PHImageRequestOptions()
            o.isNetworkAccessAllowed = true; o.deliveryMode = .fastFormat; o.resizeMode = .fast; o.isSynchronous = false
            let side = classify ? max(size, 360) : size
            PHImageManager.default().requestImage(for: a, targetSize: CGSize(width: side, height: side), contentMode: .aspectFit, options: o) { img, _ in
                let f = img?.cgImage.map { self.jpeg($0) } ?? ""
                var r: [String: Any] = ["frames": times.map { _ in f }, "dur": 0]
                if classify, let cg = img?.cgImage { r.merge(self.look(at: cg)) { a, _ in a } }
                call.resolve(r)
            }
            return
        }
        let o = PHVideoRequestOptions()
        o.isNetworkAccessAllowed = true; o.deliveryMode = .fastFormat
        PHImageManager.default().requestAVAsset(forVideo: a, options: o) { av, _, _ in
            guard let av = av else { call.resolve(["frames": times.map { _ in "" }, "dur": a.duration]); return }
            let g = AVAssetImageGenerator(asset: av)
            g.appliesPreferredTrackTransform = true
            g.maximumSize = CGSize(width: size, height: size)
            g.requestedTimeToleranceBefore = CMTime(seconds: 0.05, preferredTimescale: 600)
            g.requestedTimeToleranceAfter = CMTime(seconds: 0.05, preferredTimescale: 600)
            var out: [String] = []
            for t in times {
                if let cg = try? g.copyCGImage(at: CMTime(seconds: max(0, min(t, a.duration - 0.05)), preferredTimescale: 600), actualTime: nil) { out.append(self.jpeg(cg)) } else { out.append("") }
            }
            var r: [String: Any] = ["frames": out, "dur": a.duration]
            if classify {
                // one bigger frame from the middle of the clip is enough to tell what it shows
                g.maximumSize = CGSize(width: 360, height: 360)
                let mid = CMTime(seconds: max(0, a.duration / 2), preferredTimescale: 600)
                if let cg = try? g.copyCGImage(at: mid, actualTime: nil) { r.merge(self.look(at: cg)) { x, _ in x } }
            }
            call.resolve(r)
        }
    }

    /// the full original, copied to a temporary file the web app can read: { id } → { path, name, size, type }
    @objc func file(_ call: CAPPluginCall) {
        guard let a = asset(call.getString("id")) else { call.reject("not found"); return }
        let res = PHAssetResource.assetResources(for: a)
        let want: [PHAssetResourceType] = a.mediaType == .video ? [.fullSizeVideo, .video] : [.fullSizePhoto, .photo]
        guard let r = want.compactMap({ t in res.first { $0.type == t } }).first ?? res.first else { call.reject("no file"); return }
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("pcam-photos", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let safe = a.localIdentifier.replacingOccurrences(of: "/", with: "_")
        let url = dir.appendingPathComponent(safe + "-" + r.originalFilename)
        let done = {
            // file size via resource values (no "required reason" API, so no privacy-manifest entry needed)
            let size = (try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
            call.resolve(["path": url.absoluteString, "name": r.originalFilename, "size": size, "type": r.uniformTypeIdentifier])
        }
        if FileManager.default.fileExists(atPath: url.path) { done(); return }
        let o = PHAssetResourceRequestOptions()
        o.isNetworkAccessAllowed = true   // clips kept in iCloud download here
        PHAssetResourceManager.default().writeData(for: r, toFile: url, options: o) { err in
            if let e = err { call.reject("Could not load the clip: \(e.localizedDescription)") } else { done() }
        }
    }

    // MARK: - step 3: what's in the shot (Apple's on-device Vision — nothing leaves the phone)

    /// → { labels: [[name, confidence]], faces: n, aesthetic?: -1…1, utility?: bool }
    private func look(at cg: CGImage) -> [String: Any] {
        let classify = VNClassifyImageRequest()
        let faces = VNDetectFaceRectanglesRequest()
        var reqs: [VNRequest] = [classify, faces]
        var aesthetics: VNRequest?
        if #available(iOS 18.0, *) {
            let a = VNCalculateImageAestheticsScoresRequest()
            reqs.append(a); aesthetics = a
        }
        let h = VNImageRequestHandler(cgImage: cg, options: [:])
        do { try h.perform(reqs) } catch { return [:] }
        var out: [String: Any] = [:]
        let labels = (classify.results ?? [])
            .filter { $0.confidence > 0.12 }
            .sorted { $0.confidence > $1.confidence }
            .prefix(20)
            .map { [$0.identifier, Double($0.confidence)] as [Any] }
        out["labels"] = Array(labels)
        out["faces"] = faces.results?.count ?? 0
        if #available(iOS 18.0, *), let a = aesthetics as? VNCalculateImageAestheticsScoresRequest, let o = a.results?.first {
            out["aesthetic"] = Double(o.overallScore)
            out["utility"] = o.isUtility
        }
        return out
    }
}
