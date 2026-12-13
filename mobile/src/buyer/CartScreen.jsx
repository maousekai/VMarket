import { useCallback, useState } from 'react'
import { Text, View } from 'react-native'
import { router, useFocusEffect } from 'expo-router'
import { ShoppingBag, Store, Trash2, TriangleAlert, WifiOff } from 'lucide-react-native'
import { getApiError } from '../api/client'
import { addCartItem, getCart, removeCartItem, updateCartItem, validateCart } from '../api/shopApi'
import {
  ActionBar,
  Button,
  Card,
  Divider,
  EmptyState,
  IconButton,
  KeyValue,
  Loading,
  Notice,
  QuantityStepper,
  Screen,
  Snackbar,
  Thumb,
} from '../components/ui'
import { makeStyles, spacing, type, useTheme } from '../theme'
import {
  findVariant,
  formatPrice,
  productImage,
  useProductLookup,
  useShopLookup,
  variantLabel,
} from './catalog'

export const formatAddress = (address) =>
  address ? [address.streetAddress, address.ward, address.province].filter(Boolean).join(', ') : ''

/** Dia chi dang chon: theo lua chon truoc do, khong thi mac dinh, khong thi dia chi dau tien. */
export function pickAddress(addresses, selectedId) {
  return (
    addresses.find((address) => address.id === selectedId) ||
    addresses.find((address) => address.isDefault) ||
    addresses[0] ||
    null
  )
}

const lineKey = (item) => `${item.productId}::${item.variantId || ''}`

/** Dong san pham: anh 64, ten 2 dong, phan loai, gia, bo dem, thung rac; canh bao gia ngay tai dong. */
function CartLine({ item, products, busy, issue, onQuantity, onRemove }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const entry = products[item.productId]
  const product = entry?.value
  const name = !entry ? 'Đang tải sản phẩm…' : product ? product.name : 'Sản phẩm không còn bán'
  const variant = variantLabel(findVariant(product, item.variantId))
  return (
    <View style={[styles.line, issue && styles.lineIssue]}>
      <Thumb uri={productImage(product)} size={64} label={name} />
      <View style={styles.lineBody}>
        <View style={styles.lineHead}>
          <Text style={styles.lineName} numberOfLines={2}>
            {name}
          </Text>
          <IconButton
            icon={Trash2}
            size={20}
            color={colors.muted}
            label={`Xoá ${name}`}
            disabled={busy}
            onPress={() => onRemove(item)}
            style={styles.trash}
          />
        </View>
        {variant ? <Text style={styles.meta}>{`Phân loại: ${variant}`}</Text> : null}
        {issue ? (
          <View style={styles.issue}>
            <TriangleAlert size={14} color={colors.warning} strokeWidth={2} />
            <Text style={styles.issueText}>{issue}</Text>
          </View>
        ) : null}
        <View style={styles.lineFoot}>
          <Text style={styles.price}>{formatPrice(item.unitPrice)}</Text>
          <QuantityStepper
            value={item.quantity}
            disabled={busy}
            label={name}
            onChange={(quantity) => onQuantity(item, quantity)}
          />
        </View>
      </View>
    </View>
  )
}

/**
 * Gio hang (muc 5.5, man con mo tu icon gio): nhom theo gian hang, dong co anh + bo dem, xoa co
 * "Hoan tac", canh bao gia ngay tren dong bi anh huong; ActionBar tong tien + "Dat hang". Dia chi va
 * phuong thuc thanh toan chon o man Xac nhan dat hang.
 */
export default function CartScreen() {
  const styles = useStyles()
  const [state, setState] = useState({ loading: true, cart: null, error: '' })
  const [busy, setBusy] = useState(false)
  const [issues, setIssues] = useState([])
  const [notice, setNotice] = useState('')
  const [removed, setRemoved] = useState(null)
  const groups = state.cart?.groups || []
  const items = groups.flatMap((group) => group.items)
  const products = useProductLookup(items.map((item) => item.productId))
  const shops = useShopLookup(groups.map((group) => group.shopId))
  const total = items.reduce((sum, item) => sum + Number(item.lineTotal || 0), 0)
  const count = items.reduce((sum, item) => sum + Number(item.quantity || 0), 0)
  const sameLine = (issue, item) =>
    issue.productId === item.productId && (issue.variantId || null) === (item.variantId || null)
  const issueFor = (item) => issues.find((issue) => sameLine(issue, item))?.message
  // Loi khong gan voi dong nao (vd. ca gio) thi hien trong khung canh bao chung.
  const looseIssues = issues.filter((issue) => !items.some((item) => sameLine(issue, item)))

  const load = useCallback(async () => {
    setState((previous) => ({ ...previous, loading: true, error: '' }))
    try {
      setState({ loading: false, cart: await getCart(), error: '' })
    } catch (failure) {
      setState((previous) => ({ ...previous, loading: false, error: getApiError(failure).message }))
    }
  }, [])

  useFocusEffect(
    useCallback(() => {
      load()
    }, [load]),
  )

  async function change(action) {
    setBusy(true)
    setNotice('')
    try {
      const cart = await action()
      setState((previous) => ({ ...previous, cart: cart?.groups ? cart : previous.cart }))
      if (!cart?.groups) await load()
      setIssues([])
      return true
    } catch (failure) {
      setNotice(getApiError(failure).message)
      return false
    } finally {
      setBusy(false)
    }
  }

  async function remove(line) {
    if (await change(() => removeCartItem(line.productId, line.variantId))) setRemoved(line)
  }

  async function placeOrder() {
    setBusy(true)
    setNotice('')
    try {
      const check = await validateCart()
      if (!check?.ok) {
        setIssues(check?.issues || [])
        return
      }
      setIssues([])
      router.push('/checkout')
    } catch (failure) {
      setNotice(getApiError(failure).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen
      title={count ? `Giỏ hàng (${count})` : 'Giỏ hàng'}
      back
      refreshing={state.loading && !!state.cart}
      onRefresh={load}
      footer={
        items.length ? (
          <ActionBar
            label={groups.length > 1 ? `Tổng · ${groups.length} đơn` : 'Tổng thanh toán'}
            value={formatPrice(total)}
          >
            <Button title="Đặt hàng" size="lg" loading={busy} onPress={placeOrder} />
          </ActionBar>
        ) : null
      }
      overlay={
        <Snackbar
          message={removed ? 'Đã xoá sản phẩm khỏi giỏ.' : ''}
          action="Hoàn tác"
          onDismiss={() => setRemoved(null)}
          onAction={() => {
            const line = removed
            setRemoved(null)
            change(() =>
              addCartItem({
                productId: line.productId,
                variantId: line.variantId,
                shopId: line.shopId,
                quantity: line.quantity,
              }),
            )
          }}
          bottom={items.length ? 96 : spacing(4)}
        />
      }
    >
      {state.loading && !state.cart ? <Loading /> : null}
      {state.error && !state.cart ? (
        <EmptyState
          icon={WifiOff}
          tone="danger"
          title="Chưa tải được giỏ hàng"
          message={state.error}
          action={<Button title="Thử lại" variant="secondary" onPress={load} />}
        />
      ) : null}
      {state.cart && !items.length ? (
        <EmptyState
          icon={ShoppingBag}
          title="Giỏ hàng trống"
          message="Thêm sản phẩm từ trang chủ hoặc tìm kiếm để đặt hàng."
          action={<Button title="Tiếp tục mua sắm" onPress={() => router.navigate('/')} />}
        />
      ) : null}
      {issues.length > 0 && (
        <Notice
          tone="warning"
          action={<Button title="Cập nhật giỏ hàng" size="sm" variant="secondary" onPress={load} />}
        >
          {['Giá đã thay đổi', ...looseIssues.map((issue) => issue.message)].join('\n')}
        </Notice>
      )}
      {notice ? <Notice tone="danger">{notice}</Notice> : null}
      {groups.map((group, index) => (
        <Card key={group.shopId} flush>
          <View style={styles.shop}>
            <Store size={18} color={styles.shopIcon.color} strokeWidth={2} />
            <Text style={styles.shopName} numberOfLines={1}>
              {shops[group.shopId]?.value?.name || `Gian hàng ${index + 1}`}
            </Text>
          </View>
          {group.items.map((item) => (
            <View key={lineKey(item)}>
              <CartLine
                item={item}
                products={products}
                busy={busy}
                issue={issueFor(item)}
                onQuantity={(line, quantity) =>
                  change(() => updateCartItem(line.productId, line.variantId, quantity))
                }
                onRemove={remove}
              />
              <Divider />
            </View>
          ))}
          <View style={styles.summary}>
            <KeyValue label="Tạm tính" value={formatPrice(group.subtotal)} />
            <KeyValue label="Phí giao" value="Miễn phí" tone="success" />
          </View>
        </Card>
      ))}
      {items.length ? (
        <Text style={styles.note}>
          Giá và tồn kho được kiểm tra lại trước khi tạo đơn. Mỗi gian hàng là một đơn riêng.
        </Text>
      ) : null}
    </Screen>
  )
}

const useStyles = makeStyles((colors) => ({
  shop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
    paddingHorizontal: spacing(4),
    paddingTop: spacing(3.5),
    paddingBottom: spacing(1),
  },
  shopIcon: { color: colors.primary },
  shopName: { ...type.titleMedium, color: colors.text, flex: 1 },
  line: { flexDirection: 'row', gap: spacing(3), padding: spacing(4) },
  lineIssue: { backgroundColor: colors.warningSoft },
  lineBody: { flex: 1, gap: spacing(1) },
  lineHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing(1) },
  lineName: { ...type.body, color: colors.text, flex: 1, paddingTop: 2 },
  trash: { width: 40, height: 40, marginTop: -spacing(2), marginRight: -spacing(2) },
  meta: { ...type.caption, color: colors.muted },
  issue: { flexDirection: 'row', alignItems: 'center', gap: spacing(1) },
  issueText: { ...type.caption, color: colors.warning, flex: 1 },
  lineFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing(1),
  },
  price: { ...type.price, color: colors.price },
  summary: { padding: spacing(4), gap: spacing(1.5) },
  note: { ...type.caption, color: colors.muted, textAlign: 'center' },
}))
