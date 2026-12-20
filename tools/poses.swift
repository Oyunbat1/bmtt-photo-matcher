// Prints "<file>\t<yaw>" for each file name read from stdin (yaw in radians of the
// largest face, or "null" when no face is found). 0 = facing the camera, about ±1.5 = profile.
// Runs fully on this Mac with Apple Vision; nothing is sent anywhere.
import Foundation
import Vision

let dir = CommandLine.arguments[1]
while let name = readLine() {
    if name.isEmpty { continue }
    let url = URL(fileURLWithPath: dir).appendingPathComponent(name)
    let req = VNDetectFaceRectanglesRequest()
    try? VNImageRequestHandler(url: url, options: [:]).perform([req])
    let big = (req.results ?? []).max { $0.boundingBox.width < $1.boundingBox.width }
    if let y = big?.yaw?.doubleValue { print("\(name)\t\(String(format: "%.2f", y))") }
    else { print("\(name)\tnull") }
}
