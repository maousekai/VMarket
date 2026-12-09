import { useCallback, useEffect, useState } from 'react'
import { Text, View } from 'react-native'
import { WebView } from 'react-native-webview'
import { router } from 'expo-router'
import { CircleAlert, CircleCheck, Clock, CircleX, ShieldCheck } from 'lucide-react-native'
import { getApiError } from '../api/client'
import { confirmVnpayReturn, createPayment, getPaymentByOrder } from '../api/shopApi'
import {
  ActionBar,
  Button,
  Card,
  KeyValue,
  ListGroup,
  ListRow,
  Loading,
  Notice,
  Screen,
} from '../components/ui'
import { makeStyles, spacing, type, useTheme } from '../theme'
import { formatPrice, PAYMENT_STATUS_LABELS, shortOrderId } from './catalog'

const PAID = ['SUCCEEDED', 'AWAITING_WEBHOOK', 'RECONCILING']
const AWAITING = ['CREATED', 'CREATING', 'PENDING']
/** VNPay chuyen ve trang web /payment/vnpay-return: app bat URL nay trong WebView. */
const RETURN_PATH = /\/payment\/vnpay-return(\?[^#]*)?/

export const vnpayReturnSearch = (url) => RETURN_PATH.exec(url || '')?.[1] || null

function useCountdown(deadline) {
  const [now, setNow] = useState(Date.now)
  const end = deadline ? Date.parse(deadline) : NaN
  const active = Number.isFinite(end) && end > now
  useEffect(() => {
    if (!active) return undefined
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [active])
  if (!Number.isFinite(end)) return ''
  const seconds = Math.max(0, Math.floor((end - now) / 1000))
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

/**
 * Thanh toan VNPay tung don (frame 3.7, 3.30-3.35; Figma ghi PayOS, backend dung VNPay). Mo trang
 * VNPay trong WebView, bat URL tra ve va gui cho payment-service xac thuc chu ky.
 */
export default function PaymentScreen({ orderId, queue }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const [state, setState] = useState({ status: 'loading', payment: null, error: '' })
  const [paying, setPaying] = useState(false)
  const [checking, setChecking] = useState(false)
  const position = Math.max(0, queue.indexOf(orderId))
  const next = queue[position + 1]
  const countdown = useCountdown(state.payment?.linkExpiresAt || state.payment?.expiresAt)

  const prepare = useCallback(async () => {
    setState({ status: 'loading', payment: null, error: '' })
    try {
      setState({ status: 'ready', payment: await createPayment(orderId), error: '' })
    } catch (failure) {
      setState({ status: 'error', payment: null, error: getApiError(failure).message })
    }
  }, [orderId])

  useEffect(() => {
    prepare()
  }, [prepare])

  async function check() {
    setChecking(true)
    try {
      const payment = await getPaymentByOrder(orderId)
      setState({ status: 'ready', payment, error: '' })
    } catch (failure) {
      setState((previous) => ({
        ...previous,
        status: 'unverified',
        error: getApiError(failure).message,
      }))
    } finally {
      setChecking(false)
    }
  }

  async function returned(search) {
    setPaying(false)
    setChecking(true)
    try {
      const payment = await confirmVnpayReturn(search)
      setState({ status: 'ready', payment, error: '' })
    } catch (failure) {
      setState((previous) => ({
        ...previous,
        status: 'unverified',
        error: getApiError(failure).message,
      }))
    } finally {
      setChecking(false)
    }
  }

  const payment = state.payment
  const title = queue.length > 1 ? `Thanh toán · Đơn ${position + 1}/${queue.length}` : 'Thanh toán'
  const goTo = (id) =>
    router.replace({
      pathname: '/payment/[orderId]',
      params: { orderId: id, queue: queue.join(',') },
    })

  if (paying && payment?.checkoutUrl)
    return (
      <Screen
        title="Thanh toán VNPay"
        subtitle={formatPrice(payment.amount)}
        back
        onBack={() => setPaying(false)}
        scroll={false}
        footer={
          <View style={styles.cancel}>
            <ShieldCheck size={16} color={colors.muted} strokeWidth={2} />
            <Text style={styles.secure}>
              Cổng thanh toán VNPay. VMarket không lưu thông tin thẻ.
            </Text>
            <Button
              title="Huỷ, quay lại"
              variant="text"
              size="sm"
              onPress={() => setPaying(false)}
            />
          </View>
        }
      >
        <WebView
          source={{ uri: payment.checkoutUrl }}
          style={styles.webview}
          startInLoadingState
          onShouldStartLoadWithRequest={(request) => {
            const search = vnpayReturnSearch(request.url)
            if (search === null) return true
            returned(search)
            return false
          }}
        />
      </Screen>
    )

  const paid = PAID.includes(payment?.status) || Boolean(payment?.paidAt)
  const awaiting = payment && !paid && AWAITING.includes(payment.status)
  const ready = state.status === 'ready'
  const hero =
    !ready || checking
      ? null
      : paid
        ? {
            icon: CircleCheck,
            tone: 'success',
            title: 'Chờ xác nhận',
            message: 'Giao dịch VNPay đã được xác nhận. Đơn đang chờ gian hàng xác nhận.',
          }
        : payment?.status === 'EXPIRED'
          ? {
              icon: Clock,
              tone: 'warning',
              title: 'Thanh toán đã hết hạn',
              message:
                'Đơn đã hết thời hạn thanh toán và được huỷ; hàng giữ cho đơn đã được trả lại.',
            }
          : payment?.status === 'FAILED'
            ? {
                icon: CircleX,
                tone: 'danger',
                title: 'Thanh toán thất bại',
                message: 'VNPay báo giao dịch chưa thành công. Bạn có thể thử thanh toán lại.',
              }
            : null
  const HeroIcon = hero?.icon
  const tint = { success: colors.success, warning: colors.warning, danger: colors.danger }

  let footer = null
  if (ready && !checking && awaiting)
    footer = (
      <ActionBar>
        <Button
          title="Thanh toán qua VNPay"
          size="lg"
          style={styles.grow}
          disabled={!payment.checkoutUrl}
          onPress={() => setPaying(true)}
        />
      </ActionBar>
    )
  else if (ready && !checking && next && (paid || payment?.status === 'EXPIRED'))
    footer = (
      <ActionBar>
        <Button
          title={`Thanh toán đơn ${position + 2}`}
          size="lg"
          style={styles.grow}
          onPress={() => goTo(next)}
        />
      </ActionBar>
    )
  else if (ready && !checking && payment?.status === 'FAILED')
    footer = (
      <ActionBar>
        <Button title="Thử thanh toán lại" size="lg" style={styles.grow} onPress={prepare} />
      </ActionBar>
    )

  return (
    <Screen title={paid ? 'Thanh toán thành công' : title} back="/orders" footer={footer}>
      {state.status === 'loading' || checking ? (
        <Loading label="Đang kiểm tra thanh toán…" />
      ) : null}
      {state.status === 'error' ? (
        <Notice tone="danger" action={<Button title="Thử lại" size="sm" onPress={prepare} />}>
          {state.error}
        </Notice>
      ) : null}
      {state.status === 'unverified' ? (
        <Notice tone="warning" action={<Button title="Kiểm tra lại" size="sm" onPress={check} />}>
          {`Chưa kiểm tra được. Chưa xác nhận được kết quả thanh toán (${state.error}). Nếu đã trả tiền, đừng thanh toán lại; bấm kiểm tra lại sau ít phút.`}
        </Notice>
      ) : null}
      {hero ? (
        <View style={styles.hero}>
          <View style={[styles.heroIcon, styles[`heroIcon_${hero.tone}`]]}>
            <HeroIcon size={40} color={tint[hero.tone]} strokeWidth={1.75} />
          </View>
          <Text style={styles.heroTitle} accessibilityRole="header">
            {hero.title}
          </Text>
          <Text style={styles.heroMessage}>{hero.message}</Text>
        </View>
      ) : null}
      {awaiting && ready && !checking ? (
        <View style={styles.hero}>
          <Text style={styles.caption}>{`Đơn ${shortOrderId(orderId)}`}</Text>
          <Text style={styles.amount}>{formatPrice(payment.amount)}</Text>
          {countdown ? (
            <View style={styles.countdown}>
              <Clock size={14} color={colors.warning} strokeWidth={2} />
              <Text style={styles.countdownText}>{`Thời hạn thanh toán: ${countdown}`}</Text>
            </View>
          ) : null}
          <Text style={styles.heroMessage}>
            {`${PAYMENT_STATUS_LABELS[payment.status] || 'Chờ thanh toán'} · trạng thái chỉ cập nhật sau khi giao dịch được xác nhận.`}
          </Text>
        </View>
      ) : null}
      {payment ? (
        <Card>
          <KeyValue label="Mã đơn" value={shortOrderId(orderId)} />
          {!awaiting ? (
            <KeyValue label="Số tiền" value={formatPrice(payment.amount)} strong />
          ) : null}
          <KeyValue label="Phương thức" value="VNPay" />
        </Card>
      ) : null}
      {next && awaiting ? (
        <Notice tone="info">{`Còn đơn ${position + 2}/${queue.length} chưa thanh toán (${shortOrderId(next)}).`}</Notice>
      ) : null}
      {next && (paid || payment?.status === 'EXPIRED') ? (
        <Notice tone="warning">{`Đơn ${position + 2} chưa thanh toán · ${shortOrderId(next)}`}</Notice>
      ) : null}
      <ListGroup>
        {awaiting && ready ? (
          <ListRow
            icon={CircleAlert}
            title="Kiểm tra thanh toán"
            subtitle="Đã trả tiền trên VNPay nhưng chưa thấy cập nhật"
            onPress={check}
          />
        ) : null}
        {next && awaiting ? (
          <ListRow title={`Đơn ${position + 2} · thanh toán sau`} onPress={() => goTo(next)} />
        ) : null}
        <ListRow
          title="Xem đơn hàng"
          onPress={() => router.push({ pathname: '/orders/[id]', params: { id: orderId } })}
        />
      </ListGroup>
    </Screen>
  )
}

const useStyles = makeStyles((colors) => ({
  webview: { flex: 1, backgroundColor: colors.background },
  grow: { flex: 1 },
  cancel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
    paddingLeft: spacing(4),
    paddingRight: spacing(2),
    paddingVertical: spacing(2),
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.outlineVariant,
  },
  secure: { ...type.caption, color: colors.muted, flex: 1 },
  hero: { alignItems: 'center', gap: spacing(2), paddingVertical: spacing(6) },
  heroIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing(2),
  },
  heroIcon_success: { backgroundColor: colors.successSoft },
  heroIcon_warning: { backgroundColor: colors.warningSoft },
  heroIcon_danger: { backgroundColor: colors.dangerSoft },
  heroTitle: { ...type.titleLarge, color: colors.text, textAlign: 'center' },
  heroMessage: {
    ...type.body,
    color: colors.muted,
    textAlign: 'center',
    paddingHorizontal: spacing(4),
  },
  caption: { ...type.caption, color: colors.muted },
  amount: {
    ...type.headline,
    fontSize: 32,
    lineHeight: 40,
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  countdown: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(1.5),
    paddingHorizontal: spacing(3),
    paddingVertical: spacing(1),
    borderRadius: 999,
    backgroundColor: colors.warningSoft,
  },
  countdownText: { ...type.labelSmall, color: colors.warning },
}))
