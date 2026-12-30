#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
work="${1:-$PWD/build/tom}"
app="${2:-$PWD/dist/Tom.app}"
[[ "$app" == *.app && "$(uname -sm)" == "Darwin arm64" ]] || { echo "Use an Apple Silicon Mac and a .app destination."; exit 1; }
destination="$app"
mkdir -p "$work" "$(dirname "$destination")"
work="$(cd "$work" && pwd -P)"
# Sign outside cloud-synced folders, which can attach Finder metadata mid-build.
stage="$(mktemp -d "${TMPDIR:-/tmp}/tom-stage.XXXXXXXX")"
trap 'rm -rf -- "$stage"' EXIT
app="$stage/Tom.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
resources="$app/Contents/Resources"
src="$work/whisper"
build="$work/runtime"
pin=48f628a84833905ee4a0658ee6d4a5c915ce1997
if [[ ! -d "$src/.git" ]]; then
  git clone --branch v1.8.7 --depth 1 https://github.com/ggml-org/whisper.cpp.git "$src"
fi
[[ "$(git -C "$src" rev-parse HEAD)" == "$pin" ]] || { echo "Wrong whisper.cpp checkout"; exit 1; }
git -C "$src" diff --quiet HEAD --
download() {
  if [[ ! -s "$2" ]]; then
    curl --fail --location --retry 2 --proto '=https' --proto-redir '=https' "$1" -o "$2.part"
    mv "$2.part" "$2"
  fi
  echo "$3  $2" | shasum -a 256 -c -
}
download https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.en-q5_1.bin "$work/tom.bin" c77c5766f1cef09b6b7d47f21b546cbddd4157886b3b5d6d4f709e91e66c7c2b
download https://raw.githubusercontent.com/openai/whisper/main/LICENSE "$work/Whisper-LICENSE.txt" b5d65a59060e68c4ff940e1eddfa6f94b2d68fdf58ed7f4dd57721c997e35e9d
export MACOSX_DEPLOYMENT_TARGET=14.0
cmake -S "$src" -B "$build" -DCMAKE_BUILD_TYPE=Release -DCMAKE_OSX_ARCHITECTURES=arm64 \
  -DBUILD_SHARED_LIBS=OFF -DGGML_NATIVE=OFF -DGGML_METAL=OFF -DGGML_OPENMP=OFF \
  -DGGML_BLAS=OFF -DGGML_ACCELERATE=ON -DGGML_CCACHE=OFF \
  -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_EXAMPLES=OFF
cmake --build "$build" --config Release -j 5
cp desktop/Info.plist "$app/Contents/"
if [[ -n "${TOM_MERCHANT_ORIGIN:-}" ]]; then
  [[ "$TOM_MERCHANT_ORIGIN" =~ ^https://[a-zA-Z0-9.-]+(:[0-9]+)?/?$ ]] || { echo "Invalid HTTPS origin"; exit 1; }
  plutil -insert TomMerchantOrigin -string "$TOM_MERCHANT_ORIGIN" "$app/Contents/Info.plist"
fi
node desktop/fixtures.mjs > "$resources/demo.json"
cp "$work/tom.bin" "$work/Whisper-LICENSE.txt" "$resources/"
cp "$src/LICENSE" "$resources/whisper.cpp-LICENSE.txt"
cp LICENSE "$resources/Sentinel-LICENSE.txt"
mkdir -p "$work/Tom.iconset"
xcrun swift -module-cache-path "$work/modules" desktop/Icon.swift "$work/Tom.iconset"
iconutil -c icns "$work/Tom.iconset" -o "$resources/Tom.icns"
xcrun clang++ -arch arm64 -O3 -std=c++17 -I"$src/include" -I"$src/ggml/include" \
  -c desktop/Sources/Decoder.cpp -o "$work/Decoder.o"
files=(desktop/Sources/*.swift)
if [[ "${TOM_QA:-}" == 1 ]]; then
  files+=(-D TOM_QA desktop/Tests/*.swift)
  plutil -replace CFBundleIdentifier -string dev.chargeback-sentinel.TomTests "$app/Contents/Info.plist"
fi
xcrun swiftc -swift-version 5 -target arm64-apple-macosx14.0 -O -module-cache-path "$work/modules" \
  -import-objc-header desktop/Sources/Decoder.h "${files[@]}" "$work/Decoder.o" \
  "$build/src/libwhisper.a" "$build/ggml/src/libggml.a" "$build/ggml/src/libggml-cpu.a" \
  "$build/ggml/src/libggml-base.a" -lc++ -framework Accelerate -framework AVFoundation \
  -framework AppKit -framework SwiftUI -o "$app/Contents/MacOS/Tom"
codesign --force --sign - "$app"
codesign --verify --deep --strict "$app"
ditto --noextattr --norsrc "$app" "$destination"
codesign --verify --deep "$destination"
echo "$destination"
