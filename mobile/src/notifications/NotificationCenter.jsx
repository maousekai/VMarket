import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { AppState, Platform } from 'react-native'
import * as Notifications from 'expo-notifications'
import { router } from 'expo-router'
import { getUnreadCount, listNotifications } from '../api/shopApi'

// Thong bao cua he thong (danh sach loi mobile, muc 8): doc thong bao moi tu notification-service
// moi POLL_MS va khi app quay lai, roi bat thong bao he thong (local notification) cho tung muc
// moi. Bam thong bao -> mo dung man. Khong can Firebase nen chay duoc ca Expo Go lan APK; khi app
// bi tat han thi khong nhan duoc (can push FCM, xem README).
export const POLL_MS = 30_000
const CHANNEL = 'vmarket-updates'

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
})

/** Link cua Notification Service -> man trong app ("/orders/<id>" -> chi tiet don). */
export function notificationTarget(link, role) {
  if (!link || typeof link !== 'string') return ''
  if (role === 'shipper') return '/'
  const orderId = /^\/orders\/([A-Za-z0-9_-]+)/.exec(link)?.[1]
  return orderId ? `/orders/${orderId}` : ''
}

const NotificationContext = createContext({ unread: 0, refresh: () => {} })

async function preparePermission() {
  if (Platform.OS === 'android')
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Cập nhật đơn hàng',
      importance: Notifications.AndroidImportance.HIGH,
    })
  const current = await Notifications.getPermissionsAsync()
  if (current.status === 'granted') return true
  if (current.canAskAgain === false) return false
  return (await Notifications.requestPermissionsAsync()).status === 'granted'
}

/**
 * `role`: 'buyer' | 'shipper'. `onArrived(items)`: goi khi co thong bao moi (vd. shipper tai lai
 * danh sach chuyen ngay khi duoc phan cong).
 */
export function NotificationCenter({ role, onArrived, children }) {
  const [unread, setUnread] = useState(0)
  const seen = useRef(null)
  const allowed = useRef(false)
  const arrived = useRef(onArrived)

  useEffect(() => {
    arrived.current = onArrived
  }, [onArrived])

  const refresh = useCallback(async () => {
    try {
      const [count, page] = await Promise.all([
        getUnreadCount(),
        listNotifications({ page: 0, size: 20 }),
      ])
      setUnread(Number(count) || 0)
      const items = page?.items || page?.content || []
      const fresh = seen.current
        ? items.filter((item) => !item.read && !seen.current.has(item.id))
        : []
      // Lan doc dau chi ghi nho, khong bao lai cac thong bao cu.
      seen.current = new Set([...(seen.current || []), ...items.map((item) => item.id)])
      if (!fresh.length) return
      arrived.current?.(fresh)
      if (!allowed.current) return
      for (const item of fresh.slice(0, 3))
        await Notifications.scheduleNotificationAsync({
          content: {
            title: item.title || 'VMarket',
            body: item.message || '',
            data: { link: item.link || '' },
            ...(Platform.OS === 'android' ? { channelId: CHANNEL } : {}),
          },
          trigger: null,
        })
    } catch {
      // Mat mang / phien het han: lan sau thu lai.
    }
  }, [])

  useEffect(() => {
    let active = true
    preparePermission()
      .then((granted) => {
        allowed.current = active && granted
      })
      .catch(() => {})
    refresh()
    const timer = setInterval(() => {
      if (AppState.currentState !== 'background') refresh()
    }, POLL_MS)
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') refresh()
    })
    const taps = Notifications.addNotificationResponseReceivedListener((response) => {
      const target = notificationTarget(response?.notification?.request?.content?.data?.link, role)
      if (target) router.push(target)
    })
    return () => {
      active = false
      clearInterval(timer)
      subscription.remove()
      taps.remove()
    }
  }, [refresh, role])

  return (
    <NotificationContext.Provider value={{ unread, refresh }}>
      {children}
    </NotificationContext.Provider>
  )
}

export function useNotificationCenter() {
  return useContext(NotificationContext)
}
