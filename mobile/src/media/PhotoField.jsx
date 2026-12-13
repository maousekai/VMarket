import { useState } from 'react'
import { ActivityIndicator, Pressable, Text, View } from 'react-native'
import { ImagePlus, X } from 'lucide-react-native'
import { getApiError } from '../api/client'
import { Thumb } from '../components/ui'
import { makeStyles, radius, spacing, type, useTheme } from '../theme'
import { pickImages } from './pickImages'

const SIZE = 72

/**
 * O anh dinh kem: chon anh, tai len ngay bang `upload(asset) -> {url}`, `onChange(urls)`. Toi da
 * `max` anh; bam X de bo (anh da tai giu tren server, backend tu don anh khong ai dung).
 */
export default function PhotoField({ label, urls, onChange, upload, max = 5, onBusy }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function add() {
    setError('')
    const assets = await pickImages({ limit: max - urls.length })
    if (!assets.length) return
    setBusy(true)
    onBusy?.(true)
    const added = []
    try {
      for (const asset of assets) added.push((await upload(asset)).url)
    } catch (failure) {
      setError(getApiError(failure).message)
    } finally {
      onChange([...urls, ...added.filter(Boolean)])
      setBusy(false)
      onBusy?.(false)
    }
  }

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{`${label} (${urls.length}/${max})`}</Text>
      <View style={styles.row}>
        {urls.map((url, index) => (
          <View key={url}>
            <Thumb uri={url} size={SIZE} label={`Ảnh ${index + 1}`} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Bỏ ảnh ${index + 1}`}
              hitSlop={8}
              onPress={() => onChange(urls.filter((item) => item !== url))}
              style={styles.remove}
            >
              <X size={14} color="#FFFFFF" strokeWidth={2.5} />
            </Pressable>
          </View>
        ))}
        {urls.length < max ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Thêm ảnh"
            disabled={busy}
            onPress={add}
            style={({ pressed }) => [styles.add, pressed && styles.pressed]}
          >
            {busy ? (
              <ActivityIndicator color={colors.primary} />
            ) : (
              <ImagePlus size={24} color={colors.primary} strokeWidth={2} />
            )}
          </Pressable>
        ) : null}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  field: { gap: spacing(2) },
  label: { ...type.label, color: colors.text },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2) },
  add: {
    width: SIZE,
    height: SIZE,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.outline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.7 },
  remove: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.scrim,
  },
  error: { ...type.caption, color: colors.danger },
}))
