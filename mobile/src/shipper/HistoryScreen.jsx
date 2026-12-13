import { useCallback, useEffect, useRef, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { router } from 'expo-router'
import { History } from 'lucide-react-native'
import { getApiError } from '../api/client'
import { formatMoney, listMyAssignments, shortOrderId } from '../api/deliveryApi'
import {
  Button,
  Chip,
  ChipRow,
  EmptyState,
  Lines,
  Loading,
  Notice,
  Screen,
  Section,
  StatusPill,
} from '../components/ui'
import { DELIVERY_STATUS_LABELS } from '../deliveryStatus'
import { makeStyles, radius, spacing, type } from '../theme'
import { badgeTone } from './AssignmentDetail'

const PAGE_SIZE = 20
/** Loc theo trang thai ket thuc, loc o server (scope=finished&status=). */
const FILTERS = [
  { key: '', label: 'Tất cả' },
  { key: 'DELIVERED', label: 'Đã giao' },
  { key: 'RETURN_DROPPED_OFF', label: 'Chờ shop nhận lại' },
  { key: 'RETURNED', label: 'Đã hoàn về shop' },
]
const time = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false })
const day = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit' })
const dayKey = new Intl.DateTimeFormat('vi-VN', {
  weekday: 'long',
  day: '2-digit',
  month: '2-digit',
})
const at = (value) => (value ? `${time.format(new Date(value))}` : '')

/** Hanh trinh mot don da ket thuc (frame 3.27): moc nhan phan cong, that bai, ket thuc, COD. */
function journey(assignment) {
  const lines = []
  if (assignment.assignedAt)
    lines.push(
      `${day.format(new Date(assignment.assignedAt))} · ${at(assignment.assignedAt)} Nhận phân công`,
    )
  for (const shop of assignment.pickups || []) {
    if (shop.picked_up_at)
      lines.push(`${at(shop.picked_up_at)} Đã lấy hàng · ${shop.name || 'shop'}`)
    if (shop.returned_at) lines.push(`${at(shop.returned_at)} Đã trả hàng · ${shop.name || 'shop'}`)
  }
  for (const failure of assignment.failures || [])
    lines.push(`${at(failure.occurred_at)} Giao thất bại · ${failure.public_reason || ''}`)
  if (assignment.completedAt)
    lines.push(
      `${at(assignment.completedAt)} ${DELIVERY_STATUS_LABELS[assignment.status] || assignment.status}`,
    )
  if (assignment.status === 'DELIVERED' && Number(assignment.codAmount) > 0)
    lines.push(`Đã thu COD: ${formatMoney(assignment.codAmount)}`)
  if (assignment.status === 'DELIVERED') lines.push('Chia sẻ vị trí đã dừng.')
  return lines
}

/** Nhom chuyen theo ngay ket thuc: "Hom nay · 5 don · COD 1.250.000d" (muc 6.4). */
function groupByDay(items) {
  const today = dayKey.format(new Date())
  const groups = new Map()
  for (const item of items) {
    const when = item.completedAt || item.assignedAt
    const label = when ? dayKey.format(new Date(when)) : 'Không rõ ngày'
    if (!groups.has(label)) groups.set(label, [])
    groups.get(label).push(item)
  }
  return [...groups].map(([label, rows]) => {
    const cod = rows
      .filter((row) => row.status === 'DELIVERED')
      .reduce((sum, row) => sum + Number(row.codAmount || 0), 0)
    return {
      label: label === today ? 'Hôm nay' : label,
      summary: [`${rows.length} đơn`, cod ? `COD ${formatMoney(cod)}` : null]
        .filter(Boolean)
        .join(' · '),
      rows,
    }
  })
}

/** Tab "Lich su": chuyen da ket thuc nhom theo ngay, phan trang (scope=finished). */
export default function HistoryScreen() {
  const styles = useStyles()
  const [state, setState] = useState({ items: [], page: 0, more: false, loading: true, error: '' })
  const [filter, setFilter] = useState('')
  const request = useRef(null)

  const load = useCallback(async (page = 0, status = '') => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setState((previous) => ({ ...previous, loading: true, error: '' }))
    try {
      const items = await listMyAssignments({
        scope: 'finished',
        status: status || undefined,
        page,
        size: PAGE_SIZE,
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      setState((previous) => ({
        items: [
          ...new Map(
            [...(page ? previous.items : []), ...items].map((item) => [item.id, item]),
          ).values(),
        ],
        page,
        more: items.length === PAGE_SIZE,
        loading: false,
        error: '',
      }))
    } catch (failure) {
      if (controller.signal.aborted) return
      setState((previous) => ({
        ...previous,
        loading: false,
        error: getApiError(failure).message,
      }))
    }
  }, [])

  useEffect(() => {
    load(0, filter)
    return () => request.current?.abort()
  }, [load, filter])

  function choose(key) {
    if (key === filter) return
    setState((previous) => ({ ...previous, items: [], more: false }))
    setFilter(key)
  }

  return (
    <Screen
      title="Lịch sử giao đơn"
      large
      refreshing={state.loading && !state.items.length}
      onRefresh={() => load(0, filter)}
    >
      <ChipRow>
        {FILTERS.map((item) => (
          <Chip
            key={item.key || 'all'}
            label={item.label}
            selected={item.key === filter}
            onPress={() => choose(item.key)}
          />
        ))}
      </ChipRow>
      {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
      {!state.loading && !state.items.length && !state.error && (
        <EmptyState
          icon={History}
          title={filter ? 'Không có chuyến ở trạng thái này' : 'Chưa có chuyến nào kết thúc'}
        />
      )}
      {groupByDay(state.items).map((group) => (
        <Section key={group.label} title={group.label} meta={group.summary}>
          {group.rows.map((assignment) => (
            <Pressable
              key={assignment.id}
              accessibilityRole="button"
              accessibilityLabel={`Xem đơn ${shortOrderId(assignment.orderId)}`}
              onPress={() =>
                router.push({ pathname: '/assignment/[id]', params: { id: assignment.id } })
              }
              style={({ pressed }) => [styles.card, pressed && styles.pressed]}
            >
              <View style={styles.head}>
                <Text style={styles.code}>{shortOrderId(assignment.orderId)}</Text>
                <StatusPill
                  label={DELIVERY_STATUS_LABELS[assignment.status] || assignment.status}
                  tone={badgeTone(assignment.status)}
                />
                <Text style={styles.time}>{at(assignment.completedAt)}</Text>
              </View>
              <Lines lines={journey(assignment)} style={styles.journey} />
            </Pressable>
          ))}
        </Section>
      ))}
      {state.loading && <Loading />}
      {state.more && !state.loading && (
        <Button title="Tải thêm" variant="secondary" onPress={() => load(state.page + 1, filter)} />
      )}
    </Screen>
  )
}

const useStyles = makeStyles((colors) => ({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    padding: spacing(4),
    gap: spacing(2),
  },
  pressed: { opacity: 0.85 },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing(2) },
  code: { ...type.label, color: colors.text, flex: 1 },
  time: { ...type.caption, color: colors.muted },
  journey: { ...type.caption, color: colors.muted },
}))
