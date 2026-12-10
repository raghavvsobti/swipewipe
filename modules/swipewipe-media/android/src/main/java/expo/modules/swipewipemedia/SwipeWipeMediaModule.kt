package expo.modules.swipewipemedia

import android.app.Activity
import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Process
import android.provider.Settings
import android.provider.MediaStore
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts.StartIntentSenderForResult.Companion.ACTION_INTENT_SENDER_REQUEST
import androidx.activity.result.contract.ActivityResultContracts.StartIntentSenderForResult.Companion.EXTRA_INTENT_SENDER_REQUEST
import expo.modules.kotlin.activityresult.AppContextActivityResultContract
import expo.modules.kotlin.activityresult.AppContextActivityResultLauncher
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.Serializable

data class WriteInput(val uris: ArrayList<String>) : Serializable

class WriteRequestContract : AppContextActivityResultContract<WriteInput, Boolean> {
  override fun createIntent(context: Context, input: WriteInput): Intent {
    val uris = input.uris.map { Uri.parse(it) }
    val request = MediaStore.createWriteRequest(context.contentResolver, uris)
    val senderRequest = IntentSenderRequest.Builder(request.intentSender).build()
    return Intent(ACTION_INTENT_SENDER_REQUEST).putExtra(EXTRA_INTENT_SENDER_REQUEST, senderRequest)
  }

  override fun parseResult(input: WriteInput, resultCode: Int, intent: Intent?): Boolean =
    resultCode == Activity.RESULT_OK
}

data class UninstallInput(val pkg: String) : Serializable

class UninstallContract : AppContextActivityResultContract<UninstallInput, Boolean> {
  override fun createIntent(context: Context, input: UninstallInput): Intent {
    @Suppress("DEPRECATION")
    return Intent(Intent.ACTION_UNINSTALL_PACKAGE, Uri.parse("package:${input.pkg}"))
      .putExtra(Intent.EXTRA_RETURN_RESULT, true)
  }

  override fun parseResult(input: UninstallInput, resultCode: Int, intent: Intent?): Boolean =
    resultCode == Activity.RESULT_OK
}

class DeleteRequestContract : AppContextActivityResultContract<WriteInput, Boolean> {
  override fun createIntent(context: Context, input: WriteInput): Intent {
    val uris = input.uris.map { Uri.parse(it) }
    val request = MediaStore.createDeleteRequest(context.contentResolver, uris)
    val senderRequest = IntentSenderRequest.Builder(request.intentSender).build()
    return Intent(ACTION_INTENT_SENDER_REQUEST).putExtra(EXTRA_INTENT_SENDER_REQUEST, senderRequest)
  }

  override fun parseResult(input: WriteInput, resultCode: Int, intent: Intent?): Boolean =
    resultCode == Activity.RESULT_OK
}

class DeniedException : CodedException("ERR_DENIED", "User did not grant write access", null)
class UnsupportedException : CodedException("ERR_UNSUPPORTED", "Needs Android 11 or newer", null)

/**
 * Moves gallery items into DCIM/<folder>/ by updating MediaStore's RELATIVE_PATH.
 * The file moves in place: same id, no copy, one system confirm for the whole batch.
 * DCIM accepts both photos and videos, so mixed albums work.
 */
class SwipeWipeMediaModule : Module() {
  private var writeLauncher: AppContextActivityResultLauncher<WriteInput, Boolean>? = null
  private var uninstallLauncher: AppContextActivityResultLauncher<UninstallInput, Boolean>? = null
  private var deleteLauncher: AppContextActivityResultLauncher<WriteInput, Boolean>? = null

  private val context: Context
    get() = appContext.reactContext ?: throw CodedException("ERR_CONTEXT", "No context", null)

  override fun definition() = ModuleDefinition {
    Name("SwipeWipeMedia")

    RegisterActivityContracts {
      writeLauncher = registerForActivityResult(WriteRequestContract())
      uninstallLauncher = registerForActivityResult(UninstallContract())
      deleteLauncher = registerForActivityResult(DeleteRequestContract())
    }

    // ----- phone health -----

    AsyncFunction("phoneStorage") Coroutine { -> withContext(Dispatchers.IO) { PhoneOps.storage(context) } }
    AsyncFunction("phoneMemory") { PhoneOps.memory(context) }
    AsyncFunction("phoneBattery") { PhoneOps.battery(context) }
    AsyncFunction("screenTime") Coroutine { hours: Int -> withContext(Dispatchers.IO) { PhoneOps.screenTime(context, hours) } }
    AsyncFunction("appCaches") Coroutine { -> withContext(Dispatchers.IO) { PhoneOps.appCaches(context) } }
    AsyncFunction("junkScan") Coroutine { -> withContext(Dispatchers.IO) { PhoneOps.junkScan(context) } }
    AsyncFunction("junkClean") Coroutine { paths: List<String>, dirs: List<String> ->
      withContext(Dispatchers.IO) { PhoneOps.junkClean(context, paths, dirs) }
    }
    AsyncFunction("openSetting") { which: String -> PhoneOps.openSetting(context, which) }

    // ----- apps mode -----

    AsyncFunction("listApps") Coroutine { ->
      withContext(Dispatchers.IO) { AppOps.list(context) }
    }

    AsyncFunction("appIcon") Coroutine { pkg: String, size: Int ->
      withContext(Dispatchers.IO) { AppOps.icon(context, pkg, size) }
    }

    AsyncFunction("launchApp") { pkg: String -> AppOps.launch(context, pkg) }

    AsyncFunction("appDetails") { pkg: String -> AppOps.details(context, pkg) }

    AsyncFunction("hasUsageAccess") { AppOps.hasUsageAccess(context) }

    AsyncFunction("openUsageAccess") { AppOps.openUsageSettings(context) }

    AsyncFunction("isInstalled") { pkg: String -> AppOps.isInstalled(context, pkg) }

    /** Shows Android's uninstall dialog; true when the app is gone afterwards. */
    AsyncFunction("uninstallApp") Coroutine { pkg: String ->
      val launcher = uninstallLauncher ?: throw CodedException("ERR_LAUNCHER", "Launcher not ready", null)
      launcher.launch(UninstallInput(pkg))
      !AppOps.isInstalled(context, pkg)
    }

    Events("onScanProgress")

    // ----- files mode -----

    AsyncFunction("hasAllFilesAccess") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) Environment.isExternalStorageManager()
      else context.checkSelfPermission(android.Manifest.permission.READ_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED
    }

    AsyncFunction("requestAllFilesAccess") {
      val activity = appContext.currentActivity ?: throw CodedException("ERR_ACTIVITY", "No activity", null)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        val intent = try {
          Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:${context.packageName}"))
        } catch (e: Exception) {
          Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION)
        }
        activity.startActivity(intent)
      } else {
        activity.requestPermissions(arrayOf(android.Manifest.permission.READ_EXTERNAL_STORAGE, android.Manifest.permission.WRITE_EXTERNAL_STORAGE), 4242)
      }
      true
    }

    AsyncFunction("queryFiles") Coroutine { kinds: List<String>, sort: String, offset: Int, limit: Int, from: Double?, to: Double?, folder: String? ->
      withContext(Dispatchers.IO) { FileOps.query(context, kinds, sort, offset, limit, from, to, folder) }
    }

    AsyncFunction("mediaBySize") Coroutine { onlyVideo: Boolean, offset: Int, limit: Int ->
      withContext(Dispatchers.IO) { FileOps.mediaBySize(context, onlyVideo, offset, limit) }
    }

    AsyncFunction("thumb") Coroutine { id: String, path: String, isVideo: Boolean, size: Int ->
      withContext(Dispatchers.IO) { FileOps.thumb(context, id, path, isVideo, size) }
    }

    AsyncFunction("rkRead") Coroutine { key: String ->
      withContext(Dispatchers.IO) { FileOps.rkRead(context, key) }
    }

    AsyncFunction("mediaPaths") Coroutine { ids: List<String> ->
      withContext(Dispatchers.IO) { FileOps.mediaPaths(context, ids) }
    }

    AsyncFunction("findByName") Coroutine { names: List<String>, sizes: List<Double> ->
      withContext(Dispatchers.IO) { FileOps.findByName(context, names, sizes) }
    }

    AsyncFunction("fileDates") Coroutine { ->
      withContext(Dispatchers.IO) { FileOps.dates(context) }
    }

    AsyncFunction("fileFolders") Coroutine { ->
      withContext(Dispatchers.IO) { FileOps.folders(context) }
    }

    AsyncFunction("moveFiles") Coroutine { paths: List<String>, folder: String ->
      withContext(Dispatchers.IO) { FileOps.move(context, paths, folder) }
    }

    AsyncFunction("renameFolder") Coroutine { path: String, newName: String ->
      withContext(Dispatchers.IO) { FileOps.renameFolder(context, path, newName) }
    }

    AsyncFunction("deleteFiles") Coroutine { paths: List<String> ->
      withContext(Dispatchers.IO) { FileOps.delete(context, paths) }
    }

    AsyncFunction("contentUriForPath") Coroutine { path: String ->
      withContext(Dispatchers.IO) { FileOps.contentUri(context, path) }
    }

    AsyncFunction("pdfPage") Coroutine { path: String, page: Int, width: Int ->
      withContext(Dispatchers.IO) { FileOps.pdfPage(context, path, page, width) }
    }

    AsyncFunction("readText") Coroutine { path: String, maxBytes: Int ->
      withContext(Dispatchers.IO) { FileOps.readText(path, maxBytes) }
    }

    AsyncFunction("officeText") Coroutine { path: String ->
      withContext(Dispatchers.IO) { FileOps.office(path) }
    }

    AsyncFunction("findDuplicates") Coroutine { kind: String ->
      withContext(Dispatchers.IO) {
        FileOps.duplicates(context, kind) { done, total ->
          sendEvent("onScanProgress", mapOf("done" to done, "total" to total))
        }
      }
    }

    AsyncFunction("findSimilar") Coroutine { max: Int ->
      withContext(Dispatchers.IO) {
        FileOps.similar(context, max) { done, total ->
          sendEvent("onScanProgress", mapOf("done" to done, "total" to total))
        }
      }
    }

    AsyncFunction("moveToFolder") Coroutine { ids: List<String>, folder: String ->
      moveCore(ids.map { it to folder })
    }

    /** Many items into many folders with a single Android confirmation. */
    AsyncFunction("moveGroups") Coroutine { ids: List<String>, folders: List<String> ->
      moveCore(ids.zip(folders))
    }

    AsyncFunction("queryAudio") Coroutine { filter: String, sort: String, offset: Int, limit: Int, from: Double?, to: Double? ->
      withContext(Dispatchers.IO) { AudioOps.query(context, filter, sort, offset, limit, from, to) }
    }

    AsyncFunction("audioDates") Coroutine { -> withContext(Dispatchers.IO) { AudioOps.dates(context) } }

    AsyncFunction("audioFolders") Coroutine { -> withContext(Dispatchers.IO) { AudioOps.folders(context) } }

    AsyncFunction("audioArt") Coroutine { id: String, size: Int -> withContext(Dispatchers.IO) { AudioOps.art(context, id, size) } }

    /** Deletes gallery items (any media type) with Android's own delete confirmation. */
    AsyncFunction("deleteMedia") Coroutine { ids: List<String> ->
      val uris = withContext(Dispatchers.IO) { ids.mapNotNull { contentUriFor(it) } }
      if (uris.isEmpty()) return@Coroutine 0
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        val launcher = deleteLauncher ?: throw CodedException("ERR_LAUNCHER", "Launcher not ready", null)
        val ok = launcher.launch(WriteInput(ArrayList(uris.map { it.toString() })))
        if (!ok) throw DeniedException()
        uris.size
      } else {
        withContext(Dispatchers.IO) { uris.sumOf { context.contentResolver.delete(it, null, null) } }
      }
    }
  }

  /** Changes each item's folder in place (same id, no copy). One write confirmation for the batch. */
  private suspend fun moveCore(pairs: List<Pair<String, String>>): Int {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) throw UnsupportedException()
    val resolver = context.contentResolver
    val resolved = withContext(Dispatchers.IO) { pairs.mapNotNull { (id, f) -> contentUriFor(id)?.let { it to f } } }
    if (resolved.isEmpty()) return 0

    val needGrant = resolved.map { it.first }.filterNot { hasWrite(it) }
    if (needGrant.isNotEmpty()) {
      val launcher = writeLauncher ?: throw CodedException("ERR_LAUNCHER", "Launcher not ready", null)
      val granted = launcher.launch(WriteInput(ArrayList(needGrant.map { it.toString() })))
      if (!granted) throw DeniedException()
    }

    return withContext(Dispatchers.IO) {
      var moved = 0
      val oldDirs = HashSet<String>()
      for ((uri, folder) in resolved) {
        val audio = uri.toString().contains("/audio/")
        // A plain name goes to DCIM/<name>/ (Music/<name>/ for audio). A full path keeps that folder.
        val lastSegment = folder.trimEnd('/').substringAfterLast('/')
        val homePath = if (audio) "Music/${sanitize(lastSegment)}/" else "DCIM/${sanitize(lastSegment)}/"
        val relativePath = if (folder.contains('/')) folder.trimEnd('/') + "/" else homePath
        dataPath(uri)?.let { p -> java.io.File(p).parentFile?.absolutePath?.let { oldDirs.add(it) } }
        val values = ContentValues().apply { put(MediaStore.MediaColumns.RELATIVE_PATH, relativePath) }
        try {
          if (resolver.update(uri, values, null, null) > 0) moved++
        } catch (e: IllegalArgumentException) {
          // Folder does not accept this media type (e.g. a video into Pictures).
          values.put(MediaStore.MediaColumns.RELATIVE_PATH, homePath)
          try {
            if (resolver.update(uri, values, null, null) > 0) moved++
          } catch (e2: Exception) {
          }
        } catch (e: IllegalStateException) {
          // A file with the same name already exists there; give it a unique name.
          val name = displayName(uri) ?: continue
          val dot = name.lastIndexOf('.')
          val unique = if (dot > 0) "${name.substring(0, dot)}_${System.currentTimeMillis()}${name.substring(dot)}"
          else "${name}_${System.currentTimeMillis()}"
          values.put(MediaStore.MediaColumns.DISPLAY_NAME, unique)
          try {
            if (resolver.update(uri, values, null, null) > 0) moved++
          } catch (e2: Exception) {
          }
        }
      }
      // Remove folders left empty, so galleries stop showing an empty album with the old name.
      for (dir in oldDirs) {
        try {
          val d = java.io.File(dir)
          if (d.isDirectory && (d.listFiles()?.isEmpty() == true)) d.delete()
        } catch (e: Exception) {
        }
      }
      moved
    }
  }

  private fun sanitize(name: String): String =
    name.replace(Regex("[\\\\/:*?\"<>|]"), " ").trim().trimEnd('.').ifEmpty { "SwipeWipe" }

  private fun contentUriFor(id: String): Uri? {
    val longId = id.toLongOrNull() ?: return null
    val files = MediaStore.Files.getContentUri("external")
    context.contentResolver.query(
      files,
      arrayOf(MediaStore.Files.FileColumns.MEDIA_TYPE),
      "${MediaStore.Files.FileColumns._ID}=?",
      arrayOf(id),
      null
    )?.use { c ->
      if (!c.moveToFirst()) return null
      return when (c.getInt(0)) {
        MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO ->
          ContentUris.withAppendedId(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, longId)
        MediaStore.Files.FileColumns.MEDIA_TYPE_IMAGE ->
          ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, longId)
        MediaStore.Files.FileColumns.MEDIA_TYPE_AUDIO ->
          ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, longId)
        else -> null
      }
    }
    return null
  }

  private fun dataPath(uri: Uri): String? =
    try {
      context.contentResolver.query(uri, arrayOf(MediaStore.MediaColumns.DATA), null, null, null)?.use {
        if (it.moveToFirst()) it.getString(0) else null
      }
    } catch (e: Exception) {
      null
    }

  private fun displayName(uri: Uri): String? =
    context.contentResolver.query(uri, arrayOf(MediaStore.MediaColumns.DISPLAY_NAME), null, null, null)?.use {
      if (it.moveToFirst()) it.getString(0) else null
    }

  private fun hasWrite(uri: Uri): Boolean {
    val owner = try {
      context.contentResolver.query(uri, arrayOf(MediaStore.MediaColumns.OWNER_PACKAGE_NAME), null, null, null)?.use {
        if (it.moveToFirst()) it.getString(0) else null
      }
    } catch (e: Exception) {
      null
    }
    if (owner == context.packageName) return true
    return context.checkUriPermission(uri, Process.myPid(), Process.myUid(), Intent.FLAG_GRANT_WRITE_URI_PERMISSION) ==
      PackageManager.PERMISSION_GRANTED
  }
}
