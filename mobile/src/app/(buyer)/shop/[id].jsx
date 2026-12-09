import { useLocalSearchParams } from 'expo-router'
import ShopScreen from '../../../buyer/ShopScreen'

export default function Route() {
  const params = useLocalSearchParams()
  const value = Array.isArray(params.id) ? params.id[0] : params.id
  return <ShopScreen shopId={value || ''} />
}
