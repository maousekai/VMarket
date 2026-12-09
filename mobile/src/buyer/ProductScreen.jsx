import { useCallback, useEffect, useState } from 'react'
import { ScrollView, Text, useWindowDimensions, View } from 'react-native'
import { router } from 'expo-router'
import { PackageX, ShoppingCart } from 'lucide-react-native'
import { getApiError } from '../api/client'
import { addCartItem, getProduct } from '../api/shopApi'
import {
  ActionBar,
  Avatar,
  Body,
  Button,
  Chip,
  EmptyState,
  Heading,
  Notice,
  Price,
  QuantityStepper,
  Rating,
  Screen,
  Section,
  Skeleton,
  Snackbar,
  Thumb,
} from '../components/ui'
import { makeStyles, radius, spacing, type } from '../theme'
import useBuyerBadges from './badges'
import { formatPrice, priceRange, useShopLookup, variantLabel } from './catalog'
import HeaderActions from './HeaderActions'
import { ProductTile } from './ProductTile'

const MAX_QUANTITY = 999
const images = (product) =>
  (product?.imageUrls || []).filter((url) => /^https?:\/\//i.test(url || ''))

/** Carousel anh 4:3 tran le, cham trang ben duoi. */
function Gallery({ product }) {
  const styles = useStyles()
  const { width } = useWindowDimensions()
  const list = images(product)
  const [index, setIndex] = useState(0)
  if (list.length < 2)
    return <Thumb uri={list[0]} label={product.name} style={[styles.hero, { width }]} />
  return (
    <View>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(event) =>
          setIndex(Math.round(event.nativeEvent.contentOffset.x / width))
        }
      >
        {list.map((uri, position) => (
          <Thumb
            key={uri}
            uri={uri}
            label={`${product.name}, ảnh ${position + 1}/${list.length}`}
            style={[styles.hero, { width }]}
          />
        ))}
      </ScrollView>
      <View style={styles.dots} accessibilityLabel={`Ảnh ${index + 1}/${list.length}`}>
        {list.map((uri, position) => (
          <View key={uri} style={[styles.dot, position === index && styles.dotOn]} />
        ))}
      </View>
    </View>
  )
}

/**
 * Chi tiet san pham (muc 5.4): carousel, ten + gia + danh gia, chip phan loai, so luong, gian hang,
 * mo ta, san pham tuong tu cuon ngang; ActionBar dinh day "Them vao gio" / "Mua ngay".
 */
export default function ProductScreen({ productId }) {
  const styles = useStyles()
  const badges = useBuyerBadges()
  const [state, setState] = useState({ loading: true, product: null, similar: [], error: '' })
  const [variantId, setVariantId] = useState(null)
  const [quantity, setQuantity] = useState(1)
  const [adding, setAdding] = useState('')
  const [result, setResult] = useState(null)
  const product = state.product
  const shops = useShopLookup([product?.shopId])
  const shopName = shops[product?.shopId]?.value?.name

  const load = useCallback(async () => {
    setState((previous) => ({ ...previous, loading: true, error: '' }))
    try {
      const data = await getProduct(productId)
      setState({
        loading: false,
        product: data.product,
        similar: data.similarProducts || [],
        error: '',
      })
      const variants = data.product?.variants || []
      const firstAvailable = variants.find((variant) => variant.availableStock > 0) || variants[0]
      setVariantId(firstAvailable?.id || null)
    } catch (failure) {
      const error = getApiError(failure)
      setState({
        loading: false,
        product: null,
        similar: [],
        error: error.status === 404 ? 'Sản phẩm không còn được bán.' : error.message,
      })
    }
  }, [productId])

  useEffect(() => {
    load()
  }, [load])

  const variants = product?.variants || []
  const variant = variants.find((item) => item.id === variantId) || null
  const stock = variant ? variant.availableStock : (product?.availableStock ?? 0)
  const soldOut = Boolean(product) && stock <= 0
  const maxQuantity = Math.max(1, Math.min(stock, MAX_QUANTITY))
  const blocked = soldOut || (variants.length > 0 && !variant)

  async function add(buyNow) {
    setAdding(buyNow ? 'buy' : 'add')
    setResult(null)
    try {
      await addCartItem({
        productId: product.id,
        variantId: variant?.id || null,
        shopId: product.shopId,
        quantity,
      })
      badges.refresh()
      if (buyNow) router.push('/cart')
      else setResult({ tone: 'success', message: 'Đã thêm vào giỏ hàng.' })
    } catch (failure) {
      setResult({ tone: 'danger', message: getApiError(failure).message })
    } finally {
      setAdding('')
    }
  }

  const footer = product ? (
    <ActionBar>
      {soldOut ? (
        <Button title="Thêm vào giỏ" size="lg" style={styles.flex} disabled onPress={() => {}} />
      ) : (
        <>
          <Button
            title="Thêm vào giỏ"
            variant="tonal"
            size="lg"
            icon={ShoppingCart}
            style={styles.flex}
            loading={adding === 'add'}
            disabled={blocked || Boolean(adding)}
            onPress={() => add(false)}
          />
          <Button
            title="Mua ngay"
            size="lg"
            style={styles.flex}
            loading={adding === 'buy'}
            disabled={blocked || Boolean(adding)}
            onPress={() => add(true)}
          />
        </>
      )}
    </ActionBar>
  ) : null

  return (
    <Screen
      title="Chi tiết sản phẩm"
      back
      actions={<HeaderActions badges={badges} />}
      footer={footer}
      contentStyle={styles.content}
      overlay={
        result?.tone === 'success' ? (
          <Snackbar
            message={result.message}
            action="Xem giỏ"
            onAction={() => router.push('/cart')}
            onDismiss={() => setResult(null)}
            bottom={96}
          />
        ) : null
      }
    >
      {state.loading ? (
        <View style={styles.pad}>
          <Skeleton height={240} />
          <Skeleton height={28} width="80%" />
          <Skeleton height={24} width="40%" />
        </View>
      ) : null}
      {state.error ? (
        <EmptyState
          icon={PackageX}
          tone="danger"
          title="Không mở được sản phẩm"
          message={state.error}
          action={
            <Button title="Về trang chủ" variant="secondary" onPress={() => router.navigate('/')} />
          }
        />
      ) : null}
      {product && (
        <>
          <Gallery product={product} />
          <View style={styles.pad}>
            <View style={styles.titleBlock}>
              <Heading>{product.name}</Heading>
              <Price large>{variant ? formatPrice(variant.price) : priceRange(product)}</Price>
              <View style={styles.metaRow}>
                <Rating value={product.ratingAverage} count={product.ratingCount} />
                <Text style={styles.meta}>{`· Đã bán ${product.soldCount || 0}`}</Text>
              </View>
            </View>

            {variants.length > 0 && (
              <Section title="Phân loại">
                <View style={styles.wrap}>
                  {variants.map((item) => (
                    <Chip
                      key={item.id}
                      label={`${variantLabel(item) || item.sku || 'Mặc định'}${item.availableStock > 0 ? '' : ' · Hết hàng'}`}
                      selected={item.id === variantId}
                      onPress={() => {
                        setVariantId(item.id)
                        setQuantity(1)
                        setResult(null)
                      }}
                    />
                  ))}
                </View>
              </Section>
            )}

            {soldOut ? (
              <Notice tone="warning">
                <Text style={styles.strong}>Sản phẩm hết hàng</Text>
                {'\n'}
                {variants.length > 1
                  ? 'Phân loại này đã hết hàng. Chọn phân loại khác hoặc quay lại sau.'
                  : 'Gian hàng sẽ cập nhật khi có hàng trở lại.'}
              </Notice>
            ) : (
              <View style={styles.quantityRow}>
                <View style={styles.flex}>
                  <Text style={styles.label}>Số lượng</Text>
                  <Text style={styles.meta}>{`Còn ${stock} sản phẩm`}</Text>
                </View>
                <QuantityStepper
                  value={quantity}
                  max={maxQuantity}
                  onChange={(value) => setQuantity(Math.max(1, Math.min(maxQuantity, value)))}
                />
              </View>
            )}
            {result?.tone === 'danger' ? <Notice tone="danger">{result.message}</Notice> : null}

            <View style={styles.shop}>
              <Avatar name={shopName || 'Gian hàng'} tone="accent" size={44} />
              <View style={styles.flex}>
                <Text style={styles.label} numberOfLines={1}>
                  {shopName || 'Gian hàng'}
                </Text>
                <Text style={styles.meta}>Gian hàng tại Đà Nẵng</Text>
              </View>
            </View>

            {product.description ? (
              <Section title="Mô tả sản phẩm">
                <Body>{product.description}</Body>
              </Section>
            ) : null}
          </View>

          {state.similar.length ? (
            <Section title="Sản phẩm tương tự" style={styles.pad}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.bleed}
                contentContainerStyle={styles.similar}
              >
                {state.similar.slice(0, 8).map((item) => (
                  <ProductTile key={item.id} product={item} width={148} />
                ))}
              </ScrollView>
            </Section>
          ) : null}
        </>
      )}
    </Screen>
  )
}

const useStyles = makeStyles((colors) => ({
  content: { padding: 0, gap: 0, paddingBottom: spacing(6) },
  pad: { paddingHorizontal: spacing(4), paddingTop: spacing(4), gap: spacing(4) },
  hero: { aspectRatio: 4 / 3, borderRadius: 0 },
  dots: {
    position: 'absolute',
    bottom: spacing(3),
    alignSelf: 'center',
    flexDirection: 'row',
    gap: spacing(1.5),
    paddingHorizontal: spacing(2),
    paddingVertical: spacing(1),
    borderRadius: radius.full,
    backgroundColor: colors.scrim,
  },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.55)' },
  dotOn: { backgroundColor: '#FFFFFF' },
  titleBlock: { gap: spacing(1) },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing(1) },
  meta: { ...type.caption, color: colors.muted },
  label: { ...type.label, color: colors.text },
  strong: { fontWeight: '700' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2) },
  quantityRow: { flexDirection: 'row', alignItems: 'center', gap: spacing(3) },
  shop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    paddingVertical: spacing(3),
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.outlineVariant,
  },
  bleed: { marginHorizontal: -spacing(4) },
  similar: { paddingHorizontal: spacing(4), gap: spacing(3) },
  flex: { flex: 1 },
}))
