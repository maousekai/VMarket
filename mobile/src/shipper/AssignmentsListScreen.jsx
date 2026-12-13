import { useCallback, useEffect, useState } from 'react'
import { Linking, Pressable, Text, View } from 'react-native'
import { router, useFocusEffect } from 'expo-router'
import { Phone, Truck, WifiOff } from 'lucide-react-native'
import { formatMoney, isPendingOffer, shortOrderId } from '../api/deliveryApi'
import {
  Button,
  EmptyState,
  IconButton,
  Loading,
  RouteTimeline,
  Notice,
  Screen,
  Section,
  SegmentedTabs,
  StatusPill,
} from '../components/ui'
import { DELIVERY_STATUS_LABELS, isReturnStatus, MAX_ATTEMPTS, telUrl } from '../deliveryStatus'
import { makeStyles, radius, spacing, type, useTheme } from '../theme'
import { badgeTone } from './AssignmentDetail'
import { offerCountdown, useNow, useOfferActions } from './offers'
import ShiftBar from './ShiftBar'
import ShipperActions from './ShipperBar'
import { useShipper } from './ShipperProvider'
import TrackingBanner from './TrackingBanner'

/** Man Don giao dang mo thi tai lai theo chu ky nay de loi moi moi (han 5 phut) hien kip. */
export const OFFER_POLL_MS = 15_000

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

/** Lo trinh rut gon cua mot chuyen chua bat dau: cac shop can lay -> nguoi nhan. */
const plannedSteps = (assignment) => [
  ...(assignment.pickups || []).map((shop) => ({
    key: shop.shop_id,
    title: shop.name || 'Gian hàng',
    subtitle: shop.address || null,
    state: 'todo',
  })),
  ...(assignment.recipient
    ? [
        {
          key: 'recipient',
          title: assignment.recipient.name || 'Người nhận',
          subtitle: assignment.recipient.address || null,
          state: 'todo',
        },
      ]
    : []),
]

/** The loi moi (muc 6.2): dem nguoc 5 phut, COD, lo trinh, Tu choi / Nhan don. */
function OfferCard({ assignment, now, onAccepted, onGone }) {
  const styles = useStyles()
  const { accept, decline, busy, error } = useOfferActions(assignment, { onAccepted, onGone })
  const left = offerCountdown(assignment, now)
  const cod = assignment.paymentMethod === 'COD' && Number(assignment.codAmount) > 0
  const code = shortOrderId(assignment.orderId)
  return (
    <View style={[styles.card, styles.offer]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Xem đơn mời ${code}`}
        onPress={() => router.push({ pathname: '/assignment/[id]', params: { id: assignment.id } })}
        style={styles.offerBody}
      >
        <View style={styles.head}>
          <View style={styles.flex}>
            <Text style={styles.code}>{code}</Text>
            <StatusPill label={left ? `Còn ${left}` : 'Hết hạn'} tone="warning" />
          </View>
          <Text style={[styles.money, !cod && styles.moneyMuted]}>
            {cod ? `COD ${formatMoney(assignment.codAmount)}` : 'Đã thanh toán trước'}
          </Text>
        </View>
        <RouteTimeline steps={plannedSteps(assignment)} />
      </Pressable>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <View style={styles.actions}>
        <Button
          title="Từ chối"
          variant="secondary"
          size="sm"
          style={styles.flex}
          loading={busy === 'decline'}
          disabled={Boolean(busy)}
          onPress={decline}
        />
        <Button
          title="Nhận đơn"
          size="sm"
          style={styles.flex}
          loading={busy === 'accept'}
          disabled={Boolean(busy) || !left}
          onPress={accept}
        />
      </View>
    </View>
  )
}

/** Tab "Don giao" cua shipper (UC-23): ca lam viec, trang thai GPS, loc buoc, chuyen dang xu ly. */
export default function AssignmentsListScreen() {
  const styles = useStyles()
  const { status, items: all, error, load, revision, tracking, onChanged } = useShipper()
  const [refreshing, setRefreshing] = useState(false)
  const [filter, setFilter] = useState('all')
  const offers = all.filter(isPendingOffer)
  const items = all.filter((item) => !isPendingOffer(item))
  const now = useNow(offers.length > 0)
  const expired = offers.some((offer) => !offerCountdown(offer, now))

  // Loi moi het han: server chuyen don cho nguoi khac trong vai giay, tai lai de don bien mat.
  useEffect(() => {
    if (!expired) return undefined
    const timer = setTimeout(load, 6000)
    return () => clearTimeout(timer)
  }, [expired, load, revision])

  useFocusEffect(
    useCallback(() => {
      const timer = setInterval(() => load({ quiet: true }), OFFER_POLL_MS)
      return () => clearInterval(timer)
    }, [load]),
  )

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
  // Thanh loc bi an khi con <= 1 chuyen: khi do bo loc cu khong duoc giau chuyen con lai.
  const showTabs = items.length > 1
  const activeFilter = showTabs ? filter : 'all'
  const statuses = FILTERS.find((item) => item.key === activeFilter)?.statuses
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
      {showTabs ? (
        <View style={styles.tabs}>
          <SegmentedTabs items={tabs} value={activeFilter} onChange={setFilter} />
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
      {offers.length ? (
        <Section title="Chờ bạn nhận" meta={`${offers.length} đơn`}>
          {offers.map((assignment) => (
            <OfferCard
              key={assignment.id}
              assignment={assignment}
              now={now}
              onAccepted={onChanged}
              onGone={load}
            />
          ))}
        </Section>
      ) : null}
      {status !== 'loading' && !visible.length && status !== 'error' && !offers.length && (
        <EmptyState
          icon={Truck}
          title={items.length ? 'Không có chuyến ở bước này' : 'Chưa có chuyến nào cần giao'}
          message={
            items.length
              ? null
              : 'Bắt đầu ca để nhận lời mời giao đơn trong khu vực của bạn. Mỗi lời mời có 5 phút để nhận.'
          }
        />
      )}
      {offers.length && visible.length ? (
        <Section title="Chuyến của bạn" meta={`${visible.length} chuyến`}>
          {visible.map((assignment) => (
            <TripCard key={assignment.id} assignment={assignment} />
          ))}
        </Section>
      ) : (
        visible.map((assignment) => <TripCard key={assignment.id} assignment={assignment} />)
      )}
    </Screen>
  )
}

const useStyles = makeStyles((colors) => ({
  tabs: { marginHorizontal: -spacing(4) },
  offer: { borderColor: colors.primary },
  offerBody: { gap: spacing(3) },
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
