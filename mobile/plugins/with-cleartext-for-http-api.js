const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins')

/**
 * Ban release Android chan HTTP thuong (cleartext). Khi API la http:// (demo LAN, mobile/.env.local)
 * thi cho phep, khong app bao "khong the ket noi may chu". API https thi giu mac dinh an toan.
 * Doc bien luc prebuild: Expo CLI da nap .env.local truoc khi chay plugin.
 */
module.exports = function withCleartextForHttpApi(config) {
  const apiUrl = process.env.EXPO_PUBLIC_API_URL || ''
  if (!apiUrl.startsWith('http://')) return config
  return withAndroidManifest(config, (config) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(config.modResults)
    app.$['android:usesCleartextTraffic'] = 'true'
    return config
  })
}
