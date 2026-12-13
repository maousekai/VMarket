import { Linking, Text, View } from 'react-native'
import { router } from 'expo-router'
import { Phone, Truck } from 'lucide-react-native'
import {
  Avatar,
  Button,
  Card,
  EmptyState,
  IconButton,
  Loading,
  Notice,
  RouteTimeline,
  Screen,
  Section,
  StatusPill,
} from '../components/ui'
import { BUYER_DELIVERY_STATUS_LABELS, canBuyerTrack, displayDate, telUrl } from '../deliveryStatus'
import { makeStyles, spacing, type, useTheme } from '../theme'
import { shortOrderId } from './catalog'
import DeliveryMap from './DeliveryMap'
import useBuyerDelivery from './useBuyerDelivery'

const STALE_MS = 2 * 60_000
const time = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false })

/** Gop cac dong lien tiep cung trang thai (giong web #73) de hanh trinh khong lap nhan. */
function journey(history, label) {
  const rows = []
  for (const entry of history) {
    const title = label(entry.status)
    if (rows.at(-1)?.title === title && !entry.public_reason) continue
    rows.push({
      key: `${entry.occurred_at}-${entry.status}`,
      title,
      meta: displayDate(entry.occurred_at),
      subtitle: entry.public_reason || null,
    })
  }
  return rows.map((row, index) => ({
    ...row,
    state: index === rows.length - 1 ? 'current' : 'done',
  }))
}

/**
 * Theo doi giao hang (muc 5.9): ban do len dau khi shipper dang giao, trang thai + "Truc tiep",
 * shipper (avatar, nut goi), hanh trinh theo dau an "Tuyen giao" voi ly do cong khai.
 */
export default function DeliveryScreen({ orderId }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const state = useBuyerDelivery(orderId || null)
  const { assignment, history } = state
  const phone = telUrl(assignment?.shipper?.phone)
  const showMap = state.authorized && canBuyerTrack(assignment?.status)
  const status = (value) => BUYER_DELIVERY_STATUS_LABELS[value] || 'Đang xử lý'
  const recordedAt = assignment?.location?.recordedAt
  const stale = showMap && (!recordedAt || Date.now() - Date.parse(recordedAt) > STALE_MS)

  return (
    <Screen
      title="Theo dõi đơn hàng"
      subtitle={shortOrderId(orderId)}
      back="/orders"
      refreshing={state.loading && !!assignment}
      onRefresh={state.retry}
    >
      {state.loading && !assignment ? <Loading /> : null}
      {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
      {!state.loading && !assignment && !state.error ? (
        <EmptyState
          icon={Truck}
          title="Chưa có chuyến giao"
          message="Gian hàng chưa bàn giao đơn cho đơn vị vận chuyển."
        />
      ) : null}
      {assignment && (
        <>
          {showMap && (
            <DeliveryMap location={assignment.location} deliveryPoint={assignment.deliveryPoint} />
          )}
          <Card>
            <View style={styles.statusRow}>
              <Text style={styles.status} accessibilityRole="header">
                {status(assignment.status)}
              </Text>
              <StatusPill
                label={state.live ? 'Trực tiếp' : 'Đang kết nối'}
                tone={state.live ? 'success' : 'neutral'}
              />
            </View>
            {assignment.earliestRetryAt ? (
              <Text style={styles.body}>
                {`Dự kiến giao lại từ ${displayDate(assignment.earliestRetryAt)}`}
              </Text>
            ) : null}
            {showMap && !stale && recordedAt ? (
              <Text
                style={styles.meta}
              >{`Vị trí cập nhật lúc ${time.format(new Date(recordedAt))}`}</Text>
            ) : null}
            {!showMap && !['DELIVERED', 'RETURNED'].includes(assignment.status) ? (
              <Text style={styles.meta}>
                Bản đồ hiển thị khi shipper đã lấy hàng và đang giao tới bạn.
              </Text>
            ) : null}
            {assignment.shipper?.name ? (
              <View style={styles.shipper}>
                <Avatar name={assignment.shipper.name} />
                <View style={styles.flex}>
                  <Text style={styles.label}>{`Shipper ${assignment.shipper.name}`}</Text>
                  {assignment.shipper.phone ? (
                    <Text style={styles.meta}>{assignment.shipper.phone}</Text>
                  ) : null}
                </View>
                {phone ? (
                  <IconButton
                    icon={Phone}
                    label={`Gọi ${assignment.shipper.phone}`}
                    color={colors.primary}
                    onPress={() => Linking.openURL(phone).catch(() => {})}
                    style={styles.call}
                  />
                ) : null}
              </View>
            ) : null}
          </Card>
          {stale ? (
            <Notice tone="warning">
              {recordedAt
                ? `Vị trí chưa cập nhật. Vị trí cuối lúc ${time.format(new Date(recordedAt))}. Shipper có thể đang mất sóng; bản đồ sẽ tự cập nhật khi có vị trí mới.`
                : 'Vị trí chưa cập nhật. Đang chờ vị trí đầu tiên của shipper.'}
            </Notice>
          ) : null}
          {history.length > 0 && (
            <Section title="Hành trình">
              <Card>
                <RouteTimeline steps={journey(history, status)} />
              </Card>
            </Section>
          )}
        </>
      )}
      <Button
        title="Xem chi tiết đơn"
        variant="secondary"
        onPress={() => router.push({ pathname: '/orders/[id]', params: { id: orderId } })}
      />
    </Screen>
  )
}

const useStyles = makeStyles((colors) => ({
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: spacing(3) },
  status: { ...type.titleMedium, color: colors.text, flex: 1 },
  body: { ...type.body, color: colors.text },
  label: { ...type.label, color: colors.text },
  meta: { ...type.caption, color: colors.muted },
  shipper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    paddingTop: spacing(3),
    borderTopWidth: 1,
    borderTopColor: colors.outlineVariant,
  },
  call: { backgroundColor: colors.primaryContainer },
  flex: { flex: 1, gap: 2 },
}))
