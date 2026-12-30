import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.forge.app',
  appName: 'FORGE',
  webDir: 'dist',
  android: { allowMixedContent: false }
}
export default config
