package expo.modules.swipewipemedia

import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.net.Uri
import android.os.Build
import android.os.Process
import android.provider.Settings
import java.io.File
import java.io.FileOutputStream

/** Installed apps: list, icons, open, details, usage. */
object AppOps {
  private fun pm(context: Context) = context.packageManager

  private fun apkSize(info: ApplicationInfo): Long {
    var total = 0L
    info.sourceDir?.let { total += File(it).length() }
    info.splitSourceDirs?.forEach { total += File(it).length() }
    return total
  }

  /** Icon as a cached PNG file, so the UI loads it like any image. */
  fun icon(context: Context, pkg: String, size: Int): String? {
    val dir = File(context.cacheDir, "appicons").apply { mkdirs() }
    val info = try {
      pm(context).getPackageInfo(pkg, 0)
    } catch (e: Exception) {
      return null
    }
    val out = File(dir, "${pkg}_${info.lastUpdateTime}_$size.png")
    if (out.exists() && out.length() > 0) return "file://${out.absolutePath}"
    val d = try {
      pm(context).getApplicationIcon(pkg)
    } catch (e: Exception) {
      return null
    }
    val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bmp)
    d.setBounds(0, 0, size, size)
    d.draw(canvas)
    FileOutputStream(out).use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
    bmp.recycle()
    return "file://${out.absolutePath}"
  }

  fun hasUsageAccess(context: Context): Boolean {
    val ops = context.getSystemService(Context.APP_OPS_SERVICE) as android.app.AppOpsManager
    @Suppress("DEPRECATION")
    val mode = ops.checkOpNoThrow(android.app.AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
    return mode == android.app.AppOpsManager.MODE_ALLOWED
  }

  private fun lastUsed(context: Context): Map<String, Long> {
    if (!hasUsageAccess(context)) return emptyMap()
    val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
    val end = System.currentTimeMillis()
    val start = end - 1000L * 60 * 60 * 24 * 365
    return try {
      usm.queryAndAggregateUsageStats(start, end).mapValues { it.value.lastTimeUsed }
    } catch (e: Exception) {
      emptyMap()
    }
  }

  /** User-installed apps (system apps left out unless they were updated by the user). */
  fun list(context: Context): List<Map<String, Any?>> {
    val p = pm(context)
    val used = lastUsed(context)
    val apps = if (Build.VERSION.SDK_INT >= 33) {
      p.getInstalledPackages(PackageManager.PackageInfoFlags.of(0))
    } else {
      @Suppress("DEPRECATION")
      p.getInstalledPackages(0)
    }
    return apps.mapNotNull { info ->
      val ai = info.applicationInfo ?: return@mapNotNull null
      val system = (ai.flags and ApplicationInfo.FLAG_SYSTEM) != 0 && (ai.flags and ApplicationInfo.FLAG_UPDATED_SYSTEM_APP) == 0
      if (system || info.packageName == context.packageName) return@mapNotNull null
      if (p.getLaunchIntentForPackage(info.packageName) == null) return@mapNotNull null
      mapOf(
        "id" to info.packageName,
        "label" to (ai.loadLabel(p)?.toString() ?: info.packageName),
        "version" to (info.versionName ?: ""),
        "installed" to info.firstInstallTime.toDouble(),
        "updated" to info.lastUpdateTime.toDouble(),
        "size" to apkSize(ai).toDouble(),
        "lastUsed" to (used[info.packageName]?.toDouble() ?: 0.0)
      )
    }
  }

  fun isInstalled(context: Context, pkg: String): Boolean =
    try {
      pm(context).getPackageInfo(pkg, 0)
      true
    } catch (e: Exception) {
      false
    }

  fun launch(context: Context, pkg: String): Boolean {
    val intent = pm(context).getLaunchIntentForPackage(pkg) ?: return false
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    context.startActivity(intent)
    return true
  }

  fun details(context: Context, pkg: String) {
    val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$pkg"))
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    context.startActivity(intent)
  }

  fun openUsageSettings(context: Context) {
    val intent = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    context.startActivity(intent)
  }
}
