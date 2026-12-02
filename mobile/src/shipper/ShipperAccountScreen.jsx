import { useCallback, useState } from 'react'
import { router, useFocusEffect } from 'expo-router'
import { getShift } from '../api/deliveryApi'
import { useAuth } from '../auth/AuthProvider'
import { Button, Card, Heading, Lines, Notice, Screen } from '../components/ui'
import { stopTracking } from './locationTracking'

/**
 * Tab "Tai khoan" cua shipper (danh sach loi mobile, muc 1 / 9): thong tin shipper, khu phu trach,
 * doi mat khau va dang xuat - tach khoi tab "Vi tri" (chi con phan GPS).
 */
export default function ShipperAccountScreen() {
  const { session, logout } = useAuth()
  const [info, setInfo] = useState(null)
  const [signingOut, setSigningOut] = useState(false)

  useFocusEffect(
    useCallback(() => {
      let current = true
      getShift()
        .then((data) => current && setInfo(data))
        .catch(() => {})
      return () => {
        current = false
      }
    }, []),
  )

  async function signOut() {
    setSigningOut(true)
    // Khong de GPS tiep tuc chay nen sau khi shipper dang xuat.
    await stopTracking().catch(() => {})
    await logout()
  }

  return (
    <Screen title="Tài khoản" role="shipper">
      <Heading>{info?.name || session?.username || 'Shipper'}</Heading>
      <Card title="Thông tin shipper">
        <Lines
          lines={[
            session?.email || null,
            info?.phone ? `SĐT: ${info.phone}` : null,
            info?.zone ? `Khu phụ trách: ${info.zone}` : null,
            info ? (info.onShift ? 'Đang trong ca' : 'Đang ngoài ca') : null,
          ]}
        />
      </Card>
      {info?.activeTrips ? (
        <Notice tone="warning">
          {`Bạn đang giữ hàng của ${info.activeTrips} chuyến. Hãy giao xong hoặc trả hàng trước khi đăng xuất.`}
        </Notice>
      ) : null}
      <Button title="Đổi mật khẩu" variant="secondary" onPress={() => router.push('/password')} />
      <Button title="Thông báo" variant="secondary" onPress={() => router.push('/notifications')} />
      <Button title="Đăng xuất" loading={signingOut} onPress={signOut} />
    </Screen>
  )
}
