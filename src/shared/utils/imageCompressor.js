/**
 * 画像ファイルを読み込み、HTML5 Canvas で自動リサイズ・JPEG圧縮を行うユーティリティ
 * サーバー上限（250KB）および localStorage 容量を考慮し、250KB以下になるまで段階的に圧縮します。
 *
 * @param {File} file - 選択された画像ファイル
 * @param {number} maxWidth - 最大幅（デフォルト800px）
 * @param {number} maxHeight - 最大高さ（デフォルト800px）
 * @param {number} quality - JPEG初期圧縮品質（0.0 〜 1.0、デフォルト0.75）
 * @param {number} maxBytes - 出力Data URLの最大バイト数（デフォルト250KB）
 * @returns {Promise<string>} Base64 Data URL
 */
export const MAX_COMPRESSED_PHOTO_BYTES = 250 * 1024

function utf8ByteLength(str) {
  return new TextEncoder().encode(str).byteLength
}

function renderJpegOnWhite(img, width, height, quality) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  // 透過PNGなどをJPEG化した際に背景が黒くなるのを防ぐ
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(img, 0, 0, width, height)
  return canvas.toDataURL('image/jpeg', quality)
}

export function compressImage(
  file,
  maxWidth = 800,
  maxHeight = 800,
  quality = 0.75,
  maxBytes = MAX_COMPRESSED_PHOTO_BYTES
) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      reject(new Error('有効な画像ファイルではありません'))
      return
    }

    const reader = new FileReader()
    reader.onload = (e) => {
      const img = new Image()
      img.onload = () => {
        let width = img.width
        let height = img.height

        // 縦横比を維持しながら初期リサイズ計算
        if (width > maxWidth || height > maxHeight) {
          if (width / height > maxWidth / maxHeight) {
            height = Math.round((height * maxWidth) / width)
            width = maxWidth
          } else {
            width = Math.round((width * maxHeight) / height)
            height = maxHeight
          }
        }

        const qualities = [quality, 0.65, 0.55, 0.45, 0.35].filter(
          (q, idx, arr) => q > 0 && q <= 1 && arr.indexOf(q) === idx
        )

        let curW = Math.max(1, width)
        let curH = Math.max(1, height)
        for (let scaleStep = 0; scaleStep < 6; scaleStep += 1) {
          for (const q of qualities) {
            const dataUrl = renderJpegOnWhite(img, curW, curH, q)
            if (utf8ByteLength(dataUrl) <= maxBytes) {
              resolve(dataUrl)
              return
            }
          }
          if (Math.max(curW, curH) <= 240) break
          curW = Math.max(120, Math.round(curW * 0.8))
          curH = Math.max(120, Math.round(curH * 0.8))
        }

        reject(new Error('写真のサイズを250KB以下に圧縮できませんでした。別の写真をお試しください。'))
      }
      img.onerror = () => reject(new Error('画像の読み込みに失敗しました'))
      img.src = e.target.result
    }
    reader.onerror = () => reject(new Error('ファイルの読み込みに失敗しました'))
    reader.readAsDataURL(file)
  })
}
