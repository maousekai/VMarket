import { useCallback, useState } from 'react'
import { useFocusEffect } from 'expo-router'
import { getCart, getUnreadNotificationCount } from '../api/shopApi'

/**
 * So tren icon gio / chuong cua app bar: doc lai moi khi man duoc focus; `refresh` goi sau khi them
 * vao gio. Loi mang thi giu so cu, khong bao loi (badge chi la goi y).
 */
export default function useBuyerBadges() {
  const [badges, setBadges] = useState({ cart: 0, unread: 0 })

  const refresh = useCallback(() => {
    getCart()
      .then((cart) => setBadges((previous) => ({ ...previous, cart: cart?.totalQuantity || 0 })))
      .catch(() => {})
    getUnreadNotificationCount()
      .then((data) => setBadges((previous) => ({ ...previous, unread: data?.count || 0 })))
      .catch(() => {})
  }, [])

  useFocusEffect(refresh)
  return { ...badges, refresh }
}
