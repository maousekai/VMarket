import { Text, View } from 'react-native'
import { router } from 'expo-router'
import { CircleCheck } from 'lucide-react-native'
import { ActionBar, Button, ListGroup, ListRow, Screen } from '../components/ui'
import { makeStyles, spacing, type, useTheme } from '../theme'
import { shortOrderId } from './catalog'

/** Dat COD thanh cong (muc 5.7): cung bo cuc man ket qua thanh toan. */
export default function OrderSuccessScreen({ ids }) {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <Screen
      title="Đặt hàng thành công"
      back="/orders"
      onBack={() => router.navigate('/orders')}
      footer={
        <ActionBar>
          <Button
            title="Về trang chủ"
            size="lg"
            style={styles.grow}
            onPress={() => router.navigate('/')}
          />
        </ActionBar>
      }
    >
      <View style={styles.hero}>
        <View style={styles.icon}>
          <CircleCheck size={40} color={colors.success} strokeWidth={1.75} />
        </View>
        <Text style={styles.title} accessibilityRole="header">
          {ids.length > 1 ? `Đã đặt ${ids.length} đơn COD` : 'Đã đặt đơn COD'}
        </Text>
        <Text style={styles.message}>
          Chờ gian hàng xác nhận. Bạn thanh toán tiền mặt khi nhận hàng. Phí vận chuyển: miễn phí.
        </Text>
      </View>
      <ListGroup>
        {ids.map((id, index) => (
          <ListRow
            key={id}
            title={ids.length > 1 ? `Xem đơn ${index + 1}` : 'Xem đơn hàng'}
            subtitle={`Đơn ${shortOrderId(id)}`}
            onPress={() => router.push({ pathname: '/orders/[id]', params: { id } })}
          />
        ))}
      </ListGroup>
    </Screen>
  )
}

const useStyles = makeStyles((colors) => ({
  hero: { alignItems: 'center', gap: spacing(2), paddingVertical: spacing(8) },
  icon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.successSoft,
    marginBottom: spacing(2),
  },
  title: { ...type.titleLarge, color: colors.text, textAlign: 'center' },
  message: {
    ...type.body,
    color: colors.muted,
    textAlign: 'center',
    paddingHorizontal: spacing(4),
  },
  grow: { flex: 1 },
}))
