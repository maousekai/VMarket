import { router } from 'expo-router'
import { Bell, ShoppingCart } from 'lucide-react-native'
import { IconButton } from '../components/ui'

/** Icon Gio hang + Thong bao co so tren app bar nguoi mua (muc 5.1). */
export default function HeaderActions({ badges, color, cart = true }) {
  return (
    <>
      {cart ? (
        <IconButton
          icon={ShoppingCart}
          label="Giỏ hàng"
          badge={badges?.cart}
          color={color}
          onPress={() => router.push('/cart')}
        />
      ) : null}
      <IconButton
        icon={Bell}
        label="Thông báo"
        badge={badges?.unread}
        color={color}
        onPress={() => router.push('/notifications')}
      />
    </>
  )
}
