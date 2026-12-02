import QRCode from 'qrcode'

export async function generateQrSvgString(text, { width = 220 } = {}) {
  if (!text) return ''
  return QRCode.toString(String(text), {
    type: 'svg',
    margin: 2,
    width,
    color: {
      dark: '#10242b',
      light: '#ffffff'
    }
  })
}
