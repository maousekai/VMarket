import { useRef, useState } from 'react'
import { Image, Linking, Pressable, View } from 'react-native'
import * as ImagePicker from 'expo-image-picker'
import { router } from 'expo-router'
import { getApiError } from '../api/client'
import { IMAGE_SEARCH_MAX_BYTES, searchByImage } from '../api/shopApi'
import {
  Body,
  Button,
  Card,
  Heading,
  Label,
  Loading,
  Notice,
  Price,
  Screen,
} from '../components/ui'
import { makeStyles, radius, spacing } from '../theme'
import BuyerNav from './BuyerNav'
import { priceRange } from './catalog'

/** Thong bao loi theo cac frame Figma 3.47 (anh qua lon), 3.48 (chua xu ly duoc). */
export function imageSearchError(error) {
  if (error.code === 'IMAGE_TOO_LARGE' || error.status === 413)
    return { title: 'Ảnh vượt giới hạn', message: 'Ảnh tối đa 10 MB. Chọn ảnh khác hoặc chụp lại.' }
  if (error.code === 'INVALID_IMAGE')
    return {
      title: 'Chưa xử lý được ảnh',
      message: 'Ảnh không đọc được. Thử ảnh JPG hoặc PNG khác.',
    }
  if (!error.status || error.status >= 500)
    return {
      title: 'Tìm bằng ảnh đang tạm ngưng',
      message: 'Dịch vụ tìm kiếm chưa sẵn sàng. Bạn có thể tìm theo tên sản phẩm.',
    }
  return { title: 'Chưa xử lý được ảnh', message: error.message }
}

/**
 * Tim bang anh (UC-21, frame 3.3 va 3.40-3.49): chup hoac chon anh, xem truoc, tim san pham tuong
 * dong qua ai-search-service.
 */
export default function ImageSearchScreen() {
  const styles = useStyles()
  const [photo, setPhoto] = useState(null)
  const [state, setState] = useState({ status: 'idle', results: [], error: null })
  const [cameraDenied, setCameraDenied] = useState(false)
  const request = useRef(null)

  async function pick(fromCamera) {
    setCameraDenied(false)
    if (fromCamera) {
      const permission = await ImagePicker.requestCameraPermissionsAsync()
      if (!permission.granted) {
        setCameraDenied(true)
        return
      }
    }
    const options = { mediaTypes: ['images'], quality: 0.7 }
    const result = fromCamera
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options)
    if (result.canceled || !result.assets?.length) return
    const asset = result.assets[0]
    setPhoto(asset)
    setState({ status: 'idle', results: [], error: null })
    if (asset.fileSize && asset.fileSize > IMAGE_SEARCH_MAX_BYTES)
      setState({
        status: 'error',
        results: [],
        error: imageSearchError({ code: 'IMAGE_TOO_LARGE' }),
      })
  }

  async function search() {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setState({ status: 'searching', results: [], error: null })
    try {
      const results = await searchByImage(photo, { signal: controller.signal })
      if (!controller.signal.aborted) setState({ status: 'done', results, error: null })
    } catch (failure) {
      if (controller.signal.aborted) return
      setState({ status: 'error', results: [], error: imageSearchError(getApiError(failure)) })
    }
  }

  return (
    <Screen title="Tìm bằng ảnh" footer={<BuyerNav active="home" />}>
      <Heading>Tìm sản phẩm bằng ảnh</Heading>
      <Body muted>Chụp hoặc chọn ảnh sản phẩm, VMarket tìm các món tương đồng tại Đà Nẵng.</Body>
      {photo ? (
        <Image
          source={{ uri: photo.uri }}
          style={styles.preview}
          accessibilityLabel="Ảnh đã chọn"
          accessibilityIgnoresInvertColors
        />
      ) : null}
      <Button
        title="Chụp ảnh sản phẩm"
        variant={photo ? 'secondary' : 'primary'}
        onPress={() => pick(true)}
      />
      <Button title="Chọn ảnh có sẵn" variant="secondary" onPress={() => pick(false)} />
      {cameraDenied ? (
        <Card title="Camera chưa được phép">
          <Body>Cho phép VMarket dùng camera trong cài đặt, hoặc chọn ảnh có sẵn.</Body>
          <Button title="Mở cài đặt" variant="secondary" onPress={() => Linking.openSettings()} />
        </Card>
      ) : null}
      {photo &&
      state.status !== 'searching' &&
      !(state.status === 'error' && state.error?.title === 'Ảnh vượt giới hạn') ? (
        <Button title="Tìm sản phẩm tương đồng" onPress={search} />
      ) : null}
      {state.status === 'searching' ? <Loading label="Đang tìm sản phẩm…" /> : null}
      {state.status === 'error' && state.error ? (
        <Card title={state.error.title}>
          <Body>{state.error.message}</Body>
          <Button
            title="Tìm theo tên sản phẩm"
            variant="secondary"
            onPress={() => router.push('/search')}
          />
        </Card>
      ) : null}
      {state.status === 'done' && !state.results.length ? (
        <Card title="Chưa tìm thấy sản phẩm">
          <Body>Thử ảnh rõ hơn, chụp gần sản phẩm hoặc tìm theo tên.</Body>
        </Card>
      ) : null}
      {state.results.length > 0 ? <Label>Sản phẩm tương đồng</Label> : null}
      {state.results.map((product) => {
        const image = product.matchedImageUrl || product.imageUrls?.[0]
        return (
          <Pressable
            key={product.id}
            accessibilityRole="button"
            accessibilityLabel={`Xem ${product.name}`}
            onPress={() => router.push({ pathname: '/product/[id]', params: { id: product.id } })}
            style={styles.result}
          >
            {image ? (
              <Image
                source={{ uri: image }}
                style={styles.thumb}
                accessibilityIgnoresInvertColors
              />
            ) : (
              <View style={[styles.thumb, styles.placeholder]} />
            )}
            <View style={styles.resultText}>
              <Label>{product.name}</Label>
              <Price>{priceRange(product)}</Price>
              {Number.isFinite(product.similarity) ? (
                <Body muted>{`Giống ${Math.round(Math.max(0, product.similarity) * 100)}%`}</Body>
              ) : null}
            </View>
          </Pressable>
        )
      })}
    </Screen>
  )
}

const useStyles = makeStyles((colors) => ({
  preview: {
    width: '100%',
    height: 240,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
  },
  result: {
    flexDirection: 'row',
    gap: spacing(3),
    padding: spacing(3),
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  thumb: { width: 84, height: 84, borderRadius: radius.sm, backgroundColor: colors.surfaceMuted },
  placeholder: { borderWidth: 1, borderColor: colors.border },
  resultText: { flex: 1, gap: spacing(1) },
}))
