import { useState } from 'react'
import { ScrollView } from 'react-native'
import { router } from 'expo-router'
import {
  Badge,
  Body,
  Button,
  Card,
  Choice,
  Heading,
  Label,
  Lines,
  Loading,
  Notice,
  Screen,
} from '../components/ui'
import {
  DELIVERY_STATUS_LABELS,
  displayDate,
  isReturnStatus,
  MAX_ATTEMPTS,
} from '../deliveryStatus'
import { makeStyles, spacing } from '../theme'
import { badgeTone, orderLine } from './AssignmentDetail'
import ShiftBar from './ShiftBar'
import { useShipper } from './ShipperProvider'
import TrackingBanner from './TrackingBanner'

/** Nhom chuyen theo buoc (danh sach loi mobile, muc 11). */
export const STEPS = [
  ['all', 'Tất cả', () => true],
  ['pickup', 'Chờ lấy hàng', (s) => s === 'ASSIGNED'],
  ['delivering', 'Đang giao', (s) => s === 'PICKED_UP' || s === 'IN_TRANSIT'],
  ['retry', 'Chờ giao lại', (s) => s === 'FAILED'],
  ['return', 'Hoàn hàng', (s) => isReturnStatus(s)],
]

/** Mot chuyen trong danh sach (frame 3.11): diem lay hang, nguoi nhan, khu, nut xem chi tiet. */
function AssignmentSummary({ assignment }) {
  const returning = isReturnStatus(assignment.status)
  const shops = assignment.pickups || []
  const recipient = returning ? null : assignment.recipient
  const failures = (assignment.failures || []).length
  return (
    <>
      <Label>{orderLine(assignment)}</Label>
      <Badge
        label={DELIVERY_STATUS_LABELS[assignment.status] || assignment.status}
        tone={badgeTone(assignment.status)}
      />
      {/* So lan that bai va gio duoc giao lai ngay tren the (muc 12). */}
      {failures > 0 || assignment.earliestRetryAt ? (
        <Body muted>
          {[
            failures
              ? `Đã thất bại ${failures} lần · lần giao ${assignment.attempt || 1}/${assignment.maxAttempts || MAX_ATTEMPTS}`
              : null,
            assignment.status === 'FAILED' && assignment.earliestRetryAt
              ? `giao lại từ ${displayDate(assignment.earliestRetryAt)}`
              : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Body>
      ) : null}
      {shops.map((shop) => (
        <Card
          key={shop.shop_id}
          title={`${returning ? 'Trả hàng' : 'Lấy hàng'} · ${shop.name || 'Gian hàng'}`}
        >
          <Lines lines={[shop.address || null]} />
        </Card>
      ))}
      {recipient && (
        <Card title={`Giao cho ${recipient.name || 'người nhận'}`}>
          <Lines lines={[recipient.address || null, recipient.phone || null]} />
        </Card>
      )}
      {assignment.zone || assignment.ward ? (
        <Body muted>
          {[assignment.ward, assignment.zone && `khu vực ${assignment.zone}`]
            .filter(Boolean)
            .join(' · ')}
        </Body>
      ) : null}
      <Button
        title="Xem chi tiết đơn"
        onPress={() => router.push({ pathname: '/assignment/[id]', params: { id: assignment.id } })}
      />
    </>
  )
}

/** Tab "Don giao" cua shipper (UC-23): ca lam viec, trang thai GPS, chuyen dang xu ly. */
export default function AssignmentsListScreen() {
  const styles = useStyles()
  const { status, items, error, load, revision, tracking } = useShipper()
  const [refreshing, setRefreshing] = useState(false)
  const [step, setStep] = useState('all')
  const counts = Object.fromEntries(
    STEPS.map(([key, , match]) => [key, items.filter((item) => match(item.status)).length]),
  )
  const shown = items.filter((item) => STEPS.find(([key]) => key === step)[2](item.status))

  async function refresh() {
    setRefreshing(true)
    await load()
    setRefreshing(false)
  }

  return (
    <Screen title="VMarket Shipper" role="shipper" refreshing={refreshing} onRefresh={refresh}>
      <Heading>Đơn được phân công</Heading>
      <ShiftBar revision={revision} onChanged={load} />
      <TrackingBanner tracking={tracking} />
      {items.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.steps}
        >
          {STEPS.map(([key, label]) => (
            <Choice
              key={key}
              value={`${label} (${counts[key]})`}
              selected={step === key}
              onPress={() => setStep(key)}
            />
          ))}
        </ScrollView>
      )}
      {status === 'loading' && <Loading />}
      {status === 'error' && (
        <>
          <Notice tone="danger">{error}</Notice>
          <Button title="Thử lại" onPress={refresh} />
        </>
      )}
      {status !== 'loading' && !items.length && status !== 'error' && (
        <Card title="Chưa có chuyến nào cần giao">
          <Body>Bắt đầu ca để hệ thống tự phân công đơn trong khu vực của bạn.</Body>
        </Card>
      )}
      {items.length > 0 && !shown.length && <Body muted>Không có chuyến nào ở bước này.</Body>}
      {shown.map((assignment) => (
        <AssignmentSummary key={assignment.id} assignment={assignment} />
      ))}
    </Screen>
  )
}

const useStyles = makeStyles(() => ({
  steps: { gap: spacing(2), paddingVertical: spacing(1) },
}))
