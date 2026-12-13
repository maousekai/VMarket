import { useCallback, useState } from 'react'
import { useFocusEffect } from 'expo-router'
import { getCart, getUnreadNotificationCount } from '../api/shopApi'
import { useAuth } from '../auth/AuthProvider'

/**
 * So tren icon gio / chuong cua app bar: doc lai moi khi man duoc focus; `refresh` goi sau khi them
 * vao gio. Loi mang thi giu so cu, khong bao loi (badge chi la goi y).
 */
export default function useBuyerBadges() {
  const { status } = useAuth()
  const [badges, setBadges] = useState({ cart: 0, unread: 0 })
  const signedIn = status === 'signedIn'

  const refresh = useCallback(() => {
    // Khach: gio hang va thong bao can tai khoan, khong goi API.
    if (!signedIn) return
    getCart()
      .then((cart) => setBadges((previous) => ({ ...previous, cart: cart?.totalQuantity || 0 })))
      .catch(() => {})
    getUnreadNotificationCount()
      .then((data) => setBadges((previous) => ({ ...previous, unread: data?.count || 0 })))
      .catch(() => {})
  }, [signedIn])

  useFocusEffect(refresh)
  return { ...badges, refresh }
}
