import { useCallback, useMemo, useState } from 'react'
import { FlatList, Pressable, Text, View } from 'react-native'
import { router, useFocusEffect } from 'expo-router'
import { ReceiptText, Store, WifiOff } from 'lucide-react-native'
import { getApiError } from '../api/client'
import { listMyOrders } from '../api/shopApi'
import {
  Button,
  EmptyState,
  Screen,
  SegmentedTabs,
  Skeleton,
  StatusPill,
  Thumb,
} from '../components/ui'
import { makeStyles, radius, spacing, type, useTheme } from '../theme'
import {
  formatPrice,
  hasDelivery,
  lineName,
  ORDER_FILTERS,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_TONES,
  productImage,
  shortOrderId,
  useProductLookup,
  useShopLookup,
} from './catalog'

const openOrder = (id) => router.push({ pathname: '/orders/[id]', params: { id } })

/** Mot hanh dong theo trang thai (muc 5.8): Thanh toan / Theo doi / Xem don. */
function primaryAction(order) {
  if (order.status === 'WAITING_PAYMENT' && order.paymentMethod === 'VNPAY')
    return {
      title: 'Thanh toán',
      onPress: () =>
        router.push({
          pathname: '/payment/[orderId]',
          params: { orderId: order.id, queue: order.id },
        }),
    }
  if (hasDelivery(order) && !['DELIVERED', 'RETURNED_TO_SELLER'].includes(order.status))
    return {
      title: 'Theo dõi',
      onPress: () =>
        router.push({ pathname: '/delivery/[orderId]', params: { orderId: order.id } }),
    }
  return null
}

function OrderCard({ order, products, shops }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const items = order.items || []
  const first = items[0]
  const shop = shops[first?.shopId]?.value?.name
  const action = primaryAction(order)
  const status = ORDER_STATUS_LABELS[order.status] || order.status
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Đơn ${shortOrderId(order.id)}, ${status}, ${formatPrice(order.totalAmount)}`}
      onPress={() => openOrder(order.id)}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.head}>
        <Store size={16} color={colors.muted} strokeWidth={2} />
        <Text style={styles.shop} numberOfLines={1}>
          {shop || shortOrderId(order.id)}
        </Text>
        <StatusPill label={status} tone={ORDER_STATUS_TONES[order.status]} />
      </View>
      {first ? (
        <View style={styles.item}>
          <Thumb uri={productImage(products[first.productId]?.value)} size={56} />
          <View style={styles.itemText}>
            <Text style={styles.name} numberOfLines={2}>
              {lineName(products, first.productId, first.variantId)}
            </Text>
            <Text style={styles.meta}>
              {items.length > 1
                ? `x${first.quantity} · và ${items.length - 1} sản phẩm khác`
                : `x${first.quantity}`}
            </Text>
          </View>
        </View>
      ) : null}
      <View style={styles.foot}>
        <View style={styles.total}>
          <Text style={styles.meta}>{`${shortOrderId(order.id)} · Tổng`}</Text>
          <Text style={styles.price}>{formatPrice(order.totalAmount)}</Text>
        </View>
        {action ? (
          <Button title={action.title} size="sm" variant="tonal" onPress={action.onPress} />
        ) : null}
      </View>
    </Pressable>
  )
}

/** Tab "Don hang" (muc 5.8): loc theo trang thai co so dem, the don co anh + mot nut theo trang thai. */
export default function OrdersScreen() {
  const styles = useStyles()
  const [state, setState] = useState({ loading: true, orders: [], error: '' })
  const [filter, setFilter] = useState('all')
  const products = useProductLookup(
    state.orders.map((order) => order.items?.[0]?.productId).filter(Boolean),
  )
  const shops = useShopLookup(state.orders.map((order) => order.items?.[0]?.shopId))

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

  const tabs = useMemo(
    () =>
      ORDER_FILTERS.map((item) => ({
        key: item.key,
        label: item.label,
        count: item.statuses
          ? state.orders.filter((order) => item.statuses.includes(order.status)).length
          : undefined,
      })),
    [state.orders],
  )
  const statuses = ORDER_FILTERS.find((item) => item.key === filter)?.statuses
  const visible = statuses
    ? state.orders.filter((order) => statuses.includes(order.status))
    : state.orders

  let empty
  if (state.loading)
    empty = (
      <View style={styles.skeletons}>
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} height={148} />
        ))}
      </View>
    )
  else if (state.error)
    empty = (
      <EmptyState
        icon={WifiOff}
        tone="danger"
        title="Chưa tải được đơn hàng"
        message={state.error}
        action={<Button title="Thử lại" variant="secondary" onPress={load} />}
      />
    )
  else
    empty = (
      <EmptyState
        icon={ReceiptText}
        title={state.orders.length ? 'Không có đơn ở trạng thái này' : 'Bạn chưa có đơn hàng'}
        message="Đơn đã đặt sẽ hiện ở đây."
        action={
          state.orders.length ? null : (
            <Button title="Mua sắm ngay" onPress={() => router.navigate('/')} />
          )
        }
      />
    )

  return (
    <Screen title="Đơn hàng" large scroll={false}>
      <SegmentedTabs items={tabs} value={filter} onChange={setFilter} />
      <FlatList
        data={visible}
        keyExtractor={(order) => order.id}
        contentContainerStyle={styles.list}
        refreshing={state.loading && !!state.orders.length}
        onRefresh={load}
        ListEmptyComponent={empty}
        renderItem={({ item }) => <OrderCard order={item} products={products} shops={shops} />}
      />
    </Screen>
  )
}

const useStyles = makeStyles((colors) => ({
  list: { padding: spacing(4), gap: spacing(3), paddingBottom: spacing(8) },
  skeletons: { gap: spacing(3) },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    padding: spacing(4),
    gap: spacing(3),
  },
  pressed: { opacity: 0.85 },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing(2) },
  shop: { ...type.label, color: colors.text, flex: 1 },
  item: { flexDirection: 'row', gap: spacing(3) },
  itemText: { flex: 1, gap: spacing(1) },
  name: { ...type.body, color: colors.text },
  meta: { ...type.caption, color: colors.muted },
  foot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing(3),
    borderTopWidth: 1,
    borderTopColor: colors.outlineVariant,
  },
  total: { gap: 2 },
  price: { ...type.price, color: colors.price },
}))
