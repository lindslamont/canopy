import React, { useRef, useState } from 'react';
import {
  Image,
  Modal,
  PanResponder,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { WebView } from 'react-native-webview';
import { colors, type } from '../theme';
import type { PinDetailQuery } from '../graphql/generated/graphql';

type Item = NonNullable<PinDetailQuery['pin']>['contents'][number];

function Photo({
  uri,
  label,
  onError,
}: {
  uri: string;
  label: string;
  onError: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const origin = useRef(offset);
  function changeZoom(level: number) {
    setZoom(level);
    setOffset({ x: 0, y: 0 });
  }
  const pan = PanResponder.create({
    onMoveShouldSetPanResponder: () => zoom > 1,
    onPanResponderGrant: () => {
      origin.current = offset;
    },
    onPanResponderMove: (_, { dx, dy }) => {
      const clamp = (value: number, length: number) => {
        const edge = (length * (zoom - 1)) / 2;
        return Math.min(edge, Math.max(-edge, value));
      };
      setOffset({
        x: clamp(origin.current.x + dx, size.width),
        y: clamp(origin.current.y + dy, size.height),
      });
    },
  });
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={'Enlarge ' + label}
        onPress={() => {
          changeZoom(1);
          setOpen(true);
        }}
      >
        <Image
          source={{ uri }}
          resizeMode="contain"
          style={styles.preview}
          onError={onError}
        />
        <Text style={styles.hint}>Tap to enlarge</Text>
      </Pressable>
      {open && (
        <Modal onRequestClose={() => setOpen(false)}>
          <SafeAreaView style={styles.full}>
            <View
              style={styles.frame}
              {...pan.panHandlers}
              onLayout={(e) => setSize(e.nativeEvent.layout)}
            >
              <Image
                source={{ uri }}
                accessibilityLabel={label}
                resizeMode="contain"
                onError={onError}
                style={[
                  StyleSheet.absoluteFill,
                  {
                    transform: [
                      { translateX: offset.x },
                      { translateY: offset.y },
                      { scale: zoom },
                    ],
                  },
                ]}
              />
            </View>
            <View style={styles.controls}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Zoom out"
                disabled={zoom === 1}
                onPress={() => changeZoom(zoom - 1)}
              >
                <Text style={styles.action}>-</Text>
              </Pressable>
              <Text style={type.body}>{zoom}x</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Zoom in"
                disabled={zoom === 5}
                onPress={() => changeZoom(zoom + 1)}
              >
                <Text style={styles.action}>+</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => setOpen(false)}
              >
                <Text style={styles.action}>Close</Text>
              </Pressable>
            </View>
          </SafeAreaView>
        </Modal>
      )}
    </>
  );
}

export function PinMedia({ item, retry }: { item: Item; retry: () => void }) {
  const [failed, setFailed] = useState(false);
  const focused = useIsFocused();
  if (!focused) return null;
  const uri = item.media?.originalUrl;
  if (failed || !uri || item.media?.status !== 'READY') {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          setFailed(false);
          retry();
        }}
      >
        <Text style={styles.action}>Media unavailable. Tap to retry.</Text>
      </Pressable>
    );
  }
  if (item.kind === 'IMAGE') {
    return (
      <Photo
        uri={uri}
        label={item.caption || 'photo'}
        onError={() => setFailed(true)}
      />
    );
  }

  // Only embed the signed asset. Captions are rendered as plain text outside the player.
  const tag = item.kind === 'VIDEO' ? 'video' : 'audio';
  const src = uri
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;');
  const html = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>body{margin:0}audio,video{display:block;width:100%;height:100vh}</style>
    <${tag} controls playsinline preload="metadata" src="${src}"
      onerror="window.ReactNativeWebView.postMessage('failed')"></${tag}>`;
  return (
    <WebView
      style={{ flex: 0, height: tag === 'audio' ? 64 : 220 }}
      source={{ html }}
      originWhitelist={['about:blank']}
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction
      allowsFullscreenVideo
      onMessage={() => setFailed(true)}
      onError={() => setFailed(true)}
    />
  );
}

const styles = StyleSheet.create({
  full: { flex: 1, backgroundColor: colors.cream },
  frame: { flex: 1, overflow: 'hidden' },
  preview: { width: '100%', height: 230, backgroundColor: colors.cream },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
  },
  action: { ...type.label, padding: 14 },
  hint: { color: colors.muted, textAlign: 'center', marginTop: 6 },
});
