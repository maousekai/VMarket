import { useLocalSearchParams } from 'expo-router'
import WriteReviewScreen from '../../../buyer/WriteReviewScreen'

const first = (value) => (Array.isArray(value) ? value[0] : value)

export default function Route() {
  const params = useLocalSearchParams()
  return (
    <WriteReviewScreen
      orderId={first(params.orderId) || ''}
      productId={first(params.productId) || ''}
      variantId={first(params.variantId) || null}
    />
  )
}
