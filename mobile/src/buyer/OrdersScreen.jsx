import { useCallback, useState } from 'react'
import { Image, ScrollView, View } from 'react-native'
import { router, useFocusEffect } from 'expo-router'
import { getApiError } from '../api/client'
import { listMyOrders } from '../api/shopApi'
import { Body, Button, Card, Choice, Lines, Loading, Notice, Screen } from '../components/ui'
import { makeStyles, radius, spacing } from '../theme'
import BuyerNav from './BuyerNav'
import {
  formatPrice,
  lineName,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  productImage,
  shortOrderId,
  useProductLookup,
} from './catalog'

/** Loc don theo trang thai (danh sach loi mobile, muc 4). */
export const ORDER_FILTERS = [
  ['all', 'Tất cả', () => true],
  ['waiting', 'Chờ xử lý', (s) => ['WAITING_PAYMENT', 'PENDING', 'PROCESSING'].includes(s)],
  ['shipping', 'Đang giao', (s) => s === 'SHIPPED'],
  ['done', 'Đã giao', (s) => ['DELIVERED', 'COMPLETED'].includes(s)],
  [
    'closed',
    'Huỷ / hoàn',
    (s) => ['CANCELLED', 'DELIVERY_FAILED', 'RETURNED_TO_SELLER'].includes(s),
  ],
]

/** "Don hang cua toi" (frame 3.82): anh, ten san pham, so tien, trang thai; loc theo trang thai. */
export default function OrdersScreen() {
  const styles = useStyles()
  const [state, setState] = useState({ loading: true, orders: [], error: '' })
  const [filter, setFilter] = useState('all')
  const products = useProductLookup(
    state.orders.flatMap((order) => (order.items || []).map((item) => item.productId)),
  )
  const counts = Object.fromEntries(
    ORDER_FILTERS.map(([key, , match]) => [
      key,
      state.orders.filter((order) => match(order.status)).length,
    ]),
  )
  const match = ORDER_FILTERS.find(([key]) => key === filter)[2]
  const shown = state.orders.filter((order) => match(order.status))

  const load = useCallback(async () => {
    setState((previous) => ({ ...previous, loading: true, error: '' }))
    try {
      const orders = await listMyOrders()
      const list = Array.isArray(orders) ? orders : orders?.content || []
      setState({ loading: false, orders: list, error: '' })
    } catch (failure) {
      setState((previous) => ({ ...previous, loading: false, error: getApiError(failure).message }))
    }
  }, [])

  useFocusEffect(
    useCallback(() => {
      load()
    }, [load]),
  )

  return (
    <Screen
      title="Đơn hàng của tôi"
      refreshing={state.loading && !!state.orders.length}
      onRefresh={load}
      footer={<BuyerNav active="cart" />}
    >
      {state.orders.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filters}
        >
          {ORDER_FILTERS.map(([key, label]) => (
            <Choice
              key={key}
              value={`${label} (${counts[key]})`}
              selected={filter === key}
              onPress={() => setFilter(key)}
            />
          ))}
        </ScrollView>
      )}
      {state.loading && !state.orders.length ? <Loading /> : null}
      {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
      {!state.loading && !state.orders.length && !state.error ? (
        <Card title="Bạn chưa có đơn hàng">
          <Body>Đơn đã đặt sẽ hiện ở đây.</Body>
        </Card>
      ) : null}
      {state.orders.length > 0 && !shown.length ? (
        <Body muted>Không có đơn nào ở trạng thái này.</Body>
      ) : null}
      {shown.map((order) => {
        const items = order.items || []
        const image = productImage(products[items[0]?.productId]?.value)
        return (
          <Card key={order.id} title={shortOrderId(order.id)}>
            <View style={styles.row}>
              {image ? (
                <Image
                  source={{ uri: image }}
                  style={styles.thumb}
                  accessibilityLabel={`Ảnh sản phẩm đơn ${shortOrderId(order.id)}`}
                  accessibilityIgnoresInvertColors
                />
              ) : (
                <View style={[styles.thumb, styles.placeholder]} />
              )}
              <View style={styles.flex}>
                <Lines
                  lines={[
                    ...items
                      .slice(0, 2)
                      .map(
                        (item) =>
                          `${lineName(products, item.productId, item.variantId)} × ${item.quantity}`,
                      ),
                    items.length > 2 ? `và ${items.length - 2} sản phẩm khác` : null,
                    `${formatPrice(order.totalAmount)} · ${PAYMENT_METHOD_LABELS[order.paymentMethod] || order.paymentMethod}`,
                    ORDER_STATUS_LABELS[order.status] || order.status,
                  ]}
                />
              </View>
            </View>
            <Button
              title="Xem đơn"
              variant="secondary"
              onPress={() => router.push({ pathname: '/orders/[id]', params: { id: order.id } })}
            />
          </Card>
        )
      })}
    </Screen>
  )
}

const useStyles = makeStyles((colors) => ({
  filters: { gap: spacing(2), paddingVertical: spacing(1) },
  row: { flexDirection: 'row', gap: spacing(3) },
  flex: { flex: 1 },
  thumb: { width: 64, height: 64, borderRadius: radius.sm, backgroundColor: colors.surfaceMuted },
  placeholder: { borderWidth: 1, borderColor: colors.border },
}))
