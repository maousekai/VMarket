import { useLocalSearchParams } from 'expo-router'
import ReturnRequestScreen from '../../../buyer/ReturnRequestScreen'

export default function Route() {
  const params = useLocalSearchParams()
  const value = Array.isArray(params.orderId) ? params.orderId[0] : params.orderId
  return <ReturnRequestScreen orderId={value || ''} />
}
