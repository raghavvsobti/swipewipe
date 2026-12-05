package expo.modules.swipewipemedia

import android.app.ActivityManager
import android.app.usage.StorageStatsManager
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.os.BatteryManager
import android.os.Build
import android.os.Environment
import android.os.Process
import android.os.StatFs
import android.os.storage.StorageManager
import android.provider.MediaStore
import android.provider.Settings
import java.io.File
import java.util.Calendar

/** Phone health: storage, memory, battery, screen time, app caches, junk. */
object PhoneOps {
  private val root: File get() = Environment.getExternalStorageDirectory()

  fun storage(context: Context): Map<String, Any?> {
    val st = StatFs(Environment.getDataDirectory().path)
    val total = st.totalBytes
    val free = st.availableBytes
    var images = 0L
    var videos = 0L
    var audio = 0L
    var docs = 0L
    try {
      context.contentResolver.query(
        MediaStore.Files.getContentUri("external"),
        arrayOf(MediaStore.Files.FileColumns.SIZE, MediaStore.Files.FileColumns.MEDIA_TYPE, MediaStore.Files.FileColumns.DATA),
        null,
        null,
        null
      )?.use { c ->
        while (c.moveToNext()) {
          val size = c.getLong(0)
          when (c.getInt(1)) {
            MediaStore.Files.FileColumns.MEDIA_TYPE_IMAGE -> images += size
            MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO -> videos += size
            MediaStore.Files.FileColumns.MEDIA_TYPE_AUDIO -> audio += size
            else -> {
              val p = c.getString(2) ?: ""
              val ext = p.substringAfterLast('.', "").lowercase()
              if (ext in FileOps.KINDS.values.flatten()) docs += size
            }
          }
        }
      }
    } catch (e: Exception) {
    }
    var apps = 0L
    val pm = context.packageManager
    @Suppress("DEPRECATION")
    val installed = pm.getInstalledApplications(0)
    for (ai in installed) {
      ai.sourceDir?.let { apps += File(it).length() }
      ai.splitSourceDirs?.forEach { apps += File(it).length() }
    }
    val used = total - free
    val other = (used - images - videos - audio - docs - apps).coerceAtLeast(0)
    return mapOf(
      "total" to total.toDouble(),
      "free" to free.toDouble(),
      "images" to images.toDouble(),
      "videos" to videos.toDouble(),
      "audio" to audio.toDouble(),
      "docs" to docs.toDouble(),
      "apps" to apps.toDouble(),
      "other" to other.toDouble()
    )
  }

  fun memory(context: Context): Map<String, Any?> {
    val am = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
    val mi = ActivityManager.MemoryInfo()
    am.getMemoryInfo(mi)
    val own = try {
      am.getProcessMemoryInfo(intArrayOf(Process.myPid())).firstOrNull()?.totalPss?.toDouble()?.times(1024) ?: 0.0
    } catch (e: Exception) {
      0.0
    }
    return mapOf(
      "total" to mi.totalMem.toDouble(),
      "available" to mi.availMem.toDouble(),
      "threshold" to mi.threshold.toDouble(),
      "low" to mi.lowMemory,
      "own" to own
    )
  }

  fun battery(context: Context): Map<String, Any?> {
    val i = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
    val level = i?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
    val scale = i?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
    val temp = (i?.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0) ?: 0) / 10.0
    val volt = (i?.getIntExtra(BatteryManager.EXTRA_VOLTAGE, 0) ?: 0) / 1000.0
    val health = when (i?.getIntExtra(BatteryManager.EXTRA_HEALTH, 0)) {
      BatteryManager.BATTERY_HEALTH_GOOD -> "Good"
      BatteryManager.BATTERY_HEALTH_OVERHEAT -> "Overheating"
      BatteryManager.BATTERY_HEALTH_DEAD -> "Dead"
      BatteryManager.BATTERY_HEALTH_OVER_VOLTAGE -> "Over voltage"
      BatteryManager.BATTERY_HEALTH_COLD -> "Cold"
      else -> "Unknown"
    }
    val status = i?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
    val charging = status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL
    val bm = context.getSystemService(Context.BATTERY_SERVICE) as BatteryManager
    val currentUa = try {
      bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CURRENT_NOW)
    } catch (e: Exception) {
      0
    }
    return mapOf(
      "percent" to (if (level >= 0) level * 100.0 / scale else -1.0),
      "temperature" to temp,
      "voltage" to volt,
      "health" to health,
      "charging" to charging,
      "currentMa" to (currentUa / 1000.0)
    )
  }

  /** Foreground time per app since midnight (or the last `hours` hours). Needs Usage access. */
  fun screenTime(context: Context, hours: Int): List<Map<String, Any?>> {
    if (!AppOps.hasUsageAccess(context)) return emptyList()
    val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
    val end = System.currentTimeMillis()
    val start = if (hours > 0) end - hours * 3_600_000L else Calendar.getInstance().apply {
      set(Calendar.HOUR_OF_DAY, 0)
      set(Calendar.MINUTE, 0)
      set(Calendar.SECOND, 0)
    }.timeInMillis
    val pm = context.packageManager
    return try {
      usm.queryAndAggregateUsageStats(start, end).values
        .filter { it.totalTimeInForeground > 60_000 && it.packageName != context.packageName }
        .sortedByDescending { it.totalTimeInForeground }
        .take(12)
        .map { u ->
          val label = try {
            pm.getApplicationLabel(pm.getApplicationInfo(u.packageName, 0)).toString()
          } catch (e: Exception) {
            u.packageName
          }
          mapOf("id" to u.packageName, "label" to label, "ms" to u.totalTimeInForeground.toDouble(), "lastUsed" to u.lastTimeUsed.toDouble())
        }
    } catch (e: Exception) {
      emptyList()
    }
  }

  /** Cache, data and app size per user app. Needs Usage access. */
  fun appCaches(context: Context): List<Map<String, Any?>> {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || !AppOps.hasUsageAccess(context)) return emptyList()
    val ssm = context.getSystemService(Context.STORAGE_STATS_SERVICE) as StorageStatsManager
    val pm = context.packageManager
    val user = Process.myUserHandle()
    @Suppress("DEPRECATION")
    val apps = pm.getInstalledApplications(0).filter {
      (it.flags and ApplicationInfo.FLAG_SYSTEM) == 0 || (it.flags and ApplicationInfo.FLAG_UPDATED_SYSTEM_APP) != 0
    }
    return apps.mapNotNull { ai ->
      try {
        val s = ssm.queryStatsForPackage(StorageManager.UUID_DEFAULT, ai.packageName, user)
        mapOf(
          "id" to ai.packageName,
          "label" to pm.getApplicationLabel(ai).toString(),
          "cache" to s.cacheBytes.toDouble(),
          "data" to s.dataBytes.toDouble(),
          "app" to s.appBytes.toDouble()
        )
      } catch (e: Exception) {
        null
      }
    }.sortedByDescending { it["cache"] as Double }.take(40)
  }

  // ---------- junk ----------

  private fun filesIn(dir: File, minAgeDays: Int = 0, limitDepth: Int = 6): List<File> {
    if (!dir.isDirectory) return emptyList()
    val cutoff = System.currentTimeMillis() - minAgeDays * 86_400_000L
    val out = ArrayList<File>()
    fun walk(d: File, depth: Int) {
      if (depth > limitDepth || out.size > 20_000) return
      d.listFiles()?.forEach { f ->
        if (f.isDirectory) walk(f, depth + 1)
        else if (minAgeDays == 0 || f.lastModified() < cutoff) out.add(f)
      }
    }
    walk(dir, 0)
    return out
  }

  private fun group(id: String, title: String, note: String, files: List<File>, defaultOn: Boolean, dirs: List<File> = emptyList()): Map<String, Any?> =
    mapOf(
      "id" to id,
      "title" to title,
      "note" to note,
      "count" to (files.size + dirs.size),
      "bytes" to files.sumOf { it.length() }.toDouble(),
      "paths" to files.take(5000).map { it.absolutePath },
      "dirs" to dirs.take(5000).map { it.absolutePath },
      "defaultOn" to defaultOn
    )

  private fun emptyDirs(): List<File> {
    val out = ArrayList<File>()
    fun walk(d: File, depth: Int) {
      if (depth > 6 || out.size > 5000) return
      val kids = d.listFiles() ?: return
      if (kids.isEmpty() && depth > 0) {
        out.add(d)
        return
      }
      kids.filter { it.isDirectory && it.name != "Android" && !it.name.startsWith(".") }.forEach { walk(it, depth + 1) }
    }
    walk(root, 0)
    return out
  }

  private fun waBase(): File? =
    listOf("Android/media/com.whatsapp/WhatsApp/Media", "WhatsApp/Media").map { File(root, it) }.firstOrNull { it.isDirectory }

  fun junkScan(context: Context): List<Map<String, Any?>> {
    val groups = ArrayList<Map<String, Any?>>()
    val pm = context.packageManager

    // Install files for apps that are already installed (same or newer version).
    val apks = FileOps.query(context, listOf("apk"), "date_desc", 0, 5000, null, null, null)["items"] as List<*>
    val stale = apks.mapNotNull { row ->
      val path = (row as Map<*, *>)["path"] as? String ?: return@mapNotNull null
      val info = try {
        pm.getPackageArchiveInfo(path, 0)
      } catch (e: Exception) {
        null
      } ?: return@mapNotNull null
      val installed = try {
        pm.getPackageInfo(info.packageName, 0)
      } catch (e: PackageManager.NameNotFoundException) {
        null
      } ?: return@mapNotNull null
      @Suppress("DEPRECATION")
      val newer = installed.versionCode >= info.versionCode
      if (newer) File(path) else null
    }
    groups.add(group("apks", "Leftover install files", "APK files for apps you already have installed", stale, true))

    val thumbs = listOf("DCIM/.thumbnails", "Pictures/.thumbnails", "Movies/.thumbnails").flatMap { filesIn(File(root, it)) }
    groups.add(group("thumbs", "Thumbnail caches", "Small previews Android rebuilds on its own", thumbs, true))

    val empty = emptyDirs()
    groups.add(group("empty", "Empty folders", "Folders with nothing inside", emptyList(), true, empty))

    val downloads = filesIn(File(root, "Download"), 90, 3).filter { !it.name.endsWith(".apk", true) }
    groups.add(group("downloads", "Old downloads", "Files in Download older than 90 days", downloads, false))

    waBase()?.let { wa ->
      groups.add(group("wa_status", "WhatsApp statuses", "Status photos and videos you viewed", filesIn(File(wa, ".Statuses")), false))
      groups.add(group("wa_sent_img", "WhatsApp sent photos", "Copies of photos you sent; the originals stay", filesIn(File(wa, "WhatsApp Images/Sent")), false))
      groups.add(group("wa_sent_vid", "WhatsApp sent videos", "Copies of videos you sent; the originals stay", filesIn(File(wa, "WhatsApp Video/Sent")), false))
      groups.add(group("wa_voice", "Old WhatsApp voice notes", "Voice notes older than 30 days", filesIn(File(wa, "WhatsApp Voice Notes"), 30), false))
    }
    return groups.filter { (it["count"] as Int) > 0 }
  }

  fun junkClean(context: Context, paths: List<String>, dirs: List<String>): Map<String, Any?> {
    var freed = 0L
    var removed = 0
    val touched = ArrayList<String>()
    for (p in paths) {
      val f = File(p)
      val size = f.length()
      if (f.isFile && f.delete()) {
        freed += size
        removed++
        touched.add(p)
      }
    }
    for (d in dirs.sortedByDescending { it.length }) {
      val f = File(d)
      if (f.isDirectory && (f.listFiles()?.isEmpty() == true) && f.delete()) removed++
    }
    for (p in touched) {
      try {
        context.contentResolver.delete(MediaStore.Files.getContentUri("external"), "${MediaStore.Files.FileColumns.DATA}=?", arrayOf(p))
      } catch (e: Exception) {
      }
    }
    return mapOf("freed" to freed.toDouble(), "removed" to removed)
  }

  fun openSetting(context: Context, which: String) {
    val action = when (which) {
      "battery" -> Intent.ACTION_POWER_USAGE_SUMMARY
      "storage" -> Settings.ACTION_INTERNAL_STORAGE_SETTINGS
      else -> Settings.ACTION_SETTINGS
    }
    context.startActivity(Intent(action).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
  }
}
