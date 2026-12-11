import { useCallback, useEffect, useState } from 'react'
import { Alert, Text, View } from 'react-native'
import { getApiError } from '../api/client'
import { endShift, getShift, startShift } from '../api/deliveryApi'
import { Button, Notice } from '../components/ui'
import { makeStyles, radius, spacing, type } from '../theme'

const timeFormat = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit' })

/**
 * Nut "Bat dau ca" / "Ket thuc ca" o dau man "Don giao" (review PR 68 lan 3, phan 2). Chi shipper
 * dang trong ca moi duoc tu dong giao don; vao ca KHONG bat GPS.
 */
export default function ShiftBar({ revision, onChanged }) {
  const styles = useStyles()
  const [shift, setShift] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    getShift()
      .then((data) => current && setShift(data))
      .catch((failure) => current && setError(getApiError(failure).message))
    return () => {
      current = false
    }
  }, [revision])

  const run = useCallback(
    async (action) => {
      setBusy(true)
      setError('')
      try {
        setShift(await action())
        onChanged?.()
      } catch (failure) {
        const apiError = getApiError(failure)
        if (apiError.code === 'SHIFT_END_CONFIRM_REQUIRED') {
          Alert.alert('Kết thúc ca?', `${apiError.message}. Bạn vẫn muốn kết thúc ca?`, [
            { text: 'Ở lại ca', style: 'cancel' },
            {
              text: 'Kết thúc ca',
              style: 'destructive',
              onPress: () => run(() => endShift({ releaseUnpicked: true })),
            },
          ])
        } else setError(apiError.message)
      } finally {
        setBusy(false)
      }
    },
    [onChanged],
  )

  if (!shift && !error) return null
  const onShift = Boolean(shift?.onShift)
  return (
    <View style={[styles.bar, onShift ? styles.on : styles.off]} accessibilityLabel="Ca làm việc">
      <View style={styles.text}>
        <View style={styles.titleRow}>
          <View style={[styles.dot, onShift ? styles.dotOn : styles.dotOff]} />
          <Text style={styles.title}>{onShift ? 'Bạn đang trong ca' : 'Bạn đang ngoài ca'}</Text>
        </View>
        <Text style={styles.subtitle}>
          {onShift
            ? `Đang nhận đơn mới${shift.shiftChangedAt ? ` · vào ca lúc ${timeFormat.format(new Date(shift.shiftChangedAt))}` : ''}`
            : 'Bạn đang ngoài ca, sẽ không được giao đơn mới.'}
        </Text>
        {error ? <Notice tone="danger">{error}</Notice> : null}
      </View>
      {shift ? (
        <Button
          title={onShift ? 'Kết thúc ca' : 'Bắt đầu ca'}
          variant={onShift ? 'secondary' : 'primary'}
          size="sm"
          loading={busy}
          disabled={busy}
          onPress={() => run(onShift ? () => endShift() : startShift)}
        />
      ) : null}
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    padding: spacing(4),
    borderRadius: radius.md,
    gap: spacing(3),
  },
  on: { backgroundColor: colors.successSoft },
  off: { backgroundColor: colors.warningSoft },
  text: { flex: 1, minWidth: 180, gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing(2) },
  dot: { width: 10, height: 10, borderRadius: 5 },
  dotOn: { backgroundColor: colors.success },
  dotOff: { backgroundColor: colors.warning },
  title: { ...type.titleMedium, color: colors.text },
  subtitle: { ...type.body, color: colors.muted },
}))
