import { useCallback, useEffect, useRef, useState } from 'react'
import { FlatList, View } from 'react-native'
import { MessageSquareOff } from 'lucide-react-native'
import { getApiError } from '../api/client'
import {
  getProductRatingSummary,
  getProductReviews,
  getShopRatingSummary,
  getShopReviews,
} from '../api/shopApi'
import { Button, Chip, ChipRow, Divider, EmptyState, Loading, Screen } from '../components/ui'
import { makeStyles, spacing } from '../theme'
import { RatingSummary, ReviewItem } from './reviews'

const PAGE_SIZE = 10
const FILTERS = [null, 5, 4, 3, 2, 1]

/** Tat ca danh gia cua mot san pham hoac gian hang (`kind` = 'shop'), loc theo so sao. */
export default function ReviewsScreen({ id, kind = 'product' }) {
  const styles = useStyles()
  const shop = kind === 'shop'
  const [rating, setRating] = useState(null)
  const [summary, setSummary] = useState(null)
  const [state, setState] = useState({ items: [], page: 0, last: true, loading: true, error: '' })
  const request = useRef(0)

  useEffect(() => {
    ;(shop ? getShopRatingSummary : getProductRatingSummary)(id)
      .then(setSummary)
      .catch(() => {})
  }, [id, shop])

  const load = useCallback(
    async (page) => {
      const ticket = ++request.current
      setState((previous) => ({ ...previous, loading: true, error: '' }))
      try {
        const data = await (shop ? getShopReviews : getProductReviews)(id, {
          rating,
          page,
          size: PAGE_SIZE,
        })
        if (ticket !== request.current) return
        setState((previous) => ({
          items: page ? [...previous.items, ...(data.items || [])] : data.items || [],
          page,
          last: page + 1 >= (data.totalPages || 0),
          loading: false,
          error: '',
        }))
      } catch (failure) {
        if (ticket !== request.current) return
        setState((previous) => ({
          ...previous,
          loading: false,
          error: getApiError(failure).message,
        }))
      }
    },
    [id, shop, rating],
  )

  useEffect(() => {
    load(0)
  }, [load])

  const header = (
    <View style={styles.header}>
      {summary ? <RatingSummary summary={summary} /> : null}
      <ChipRow>
        {FILTERS.map((value) => (
          <Chip
            key={value || 'all'}
            label={value ? `${value} sao` : 'Tất cả'}
            selected={rating === value}
            onPress={() => setRating(value)}
          />
        ))}
      </ChipRow>
    </View>
  )

  return (
    <Screen title={shop ? 'Đánh giá gian hàng' : 'Đánh giá sản phẩm'} back scroll={false}>
      <FlatList
        data={state.items}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={header}
        renderItem={({ item }) => <ReviewItem review={item} />}
        ItemSeparatorComponent={Divider}
        contentContainerStyle={styles.list}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (!state.loading && !state.last && !state.error) load(state.page + 1)
        }}
        ListEmptyComponent={
          state.loading ? null : (
            <EmptyState
              icon={MessageSquareOff}
              tone={state.error ? 'danger' : 'info'}
              title={state.error ? 'Không tải được đánh giá' : 'Chưa có đánh giá'}
              message={
                state.error ||
                (rating ? `Chưa có đánh giá ${rating} sao.` : 'Hãy là người đầu tiên đánh giá.')
              }
              action={
                state.error ? (
                  <Button title="Thử lại" variant="secondary" onPress={() => load(0)} />
                ) : null
              }
            />
          )
        }
        ListFooterComponent={state.loading ? <Loading /> : null}
      />
    </Screen>
  )
}

const useStyles = makeStyles(() => ({
  list: { padding: spacing(4), paddingBottom: spacing(8) },
  header: { gap: spacing(4), paddingBottom: spacing(2) },
}))
