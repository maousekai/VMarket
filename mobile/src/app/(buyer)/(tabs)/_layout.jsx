import { Tabs } from 'expo-router/js-tabs'
import { House, LayoutGrid, ReceiptText, UserRound } from 'lucide-react-native'
import { BottomNav } from '../../../components/ui'

// IA nguoi mua (phuong an muc 5.1): Trang chu · Danh muc · Don hang · Tai khoan. Gio hang va Thong
// bao len app bar vi can mo tu moi man.
export default function BuyerTabs() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <BottomNav {...props} />}>
      <Tabs.Screen name="index" options={{ title: 'Trang chủ', tabBarIcon: House }} />
      <Tabs.Screen name="categories" options={{ title: 'Danh mục', tabBarIcon: LayoutGrid }} />
      <Tabs.Screen name="orders" options={{ title: 'Đơn hàng', tabBarIcon: ReceiptText }} />
      <Tabs.Screen name="account" options={{ title: 'Tài khoản', tabBarIcon: UserRound }} />
    </Tabs>
  )
}
