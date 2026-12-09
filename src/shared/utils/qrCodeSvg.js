import QRCode from 'qrcode'

export async function generateQrDataUrl(text, { width = 220 } = {}) {
  if (!text) return ''
  return QRCode.toDataURL(String(text), {
    margin: 2,
    width,
    color: {
      dark: '#10242b',
      light: '#ffffff'
    }
  })
}
