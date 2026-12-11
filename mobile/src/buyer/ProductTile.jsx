import { Pressable, Text, useWindowDimensions, View } from 'react-native'
import { router } from 'expo-router'
import { Skeleton, Thumb } from '../components/ui'
import { makeStyles, radius, spacing, type } from '../theme'
import { priceRange, productImage } from './catalog'

const GAP = spacing(3)
const EDGE = spacing(4)

const sold = (count) =>
  count >= 1000
    ? `Đã bán ${(count / 1000).toFixed(1).replace('.0', '').replace('.', ',')}k`
    : `Đã bán ${count || 0}`

/** O san pham trong luoi (muc 4.6): anh 1:1, ten 2 dong, gia mau price, meta; ca o la nut. */
export function ProductTile({ product, shopName, width }) {
  const styles = useStyles()
  const out = product.availableStock === 0
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${product.name}, ${priceRange(product)}${out ? ', hết hàng' : ''}`}
      onPress={() => router.push({ pathname: '/product/[id]', params: { id: product.id } })}
      style={({ pressed }) => [styles.tile, width && { width }, pressed && styles.pressed]}
    >
      <View>
        <Thumb uri={productImage(product)} style={[styles.image, out && styles.faded]} />
        {out ? <Text style={styles.out}>Hết hàng</Text> : null}
      </View>
      <View style={styles.body}>
        <Text style={styles.name} numberOfLines={2}>
          {product.name}
        </Text>
        <Text style={styles.price} numberOfLines={1}>
          {priceRange(product)}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {[sold(product.soldCount), shopName].filter(Boolean).join(' · ')}
        </Text>
      </View>
    </Pressable>
  )
}

/** Be rong o trong luoi 2 cot o le 16, khe 12 (360dp -> 158dp). */
export function useTileWidth() {
  const { width } = useWindowDimensions()
  return Math.floor((Math.min(width, 600) - EDGE * 2 - GAP) / 2)
}

/** Luoi 2 cot cho danh sach ngan (Trang chu); danh sach dai dung FlatList numColumns={2}. */
export function ProductGrid({ products, shopNames = {} }) {
  const styles = useStyles()
  const width = useTileWidth()
  return (
    <View style={styles.grid}>
      {products.map((product) => (
        <ProductTile
          key={product.id}
          product={product}
          shopName={shopNames[product.shopId]}
          width={width}
        />
      ))}
    </View>
  )
}

/** Khung xam giu cho luoi san pham khi dang tai. */
export function ProductGridSkeleton({ count = 4 }) {
  const styles = useStyles()
  const width = useTileWidth()
  return (
    <View style={styles.grid} accessibilityLabel="Đang tải sản phẩm">
      {Array.from({ length: count }, (_, index) => (
        <View key={index} style={[styles.tile, { width }]}>
          <Skeleton height={width} style={styles.skeletonImage} />
          <View style={styles.body}>
            <Skeleton height={14} />
            <Skeleton height={14} width="60%" />
            <Skeleton height={18} width="45%" />
          </View>
        </View>
      ))}
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  tile: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    overflow: 'hidden',
  },
  pressed: { opacity: 0.85 },
  image: { width: '100%', aspectRatio: 1, borderRadius: 0 },
  skeletonImage: { borderRadius: 0 },
  faded: { opacity: 0.45 },
  out: {
    ...type.labelSmall,
    position: 'absolute',
    left: spacing(2),
    top: spacing(2),
    paddingHorizontal: spacing(2),
    paddingVertical: 2,
    borderRadius: radius.full,
    overflow: 'hidden',
    color: colors.text,
    backgroundColor: colors.surface,
  },
  body: { padding: spacing(3), gap: spacing(1) },
  name: { ...type.body, color: colors.text, minHeight: 40 },
  price: { ...type.price, color: colors.price },
  meta: { ...type.caption, color: colors.muted },
}))
