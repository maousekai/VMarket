import { router } from 'expo-router'
import { Bell, ShoppingCart } from 'lucide-react-native'
import { IconButton } from '../components/ui'
import { useRequireSignIn } from './guest'

/** Icon Gio hang + Thong bao co so tren app bar nguoi mua (muc 5.1). */
export default function HeaderActions({ badges, color, cart = true }) {
  const requireSignIn = useRequireSignIn()
  const open = (path) => requireSignIn() && router.push(path)
  return (
    <>
      {cart ? (
        <IconButton
          icon={ShoppingCart}
          label="Giỏ hàng"
          badge={badges?.cart}
          color={color}
          onPress={() => open('/cart')}
        />
      ) : null}
      <IconButton
        icon={Bell}
        label="Thông báo"
        badge={badges?.unread}
        color={color}
        onPress={() => open('/notifications')}
      />
    </>
  )
}
