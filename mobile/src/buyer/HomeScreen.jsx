import { useCallback, useEffect, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { router, useFocusEffect } from 'expo-router'
import { setStatusBarStyle } from 'expo-status-bar'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Search, SearchX, WifiOff } from 'lucide-react-native'
import { getApiError } from '../api/client'
import { browseProducts, getForYou, listCategories, PRODUCT_SORT } from '../api/shopApi'
import {
  BrandMark,
  Button,
  Chip,
  ChipRow,
  EmptyState,
  GradientFill,
  Screen,
  Section,
} from '../components/ui'
import { makeStyles, radius, spacing, type, useTheme } from '../theme'
import useBuyerBadges from './badges'
import HeaderActions from './HeaderActions'
import { ProductGrid, ProductGridSkeleton } from './ProductTile'

const openSearch = (params = {}) => router.push({ pathname: '/search', params })

/** Khoi dau Trang chu: vung mau dam duy nhat cua app (gradient thuong hieu) + o tim kiem trang. */
function HomeHeader({ badges }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <View style={[styles.hero, { paddingTop: insets.top + spacing(2) }]}>
      <GradientFill />
      <View style={styles.heroRow}>
        <BrandMark size={32} />
        <View style={styles.heroTitle}>
          <Text style={styles.brand} accessibilityRole="header">
            VMarket
          </Text>
          <Text style={styles.city}>Đà Nẵng</Text>
        </View>
        <HeaderActions badges={badges} color={colors.onHeader} />
      </View>
      <Pressable
        accessibilityRole="search"
        accessibilityLabel="Tìm đặc sản, hải sản, gian hàng"
        onPress={() => openSearch()}
        style={styles.search}
      >
        <Search size={20} color={colors.subtle} strokeWidth={2} />
        <Text style={styles.searchText} numberOfLines={1}>
          Tìm đặc sản, hải sản, gian hàng…
        </Text>
      </Pressable>
    </View>
  )
}

/**
 * Trang chu nguoi mua (muc 5.2): khoi gradient + tim kiem, chip danh muc cuon ngang, luoi 2 cot san
 * pham ban chay. Danh muc lay tu /api/products/categories; loi danh muc thi an hang chip.
 */
export default function HomeScreen() {
  const styles = useStyles()
  const badges = useBuyerBadges()
  const [state, setState] = useState({ items: [], loading: true, error: '' })
  const [categories, setCategories] = useState([])
  const [forYou, setForYou] = useState([])

  const load = useCallback(async () => {
    setState((previous) => ({ ...previous, loading: true, error: '' }))
    listCategories()
      .then((tree) => setCategories((tree || []).filter((item) => item.active !== false)))
      .catch(() => {})
    // Goi y la phan them: loi hay rong thi an khoi, trang van co "Ban chay".
    getForYou({ limit: 6 })
      .then(setForYou)
      .catch(() => setForYou([]))
    try {
      const page = await browseProducts({ sort: PRODUCT_SORT.bestSelling, size: 10 })
      setState({ items: page?.content || [], loading: false, error: '' })
    } catch (failure) {
      setState((previous) => ({ ...previous, loading: false, error: getApiError(failure).message }))
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  // Chu thanh trang thai mau sang tren nen gradient, tra lai "auto" khi roi man.
  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle('light')
      return () => setStatusBarStyle('auto')
    }, []),
  )

  return (
    <Screen
      header={<HomeHeader badges={badges} />}
      refreshing={state.loading && !!state.items.length}
      onRefresh={load}
      contentStyle={styles.content}
    >
      {categories.length ? (
        <ChipRow>
          {categories.slice(0, 10).map((category) => (
            <Chip
              key={category.id}
              label={category.name}
              onPress={() => openSearch({ categoryId: category.id, category: category.name })}
            />
          ))}
        </ChipRow>
      ) : null}
      {forYou.length ? (
        <Section title="Dành cho bạn">
          <ProductGrid products={forYou} />
        </Section>
      ) : null}
      <Section
        title="Bán chạy ở Đà Nẵng"
        action={state.items.length ? 'Xem tất cả' : undefined}
        onAction={() => openSearch({ sort: 'best' })}
      >
        {state.loading && !state.items.length ? <ProductGridSkeleton /> : null}
        {state.error && !state.items.length ? (
          <EmptyState
            icon={WifiOff}
            tone="danger"
            title="Chưa tải được sản phẩm"
            message={state.error}
            action={<Button title="Thử lại" variant="secondary" onPress={load} />}
          />
        ) : null}
        {!state.loading && !state.items.length && !state.error ? (
          <EmptyState
            icon={SearchX}
            title="Chưa có sản phẩm đang bán"
            message="Các gian hàng đang cập nhật hàng hoá, quay lại sau nhé."
          />
        ) : null}
        <ProductGrid products={state.items} />
      </Section>
    </Screen>
  )
}

const useStyles = makeStyles((colors) => ({
  hero: {
    paddingHorizontal: spacing(4),
    paddingBottom: spacing(4),
    gap: spacing(3),
    overflow: 'hidden',
  },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: spacing(3) },
  heroTitle: { flex: 1 },
  brand: { ...type.titleLarge, color: colors.onHeader },
  city: { ...type.caption, color: colors.onHeader, opacity: 0.85 },
  search: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    paddingHorizontal: spacing(4),
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  searchText: { ...type.bodyLarge, color: colors.subtle, flex: 1 },
  content: { paddingTop: spacing(4), gap: spacing(4) },
}))
