import { useEffect, useState } from 'react'
import { Text, View } from 'react-native'
import { getApiError } from '../api/client'
import { createReturn, getOrder, uploadReturnEvidence } from '../api/shopApi'
import {
  ActionBar,
  Button,
  Choice,
  Field,
  goBack,
  Label,
  Loading,
  Notice,
  QuantityStepper,
  Screen,
  Thumb,
} from '../components/ui'
import PhotoField from '../media/PhotoField'
import { makeStyles, spacing, type } from '../theme'
import {
  formatPrice,
  lineName,
  productImage,
  returnDeadline,
  shortOrderId,
  useProductLookup,
} from './catalog'

// Cung 4 ly do voi web (ReturnRequestDialog) + Khac.
const REASONS = [
  'Sản phẩm bị lỗi / hư hỏng',
  'Giao sai sản phẩm hoặc sai phân loại',
  'Sản phẩm không đúng mô tả',
  'Thiếu hàng / thiếu phụ kiện',
]
const OTHER = 'Khác'
const REASON_MAX = 500
const dayMonth = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit' })

/**
 * Yeu cau tra hang (FR-ORD-06): chon mon + so luong tra, ly do, toi da 5 anh minh chung. Trong 7
 * ngay ke tu khi giao; gian hang phan hoi trong 48 gio.
 */
export default function ReturnRequestScreen({ orderId }) {
  const styles = useStyles()
  const [order, setOrder] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [quantities, setQuantities] = useState({})
  const [reason, setReason] = useState(REASONS[0])
  const [other, setOther] = useState('')
  const [evidence, setEvidence] = useState([])
  const [uploading, setUploading] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const items = order?.items || []
  const products = useProductLookup(items.map((item) => item.productId))

  useEffect(() => {
    getOrder(orderId)
      .then((loaded) => {
        setOrder(loaded)
        setQuantities(Object.fromEntries((loaded.items || []).map((i) => [i.id, i.quantity])))
      })
      .catch((failure) => setLoadError(getApiError(failure).message))
  }, [orderId])

  const chosen = items.filter((item) => quantities[item.id] > 0)
  const refund = chosen.reduce(
    (sum, item) => sum + Number(item.unitPrice || 0) * quantities[item.id],
    0,
  )
  const finalReason = reason === OTHER ? other.trim() : reason
  const deadline = returnDeadline(order)

  async function submit() {
    setSending(true)
    setError('')
    try {
      await createReturn(orderId, {
        reason: finalReason,
        evidenceUrls: evidence,
        items: chosen.map((item) => ({
          orderItemId: item.id,
          productId: item.productId,
          variantId: item.variantId || null,
          quantity: quantities[item.id],
        })),
      })
      goBack(`/orders/${orderId}`)
    } catch (failure) {
      setError(getApiError(failure).message)
    } finally {
      setSending(false)
    }
  }

  return (
    <Screen
      title="Yêu cầu trả hàng"
      subtitle={shortOrderId(orderId)}
      back={`/orders/${orderId}`}
      footer={
        order ? (
          <ActionBar label="Hoàn dự kiến" value={formatPrice(refund)}>
            <Button
              title="Gửi yêu cầu"
              size="lg"
              loading={sending}
              disabled={!chosen.length || !finalReason || uploading || sending}
              onPress={submit}
            />
          </ActionBar>
        ) : null
      }
    >
      {!order && !loadError ? <Loading /> : null}
      {loadError ? <Notice tone="danger">{loadError}</Notice> : null}
      {order ? (
        <>
          <Notice>
            {`${deadline ? `Hạn chót ${dayMonth.format(deadline)}. ` : ''}Gian hàng phản hồi trong 48 giờ, quá hạn sẽ chuyển Admin xử lý.`}
          </Notice>
          <Label>Sản phẩm trả</Label>
          {items.map((item) => (
            <View key={item.id} style={styles.item}>
              <Thumb uri={productImage(products[item.productId]?.value)} size={48} />
              <View style={styles.itemText}>
                <Text style={styles.name} numberOfLines={2}>
                  {lineName(products, item.productId, item.variantId)}
                </Text>
                <Text style={styles.meta}>{`Đã mua ${item.quantity}`}</Text>
              </View>
              <QuantityStepper
                value={quantities[item.id] || 0}
                min={0}
                max={item.quantity}
                label={lineName(products, item.productId, item.variantId)}
                onChange={(value) =>
                  setQuantities((current) => ({
                    ...current,
                    [item.id]: Math.max(0, Math.min(item.quantity, value)),
                  }))
                }
              />
            </View>
          ))}
          <Label>Lý do</Label>
          {[...REASONS, OTHER].map((option) => (
            <Choice
              key={option}
              value={option}
              selected={reason === option}
              onPress={() => setReason(option)}
            />
          ))}
          {reason === OTHER ? (
            <Field
              label="Mô tả lý do"
              value={other}
              onChangeText={(value) => setOther(value.slice(0, REASON_MAX))}
              multiline
              hint={`${other.length}/${REASON_MAX} ký tự`}
            />
          ) : null}
          <PhotoField
            label="Ảnh minh chứng"
            urls={evidence}
            onChange={setEvidence}
            upload={uploadReturnEvidence}
            onBusy={setUploading}
          />
          {error ? <Notice tone="danger">{error}</Notice> : null}
        </>
      ) : null}
    </Screen>
  )
}

const useStyles = makeStyles((colors) => ({
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing(3) },
  itemText: { flex: 1, gap: spacing(1) },
  name: { ...type.body, color: colors.text },
  meta: { ...type.caption, color: colors.muted },
}))
