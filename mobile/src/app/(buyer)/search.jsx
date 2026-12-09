import { useLocalSearchParams } from 'expo-router'
import SearchScreen from '../../buyer/SearchScreen'

const first = (value) => (Array.isArray(value) ? value[0] : value) || ''

export default function Route() {
  const params = useLocalSearchParams()
  return (
    <SearchScreen
      initialKeyword={first(params.q)}
      categoryId={first(params.categoryId)}
      categoryName={first(params.category)}
      bestSelling={first(params.sort) === 'best'}
    />
  )
}
