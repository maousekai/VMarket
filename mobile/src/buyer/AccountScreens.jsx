import { useCallback, useRef, useState } from 'react'
import { Alert, Pressable, Text, View } from 'react-native'
import { router, useFocusEffect } from 'expo-router'
import {
  Bell,
  Bot,
  Camera,
  ChevronDown,
  CircleCheck,
  Clock,
  KeyRound,
  LogOut,
  MapPin,
  Plus,
  ReceiptText,
  Settings2,
  Truck,
  UserPen,
  Wallet,
} from 'lucide-react-native'
import { getApiError } from '../api/client'
import {
  changeMyPassword,
  createAddress,
  deleteAddress,
  getMyProfile,
  listMyAddresses,
  newIdempotencyKey,
  setDefaultAddress,
  updateAddress,
  updateMyProfile,
  uploadAvatar,
} from '../api/shopApi'
import { useAuth } from '../auth/AuthProvider'
import PasswordChecklist, { isPasswordValid } from '../auth/PasswordChecklist'
import {
  ActionBar,
  Avatar,
  BottomSheet,
  Button,
  Choice,
  EmptyState,
  Field,
  ListGroup,
  ListRow,
  Loading,
  Notice,
  Screen,
  Section,
  StatusPill,
} from '../components/ui'
import { DA_NANG_PROVINCE, DA_NANG_WARDS } from '../data/daNangAddress'
import { makeStyles, radius, spacing, type, useTheme } from '../theme'
import { pickImages } from '../media/pickImages'
import { formatAddress } from './CartScreen'
import { setCheckout, useCheckout } from './checkoutStore'

const PHONE = /^(0|\+84)\d{9,10}$/

/** Tai khoan nguoi mua (frame 3.10, 3.87, 3.88). */
export function AccountScreen() {
  const { session, logout } = useAuth()
  const [profile, setProfile] = useState(null)
  const [addresses, setAddresses] = useState([])
  const [error, setError] = useState('')
  const [signingOut, setSigningOut] = useState(false)

  useFocusEffect(
    useCallback(() => {
      let current = true
      Promise.all([getMyProfile(), listMyAddresses()])
        .then(([loaded, list]) => {
          if (!current) return
          setProfile(loaded)
          setAddresses(list || [])
          setError('')
        })
        .catch((failure) => current && setError(getApiError(failure).message))
      return () => {
        current = false
      }
    }, []),
  )

  const styles = useStyles()
  const { colors } = useTheme()
  const fallback = addresses.find((address) => address.isDefault) || addresses[0]
  const name = profile?.fullName || session?.username || 'Tài khoản'
  const shortcuts = [
    { key: 'pay', label: 'Chờ thanh toán', icon: Wallet },
    { key: 'confirm', label: 'Chờ xác nhận', icon: Clock },
    { key: 'shipping', label: 'Đang giao', icon: Truck },
    { key: 'done', label: 'Đã giao', icon: CircleCheck },
  ]
  return (
    <Screen title="Tài khoản" large>
      <View style={styles.profile}>
        <Avatar name={name} size={56} uri={profile?.avatarUrl} />
        <View style={styles.flex}>
          <Text style={styles.name} numberOfLines={1}>
            {name}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {profile?.email || session?.email || ''}
          </Text>
        </View>
      </View>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Section title="Đơn mua" action="Xem tất cả" onAction={() => router.navigate('/orders')}>
        <View style={styles.shortcuts}>
          {shortcuts.map((item) => {
            const ShortcutIcon = item.icon
            return (
              <Pressable
                key={item.key}
                accessibilityRole="button"
                accessibilityLabel={`Đơn ${item.label.toLowerCase()}`}
                onPress={() => router.navigate('/orders')}
                style={styles.shortcut}
              >
                <ShortcutIcon size={24} color={colors.primary} strokeWidth={2} />
                <Text style={styles.shortcutText} numberOfLines={2}>
                  {item.label}
                </Text>
              </Pressable>
            )
          })}
        </View>
      </Section>
      <Section title="Tài khoản">
        <ListGroup>
          <ListRow icon={UserPen} title="Chỉnh sửa hồ sơ" onPress={() => router.push('/profile')} />
          <ListRow
            icon={MapPin}
            title={addresses.length > 1 ? `Sổ địa chỉ · ${addresses.length} địa chỉ` : 'Sổ địa chỉ'}
            subtitle={
              fallback ? formatAddress(fallback) : 'Thêm địa chỉ nhận hàng để đặt hàng nhanh hơn.'
            }
            onPress={() => router.push('/addresses')}
          />
          <ListRow icon={KeyRound} title="Đổi mật khẩu" onPress={() => router.push('/password')} />
        </ListGroup>
      </Section>
      <Section title="Khác">
        <ListGroup>
          <ListRow
            icon={ReceiptText}
            title="Đơn hàng của tôi"
            onPress={() => router.navigate('/orders')}
          />
          <ListRow
            icon={Bot}
            title="Trợ lý VMarket"
            subtitle="Hỏi về đơn hàng, sản phẩm, đổi trả"
            onPress={() => router.push('/assistant')}
          />
          <ListRow icon={Bell} title="Thông báo" onPress={() => router.push('/notifications')} />
          <ListRow
            icon={Settings2}
            title="Cài đặt thông báo"
            onPress={() => router.push('/notification-settings')}
          />
          <ListRow
            icon={LogOut}
            title={signingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}
            danger
            chevron={false}
            onPress={
              signingOut
                ? undefined
                : async () => {
                    setSigningOut(true)
                    await logout()
                  }
            }
          />
        </ListGroup>
      </Section>
    </Screen>
  )
}

/** Sua ho so (frame 3.50; 3.55 da luu; 3.56 chua luu duoc). PUT giu nguyen cac truong khong sua. */
export function ProfileScreen() {
  const styles = useStyles()
  const [profile, setProfile] = useState(null)
  const [values, setValues] = useState({ fullName: '', phone: '', avatarUrl: null })
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const attempt = useRef(null)

  // Tai anh len chi tra URL; bam Luu moi ghi vao ho so.
  async function changeAvatar() {
    const [asset] = await pickImages()
    if (!asset) return
    setUploading(true)
    setResult(null)
    try {
      const { url } = await uploadAvatar(asset)
      setValues((previous) => ({ ...previous, avatarUrl: url }))
    } catch (failure) {
      setResult({ error: getApiError(failure) })
    } finally {
      setUploading(false)
    }
  }

  useFocusEffect(
    useCallback(() => {
      let current = true
      getMyProfile()
        .then((loaded) => {
          if (!current) return
          setProfile(loaded)
          setValues({
            fullName: loaded?.fullName || '',
            phone: loaded?.phone || '',
            avatarUrl: loaded?.avatarUrl ?? null,
          })
        })
        .catch((failure) => current && setResult({ error: getApiError(failure) }))
      return () => {
        current = false
      }
    }, []),
  )

  const phoneError =
    values.phone.trim() && !PHONE.test(values.phone.trim()) ? 'Số điện thoại không hợp lệ.' : ''

  async function save() {
    const body = {
      fullName: values.fullName.trim() || null,
      phone: values.phone.trim() || null,
      avatarUrl: values.avatarUrl,
      dateOfBirth: profile?.dateOfBirth ?? null,
      gender: profile?.gender ?? null,
    }
    const signature = JSON.stringify(body)
    if (attempt.current?.signature !== signature)
      attempt.current = { signature, key: newIdempotencyKey() }
    setBusy(true)
    setResult(null)
    try {
      setProfile(await updateMyProfile(body, attempt.current.key))
      setResult({ ok: true })
    } catch (failure) {
      setResult({ error: getApiError(failure) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen
      title="Sửa hồ sơ"
      back="/account"
      footer={
        <ActionBar>
          <Button
            title="Lưu thay đổi"
            size="lg"
            style={{ flex: 1 }}
            loading={busy}
            disabled={Boolean(phoneError) || uploading}
            onPress={save}
          />
        </ActionBar>
      }
    >
      {!profile && !result ? <Loading /> : null}
      <View style={styles.avatarRow}>
        <Avatar name={values.fullName || 'Tài khoản'} size={72} uri={values.avatarUrl} />
        <Button
          title={uploading ? 'Đang tải ảnh…' : 'Đổi ảnh đại diện'}
          variant="secondary"
          size="sm"
          icon={Camera}
          loading={uploading}
          onPress={changeAvatar}
        />
      </View>
      <Field
        label="Họ và tên"
        value={values.fullName}
        maxLength={100}
        onChangeText={(fullName) => setValues((previous) => ({ ...previous, fullName }))}
        error={result?.error?.fieldErrors?.fullName}
      />
      <Field
        label="Số điện thoại"
        value={values.phone}
        keyboardType="phone-pad"
        onChangeText={(phone) => setValues((previous) => ({ ...previous, phone }))}
        error={phoneError || result?.error?.fieldErrors?.phone}
      />
      {result?.ok ? (
        <Notice tone="success">Đã lưu thay đổi. Hồ sơ của bạn đã được cập nhật.</Notice>
      ) : null}
      {result?.error ? (
        <Notice tone="danger">{`Chưa lưu được. ${result.error.message} Bạn có thể thử lưu lại.`}</Notice>
      ) : null}
    </Screen>
  )
}

/** Doi mat khau (frame 3.51). */
export function PasswordScreen() {
  const [values, setValues] = useState({ current: '', next: '', confirm: '' })
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = (key) => (value) => setValues((previous) => ({ ...previous, [key]: value }))
  const mismatch =
    values.confirm && values.confirm !== values.next ? 'Mật khẩu nhập lại chưa khớp.' : ''
  const ready = values.current && isPasswordValid(values.next) && !mismatch && values.confirm

  async function save() {
    setBusy(true)
    setResult(null)
    try {
      await changeMyPassword({ currentPassword: values.current, newPassword: values.next })
      setValues({ current: '', next: '', confirm: '' })
      setResult({ ok: true })
    } catch (failure) {
      setResult({ error: getApiError(failure) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen
      title="Đổi mật khẩu"
      back="/account"
      footer={
        <ActionBar>
          <Button
            title="Đổi mật khẩu"
            size="lg"
            style={{ flex: 1 }}
            loading={busy}
            disabled={!ready}
            onPress={save}
          />
        </ActionBar>
      }
    >
      <Field
        label="Mật khẩu hiện tại"
        secure
        value={values.current}
        onChangeText={set('current')}
        error={result?.error?.fieldErrors?.currentPassword}
      />
      <Field
        label="Mật khẩu mới"
        secure
        value={values.next}
        onChangeText={set('next')}
        error={result?.error?.fieldErrors?.newPassword}
      />
      <PasswordChecklist password={values.next} />
      <Field
        label="Nhập lại mật khẩu mới"
        secure
        value={values.confirm}
        onChangeText={set('confirm')}
        error={mismatch}
      />
      {result?.ok ? <Notice tone="success">Đã đổi mật khẩu.</Notice> : null}
      {result?.error ? <Notice tone="danger">{result.error.message}</Notice> : null}
    </Screen>
  )
}

/**
 * So dia chi (frame 3.54 chua co, 3.53 xoa, 3.86 doi mac dinh). `pick`: chon dia chi giao cho lan
 * dat hang nay roi quay lai gio hang.
 */
export function AddressesScreen({ pick = false }) {
  const [state, setState] = useState({ loading: true, items: [], error: '' })
  const [notice, setNotice] = useState(null)
  const checkout = useCheckout()

  const load = useCallback(async () => {
    try {
      setState({ loading: false, items: (await listMyAddresses()) || [], error: '' })
    } catch (failure) {
      setState((previous) => ({ ...previous, loading: false, error: getApiError(failure).message }))
    }
  }, [])

  useFocusEffect(
    useCallback(() => {
      load()
    }, [load]),
  )

  async function run(action, message) {
    setNotice(null)
    try {
      await action()
      setNotice({ tone: 'success', message })
      await load()
    } catch (failure) {
      setNotice({ tone: 'danger', message: getApiError(failure).message })
    }
  }

  function askDelete(address) {
    Alert.alert('Xoá địa chỉ?', formatAddress(address), [
      { text: 'Giữ lại', style: 'cancel' },
      {
        text: 'Xoá',
        style: 'destructive',
        onPress: () => run(() => deleteAddress(address.id), 'Đã xoá địa chỉ.'),
      },
    ])
  }

  return (
    <Screen
      title={pick ? 'Chọn địa chỉ nhận hàng' : 'Sổ địa chỉ'}
      back={pick ? '/checkout' : '/account'}
      footer={
        <ActionBar>
          <Button
            title="Thêm địa chỉ"
            size="lg"
            icon={Plus}
            style={{ flex: 1 }}
            onPress={() => router.push({ pathname: '/addresses/[id]', params: { id: 'new' } })}
          />
        </ActionBar>
      }
    >
      {state.loading ? <Loading /> : null}
      {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
      {notice ? <Notice tone={notice.tone}>{notice.message}</Notice> : null}
      {!state.loading && !state.items.length && !state.error ? (
        <EmptyState
          icon={MapPin}
          title="Chưa có địa chỉ"
          message="Thêm địa chỉ nhận hàng trong Thành phố Đà Nẵng để đặt hàng."
        />
      ) : null}
      {state.items.map((address) =>
        pick ? (
          <Choice
            key={address.id}
            value={`${address.recipientName} · ${address.phone}`}
            description={formatAddress(address)}
            selected={checkout.addressId === address.id}
            onPress={() => {
              setCheckout({ addressId: address.id })
              router.back()
            }}
          />
        ) : (
          <AddressCard
            key={address.id}
            address={address}
            onEdit={() => router.push({ pathname: '/addresses/[id]', params: { id: address.id } })}
            onDefault={() => run(() => setDefaultAddress(address.id), 'Địa chỉ mặc định đã đổi.')}
            onDelete={() => askDelete(address)}
          />
        ),
      )}
    </Screen>
  )
}

/** The dia chi trong So dia chi: ten, SDT, dia chi, pill "Mac dinh", hang nut chu. */
function AddressCard({ address, onEdit, onDefault, onDelete }) {
  const styles = useStyles()
  return (
    <View style={styles.addressCard}>
      <View style={styles.addressHead}>
        <Text style={styles.label} numberOfLines={1}>
          {`${address.recipientName} · ${address.phone}`}
        </Text>
        {address.isDefault ? <StatusPill label="Mặc định" tone="success" /> : null}
      </View>
      <Text style={styles.body}>{formatAddress(address)}</Text>
      {address.note ? <Text style={styles.meta}>{`Ghi chú: ${address.note}`}</Text> : null}
      <View style={styles.addressActions}>
        <Button title="Sửa địa chỉ" variant="text" size="sm" onPress={onEdit} />
        {!address.isDefault ? (
          <Button title="Đặt làm mặc định" variant="text" size="sm" onPress={onDefault} />
        ) : null}
        <Button title="Xoá địa chỉ" variant="dangerText" size="sm" onPress={onDelete} />
      </View>
    </View>
  )
}

const EMPTY = { recipientName: '', phone: '', streetAddress: '', ward: '', note: '' }

/** Them / sua dia chi (frame 3.63, 3.83 da dien, 3.84 khong hop le, 3.85 da them). */
export function AddressFormScreen({ addressId }) {
  const creating = !addressId || addressId === 'new'
  const [values, setValues] = useState(EMPTY)
  const [loaded, setLoaded] = useState(creating)
  const [errors, setErrors] = useState({})
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [wardFilter, setWardFilter] = useState('')
  const [pickingWard, setPickingWard] = useState(false)
  const attempt = useRef(null)

  useFocusEffect(
    useCallback(() => {
      if (creating) return undefined
      let current = true
      listMyAddresses()
        .then((list) => {
          const address = (list || []).find((item) => item.id === addressId)
          if (!current || !address) return
          setValues({
            recipientName: address.recipientName || '',
            phone: address.phone || '',
            streetAddress: address.streetAddress || '',
            ward: address.ward || '',
            note: address.note || '',
          })
          setLoaded(true)
        })
        .catch((failure) => current && setMessage(getApiError(failure).message))
      return () => {
        current = false
      }
    }, [addressId, creating]),
  )

  const set = (key) => (value) => {
    setValues((previous) => ({ ...previous, [key]: value }))
    setErrors((previous) => ({ ...previous, [key]: undefined }))
  }

  function validate() {
    const next = {}
    if (!values.recipientName.trim()) next.recipientName = 'Nhập tên người nhận.'
    if (!PHONE.test(values.phone.trim())) next.phone = 'Số điện thoại không hợp lệ.'
    if (!values.streetAddress.trim()) next.streetAddress = 'Nhập số nhà, tên đường.'
    if (!values.ward) next.ward = 'Chọn phường / xã.'
    setErrors(next)
    return !Object.keys(next).length
  }

  async function save() {
    setMessage('')
    if (!validate()) {
      setMessage('Địa chỉ chưa hợp lệ. Kiểm tra các ô được đánh dấu.')
      return
    }
    const body = {
      recipientName: values.recipientName.trim(),
      phone: values.phone.trim(),
      province: DA_NANG_PROVINCE,
      ward: values.ward,
      streetAddress: values.streetAddress.trim(),
      note: values.note.trim() || null,
    }
    const signature = JSON.stringify({ addressId, body })
    if (attempt.current?.signature !== signature)
      attempt.current = { signature, key: newIdempotencyKey() }
    setBusy(true)
    try {
      const saved = creating
        ? await createAddress(body, attempt.current.key)
        : await updateAddress(addressId, body, attempt.current.key)
      if (creating && saved?.id) setCheckout({ addressId: saved.id })
      Alert.alert(creating ? 'Đã thêm địa chỉ' : 'Đã lưu địa chỉ', formatAddress(saved || body))
      router.back()
    } catch (failure) {
      const error = getApiError(failure)
      setErrors(error.fieldErrors || {})
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  const wards = DA_NANG_WARDS.filter((ward) =>
    ward.toLowerCase().includes(wardFilter.trim().toLowerCase()),
  )

  return (
    <Screen
      title={creating ? 'Thêm địa chỉ' : 'Sửa địa chỉ'}
      back="/addresses"
      footer={
        <ActionBar>
          <Button title="Lưu địa chỉ" size="lg" style={{ flex: 1 }} loading={busy} onPress={save} />
        </ActionBar>
      }
    >
      {!loaded ? <Loading /> : null}
      <Field
        label="Tên người nhận"
        value={values.recipientName}
        maxLength={100}
        onChangeText={set('recipientName')}
        error={errors.recipientName}
      />
      <Field
        label="Số điện thoại"
        value={values.phone}
        keyboardType="phone-pad"
        onChangeText={set('phone')}
        error={errors.phone}
      />
      <Field
        label="Số nhà, tên đường"
        value={values.streetAddress}
        maxLength={255}
        onChangeText={set('streetAddress')}
        error={errors.streetAddress}
      />
      <WardSelect value={values.ward} error={errors.ward} onPress={() => setPickingWard(true)} />
      <Field
        label="Tỉnh / thành"
        value={DA_NANG_PROVINCE}
        editable={false}
        hint="Hiện chỉ giao trong Đà Nẵng."
      />
      <Field label="Ghi chú" value={values.note} maxLength={255} onChangeText={set('note')} />
      {message ? <Notice tone="danger">{`Địa chỉ không hợp lệ. ${message}`}</Notice> : null}
      {pickingWard ? (
        <BottomSheet title="Chọn phường / xã" onClose={() => setPickingWard(false)}>
          <Field placeholder="Lọc theo tên" value={wardFilter} onChangeText={setWardFilter} />
          {wards.map((ward) => (
            <Choice
              key={ward}
              value={ward}
              selected={values.ward === ward}
              onPress={() => {
                set('ward')(ward)
                setPickingWard(false)
              }}
            />
          ))}
        </BottomSheet>
      ) : null}
    </Screen>
  )
}

/** O chon phuong / xa dang Field, mo bottom sheet. */
function WardSelect({ value, error, onPress }) {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <View style={styles.field}>
      <Text style={styles.label}>Phường / xã</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={value || 'Chọn phường / xã'}
        onPress={onPress}
        style={[styles.select, error && styles.selectError]}
      >
        <Text style={[styles.selectText, !value && styles.placeholder]}>
          {value || 'Chọn phường / xã'}
        </Text>
        <ChevronDown size={20} color={colors.muted} strokeWidth={2} />
      </Pressable>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  flex: { flex: 1, gap: 2 },
  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: spacing(4) },
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(4),
    paddingVertical: spacing(2),
  },
  name: { ...type.titleLarge, color: colors.text },
  meta: { ...type.caption, color: colors.muted },
  label: { ...type.label, color: colors.text, flexShrink: 1 },
  body: { ...type.body, color: colors.muted },
  shortcuts: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    paddingVertical: spacing(3),
  },
  shortcut: { flex: 1, alignItems: 'center', gap: spacing(1.5), minHeight: 64 },
  shortcutText: { ...type.caption, color: colors.text, textAlign: 'center' },
  addressCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    padding: spacing(4),
    paddingBottom: spacing(1),
    gap: spacing(1),
  },
  addressHead: { flexDirection: 'row', alignItems: 'center', gap: spacing(2) },
  addressActions: { flexDirection: 'row', flexWrap: 'wrap', marginLeft: -spacing(3) },
  field: { gap: spacing(1.5) },
  select: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.outline,
    borderRadius: radius.md,
    paddingHorizontal: spacing(4),
    backgroundColor: colors.surface,
  },
  selectError: { borderColor: colors.danger },
  selectText: { ...type.bodyLarge, color: colors.text, flex: 1 },
  placeholder: { color: colors.subtle },
  error: { ...type.caption, color: colors.danger },
}))
