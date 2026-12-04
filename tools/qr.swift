// 用 macOS 自带的 CoreImage 生成二维码 PNG（手机版启动文件用，不需要装任何东西）
// 用法: swift tools/qr.swift <文字> <输出.png>
import CoreImage
import CoreImage.CIFilterBuiltins
import ImageIO
import UniformTypeIdentifiers

let args = CommandLine.arguments
guard args.count == 3 else { print("usage: qr.swift <text> <out.png>"); exit(1) }
let f = CIFilter.qrCodeGenerator()
f.message = Data(args[1].utf8)
f.correctionLevel = "M"
guard let img = f.outputImage?.transformed(by: CGAffineTransform(scaleX: 12, y: 12)),
      let cg = CIContext().createCGImage(img, from: img.extent),
      let dst = CGImageDestinationCreateWithURL(URL(fileURLWithPath: args[2]) as CFURL, UTType.png.identifier as CFString, 1, nil)
else { exit(1) }
CGImageDestinationAddImage(dst, cg, nil)
exit(CGImageDestinationFinalize(dst) ? 0 : 1)
