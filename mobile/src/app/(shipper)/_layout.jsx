import { router, Stack } from 'expo-router'
import { HeaderActionsContext, HeaderIcon } from '../../components/ui'
import { NotificationCenter, useNotificationCenter } from '../../notifications/NotificationCenter'
import { ShipperProvider, useShipper } from '../../shipper/ShipperProvider'

function ShipperHeaderActions() {
  const { unread } = useNotificationCenter()
  return (
    <HeaderIcon
      glyph="🔔"
      label="Thông báo"
      count={unread}
      onPress={() => router.push('/notifications')}
    />
  )
}

/** Co thong bao moi (vd. vua duoc phan cong chuyen) thi tai lai danh sach chuyen ngay. */
function ShipperNotifications({ children }) {
  const { load } = useShipper()
  return (
    <NotificationCenter role="shipper" onArrived={load}>
      {children}
    </NotificationCenter>
  )
}

// Phan he Shipper (cung app, vai tro SHIPPER). Stack boc nhom tab de man chi tiet / thong bao
// khong phai la tab; ShipperProvider giu danh sach chuyen va GPS chung cho moi man.
export default function ShipperLayout() {
  return (
    <ShipperProvider>
      <ShipperNotifications>
        <HeaderActionsContext.Provider value={ShipperHeaderActions}>
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="assignment/[id]" />
            <Stack.Screen name="notifications" />
            <Stack.Screen name="password" />
          </Stack>
        </HeaderActionsContext.Provider>
      </ShipperNotifications>
    </ShipperProvider>
  )
}
