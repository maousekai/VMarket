import { Tabs } from 'expo-router/js-tabs'
import { BottomNav } from '../../../components/ui'

// Thanh dieu huong: Don giao / Vi tri / Lich su theo Figma, them Tai khoan rieng (danh sach loi
// mobile, muc 1 / 9: nut dang xuat truoc day lan trong tab Vi tri).
export default function ShipperTabs() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <BottomNav {...props} />}>
      <Tabs.Screen name="index" options={{ title: 'Đơn giao' }} />
      <Tabs.Screen name="location" options={{ title: 'Vị trí' }} />
      <Tabs.Screen name="history" options={{ title: 'Lịch sử' }} />
      <Tabs.Screen name="account" options={{ title: 'Tài khoản' }} />
    </Tabs>
  )
}
