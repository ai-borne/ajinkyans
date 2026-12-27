// Made the two HEIC files beside this one, on a Mac: `swift make.swift`. They are drawn here, so nobody's photograph is in the repository.
// Each has a colour in every quarter, a made-up date and a made-up place. Apple's own encoder writes them, as an iPhone does.
import CoreGraphics
import Foundation
import ImageIO

func make(_ name: String, _ w: Int, _ h: Int, _ space: CFString, orientation: Int) {
  let colours = CGColorSpace(name: space)!
  let canvas = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: colours, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
  // Red, green, blue and yellow: top left, top right, bottom left, bottom right.
  let quarters: [(CGFloat, CGFloat, CGFloat, Int, Int)] = [(0.8, 0.1, 0.1, 0, 1), (0.1, 0.7, 0.1, 1, 1), (0.1, 0.1, 0.8, 0, 0), (0.8, 0.8, 0.1, 1, 0)]
  for (r, g, b, x, y) in quarters {
    canvas.setFillColor(CGColor(colorSpace: colours, components: [r, g, b, 1])!)
    canvas.fill(CGRect(x: x * w / 2, y: y * h / 2, width: w / 2, height: h / 2))
  }
  let file = CGImageDestinationCreateWithURL(URL(fileURLWithPath: name) as CFURL, "public.heic" as CFString, 1, nil)!
  let written: [CFString: Any] = [
    kCGImagePropertyOrientation: orientation,
    kCGImageDestinationLossyCompressionQuality: 0.6,
    kCGImagePropertyExifDictionary: [kCGImagePropertyExifDateTimeOriginal: "2019:03:09 10:20:30"],
    kCGImagePropertyGPSDictionary: [kCGImagePropertyGPSLatitude: 10.5, kCGImagePropertyGPSLatitudeRef: "N", kCGImagePropertyGPSLongitude: 20.5, kCGImagePropertyGPSLongitudeRef: "E"],
  ]
  CGImageDestinationAddImage(file, canvas.makeImage()!, written as CFDictionary)
  precondition(CGImageDestinationFinalize(file))
}

// Held on its side, so it has to be turned.
make("turned.heic", 128, 64, CGColorSpace.sRGB, orientation: 6)
// In the wider colours of an iPhone, and big enough to be stored in tiles as an iPhone's are.
make("wide-colour.heic", 1200, 800, CGColorSpace.displayP3, orientation: 1)
