import { useCallback, useEffect, useState } from 'react'
import { router } from 'expo-router'
import { LayoutGrid, WifiOff } from 'lucide-react-native'
import { getApiError } from '../api/client'
import { listCategories } from '../api/shopApi'
import { Button, EmptyState, ListGroup, ListRow, Screen, Skeleton } from '../components/ui'
import useBuyerBadges from './badges'
import HeaderActions from './HeaderActions'

const open = (category) =>
  router.push({ pathname: '/search', params: { categoryId: category.id, category: category.name } })

/** Tab Danh muc (FR-PROD-05): cay danh muc tu /api/products/categories, cham de xem san pham. */
export default function CategoriesScreen() {
  const badges = useBuyerBadges()
  const [state, setState] = useState({ loading: true, items: [], error: '' })

  const load = useCallback(async () => {
    setState((previous) => ({ ...previous, loading: true, error: '' }))
    try {
      const tree = await listCategories()
      setState({
        loading: false,
        items: (tree || []).filter((item) => item.active !== false),
        error: '',
      })
    } catch (failure) {
      setState((previous) => ({ ...previous, loading: false, error: getApiError(failure).message }))
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  return (
    <Screen
      title="Danh mục"
      large
      actions={<HeaderActions badges={badges} />}
      refreshing={state.loading && !!state.items.length}
      onRefresh={load}
    >
      {state.loading && !state.items.length ? (
        <ListGroup>
          {[0, 1, 2, 3, 4].map((index) => (
            <Skeleton key={index} height={20} width="60%" style={{ margin: 18 }} />
          ))}
        </ListGroup>
      ) : null}
      {state.error && !state.items.length ? (
        <EmptyState
          icon={WifiOff}
          tone="danger"
          title="Chưa tải được danh mục"
          message={state.error}
          action={<Button title="Thử lại" variant="secondary" onPress={load} />}
        />
      ) : null}
      {!state.loading && !state.items.length && !state.error ? (
        <EmptyState icon={LayoutGrid} title="Chưa có danh mục" />
      ) : null}
      {state.items.length ? (
        <ListGroup>
          {state.items.map((category) => (
            <ListRow
              key={category.id}
              icon={LayoutGrid}
              title={category.name}
              subtitle={(category.children || [])
                .filter((child) => child.active !== false)
                .map((child) => child.name)
                .join(' · ')}
              onPress={() => open(category)}
            />
          ))}
        </ListGroup>
      ) : null}
    </Screen>
  )
}
