import { PHOTO_MAX_COUNT } from '@pgos/shared';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Camera, ImagePlus, Link2, Star, X } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Image, Platform, Pressable, View } from 'react-native';
import { api, ApiClientError } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { Button, colors, Field, T, tap } from '../ui';

const LONG_EDGE = 1600;

/** Shrinks a picked photo to at most 1600 px on the long edge as JPEG, then uploads it. Returns the public link. */
async function uploadOne(uploadPath: string, asset: ImagePicker.ImagePickerAsset): Promise<string> {
  const big = Math.max(asset.width || 0, asset.height || 0) > LONG_EDGE;
  const resize = big ? [{ resize: asset.width >= asset.height ? { width: LONG_EDGE } : { height: LONG_EDGE } }] : [];
  const small = await manipulateAsync(asset.uri, resize, { compress: 0.72, format: SaveFormat.JPEG });
  const data = await (await fetch(small.uri)).blob();
  const res = await api<{ url: string }>(uploadPath, { method: 'POST', raw: { data, type: 'image/jpeg' } });
  return res.url;
}

/**
 * Photos for a public page (PG listing or partner). Pick from the gallery or take a photo; each one is
 * uploaded at once and its link added. The first photo is the cover. Pasting a link still works.
 */
export function PhotoPicker({ value, onChange, uploadPath }: { value: string[]; onChange: (next: string[]) => void; uploadPath: string }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [link, setLink] = useState('');
  const room = PHOTO_MAX_COUNT - value.length;

  async function add(source: 'library' | 'camera') {
    tap();
    setError(null);
    if (room <= 0) return setError(t('photos.full', { n: PHOTO_MAX_COUNT }));
    let result: ImagePicker.ImagePickerResult;
    if (source === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return setError(t('photos.noCamera'));
      result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 });
    } else {
      result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: room, quality: 1 });
    }
    if (result.canceled) return;
    const assets = result.assets.slice(0, room);
    setBusy(assets.length);
    let next = value;
    for (const a of assets) {
      try {
        const url = await uploadOne(uploadPath, a);
        next = [...next, url];
        onChange(next);
      } catch (e) {
        if (e instanceof ApiClientError && e.code === 'UPLOAD_UNAVAILABLE') setLinkOpen(true);
        setError(errorMessage(t, e));
      } finally {
        setBusy((n) => n - 1);
      }
    }
  }

  function addLink() {
    const url = link.trim();
    if (!/^https:\/\/\S+$/.test(url)) return setError(t('photos.badLink'));
    if (room <= 0) return setError(t('photos.full', { n: PHOTO_MAX_COUNT }));
    setError(null);
    onChange([...value, url]);
    setLink('');
  }

  return (
    <View className="mb-4">
      <View className="flex-row flex-wrap gap-2">
        {value.map((url, i) => (
          <View key={`${url}-${i}`} className="overflow-hidden rounded-xl border border-line bg-surface-sunken" style={{ width: 100, height: 100 }}>
            <Image source={{ uri: url }} style={{ width: 100, height: 100 }} resizeMode="cover" accessibilityLabel={t('photos.photoN', { n: i + 1 })} />
            {i === 0 ? (
              <View className="absolute bottom-1 left-1 rounded-full bg-ink px-2 py-0.5">
                <T w="semibold" className="text-[10px] text-white">
                  {t('photos.cover')}
                </T>
              </View>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('photos.makeCover')}
                onPress={() => {
                  tap();
                  onChange([url, ...value.filter((_, j) => j !== i)]);
                }}
                hitSlop={6}
                className="absolute bottom-1 left-1 h-7 w-7 items-center justify-center rounded-full bg-black/60"
              >
                <Star size={14} color="#fff" />
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('photos.remove')}
              onPress={() => {
                tap();
                onChange(value.filter((_, j) => j !== i));
              }}
              hitSlop={6}
              className="absolute right-1 top-1 h-7 w-7 items-center justify-center rounded-full bg-black/60"
            >
              <X size={14} color="#fff" />
            </Pressable>
          </View>
        ))}
        {Array.from({ length: busy }).map((_, i) => (
          <View key={`busy-${i}`} className="items-center justify-center rounded-xl border border-line bg-surface-sunken" style={{ width: 100, height: 100 }}>
            <ActivityIndicator color={colors.brand.DEFAULT} />
            <T className="mt-1 text-[11px] text-ink-muted">{t('photos.uploading')}</T>
          </View>
        ))}
        {room > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('photos.add')}
            onPress={() => void add('library')}
            disabled={busy > 0}
            className="items-center justify-center rounded-xl border-2 border-dashed border-line-strong bg-surface"
            style={{ width: 100, height: 100 }}
          >
            <ImagePlus size={26} color={colors.brand.DEFAULT} />
            <T w="medium" className="mt-1 text-xs text-ink-soft">
              {t('photos.add')}
            </T>
          </Pressable>
        ) : null}
      </View>
      <T className="mt-2 text-xs text-ink-muted">{t('photos.hint', { n: PHOTO_MAX_COUNT })}</T>
      {error ? <T className="mt-1.5 text-xs text-blocked">{error}</T> : null}

      <View className="mt-3 flex-row flex-wrap gap-2">
        {Platform.OS !== 'web' && room > 0 ? (
          <Button variant="secondary" size="md" icon={Camera} title={t('photos.camera')} onPress={() => void add('camera')} disabled={busy > 0} />
        ) : null}
        {!linkOpen ? <Button variant="ghost" size="md" icon={Link2} title={t('photos.pasteLink')} onPress={() => setLinkOpen(true)} /> : null}
      </View>
      {linkOpen ? (
        <View className="mt-3">
          <Field label={t('photos.linkLabel')} value={link} onChangeText={setLink} autoCapitalize="none" keyboardType="url" placeholder="https://…" />
          <Button variant="secondary" size="md" title={t('photos.addLink')} onPress={addLink} />
        </View>
      ) : null}
    </View>
  );
}
