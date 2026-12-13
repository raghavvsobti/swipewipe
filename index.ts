import { registerRootComponent } from 'expo';
import { Platform } from 'react-native';

// The desktop app (web build) draws Skia with CanvasKit, which loads before the app starts.
if (Platform.OS === 'web') {
  const { LoadSkiaWeb } = require('@shopify/react-native-skia/lib/module/web');
  LoadSkiaWeb({ locateFile: () => '/canvaskit.wasm' })
    .catch(() => {})
    .then(() => registerRootComponent(require('./App').default));
} else {
  registerRootComponent(require('./App').default);
}
