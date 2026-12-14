import { Capacitor } from '@capacitor/core'
import { App } from '@capacitor/app'
import { SplashScreen } from '@capacitor/splash-screen'
import { StatusBar, Style } from '@capacitor/status-bar'
import { rescheduleNotifications } from './notify.ts'
import { useStore } from '../store/useStore.ts'

export function startShell(): void {
  if (!Capacitor.isNativePlatform()) return
  void StatusBar.setStyle({ style: Style.Light }).catch(() => undefined)
  void StatusBar.setBackgroundColor({ color: '#FAF8FF' }).catch(() => undefined)
  void SplashScreen.hide().catch(() => undefined)
  void App.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack) window.history.back()
    else void App.exitApp()
  })
  void App.addListener('resume', () => {
    rescheduleNotifications(useStore.getState().tasks)
  })
}
