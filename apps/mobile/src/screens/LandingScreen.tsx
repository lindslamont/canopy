import React, { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Image,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { canopyLogo, colors, type } from '../theme';

import intro from '../../../../ui/canopy-intro.svg';

const artwork = {
  html: `<!doctype html><html><head>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
    <style>
      html,body,svg { margin:0; width:100%; height:100%; display:block; overflow:hidden; background:${colors.cream} }
    </style></head><body>${intro}</body></html>`,
};

function IntroLogo() {
  const [reduced, setReduced] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let pending = true;
    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (value) => {
        pending = false;
        setReduced(value);
      }
    );
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => true)
      .then((value) => {
        if (pending) setReduced(value);
      });
    return () => {
      pending = false;
      subscription.remove();
    };
  }, []);

  if (reduced === null) return null;
  if (reduced || failed) {
    return (
      <Image
        testID="static-logo"
        source={canopyLogo}
        style={styles.logo}
        resizeMode="contain"
      />
    );
  }

  return (
    <WebView
      testID="animated-logo"
      source={artwork}
      originWhitelist={['about:blank']}
      javaScriptEnabled={false}
      scrollEnabled={false}
      showsVerticalScrollIndicator={false}
      onError={() => setFailed(true)}
      onRenderProcessGone={() => setFailed(true)}
      onContentProcessDidTerminate={() => setFailed(true)}
      style={styles.logo}
    />
  );
}

export function LandingScreen({ onContinue }: { onContinue: () => void }) {
  const { width, height } = useWindowDimensions();
  const size = Math.min(width, height * 0.65, 560);
  return (
    <SafeAreaView style={styles.screen}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Canopy. Explore the map"
        onPress={onContinue}
        style={styles.surface}
      >
        {({ pressed }) => (
          <>
            <View
              pointerEvents="none"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={{ width: size, height: size }}
            >
              <IntroLogo />
            </View>
            <View style={[styles.action, pressed && styles.pressed]}>
              <Text style={styles.prompt}>Explore the map</Text>
              <View style={styles.arrow}>
                <View style={styles.tip} />
              </View>
            </View>
          </>
        )}
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream },
  surface: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  logo: { width: '100%', height: '100%', backgroundColor: colors.cream },
  action: {
    position: 'absolute',
    bottom: '7%',
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 12,
  },
  prompt: { ...type.label, letterSpacing: 1 },
  arrow: {
    width: 28,
    height: 1,
    backgroundColor: colors.green,
    justifyContent: 'center',
  },
  tip: {
    alignSelf: 'flex-end',
    width: 9,
    height: 9,
    borderTopWidth: 1,
    borderRightWidth: 1,
    borderColor: colors.green,
    transform: [{ rotate: '45deg' }],
  },
  pressed: { opacity: 0.55 },
});
