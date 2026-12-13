import { useCallback, useEffect, useRef, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { router } from 'expo-router'
import { Bell, CheckCheck } from 'lucide-react-native'
import { getApiError } from '../api/client'
import { listNotifications, markAllNotificationsRead, markNotificationRead } from '../api/shopApi'
import { displayDate } from '../deliveryStatus'
import { makeStyles, radius, spacing, type, useTheme } from '../theme'
import { Button, EmptyState, IconButton, Loading, Notice, Screen } from './ui'

/** Link cua Notification Service -> man trong app ("/orders/<id>" -> chi tiet don). */
export function notificationTarget(link, role) {
  if (!link || typeof link !== 'string') return ''
  const orderId = /^\/orders\/([A-Za-z0-9_-]+)/.exec(link)?.[1]
  if (role === 'shipper') return link.startsWith('/shipper') ? '/' : ''
  return orderId ? `/orders/${orderId}` : ''
}

/** Thong bao trong app (frame 3.94 nguoi mua, 3.95 shipper). */
export default function NotificationsScreen({ role = 'buyer' }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const [state, setState] = useState({ items: [], page: 0, more: false, loading: true, error: '' })
  const request = useRef(null)

  const load = useCallback(async (page = 0) => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setState((previous) => ({ ...previous, loading: true, error: '' }))
    try {
      const data = await listNotifications({ page, size: 20 }, controller.signal)
      if (controller.signal.aborted) return
      const items = data?.items || data?.content || []
      setState((previous) => ({
        items: [
          ...new Map(
            [...(page ? previous.items : []), ...items].map((item) => [item.id, item]),
          ).values(),
        ],
        page,
        more: page + 1 < (data?.totalPages ?? 1),
        loading: false,
        error: '',
      }))
    } catch (failure) {
      if (controller.signal.aborted) return
      setState((previous) => ({ ...previous, loading: false, error: getApiError(failure).message }))
    }
  }, [])

  useEffect(() => {
    load()
    return () => request.current?.abort()
  }, [load])

  async function open(item) {
    if (!item.read) {
      setState((previous) => ({
        ...previous,
        items: previous.items.map((row) => (row.id === item.id ? { ...row, read: true } : row)),
      }))
      markNotificationRead(item.id).catch(() => {})
    }
    const target = notificationTarget(item.link, role)
    if (target) router.push(target)
  }

  async function readAll() {
    try {
      await markAllNotificationsRead()
      setState((previous) => ({
        ...previous,
        items: previous.items.map((row) => ({ ...row, read: true })),
      }))
    } catch (failure) {
      setState((previous) => ({ ...previous, error: getApiError(failure).message }))
    }
  }

  const unread = state.items.some((item) => !item.read)
  return (
    <Screen
      title="Thông báo"
      back="/"
      actions={
        unread ? (
          <IconButton icon={CheckCheck} label="Đánh dấu tất cả đã đọc" onPress={readAll} />
        ) : null
      }
      refreshing={state.loading && !state.items.length}
      onRefresh={() => load()}
      contentStyle={styles.content}
    >
      {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
      {!state.loading && !state.items.length && !state.error && (
        <EmptyState
          icon={Bell}
          title="Bạn chưa có thông báo"
          message="Cập nhật về đơn hàng sẽ hiện ở đây."
        />
      )}
      {state.items.length ? (
        <View style={styles.list}>
          {state.items.map((item, index) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={`${item.read ? '' : 'Chưa đọc. '}${item.title}`}
              onPress={() => open(item)}
              style={({ pressed }) => [
                styles.item,
                index && styles.divider,
                !item.read && styles.unread,
                pressed && styles.pressed,
              ]}
            >
              <View style={[styles.icon, item.read && styles.iconRead]}>
                <Bell size={18} color={item.read ? colors.muted : colors.primary} strokeWidth={2} />
              </View>
              <View style={styles.body}>
                <Text style={[styles.title, !item.read && styles.titleUnread]}>{item.title}</Text>
                {item.message ? <Text style={styles.message}>{item.message}</Text> : null}
                {item.createdAt ? (
                  <Text style={styles.time}>{displayDate(item.createdAt)}</Text>
                ) : null}
              </View>
              {!item.read ? <View style={styles.dot} /> : null}
            </Pressable>
          ))}
        </View>
      ) : null}
      {state.loading && <Loading />}
      {state.more && !state.loading && (
        <Button title="Tải thêm" variant="secondary" onPress={() => load(state.page + 1)} />
      )}
    </Screen>
  )
}

const useStyles = makeStyles((colors) => ({
  content: { gap: spacing(3) },
  list: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    overflow: 'hidden',
  },
  item: { flexDirection: 'row', gap: spacing(3), padding: spacing(4) },
  divider: { borderTopWidth: 1, borderTopColor: colors.outlineVariant },
  unread: { backgroundColor: colors.primaryContainer },
  pressed: { opacity: 0.85 },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  iconRead: { backgroundColor: colors.surfaceVariant },
  body: { flex: 1, gap: spacing(1) },
  title: { ...type.body, color: colors.text },
  titleUnread: { fontWeight: '700' },
  message: { ...type.body, color: colors.muted },
  time: { ...type.caption, color: colors.muted },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 6, backgroundColor: colors.primary },
}))
