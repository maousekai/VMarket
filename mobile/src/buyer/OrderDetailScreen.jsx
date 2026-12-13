import { useCallback, useState } from 'react'
import { Alert, Text, View } from 'react-native'
import { router, useFocusEffect } from 'expo-router'
import { MapPin, PackageX, Star, Undo2 } from 'lucide-react-native'
import { getApiError } from '../api/client'
import {
  cancelOrder,
  completeOrder,
  disputeReturn,
  getOrder,
  getPaymentByOrder,
  listMyReviews,
  listOrderReturns,
} from '../api/shopApi'
import {
  ActionBar,
  Body,
  BottomSheet,
  Button,
  Card,
  Divider,
  EmptyState,
  Field,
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
  canRequestReturn,
  formatPrice,
  hasDelivery,
  isDelivered,
  lineName,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_TONES,
  ORDER_STEPS,
  orderStep,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  productImage,
  RETURN_STATUS_LABELS,
  RETURN_STATUS_TONES,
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
  const [state, setState] = useState({
    loading: true,
    order: null,
    payment: null,
    reviewed: new Set(),
    returns: [],
    error: '',
  })
  const [cancelling, setCancelling] = useState(false)
  const [completing, setCompleting] = useState(false)
  const [dispute, setDispute] = useState(null)
  const [notice, setNotice] = useState(null)
  const order = state.order
  const products = useProductLookup((order?.items || []).map((item) => item.productId))
  const shops = useShopLookup([order?.items?.[0]?.shopId])

  const load = useCallback(async () => {
    setState((previous) => ({ ...previous, loading: true, error: '' }))
    try {
      const [loaded, payment, reviews, returns] = await Promise.all([
        getOrder(orderId),
        getPaymentByOrder(orderId).catch(() => null),
        listMyReviews(orderId).catch(() => null),
        listOrderReturns(orderId).catch(() => []),
      ])
      setState({
        loading: false,
        order: loaded,
        payment,
        reviewed: new Set((reviews?.items || []).map((review) => review.productId)),
        returns: Array.isArray(returns) ? returns : [],
        error: '',
      })
    } catch (failure) {
      setState((previous) => ({ ...previous, loading: false, error: getApiError(failure).message }))
    }
  }, [orderId])

  // Tai lai khi quay ve tu man danh gia / tra hang.
  useFocusEffect(
    useCallback(() => {
      load()
    }, [load]),
  )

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

  async function complete() {
    setCompleting(true)
    setNotice(null)
    try {
      const updated = await completeOrder(orderId)
      setState((previous) => ({ ...previous, order: updated?.id ? updated : previous.order }))
      setNotice({ tone: 'success', message: 'Cảm ơn bạn! Đơn đã hoàn thành.' })
    } catch (failure) {
      setNotice({ tone: 'danger', message: getApiError(failure).message })
    } finally {
      setCompleting(false)
    }
  }

  function askComplete() {
    Alert.alert(
      'Xác nhận đã nhận hàng?',
      'Đơn sẽ chuyển sang Hoàn thành. Bạn vẫn yêu cầu trả hàng được trong 7 ngày kể từ khi giao.',
      [
        { text: 'Chưa', style: 'cancel' },
        { text: 'Đã nhận hàng', onPress: complete },
      ],
    )
  }

  async function sendDispute() {
    setDispute((current) => ({ ...current, sending: true, error: '' }))
    try {
      await disputeReturn(dispute.id, dispute.reason.trim())
      setDispute(null)
      setNotice({ tone: 'success', message: 'Đã gửi khiếu nại. Admin sẽ xem xét yêu cầu.' })
      await load()
    } catch (failure) {
      setDispute((current) => ({
        ...current,
        sending: false,
        error: getApiError(failure).message,
      }))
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
  const delivered = isDelivered(order)
  const activeReturn = state.returns.some((item) =>
    ['PENDING', 'APPROVED', 'DISPUTED'].includes(item.status),
  )
  const returnable =
    canRequestReturn(order) && !state.returns.some((item) => item.status !== 'CANCELLED')

  let footer = null
  if (order?.status === 'DELIVERED' && !activeReturn)
    footer = (
      <ActionBar>
        <Button
          title="Theo dõi"
          variant="secondary"
          size="lg"
          onPress={() =>
            router.push({ pathname: '/delivery/[orderId]', params: { orderId: order.id } })
          }
        />
        <Button
          title="Đã nhận hàng"
          size="lg"
          style={styles.grow}
          loading={completing}
          onPress={askComplete}
        />
      </ActionBar>
    )
  else if (order && hasDelivery(order))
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
                      {delivered && state.reviewed.has(item.productId) ? (
                        <Text style={styles.done}>Đã đánh giá</Text>
                      ) : null}
                    </View>
                    {delivered && !state.reviewed.has(item.productId) ? (
                      <Button
                        title="Đánh giá"
                        variant="tonal"
                        size="sm"
                        icon={Star}
                        onPress={() =>
                          router.push({
                            pathname: '/review/[orderId]',
                            params: {
                              orderId: order.id,
                              productId: item.productId,
                              variantId: item.variantId || '',
                            },
                          })
                        }
                      />
                    ) : null}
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

          {state.returns.length ? (
            <Section title="Trả hàng">
              {state.returns.map((item) => (
                <Card key={item.id}>
                  <View style={styles.statusRow}>
                    <StatusPill
                      label={RETURN_STATUS_LABELS[item.status] || item.status}
                      tone={RETURN_STATUS_TONES[item.status]}
                    />
                    {item.createdAt ? (
                      <Text style={styles.meta}>{displayDate(item.createdAt)}</Text>
                    ) : null}
                  </View>
                  <KeyValue label="Lý do" value={item.reason} />
                  {item.refundAmount != null ? (
                    <KeyValue label="Hoàn" value={formatPrice(item.refundAmount)} tone="price" />
                  ) : null}
                  {item.sellerNote ? <KeyValue label="Gian hàng" value={item.sellerNote} /> : null}
                  {item.adminNote ? <KeyValue label="Admin" value={item.adminNote} /> : null}
                  {item.status === 'REJECTED' ? (
                    <Button
                      title="Khiếu nại lên Admin"
                      variant="secondary"
                      size="sm"
                      onPress={() => setDispute({ id: item.id, reason: '', error: '' })}
                    />
                  ) : null}
                </Card>
              ))}
            </Section>
          ) : null}

          {returnable ? (
            <Button
              title="Yêu cầu trả hàng"
              variant="secondary"
              icon={Undo2}
              onPress={() =>
                router.push({ pathname: '/return/[orderId]', params: { orderId: order.id } })
              }
            />
          ) : null}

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
      {dispute ? (
        <BottomSheet
          title="Khiếu nại quyết định từ chối"
          onClose={() => setDispute(null)}
          footer={
            <Button
              title="Gửi khiếu nại"
              size="lg"
              loading={dispute.sending}
              disabled={!dispute.reason.trim() || dispute.sending}
              onPress={sendDispute}
            />
          }
        >
          <Field
            label="Lý do khiếu nại"
            value={dispute.reason}
            onChangeText={(value) =>
              setDispute((current) => ({ ...current, reason: value.slice(0, 500) }))
            }
            multiline
            error={dispute.error}
            hint="Admin xem minh chứng của bạn và phản hồi của gian hàng để phân xử."
          />
        </BottomSheet>
      ) : null}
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
  done: { ...type.caption, color: colors.success },
  grow: { flex: 1 },
}))
