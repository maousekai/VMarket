import { useCallback, useEffect, useRef, useState } from 'react'
import { FlatList, Image, Text, View } from 'react-native'
import { router } from 'expo-router'
import { MapPin, PackageOpen, Store } from 'lucide-react-native'
import { getApiError } from '../api/client'
import {
  browseProducts,
  getShop,
  getShopRatingSummary,
  getShopReviews,
  PRODUCT_SORT,
} from '../api/shopApi'
import {
  Avatar,
  Body,
  Button,
  Divider,
  EmptyState,
  Loading,
  Screen,
  Section,
  SegmentedTabs,
} from '../components/ui'
import { makeStyles, spacing, type, useTheme } from '../theme'
import { ProductTile, useTileWidth } from './ProductTile'
import { RatingSummary, ReviewItem, Stars } from './reviews'

const PAGE_SIZE = 20
const TABS = [
  { key: 'products', label: 'Sản phẩm' },
  { key: 'reviews', label: 'Đánh giá' },
  { key: 'about', label: 'Giới thiệu' },
]
const isUrl = (value) => /^https?:\/\//i.test(value || '')

/** "2 năm", "5 tháng" tinh tu lan dau duoc duyet. */
function since(approvedAt) {
  const start = Date.parse(approvedAt || '')
  if (!Number.isFinite(start)) return ''
  const months = Math.max(0, Math.floor((Date.now() - start) / (30.44 * 86_400_000)))
  if (months >= 12) return `${Math.floor(months / 12)} năm`
  return months ? `${months} tháng` : 'Mới tham gia'
}

/**
 * Trang gian hang cong khai (FR-SHOP-03): bia, logo, diem danh gia, tinh/thanh, so san pham, thoi
 * gian tren VMarket; tab San pham (cuon vo han) / Danh gia / Gioi thieu.
 */
export default function ShopScreen({ shopId }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const tileWidth = useTileWidth()
  const [tab, setTab] = useState('products')
  const [shop, setShop] = useState({ loading: true, value: null, error: '' })
  const [summary, setSummary] = useState(null)
  const [reviews, setReviews] = useState(null)
  const [products, setProducts] = useState({ items: [], page: 0, total: 0, more: false })
  const [loadingProducts, setLoadingProducts] = useState(true)
  const request = useRef(0)

  const loadShop = useCallback(async () => {
    setShop({ loading: true, value: null, error: '' })
    try {
      setShop({ loading: false, value: await getShop(shopId), error: '' })
    } catch (failure) {
      const error = getApiError(failure)
      setShop({
        loading: false,
        value: null,
        error: error.status === 404 ? 'Gian hàng không còn hoạt động.' : error.message,
      })
    }
  }, [shopId])

  const loadProducts = useCallback(
    async (page) => {
      const ticket = ++request.current
      setLoadingProducts(true)
      try {
        const data = await browseProducts({
          shopId,
          sort: PRODUCT_SORT.bestSelling,
          page,
          size: PAGE_SIZE,
        })
        if (ticket !== request.current) return
        setProducts((previous) => ({
          items: page ? [...previous.items, ...(data.content || [])] : data.content || [],
          page,
          total: data.totalElements || 0,
          more: page + 1 < (data.totalPages || 0),
        }))
      } catch {
        // Loi tai them: giu danh sach da co, keo xuong lai se thu tiep.
      } finally {
        if (ticket === request.current) setLoadingProducts(false)
      }
    },
    [shopId],
  )

  useEffect(() => {
    loadShop()
    loadProducts(0)
    getShopRatingSummary(shopId)
      .then(setSummary)
      .catch(() => {})
    getShopReviews(shopId, { size: 5 })
      .then((page) => setReviews(page.items || []))
      .catch(() => setReviews([]))
  }, [shopId, loadShop, loadProducts])

  const value = shop.value
  if (!value) {
    return (
      <Screen title="Gian hàng" back>
        {shop.loading ? <Loading /> : null}
        {shop.error ? (
          <EmptyState
            icon={Store}
            tone="danger"
            title="Không mở được gian hàng"
            message={shop.error}
            action={<Button title="Thử lại" variant="secondary" onPress={loadShop} />}
          />
        ) : null}
      </Screen>
    )
  }

  const header = (
    <View>
      {isUrl(value.coverUrl) ? (
        <Image
          source={{ uri: value.coverUrl }}
          style={styles.cover}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <View style={[styles.cover, styles.coverEmpty]} />
      )}
      <View style={styles.identity}>
        <View style={styles.logo}>
          {isUrl(value.logoUrl) ? (
            <Image source={{ uri: value.logoUrl }} style={styles.logoImage} />
          ) : (
            <Avatar name={value.name} tone="accent" size={64} />
          )}
        </View>
        <Text style={styles.name}>{value.name}</Text>
        <View style={styles.metaRow}>
          {summary?.count ? (
            <>
              <Stars value={summary.average} />
              <Text style={styles.meta}>{`${summary.count} đánh giá`}</Text>
            </>
          ) : (
            <Text style={styles.meta}>Chưa có đánh giá</Text>
          )}
          {value.province ? (
            <>
              <MapPin size={14} color={colors.muted} strokeWidth={2} />
              <Text style={styles.meta}>{value.province}</Text>
            </>
          ) : null}
        </View>
        <View style={styles.stats}>
          <View>
            <Text style={styles.statValue}>{products.total}</Text>
            <Text style={styles.meta}>Sản phẩm</Text>
          </View>
          {since(value.approvedAt) ? (
            <View>
              <Text style={styles.statValue}>{since(value.approvedAt)}</Text>
              <Text style={styles.meta}>Trên VMarket</Text>
            </View>
          ) : null}
        </View>
      </View>
      <View style={styles.tabs}>
        <SegmentedTabs items={TABS} value={tab} onChange={setTab} />
      </View>
      {tab === 'reviews' ? (
        <View style={styles.pad}>
          {summary?.count ? <RatingSummary summary={summary} /> : null}
          {reviews === null ? <Loading /> : null}
          {reviews?.length === 0 ? (
            <Text style={styles.meta}>Gian hàng chưa có đánh giá.</Text>
          ) : null}
          {(reviews || []).map((review, index) => (
            <View key={review.id}>
              {index ? <Divider /> : null}
              <ReviewItem review={review} />
            </View>
          ))}
          {summary?.count > (reviews?.length || 0) ? (
            <Button
              title={`Xem tất cả ${summary.count} đánh giá`}
              variant="secondary"
              onPress={() =>
                router.push({ pathname: '/reviews/[id]', params: { id: shopId, kind: 'shop' } })
              }
            />
          ) : null}
        </View>
      ) : null}
      {tab === 'about' ? (
        <View style={styles.pad}>
          <Section title="Giới thiệu">
            <Body>{value.description || 'Gian hàng chưa có phần giới thiệu.'}</Body>
          </Section>
          {value.policies ? (
            <Section title="Chính sách">
              <Body>{value.policies}</Body>
            </Section>
          ) : null}
        </View>
      ) : null}
    </View>
  )

  const showProducts = tab === 'products'
  return (
    <Screen title={value.name} back scroll={false}>
      <FlatList
        data={showProducts ? products.items : []}
        keyExtractor={(item) => item.id}
        numColumns={2}
        columnWrapperStyle={styles.column}
        ListHeaderComponent={header}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => <ProductTile product={item} width={tileWidth} />}
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (showProducts && products.more && !loadingProducts) loadProducts(products.page + 1)
        }}
        ListEmptyComponent={
          showProducts && !loadingProducts ? (
            <EmptyState
              icon={PackageOpen}
              title="Chưa có sản phẩm"
              message="Gian hàng chưa đăng sản phẩm nào."
            />
          ) : null
        }
        ListFooterComponent={showProducts && loadingProducts ? <Loading /> : null}
      />
    </Screen>
  )
}

const useStyles = makeStyles((colors) => ({
  list: { paddingBottom: spacing(10) },
  column: { gap: spacing(3), marginBottom: spacing(3), paddingHorizontal: spacing(4) },
  cover: { width: '100%', height: 140, backgroundColor: colors.primaryContainer },
  coverEmpty: { backgroundColor: colors.primaryContainer },
  identity: {
    paddingHorizontal: spacing(4),
    paddingBottom: spacing(4),
    gap: spacing(1),
    backgroundColor: colors.surface,
  },
  logo: {
    marginTop: -36,
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 4,
    borderColor: colors.surface,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  logoImage: { width: 64, height: 64, borderRadius: 32 },
  name: { ...type.titleLarge, color: colors.text, marginTop: spacing(1) },
  metaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing(1) },
  meta: { ...type.caption, color: colors.muted },
  stats: { flexDirection: 'row', gap: spacing(6), marginTop: spacing(2) },
  statValue: { ...type.titleMedium, color: colors.text },
  tabs: { marginBottom: spacing(3) },
  pad: { paddingHorizontal: spacing(4), gap: spacing(3), paddingBottom: spacing(4) },
}))
