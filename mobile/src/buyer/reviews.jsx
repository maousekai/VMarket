import { Image, Pressable, ScrollView, Text, View } from 'react-native'
import { Star } from 'lucide-react-native'
import { displayDate } from '../deliveryStatus'
import { makeStyles, radius, spacing, type, useTheme } from '../theme'

export const RATING_LABELS = Object.freeze({
  1: 'Rất tệ',
  2: 'Không hài lòng',
  3: 'Bình thường',
  4: 'Hài lòng',
  5: 'Rất hài lòng',
})

const decimal = (value) =>
  Number(value || 0)
    .toFixed(1)
    .replace('.', ',')

/** 5 ngoi sao chi doc. */
export function Stars({ value, size = 14 }) {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <View style={styles.stars} accessibilityLabel={`${decimal(value)} trên 5 sao`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          size={size}
          color={colors.star}
          fill={star <= Math.round(value || 0) ? colors.star : 'transparent'}
          strokeWidth={star <= Math.round(value || 0) ? 0 : 1.5}
        />
      ))}
    </View>
  )
}

/** Chon 1-5 sao (vung cham 48dp) kem nhan muc. */
export function StarInput({ value, onChange }) {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <View style={styles.input}>
      <View style={styles.stars} accessibilityRole="adjustable">
        {[1, 2, 3, 4, 5].map((star) => (
          <Pressable
            key={star}
            accessibilityRole="button"
            accessibilityLabel={`${star} sao, ${RATING_LABELS[star]}`}
            accessibilityState={{ selected: star === value }}
            onPress={() => onChange(star)}
            style={styles.starButton}
          >
            <Star
              size={36}
              color={colors.star}
              fill={star <= value ? colors.star : 'transparent'}
              strokeWidth={star <= value ? 0 : 1.5}
            />
          </Pressable>
        ))}
      </View>
      <Text style={styles.inputLabel}>{value ? RATING_LABELS[value] : 'Chạm để chấm điểm'}</Text>
    </View>
  )
}

/** Diem trung binh lon + phan bo 5..1 sao. */
export function RatingSummary({ summary }) {
  const styles = useStyles()
  const count = summary?.count || 0
  return (
    <View style={styles.summary}>
      <View style={styles.score}>
        <Text style={styles.average}>{decimal(summary?.average)}</Text>
        <Stars value={summary?.average} />
        <Text style={styles.meta}>{`${count} đánh giá`}</Text>
      </View>
      <View style={styles.bars}>
        {[5, 4, 3, 2, 1].map((star) => {
          const n = Number(summary?.distribution?.[star] || 0)
          return (
            <View key={star} style={styles.barRow}>
              <Text style={styles.meta}>{star}</Text>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${count ? (n / count) * 100 : 0}%` }]} />
              </View>
            </View>
          )
        })}
      </View>
    </View>
  )
}

/** Mot nhan xet cong khai: sao, ngay, binh luan, anh, phan hoi cua gian hang. */
export function ReviewItem({ review }) {
  const styles = useStyles()
  const images = (review.imageUrls || []).filter((url) => /^https?:\/\//i.test(url || ''))
  return (
    <View style={styles.item}>
      <View style={styles.itemHead}>
        <Stars value={review.rating} />
        {review.createdAt ? <Text style={styles.meta}>{displayDate(review.createdAt)}</Text> : null}
      </View>
      {review.comment ? <Text style={styles.body}>{review.comment}</Text> : null}
      {images.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.images}>
            {images.map((uri, index) => (
              <Image
                key={uri}
                source={{ uri }}
                style={styles.image}
                accessibilityLabel={`Ảnh đánh giá ${index + 1}`}
              />
            ))}
          </View>
        </ScrollView>
      ) : null}
      {review.reply?.content ? (
        <View style={styles.reply}>
          <Text style={styles.replyTitle}>Phản hồi của gian hàng</Text>
          <Text style={styles.body}>{review.reply.content}</Text>
        </View>
      ) : null}
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  stars: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  input: { alignItems: 'center', gap: spacing(2) },
  starButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  inputLabel: { ...type.label, color: colors.primaryText },
  summary: { flexDirection: 'row', alignItems: 'center', gap: spacing(4) },
  score: { alignItems: 'center', gap: spacing(1) },
  average: { ...type.headline, fontSize: 32, lineHeight: 40, color: colors.text },
  bars: { flex: 1, gap: spacing(1) },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: spacing(2) },
  track: {
    flex: 1,
    height: 6,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceVariant,
    overflow: 'hidden',
  },
  fill: { height: 6, backgroundColor: colors.star },
  item: { gap: spacing(2), paddingVertical: spacing(3) },
  itemHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  body: { ...type.body, color: colors.text },
  meta: { ...type.caption, color: colors.muted },
  images: { flexDirection: 'row', gap: spacing(2) },
  image: {
    width: 72,
    height: 72,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceVariant,
  },
  reply: {
    gap: spacing(1),
    padding: spacing(3),
    borderRadius: radius.md,
    backgroundColor: colors.surfaceVariant,
  },
  replyTitle: { ...type.labelSmall, color: colors.muted },
}))
