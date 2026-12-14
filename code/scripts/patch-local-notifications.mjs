import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const file = join(
  dirname(fileURLToPath(import.meta.url)),
  '../node_modules/@capacitor/local-notifications/android/src/main/kotlin/com/capacitorjs/plugins/localnotifications/TimedNotificationPublisher.kt',
)

let source
try {
  source = readFileSync(file, 'utf8')
} catch {
  process.exit(0)
}

if (source.includes('drops the parceled Notification')) process.exit(0)

const before = `import com.getcapacitor.Logger`
const afterImport = `import com.getcapacitor.CapConfig
import com.getcapacitor.Logger`
if (!source.includes(before)) {
  console.warn('local notification patch skipped: plugin source changed')
  process.exit(0)
}
source = source.replace(before, afterImport)

const oldReceive = `        val notificationManager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        val notification: Notification? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent.getParcelableExtra(NOTIFICATION_KEY, Notification::class.java)
        } else {
            @Suppress("DEPRECATION")
            intent.getParcelableExtra(NOTIFICATION_KEY)
        }
        if (notification == null) return

        notification.\`when\` = System.currentTimeMillis()

        val id = intent.getIntExtra(LocalNotificationManager.NOTIFICATION_INTENT_KEY, Int.MIN_VALUE)`

const newReceive = `        val notificationManager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val id = intent.getIntExtra(LocalNotificationManager.NOTIFICATION_INTENT_KEY, Int.MIN_VALUE)

        val notification: Notification? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent.getParcelableExtra(NOTIFICATION_KEY, Notification::class.java)
        } else {
            @Suppress("DEPRECATION")
            intent.getParcelableExtra(NOTIFICATION_KEY)
        }
        // The alarm can still fire after the app process is gone, but Android often
        // drops the parceled Notification extra. Rebuild it from saved storage.
        if (notification == null) {
            if (id == Int.MIN_VALUE) return
            val storage = NotificationStorage(context)
            val saved = storage.getSavedNotification(id.toString()) ?: return
            val config = CapConfig.loadDefault(context)
            LocalNotificationManager(storage, null, context, config).schedule(null, listOf(saved))
            return
        }

        notification.\`when\` = System.currentTimeMillis()`

if (!source.includes(oldReceive)) {
  console.warn('local notification patch skipped: receiver source changed')
  process.exit(0)
}
writeFileSync(file, source.replace(oldReceive, newReceive))
