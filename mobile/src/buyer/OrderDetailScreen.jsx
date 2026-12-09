import { useCallback, useEffect, useState } from 'react'
import { Alert, Text, View } from 'react-native'
import { router } from 'expo-router'
import { MapPin, PackageX } from 'lucide-react-native'
import { getApiError } from '../api/client'
import { cancelOrder, getOrder, getPaymentByOrder } from '../api/shopApi'
import {
  ActionBar,
  Body,
  Button,
  Card,
  Divider,
  EmptyState,
  KeyValue,
  Loading,
  Notice,
  ProgressSteps,
  Screen,
  Section,
  StatusPill,
  Thumb,
} from '../components/ui'
import { displayDate } from '../deliveryStatus'
import { makeStyles, spacing, type, useTheme } from '../theme'
import {
  canCancelOrder,
  formatPrice,
  hasDelivery,
  lineName,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_TONES,
  ORDER_STEPS,
  orderStep,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  productImage,
  shortOrderId,
  useProductLookup,
  useShopLookup,
} from './catalog'

const CANCEL_MESSAGES = {
  ORDER_ALREADY_CONFIRMED: 'Đơn đã được gian hàng xác nhận nên không huỷ được nữa.',
  INVALID_TRANSITION: 'Đơn đã được gian hàng xác nhận nên không huỷ được nữa.',
}

/**
 * Chi tiet don (muc 5.9): tien trinh 4 moc, san pham co anh, thanh toan, dia chi; hanh dong chinh
 * (Theo doi / Thanh toan) trong ActionBar, huy don la nut chu mau danger va van hoi xac nhan.
 */
export default function OrderDetailScreen({ orderId }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const [state, setState] = useState({ loading: true, order: null, payment: null, error: '' })
  const [cancelling, setCancelling] = useState(false)
  const [notice, setNotice] = useState(null)
  const order = state.order
  const products = useProductLookup((order?.items || []).map((item) => item.productId))
  const shops = useShopLookup([order?.items?.[0]?.shopId])

  const load = useCallback(async () => {
    setState((previous) => ({ ...previous, loading: true, error: '' }))
    try {
      const [loaded, payment] = await Promise.all([
        getOrder(orderId),
        getPaymentByOrder(orderId).catch(() => null),
      ])
      setState({ loading: false, order: loaded, payment, error: '' })
    } catch (failure) {
      setState((previous) => ({ ...previous, loading: false, error: getApiError(failure).message }))
    }
  }, [orderId])

  useEffect(() => {
    load()
  }, [load])

  async function cancel() {
    setCancelling(true)
    setNotice(null)
    try {
      const updated = await cancelOrder(orderId)
      setState((previous) => ({ ...previous, order: updated?.id ? updated : previous.order }))
      setNotice({ tone: 'success', message: `Đã huỷ đơn ${shortOrderId(orderId)}.` })
      if (!updated?.id) await load()
    } catch (failure) {
      const error = getApiError(failure)
      setNotice({
        tone: 'danger',
        title: error.status === 409 ? 'Đơn đã được xác nhận' : 'Chưa huỷ được đơn',
        message: CANCEL_MESSAGES[error.code] || error.message,
      })
    } finally {
      setCancelling(false)
    }
  }

  function askCancel() {
    Alert.alert(
      `Huỷ đơn ${shortOrderId(orderId)}?`,
      'Đơn sẽ bị huỷ và hàng được trả lại kho. Đơn đã thanh toán sẽ được hoàn tiền.',
      [
        { text: 'Giữ đơn', style: 'cancel' },
        { text: 'Huỷ đơn', style: 'destructive', onPress: cancel },
      ],
    )
  }

  const payment = state.payment
  const paidVnpay = order?.paymentMethod === 'VNPAY' && Boolean(payment?.paidAt)
  const waitingPayment = order?.status === 'WAITING_PAYMENT' && order?.paymentMethod === 'VNPAY'
  const step = orderStep(order?.status)
  const shop = shops[order?.items?.[0]?.shopId]?.value?.name

  let footer = null
  if (order && hasDelivery(order))
    footer = (
      <ActionBar>
        <Button
          title="Theo dõi giao hàng"
          size="lg"
          style={styles.grow}
          onPress={() =>
            router.push({ pathname: '/delivery/[orderId]', params: { orderId: order.id } })
          }
        />
      </ActionBar>
    )
  else if (waitingPayment)
    footer = (
      <ActionBar label="Cần thanh toán" value={formatPrice(order.totalAmount)}>
        <Button
          title="Thanh toán"
          size="lg"
          onPress={() =>
            router.push({
              pathname: '/payment/[orderId]',
              params: { orderId: order.id, queue: order.id },
            })
          }
        />
      </ActionBar>
    )

  return (
    <Screen
      title={order ? `Đơn ${shortOrderId(order.id)}` : 'Chi tiết đơn hàng'}
      back="/orders"
      footer={footer}
    >
      {state.loading && !order ? <Loading /> : null}
      {state.error && !order ? (
        <EmptyState
          icon={PackageX}
          tone="danger"
          title="Không mở được đơn"
          message={state.error}
          action={<Button title="Thử lại" variant="secondary" onPress={load} />}
        />
      ) : null}
      {order && (
        <>
          <Card>
            <View style={styles.statusRow}>
              <StatusPill
                label={ORDER_STATUS_LABELS[order.status] || order.status}
                tone={ORDER_STATUS_TONES[order.status]}
              />
              {order.createdAt ? (
                <Text style={styles.meta}>{`Đặt lúc ${displayDate(order.createdAt)}`}</Text>
              ) : null}
            </View>
            {step >= 0 ? <ProgressSteps labels={ORDER_STEPS} current={step} /> : null}
          </Card>
          {notice ? (
            notice.title ? (
              <Card title={notice.title}>
                <Body>{notice.message}</Body>
              </Card>
            ) : (
              <Notice tone={notice.tone}>{notice.message}</Notice>
            )
          ) : null}

          <Section title={shop || 'Sản phẩm'}>
            <Card flush>
              {(order.items || []).map((item, index) => (
                <View key={item.id || `${item.productId}-${item.variantId}`}>
                  {index ? <Divider /> : null}
                  <View style={styles.item}>
                    <Thumb uri={productImage(products[item.productId]?.value)} size={56} />
                    <View style={styles.itemText}>
                      <Text style={styles.name} numberOfLines={2}>
                        {lineName(products, item.productId, item.variantId)}
                      </Text>
                      <Text style={styles.meta}>
                        {`${item.quantity} × ${formatPrice(item.unitPrice)}`}
                      </Text>
                    </View>
                  </View>
                </View>
              ))}
            </Card>
          </Section>

          <Section title="Thanh toán">
            <Card>
              <KeyValue
                label="Phương thức"
                value={
                  paidVnpay
                    ? 'Đã thanh toán VNPay'
                    : PAYMENT_METHOD_LABELS[order.paymentMethod] || order.paymentMethod
                }
              />
              {payment ? (
                <KeyValue
                  label="Trạng thái"
                  value={PAYMENT_STATUS_LABELS[payment.status] || payment.status}
                />
              ) : null}
              <KeyValue label="Tiền hàng" value={formatPrice(order.totalAmount)} />
              <KeyValue label="Phí giao" value="Miễn phí" tone="success" />
              <Divider inset={false} />
              <KeyValue label="Tổng" value={formatPrice(order.totalAmount)} strong tone="price" />
            </Card>
          </Section>

          <Section title="Giao đến">
            <Card>
              <View style={styles.address}>
                <MapPin size={20} color={colors.primary} strokeWidth={2} />
                <View style={styles.itemText}>
                  <Text style={styles.label}>{`${order.recipientName} · ${order.phone}`}</Text>
                  <Text style={styles.body}>
                    {[order.streetAddress, order.ward, order.province].filter(Boolean).join(', ')}
                  </Text>
                  {order.note ? <Text style={styles.meta}>{`Ghi chú: ${order.note}`}</Text> : null}
                </View>
              </View>
            </Card>
          </Section>

          {canCancelOrder(order) && (
            <Button
              title="Huỷ đơn hàng"
              variant="dangerText"
              loading={cancelling}
              onPress={askCancel}
            />
          )}
        </>
      )}
    </Screen>
  )
}

const useStyles = makeStyles((colors) => ({
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  item: { flexDirection: 'row', gap: spacing(3), padding: spacing(4) },
  itemText: { flex: 1, gap: spacing(1) },
  address: { flexDirection: 'row', gap: spacing(3) },
  name: { ...type.body, color: colors.text },
  label: { ...type.label, color: colors.text },
  body: { ...type.body, color: colors.muted },
  meta: { ...type.caption, color: colors.muted },
  grow: { flex: 1 },
}))
