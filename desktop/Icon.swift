import AppKit

// Render the same waveform used in the floating control at every Finder scale.
for points in [16, 32, 128, 256, 512] {
    for scale in [1, 2] {
        let side = points * scale
        let image = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: side, pixelsHigh: side,
            bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
            colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: image)
        let k = CGFloat(side) / 100
        let square = NSBezierPath(roundedRect: CGRect(x: 6*k, y: 6*k, width: 88*k, height: 88*k),
                                  xRadius: 22*k, yRadius: 22*k)
        NSGradient(starting: NSColor(srgbRed: 0.21, green: 0.42, blue: 1, alpha: 1),
                   ending: NSColor(srgbRed: 0.075, green: 0.175, blue: 0.62, alpha: 1))!.draw(in: square, angle: -65)
        for (i, h) in [15, 34, 54, 30, 18].enumerated() {
            (i == 2 ? NSColor(srgbRed: 0.78, green: 0.95, blue: 0.46, alpha: 1) : .white).setFill()
            let bar = CGRect(x: CGFloat(22 + 12*i)*k, y: (50 - CGFloat(h)/2)*k, width: 8*k, height: CGFloat(h)*k)
            NSBezierPath(roundedRect: bar, xRadius: 4*k, yRadius: 4*k).fill()
        }
        NSGraphicsContext.restoreGraphicsState()
        let file = "icon_\(points)x\(points)\(scale == 2 ? "@2x" : "").png"
        try image.representation(using: .png, properties: [:])!.write(to:
            URL(fileURLWithPath: CommandLine.arguments[1]).appendingPathComponent(file))
    }
}
