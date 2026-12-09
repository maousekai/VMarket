import { useState } from 'react'
import { Linking, Text, View } from 'react-native'
import { router } from 'expo-router'
import { Phone, Truck, WifiOff } from 'lucide-react-native'
import { formatMoney, shortOrderId } from '../api/deliveryApi'
import {
  Button,
  EmptyState,
  IconButton,
  Loading,
  RouteTimeline,
  Screen,
  SegmentedTabs,
  StatusPill,
} from '../components/ui'
import { DELIVERY_STATUS_LABELS, isReturnStatus, MAX_ATTEMPTS, telUrl } from '../deliveryStatus'
import { makeStyles, radius, spacing, type, useTheme } from '../theme'
import { badgeTone } from './AssignmentDetail'
import ShiftBar from './ShiftBar'
import ShipperActions from './ShipperBar'
import { useShipper } from './ShipperProvider'
import TrackingBanner from './TrackingBanner'

/** Loc chuyen theo buoc (muc 6.2). */
const FILTERS = [
  { key: 'all', label: 'Tất cả', statuses: null },
  { key: 'pickup', label: 'Chờ lấy', statuses: ['ASSIGNED'] },
  { key: 'moving', label: 'Đang giao', statuses: ['PICKED_UP', 'IN_TRANSIT'] },
  { key: 'retry', label: 'Giao lại', statuses: ['FAILED'] },
  { key: 'return', label: 'Hoàn về shop', statuses: ['RETURNING', 'RETURN_DROPPED_OFF'] },
]

/**
 * The chuyen (muc 6.2): ma + trang thai + COD ngay o dau the (FR-SHIP-03), "Tuyen giao" thu gon cac
 * diem lay hang -> nguoi nhan, lan giao, nut goi + xem chi tiet.
 */
function TripCard({ assignment }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const returning = isReturnStatus(assignment.status)
  const shops = assignment.pickups || []
  const recipient = returning ? null : assignment.recipient
  const cod = !returning && assignment.paymentMethod === 'COD' && Number(assignment.codAmount) > 0
  const call = telUrl(recipient?.phone)
  const steps = [
    ...shops.map((shop) => ({
      key: shop.shop_id,
      title: `${returning ? 'Trả hàng' : 'Lấy hàng'} · ${shop.name || 'Gian hàng'}`,
      subtitle: shop.address || null,
      state: (returning ? shop.returned_at : shop.picked_up_at) ? 'done' : 'todo',
    })),
    ...(recipient
      ? [
          {
            key: 'recipient',
            title: `Giao cho ${recipient.name || 'người nhận'}`,
            subtitle: recipient.address || null,
            state: ['PICKED_UP', 'IN_TRANSIT'].includes(assignment.status) ? 'current' : 'todo',
          },
        ]
      : []),
  ]
  const attempt = assignment.attempt || 1
  const area = [assignment.ward, assignment.zone && `khu vực ${assignment.zone}`]
    .filter(Boolean)
    .join(' · ')
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.flex}>
          <Text style={styles.code}>{shortOrderId(assignment.orderId)}</Text>
          <StatusPill
            label={DELIVERY_STATUS_LABELS[assignment.status] || assignment.status}
            tone={badgeTone(assignment.status)}
          />
        </View>
        <Text style={[styles.money, !cod && styles.moneyMuted]}>
          {cod
            ? `COD ${formatMoney(assignment.codAmount)}`
            : returning
              ? 'Hoàn hàng'
              : 'Đã thanh toán trước'}
        </Text>
      </View>
      <RouteTimeline steps={steps} />
      {attempt > 1 || area ? (
        <Text style={styles.meta}>
          {[attempt > 1 ? `Lần ${attempt}/${assignment.maxAttempts || MAX_ATTEMPTS}` : null, area]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      ) : null}
      <View style={styles.actions}>
        {call ? (
          <IconButton
            icon={Phone}
            label={`Gọi ${recipient.name || 'người nhận'}`}
            color={colors.primary}
            onPress={() => Linking.openURL(call).catch(() => {})}
            style={styles.call}
          />
        ) : null}
        <Button
          title="Xem chi tiết đơn"
          size="sm"
          style={styles.flex}
          onPress={() =>
            router.push({ pathname: '/assignment/[id]', params: { id: assignment.id } })
          }
        />
      </View>
    </View>
  )
}

/** Tab "Don giao" cua shipper (UC-23): ca lam viec, trang thai GPS, loc buoc, chuyen dang xu ly. */
export default function AssignmentsListScreen() {
  const styles = useStyles()
  const { status, items, error, load, revision, tracking } = useShipper()
  const [refreshing, setRefreshing] = useState(false)
  const [filter, setFilter] = useState('all')

  async function refresh() {
    setRefreshing(true)
    await load()
    setRefreshing(false)
  }

  const tabs = FILTERS.map((item) => ({
    key: item.key,
    label: item.label,
    count: item.statuses
      ? items.filter((assignment) => item.statuses.includes(assignment.status)).length
      : items.length,
  }))
  const statuses = FILTERS.find((item) => item.key === filter)?.statuses
  const visible = statuses ? items.filter((item) => statuses.includes(item.status)) : items

  return (
    <Screen
      title="Đơn được phân công"
      large
      actions={<ShipperActions tracking={tracking} />}
      refreshing={refreshing}
      onRefresh={refresh}
    >
      <ShiftBar revision={revision} onChanged={load} />
      <TrackingBanner tracking={tracking} />
      {items.length > 1 ? (
        <View style={styles.tabs}>
          <SegmentedTabs items={tabs} value={filter} onChange={setFilter} />
        </View>
      ) : null}
      {status === 'loading' && <Loading />}
      {status === 'error' && (
        <EmptyState
          icon={WifiOff}
          tone="danger"
          title="Chưa tải được chuyến"
          message={error}
          action={<Button title="Thử lại" onPress={refresh} />}
        />
      )}
      {status !== 'loading' && !visible.length && status !== 'error' && (
        <EmptyState
          icon={Truck}
          title={items.length ? 'Không có chuyến ở bước này' : 'Chưa có chuyến nào cần giao'}
          message={
            items.length ? null : 'Bắt đầu ca để hệ thống tự phân công đơn trong khu vực của bạn.'
          }
        />
      )}
      {visible.map((assignment) => (
        <TripCard key={assignment.id} assignment={assignment} />
      ))}
    </Screen>
  )
}

const useStyles = makeStyles((colors) => ({
  tabs: { marginHorizontal: -spacing(4) },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    padding: spacing(4),
    gap: spacing(3),
  },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing(3) },
  code: { ...type.titleMedium, color: colors.text, marginBottom: spacing(1) },
  money: { ...type.price, color: colors.price, textAlign: 'right' },
  moneyMuted: { ...type.labelMedium, color: colors.muted },
  meta: { ...type.caption, color: colors.warning },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing(2) },
  call: { backgroundColor: colors.primaryContainer, width: 40, height: 40 },
  flex: { flex: 1 },
}))
