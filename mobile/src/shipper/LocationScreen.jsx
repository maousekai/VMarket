import { useCallback, useEffect, useState } from 'react'
import { AppState, Linking } from 'react-native'
import { Text, View } from 'react-native'
import * as Location from 'expo-location'
import { router } from 'expo-router'
import { KeyRound, Smartphone, LogOut, MapPin, Settings } from 'lucide-react-native'
import { useAuth } from '../auth/AuthProvider'
import {
  Avatar,
  Body,
  Button,
  Card,
  ListGroup,
  ListRow,
  Notice,
  Screen,
  Section,
  StatusPill,
} from '../components/ui'
import { makeStyles, spacing, type } from '../theme'
import ShipperActions from './ShipperBar'
import { stopTracking } from './locationTracking'
import { useShipper } from './ShipperProvider'
import TrackingBanner, { BACKGROUND_HELP, openLocationSettings } from './TrackingBanner'

/**
 * Tab "Tai khoan" cua shipper (muc 6.1; frame 3.18 quyen GPS, 3.21 bi tu choi, 3.22 mat ket noi):
 * tai khoan, trang thai chia se vi tri, huong dan chay nen tren cac ROM chan tac vu nen, dang xuat.
 */
export default function LocationScreen() {
  const styles = useStyles()
  const { session, logout } = useAuth()
  const { tracking, load } = useShipper()
  const [permission, setPermission] = useState(null)
  const [servicesOn, setServicesOn] = useState(true)
  const [signingOut, setSigningOut] = useState(false)

  const check = useCallback(async () => {
    const result = await Location.getForegroundPermissionsAsync().catch(() => null)
    setPermission(result?.status || 'undetermined')
    setServicesOn(await Location.hasServicesEnabledAsync().catch(() => true))
  }, [])

  useEffect(() => {
    check()
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') check()
    })
    return () => subscription.remove()
  }, [check])

  async function allow() {
    const result = await Location.requestForegroundPermissionsAsync().catch(() => null)
    setPermission(result?.status || 'denied')
    if (result?.status === 'granted') load()
  }

  async function signOut() {
    setSigningOut(true)
    // Khong de GPS tiep tuc chay nen sau khi shipper dang xuat.
    await stopTracking().catch(() => {})
    await logout()
  }

  const name = session?.username || 'Shipper'
  return (
    <Screen title="Tài khoản" large actions={<ShipperActions tracking={tracking} />}>
      <View style={styles.profile}>
        <Avatar name={name} size={56} />
        <View style={styles.flex}>
          <Text style={styles.name} numberOfLines={1}>
            {name}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {[session?.email, 'Người giao hàng'].filter(Boolean).join(' · ')}
          </Text>
        </View>
      </View>

      <Section title="Quyền vị trí GPS">
        {permission === 'granted' ? (
          <Card>
            <StatusPill label="Đã cho phép vị trí" tone="success" />
            <Body>
              Vị trí chỉ được chia sẻ khi bạn đã lấy hàng và tự dừng khi đơn kết thúc. Vào ca không
              bật GPS.
            </Body>
          </Card>
        ) : permission === 'denied' ? (
          <Notice
            tone="danger"
            action={<Button title="Mở cài đặt" size="sm" onPress={() => Linking.openSettings()} />}
          >
            Bạn đã từ chối quyền vị trí. Người mua sẽ không thấy hành trình và bạn chưa xác nhận lấy
            hàng được.
          </Notice>
        ) : (
          <Card>
            <Text style={styles.label}>Chia sẻ vị trí khi giao đơn</Text>
            <Body>
              Cho phép vị trí để người mua theo dõi đơn. Chia sẻ sẽ tự dừng khi đơn kết thúc.
            </Body>
            <Button title="Cho phép vị trí" icon={MapPin} onPress={allow} />
          </Card>
        )}
        {!servicesOn && (
          <Notice
            tone="danger"
            action={
              <Button
                title="Bật định vị"
                size="sm"
                variant="secondary"
                onPress={openLocationSettings}
              />
            }
          >
            Định vị (GPS) của máy đang tắt.
          </Notice>
        )}
        <TrackingBanner tracking={tracking} />
        {!tracking.trackingCount && (
          <Body muted>Chưa có chuyến nào cần gửi vị trí (chỉ gửi sau khi đã lấy hàng).</Body>
        )}
      </Section>

      <Section title="Khi tắt màn hình">
        <Card>
          <View style={styles.helpHead}>
            <Smartphone size={20} color={styles.icon.color} strokeWidth={2} />
            <Text style={styles.label}>Cho phép chạy nền</Text>
          </View>
          <Body>{BACKGROUND_HELP}</Body>
        </Card>
      </Section>

      <ListGroup>
        <ListRow icon={KeyRound} title="Đổi mật khẩu" onPress={() => router.push('/password')} />
        <ListRow
          icon={Settings}
          title="Mở cài đặt ứng dụng"
          onPress={() => Linking.openSettings()}
        />
        <ListRow
          icon={LogOut}
          title={signingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}
          danger
          chevron={false}
          onPress={signingOut ? undefined : signOut}
        />
      </ListGroup>
    </Screen>
  )
}

const useStyles = makeStyles((colors) => ({
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(4),
    paddingVertical: spacing(2),
  },
  flex: { flex: 1, gap: 2 },
  name: { ...type.titleLarge, color: colors.text },
  meta: { ...type.caption, color: colors.muted },
  label: { ...type.label, color: colors.text },
  helpHead: { flexDirection: 'row', alignItems: 'center', gap: spacing(2) },
  icon: { color: colors.primary },
}))
