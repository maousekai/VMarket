import { useCallback, useRef, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { router, useFocusEffect } from 'expo-router'
import { MapPin, Plus, ShoppingBag } from 'lucide-react-native'
import { getApiError } from '../api/client'
import {
  checkoutOrders,
  getCart,
  listMyAddresses,
  newIdempotencyKey,
  PAYMENT_METHOD,
} from '../api/shopApi'
import {
  ActionBar,
  BottomSheet,
  Button,
  Card,
  Choice,
  EmptyState,
  KeyValue,
  Loading,
  Notice,
  Screen,
  Section,
} from '../components/ui'
import { makeStyles, spacing, type, useTheme } from '../theme'
import { formatAddress, pickAddress } from './CartScreen'
import { formatPrice, useShopLookup } from './catalog'
import { setCheckout, useCheckout } from './checkoutStore'

const newAddress = () => router.push({ pathname: '/addresses/[id]', params: { id: 'new' } })

/**
 * Xac nhan dat hang (muc 5.6): dia chi giao ("Doi" mo bottom sheet), phuong thuc thanh toan, moi gian
 * hang mot don rieng, tong can tra trong ActionBar. COD xong -> man thanh cong; VNPay -> thanh toan
 * tung don.
 */
export default function CheckoutScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const checkout = useCheckout()
  const [state, setState] = useState({ loading: true, cart: null, addresses: [], error: '' })
  const [placing, setPlacing] = useState(false)
  const [picking, setPicking] = useState(false)
  const [error, setError] = useState('')
  const attempt = useRef(null)
  const groups = state.cart?.groups || []
  const shops = useShopLookup(groups.map((group) => group.shopId))
  const address = pickAddress(state.addresses, checkout.addressId)
  const cod = checkout.paymentMethod === PAYMENT_METHOD.cod
  const total = groups.reduce((sum, group) => sum + Number(group.subtotal || 0), 0)

  const load = useCallback(async () => {
    try {
      const [cart, addresses] = await Promise.all([getCart(), listMyAddresses()])
      setState({ loading: false, cart, addresses: addresses || [], error: '' })
    } catch (failure) {
      setState((previous) => ({ ...previous, loading: false, error: getApiError(failure).message }))
    }
  }, [])

  // Doc lai khi quay ve tu man them dia chi (dia chi moi duoc chon san).
  useFocusEffect(
    useCallback(() => {
      load()
    }, [load]),
  )

  async function place() {
    const items = groups.flatMap((group) =>
      group.items.map((item) => ({ productId: item.productId, variantId: item.variantId || null })),
    )
    const body = { addressId: address.id, paymentMethod: checkout.paymentMethod, items }
    // Gui lai cung yeu cau (mat mang) dung lai khoa cu de khong tao don trung.
    const signature = JSON.stringify(body)
    if (attempt.current?.signature !== signature)
      attempt.current = { signature, key: newIdempotencyKey() }
    setPlacing(true)
    setError('')
    try {
      const orders = await checkoutOrders(body, attempt.current.key)
      const ids = (orders || []).map((order) => order.id)
      attempt.current = null
      if (cod) router.replace({ pathname: '/order-success', params: { ids: ids.join(',') } })
      else
        router.replace({
          pathname: '/payment/[orderId]',
          params: { orderId: ids[0], queue: ids.join(',') },
        })
    } catch (failure) {
      setError(getApiError(failure).message)
    } finally {
      setPlacing(false)
    }
  }

  const footer = groups.length ? (
    <ActionBar label="Tổng cần trả" value={formatPrice(total)}>
      <Button
        title={cod ? `Đặt ${groups.length} đơn COD` : `Đặt ${groups.length} đơn · VNPay`}
        size="lg"
        loading={placing}
        disabled={!address}
        onPress={place}
      />
    </ActionBar>
  ) : null

  return (
    <Screen title="Xác nhận đặt hàng" back="/cart" footer={footer}>
      {state.loading && <Loading />}
      {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
      {!state.loading && !groups.length && !state.error ? (
        <EmptyState
          icon={ShoppingBag}
          title="Giỏ hàng trống"
          message="Không còn sản phẩm nào để đặt."
          action={<Button title="Về trang chủ" onPress={() => router.navigate('/')} />}
        />
      ) : null}
      {groups.length > 0 && (
        <>
          <Section title="Giao đến">
            {address ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Đổi địa chỉ giao: ${formatAddress(address)}`}
                onPress={() => setPicking(true)}
                style={styles.address}
              >
                <MapPin size={20} color={colors.primary} strokeWidth={2} />
                <View style={styles.flex}>
                  <Text style={styles.label}>{`${address.recipientName} · ${address.phone}`}</Text>
                  <Text style={styles.body}>{formatAddress(address)}</Text>
                </View>
                <Text style={styles.link}>Đổi</Text>
              </Pressable>
            ) : (
              <Notice
                tone="warning"
                action={<Button title="Thêm địa chỉ" size="sm" icon={Plus} onPress={newAddress} />}
              >
                Chưa có địa chỉ nhận hàng. Thêm địa chỉ để đặt hàng.
              </Notice>
            )}
          </Section>

          <Section title="Phương thức thanh toán">
            <Choice
              value="VNPay"
              description="Thanh toán từng đơn ngay sau khi đặt"
              selected={!cod}
              onPress={() => setCheckout({ paymentMethod: PAYMENT_METHOD.vnpay })}
            />
            <Choice
              value="Thanh toán khi nhận hàng (COD)"
              description="Trả tiền mặt cho shipper"
              selected={cod}
              onPress={() => setCheckout({ paymentMethod: PAYMENT_METHOD.cod })}
            />
          </Section>

          <Section title={groups.length > 1 ? `${groups.length} đơn riêng` : '1 đơn'}>
            <Card>
              {groups.map((group, index) => (
                <KeyValue
                  key={group.shopId}
                  label={shops[group.shopId]?.value?.name || `Đơn ${index + 1}`}
                  value={formatPrice(group.subtotal)}
                />
              ))}
              <KeyValue label="Phí giao" value="Miễn phí" tone="success" />
              <View style={styles.rule} />
              <KeyValue label="Tổng cần trả" value={formatPrice(total)} strong tone="price" />
            </Card>
            <Text style={styles.note}>
              Mỗi gian hàng giao riêng một đơn. Giá và tồn kho được kiểm tra lại khi đặt.
            </Text>
          </Section>
          {error ? <Notice tone="danger">{error}</Notice> : null}
        </>
      )}
      {picking ? (
        <BottomSheet
          title="Chọn địa chỉ nhận hàng"
          onClose={() => setPicking(false)}
          footer={
            <Button
              title="Thêm địa chỉ mới"
              variant="secondary"
              icon={Plus}
              onPress={() => {
                setPicking(false)
                newAddress()
              }}
            />
          }
        >
          {state.addresses.map((item) => (
            <Choice
              key={item.id}
              value={`${item.recipientName} · ${item.phone}`}
              description={formatAddress(item)}
              selected={item.id === address?.id}
              onPress={() => {
                setCheckout({ addressId: item.id })
                setPicking(false)
              }}
            />
          ))}
        </BottomSheet>
      ) : null}
    </Screen>
  )
}

const useStyles = makeStyles((colors) => ({
  address: {
    flexDirection: 'row',
    gap: spacing(3),
    alignItems: 'flex-start',
    padding: spacing(4),
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surface,
  },
  label: { ...type.label, color: colors.text },
  body: { ...type.body, color: colors.muted },
  link: { ...type.label, color: colors.primaryText },
  rule: { height: 1, backgroundColor: colors.outlineVariant },
  note: { ...type.caption, color: colors.muted },
  flex: { flex: 1, gap: 2 },
}))
