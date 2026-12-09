import { useState } from 'react'
import { Text, View } from 'react-native'
import { getApiError } from '../api/client'
import { createReview, uploadReviewImage } from '../api/shopApi'
import { ActionBar, Button, Field, goBack, Notice, Screen, Thumb } from '../components/ui'
import PhotoField from '../media/PhotoField'
import { makeStyles, spacing, type } from '../theme'
import { lineName, productImage, useProductLookup } from './catalog'
import { StarInput } from './reviews'

const COMMENT_MAX = 2000

/** Danh gia mot san pham trong don da giao (FR-REV-01): 1-5 sao, binh luan, toi da 5 anh. */
export default function WriteReviewScreen({ orderId, productId, variantId }) {
  const styles = useStyles()
  const products = useProductLookup([productId])
  const product = products[productId]?.value
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [imageUrls, setImageUrls] = useState([])
  const [uploading, setUploading] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  async function submit() {
    setSending(true)
    setError('')
    try {
      await createReview({ orderId, productId, rating, comment, imageUrls })
      goBack(`/orders/${orderId}`)
    } catch (failure) {
      const problem = getApiError(failure)
      setError(
        problem.code === 'REVIEW_ALREADY_EXISTS'
          ? 'Bạn đã đánh giá sản phẩm này trong đơn.'
          : problem.message,
      )
    } finally {
      setSending(false)
    }
  }

  return (
    <Screen
      title="Đánh giá sản phẩm"
      back={`/orders/${orderId}`}
      footer={
        <ActionBar>
          <Button
            title="Gửi đánh giá"
            size="lg"
            style={styles.grow}
            loading={sending}
            disabled={!rating || uploading || sending}
            onPress={submit}
          />
        </ActionBar>
      }
    >
      <View style={styles.product}>
        <Thumb uri={productImage(product)} size={56} />
        <Text style={styles.name} numberOfLines={2}>
          {lineName(products, productId, variantId)}
        </Text>
      </View>
      <StarInput value={rating} onChange={setRating} />
      <Field
        label="Nhận xét"
        placeholder="Chất lượng, đóng gói, giao hàng…"
        value={comment}
        onChangeText={(value) => setComment(value.slice(0, COMMENT_MAX))}
        multiline
        hint={`${comment.length}/${COMMENT_MAX} ký tự`}
      />
      <PhotoField
        label="Ảnh"
        urls={imageUrls}
        onChange={setImageUrls}
        upload={uploadReviewImage}
        onBusy={setUploading}
      />
      {error ? <Notice tone="danger">{error}</Notice> : null}
    </Screen>
  )
}

const useStyles = makeStyles((colors) => ({
  product: { flexDirection: 'row', alignItems: 'center', gap: spacing(3) },
  name: { ...type.label, color: colors.text, flex: 1 },
  grow: { flex: 1 },
}))
