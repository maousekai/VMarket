import { Tabs } from 'expo-router/js-tabs'
import { History, Truck, UserRound } from 'lucide-react-native'
import { BottomNav } from '../../../components/ui'

// IA shipper (phuong an muc 6.1): Don giao · Lich su · Tai khoan. Huong dan GPS / chay nen nam trong
// Tai khoan; trang thai GPS hien bang chip tren app bar.
export default function ShipperTabs() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <BottomNav {...props} />}>
      <Tabs.Screen name="index" options={{ title: 'Đơn giao', tabBarIcon: Truck }} />
      <Tabs.Screen name="history" options={{ title: 'Lịch sử', tabBarIcon: History }} />
      <Tabs.Screen name="account" options={{ title: 'Tài khoản', tabBarIcon: UserRound }} />
    </Tabs>
  )
}
