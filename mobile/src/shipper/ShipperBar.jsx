import { Pressable, Text, View } from 'react-native'
import { router } from 'expo-router'
import { Bell } from 'lucide-react-native'
import { IconButton } from '../components/ui'
import { makeStyles, radius, spacing, type } from '../theme'

/**
 * Chip GPS tren app bar shipper (muc 6.1): chi hien khi co chuyen can gui vi tri; xanh khi server da
 * nhan diem, do khi mat tin hieu / bi tu choi. Cham de mo Tai khoan (huong dan vi tri & chay nen).
 */
export function GpsChip({ tracking }) {
  const styles = useStyles()
  if (!tracking?.trackingCount) return null
  const bad =
    tracking.stalled || ['denied', 'servicesOff', 'error', 'revoked'].includes(tracking.mode)
  const label = bad ? 'Mất GPS' : tracking.sharing ? 'Đang chia sẻ' : 'Chờ GPS'
  const tone = bad ? 'danger' : tracking.sharing ? 'success' : 'warning'
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`GPS: ${label}. Mở hướng dẫn vị trí`}
      onPress={() => router.navigate('/account')}
      hitSlop={8}
      style={[styles.chip, styles[`chip_${tone}`]]}
    >
      <View style={[styles.dot, styles[`dot_${tone}`]]} />
      <Text style={[styles.text, styles[`text_${tone}`]]}>{label}</Text>
    </Pressable>
  )
}

/** Hanh dong app bar shipper: chip GPS + chuong thong bao. */
export default function ShipperActions({ tracking }) {
  return (
    <>
      <GpsChip tracking={tracking} />
      <IconButton icon={Bell} label="Thông báo" onPress={() => router.push('/notifications')} />
    </>
  )
}

const useStyles = makeStyles((colors) => ({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(1.5),
    paddingHorizontal: spacing(2.5),
    height: 28,
    borderRadius: radius.full,
    marginRight: spacing(1),
  },
  chip_success: { backgroundColor: colors.successSoft },
  chip_warning: { backgroundColor: colors.warningSoft },
  chip_danger: { backgroundColor: colors.dangerSoft },
  dot: { width: 8, height: 8, borderRadius: 4 },
  dot_success: { backgroundColor: colors.success },
  dot_warning: { backgroundColor: colors.warning },
  dot_danger: { backgroundColor: colors.danger },
  text: { ...type.labelSmall },
  text_success: { color: colors.success },
  text_warning: { color: colors.warning },
  text_danger: { color: colors.danger },
}))
