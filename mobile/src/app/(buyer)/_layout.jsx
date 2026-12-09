import { Redirect, Stack, useSegments } from 'expo-router'
import { useAuth } from '../../auth/AuthProvider'

// Man khach xem duoc khong can dang nhap (gateway public GET: san pham, gian hang, danh gia).
const GUEST_SCREENS = new Set(['(tabs)', 'product', 'search', 'shop', 'reviews'])

// Nguoi mua: Stack boc nhom tab (Trang chu / Danh muc / Don hang / Tai khoan). Cac man chi tiet nam
// ngoai tab nen mo duoc tu bat ky dau, ke ca deep link vmarket://delivery/<orderId> (review PR 68
// lan 4, muc 1.1: man theo doi truoc day la tab an nen bi day ve Trang chu).
export default function BuyerLayout() {
  const { status } = useAuth()
  const segments = useSegments()
  if (status !== 'signedIn' && segments[1] && !GUEST_SCREENS.has(segments[1]))
    return <Redirect href="/login" />
  return <Stack screenOptions={{ headerShown: false }} />
}
