import { Alert } from 'react-native'
import * as ImagePicker from 'expo-image-picker'

const MAX_BYTES = 10_000_000

/**
 * Chon anh tu thu vien (hoac chup khi `camera`). Tra mang asset ({uri, fileName, mimeType}), rong
 * khi nguoi dung huy hay tu choi quyen. Anh qua 10 MB bi bo va bao lai.
 */
export async function pickImages({ camera = false, limit = 1 } = {}) {
  const permission = camera
    ? await ImagePicker.requestCameraPermissionsAsync()
    : await ImagePicker.requestMediaLibraryPermissionsAsync()
  if (!permission.granted) {
    Alert.alert(
      camera ? 'Chưa có quyền camera' : 'Chưa có quyền truy cập ảnh',
      'Bật quyền cho VMarket trong Cài đặt của máy để tiếp tục.',
    )
    return []
  }
  const options = {
    mediaTypes: ['images'],
    quality: 0.8,
    allowsMultipleSelection: !camera && limit > 1,
    selectionLimit: limit,
  }
  const result = camera
    ? await ImagePicker.launchCameraAsync(options)
    : await ImagePicker.launchImageLibraryAsync(options)
  if (result.canceled) return []
  const assets = result.assets.slice(0, limit)
  const fitting = assets.filter((asset) => !asset.fileSize || asset.fileSize <= MAX_BYTES)
  if (fitting.length < assets.length) Alert.alert('Ảnh quá lớn', 'Chỉ nhận ảnh tối đa 10 MB.')
  return fitting
}
