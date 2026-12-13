import { useLocalSearchParams } from 'expo-router'
import ReviewsScreen from '../../../buyer/ReviewsScreen'

const first = (value) => (Array.isArray(value) ? value[0] : value)

export default function Route() {
  const params = useLocalSearchParams()
  return <ReviewsScreen id={first(params.id) || ''} kind={first(params.kind)} />
}
