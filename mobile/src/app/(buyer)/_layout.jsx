import { useEffect } from 'react'
import { AppState } from 'react-native'
import { router, Stack } from 'expo-router'
import { refreshCartCount, useCartCount } from '../../buyer/cartCount'
import { HeaderActionsContext, HeaderIcon } from '../../components/ui'
import { NotificationCenter, useNotificationCenter } from '../../notifications/NotificationCenter'

/** Chuong thong bao (so chua doc) va gio hang (so mon) tren header moi man nguoi mua. */
function BuyerHeaderActions() {
  const { unread } = useNotificationCenter()
  const cart = useCartCount()
  return (
    <>
      <HeaderIcon
        glyph="🔔"
        label="Thông báo"
        count={unread}
        onPress={() => router.push('/notifications')}
      />
      <HeaderIcon
        glyph="🛒"
        label="Giỏ hàng"
        count={cart}
        onPress={() => router.navigate('/cart')}
      />
    </>
  )
}

// Nguoi mua: Stack boc nhom tab (Trang chu / Gio hang / Tai khoan). Cac man chi tiet nam ngoai tab
// nen mo duoc tu bat ky dau, ke ca deep link vmarket://delivery/<orderId> (review PR 68 lan 4,
// muc 1.1: man theo doi truoc day la tab an nen bi day ve Trang chu).
export default function BuyerLayout() {
  useEffect(() => {
    refreshCartCount()
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') refreshCartCount()
    })
    return () => subscription.remove()
  }, [])
  return (
    <NotificationCenter role="buyer">
      <HeaderActionsContext.Provider value={BuyerHeaderActions}>
        <Stack screenOptions={{ headerShown: false }} />
      </HeaderActionsContext.Provider>
    </NotificationCenter>
  )
}
