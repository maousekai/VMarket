import { useCallback, useEffect, useRef, useState } from 'react'
import { FlatList, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  ArrowLeft,
  ArrowUpDown,
  Search,
  SearchX,
  SlidersHorizontal,
  WifiOff,
  X,
} from 'lucide-react-native'
import { getApiError } from '../api/client'
import { browseProducts, PRODUCT_SORT } from '../api/shopApi'
import {
  BottomSheet,
  Button,
  Chip,
  ChipRow,
  Choice,
  EmptyState,
  Field,
  goBack,
  IconButton,
  Label,
  Loading,
  Notice,
  Screen,
} from '../components/ui'
import { makeStyles, radius, spacing, type, useTheme } from '../theme'
import { formatPrice, useShopLookup } from './catalog'
import { ProductGridSkeleton, ProductTile, useTileWidth } from './ProductTile'

const SORTS = [
  [PRODUCT_SORT.relevant, 'Mới nhất'],
  [PRODUCT_SORT.bestSelling, 'Bán chạy'],
  [PRODUCT_SORT.priceAsc, 'Giá thấp đến cao'],
  [PRODUCT_SORT.priceDesc, 'Giá cao đến thấp'],
]
const PAGE_SIZE = 20
const digits = (value) => value.replace(/\D/g, '')
const toNumber = (value) => (value ? Number(value) : undefined)

function priceChip({ min, max }) {
  if (min && max) return `${formatPrice(min)} – ${formatPrice(max)}`
  if (min) return `Từ ${formatPrice(min)}`
  if (max) return `Đến ${formatPrice(max)}`
  return 'Giá'
}

/** App bar bien the tim kiem: Back + o nhap (focus san khi chua co tu khoa). */
function SearchBar({ value, onChange, onSubmit, autoFocus }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <View style={[styles.bar, { paddingTop: insets.top + spacing(1) }]}>
      <IconButton icon={ArrowLeft} label="Quay lại" onPress={() => goBack('/')} />
      <View style={styles.box}>
        <Search size={20} color={colors.subtle} strokeWidth={2} />
        <TextInput
          accessibilityLabel="Tìm sản phẩm, gian hàng"
          placeholder="Tìm sản phẩm, gian hàng…"
          placeholderTextColor={colors.subtle}
          value={value}
          onChangeText={onChange}
          returnKeyType="search"
          onSubmitEditing={onSubmit}
          autoFocus={autoFocus}
          style={styles.input}
        />
        {value ? (
          <IconButton icon={X} size={18} label="Xoá từ khoá" onPress={() => onChange('')} />
        ) : null}
      </View>
    </View>
  )
}

/**
 * Tim kiem va ket qua (muc 5.3): chip sap xep / gia / danh muc mo bottom sheet, luoi 2 cot cuon vo
 * han (FlatList), trang thai rong co goi y bo loc.
 */
export default function SearchScreen({
  initialKeyword = '',
  categoryId = '',
  categoryName = '',
  bestSelling = false,
}) {
  const styles = useStyles()
  const tileWidth = useTileWidth()
  const initialSort = bestSelling ? PRODUCT_SORT.bestSelling : SORTS[0][0]
  const [keyword, setKeyword] = useState(initialKeyword)
  const [query, setQuery] = useState({
    keyword: initialKeyword,
    categoryId,
    sort: initialSort,
    min: '',
    max: '',
  })
  const [draft, setDraft] = useState(null)
  const [state, setState] = useState({
    items: [],
    page: 0,
    total: 0,
    more: false,
    loading: true,
    error: '',
  })
  const request = useRef(null)
  const shops = useShopLookup(state.items.map((product) => product.shopId))

  const load = useCallback(
    async (page = 0) => {
      request.current?.abort()
      const controller = new AbortController()
      request.current = controller
      setState((previous) => ({ ...previous, loading: true, error: '' }))
      try {
        const data = await browseProducts({
          keyword: query.keyword,
          categoryId: query.categoryId || undefined,
          sort: query.sort,
          minPrice: toNumber(query.min),
          maxPrice: toNumber(query.max),
          page,
          size: PAGE_SIZE,
          signal: controller.signal,
        })
        if (controller.signal.aborted) return
        const items = data?.content || []
        setState((previous) => ({
          items: page ? [...previous.items, ...items] : items,
          page,
          total: data?.totalElements ?? items.length,
          more: page + 1 < (data?.totalPages ?? 1),
          loading: false,
          error: '',
        }))
      } catch (failure) {
        if (controller.signal.aborted) return
        setState((previous) => ({
          ...previous,
          loading: false,
          error: getApiError(failure).message,
        }))
      }
    },
    [query],
  )

  useEffect(() => {
    load()
    return () => request.current?.abort()
  }, [load])

  const priceError =
    draft?.min && draft?.max && Number(draft.min) > Number(draft.max)
      ? 'Giá tối thiểu phải nhỏ hơn giá tối đa.'
      : ''
  const filtered = Boolean(query.min || query.max || query.categoryId)
  const sortLabel = SORTS.find(([value]) => value === query.sort)?.[1] || SORTS[0][1]
  const clearFilters = () =>
    setQuery((previous) => ({ ...previous, sort: SORTS[0][0], min: '', max: '', categoryId: '' }))
  const openFilters = () => setDraft({ sort: query.sort, min: query.min, max: query.max })

  const header = (
    <View style={styles.head}>
      <ChipRow>
        <Chip
          icon={ArrowUpDown}
          label={sortLabel}
          selected={query.sort !== SORTS[0][0]}
          onPress={openFilters}
        />
        <Chip
          label={priceChip(query)}
          selected={Boolean(query.min || query.max)}
          onPress={openFilters}
        />
        {query.categoryId ? (
          <Chip
            icon={X}
            label={categoryName || 'Danh mục'}
            selected
            accessibilityLabel={`Bỏ lọc danh mục ${categoryName}`}
            onPress={() => setQuery((previous) => ({ ...previous, categoryId: '' }))}
          />
        ) : null}
        <Chip icon={SlidersHorizontal} label="Bộ lọc" onPress={openFilters} />
      </ChipRow>
      {state.items.length ? <Text style={styles.count}>{`${state.total} sản phẩm`}</Text> : null}
      {state.error && state.items.length ? <Notice tone="danger">{state.error}</Notice> : null}
    </View>
  )

  let empty
  if (state.loading) empty = <ProductGridSkeleton count={6} />
  else if (state.error)
    empty = (
      <EmptyState
        icon={WifiOff}
        tone="danger"
        title="Chưa tải được kết quả"
        message={state.error}
        action={<Button title="Thử lại" variant="secondary" onPress={() => load()} />}
      />
    )
  else
    empty = (
      <EmptyState
        icon={SearchX}
        title="Không có kết quả"
        message={
          query.keyword
            ? `Chưa có sản phẩm phù hợp với "${query.keyword}". Thử từ khoá khác hoặc bỏ bớt bộ lọc.`
            : 'Chưa có sản phẩm phù hợp với bộ lọc.'
        }
        action={
          filtered ? <Button title="Xoá bộ lọc" variant="secondary" onPress={clearFilters} /> : null
        }
      />
    )

  return (
    <Screen
      header={
        <SearchBar
          value={keyword}
          onChange={setKeyword}
          autoFocus={!initialKeyword && !categoryId && !bestSelling}
          onSubmit={() => setQuery((previous) => ({ ...previous, keyword: keyword.trim() }))}
        />
      }
      scroll={false}
    >
      <FlatList
        data={state.items}
        keyExtractor={(item) => item.id}
        numColumns={2}
        columnWrapperStyle={styles.column}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={state.loading && state.items.length ? <Loading /> : null}
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (state.more && !state.loading) load(state.page + 1)
        }}
        renderItem={({ item }) => (
          <ProductTile
            product={item}
            shopName={shops[item.shopId]?.value?.name}
            width={tileWidth}
          />
        )}
      />
      {draft ? (
        <BottomSheet
          title="Lọc kết quả"
          onClose={() => setDraft(null)}
          footer={
            <View style={styles.sheetButtons}>
              <Button
                title="Xoá bộ lọc"
                variant="secondary"
                style={styles.flex}
                onPress={() => {
                  clearFilters()
                  setDraft(null)
                }}
              />
              <Button
                title="Áp dụng"
                style={styles.flex}
                disabled={Boolean(priceError)}
                onPress={() => {
                  setQuery((previous) => ({ ...previous, ...draft }))
                  setDraft(null)
                }}
              />
            </View>
          }
        >
          <Label>Sắp xếp</Label>
          {SORTS.map(([value, label]) => (
            <Choice
              key={value}
              value={label}
              selected={draft.sort === value}
              onPress={() => setDraft((previous) => ({ ...previous, sort: value }))}
            />
          ))}
          <Label>Khoảng giá</Label>
          <View style={styles.row}>
            <Field
              style={styles.flex}
              placeholder="Từ (đ)"
              keyboardType="number-pad"
              value={draft.min}
              onChangeText={(value) =>
                setDraft((previous) => ({ ...previous, min: digits(value) }))
              }
            />
            <Field
              style={styles.flex}
              placeholder="Đến (đ)"
              keyboardType="number-pad"
              value={draft.max}
              onChangeText={(value) =>
                setDraft((previous) => ({ ...previous, max: digits(value) }))
              }
            />
          </View>
          {priceError ? <Notice tone="danger">{priceError}</Notice> : null}
        </BottomSheet>
      ) : null}
    </Screen>
  )
}

const useStyles = makeStyles((colors) => ({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(1),
    paddingHorizontal: spacing(1),
    paddingRight: spacing(4),
    paddingBottom: spacing(2),
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.outlineVariant,
  },
  box: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
    paddingLeft: spacing(3),
    borderRadius: radius.md,
    backgroundColor: colors.surfaceVariant,
  },
  input: { ...type.bodyLarge, flex: 1, color: colors.text, paddingVertical: spacing(2) },
  head: { gap: spacing(3), paddingBottom: spacing(3) },
  count: { ...type.caption, color: colors.muted },
  list: { padding: spacing(4), paddingBottom: spacing(10) },
  column: { gap: spacing(3), marginBottom: spacing(3) },
  sheetButtons: { flexDirection: 'row', gap: spacing(3) },
  row: { flexDirection: 'row', gap: spacing(2) },
  flex: { flex: 1 },
}))
