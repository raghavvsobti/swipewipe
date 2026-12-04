package expo.modules.swipewipemedia

import android.app.Activity
import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Process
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

class DeniedException : CodedException("ERR_DENIED", "User did not grant write access", null)
class UnsupportedException : CodedException("ERR_UNSUPPORTED", "Needs Android 11 or newer", null)

/**
 * Moves gallery items into DCIM/<folder>/ by updating MediaStore's RELATIVE_PATH.
 * The file moves in place: same id, no copy, one system confirm for the whole batch.
 * DCIM accepts both photos and videos, so mixed albums work.
 */
class SwipeWipeMediaModule : Module() {
  private var writeLauncher: AppContextActivityResultLauncher<WriteInput, Boolean>? = null

  private val context: Context
    get() = appContext.reactContext ?: throw CodedException("ERR_CONTEXT", "No context", null)

  override fun definition() = ModuleDefinition {
    Name("SwipeWipeMedia")

    RegisterActivityContracts {
      writeLauncher = registerForActivityResult(WriteRequestContract())
    }

    AsyncFunction("moveToFolder") Coroutine { ids: List<String>, folder: String ->
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) throw UnsupportedException()
      val resolver = context.contentResolver
      val uris = withContext(Dispatchers.IO) { ids.mapNotNull { contentUriFor(it) } }
      if (uris.isEmpty()) return@Coroutine 0

      val needGrant = uris.filterNot { hasWrite(it) }
      if (needGrant.isNotEmpty()) {
        val launcher = writeLauncher ?: throw CodedException("ERR_LAUNCHER", "Launcher not ready", null)
        val granted = launcher.launch(WriteInput(ArrayList(needGrant.map { it.toString() })))
        if (!granted) throw DeniedException()
      }

      // A plain name goes to DCIM/<name>/. A full path like "Pictures/Trips/" keeps an existing album's folder.
      val lastSegment = folder.trimEnd('/').substringAfterLast('/')
      val dcimPath = "DCIM/${sanitize(lastSegment)}/"
      val relativePath = if (folder.contains('/')) folder.trimEnd('/') + "/" else dcimPath
      withContext(Dispatchers.IO) {
        var moved = 0
        for (uri in uris) {
          val values = ContentValues().apply { put(MediaStore.MediaColumns.RELATIVE_PATH, relativePath) }
          try {
            if (resolver.update(uri, values, null, null) > 0) moved++
          } catch (e: IllegalArgumentException) {
            // Folder does not accept this media type (e.g. a video into Pictures). Use DCIM.
            values.put(MediaStore.MediaColumns.RELATIVE_PATH, dcimPath)
            if (resolver.update(uri, values, null, null) > 0) moved++
          } catch (e: IllegalStateException) {
            // A file with the same name already exists there; give it a unique name.
            val name = displayName(uri) ?: continue
            val dot = name.lastIndexOf('.')
            val unique = if (dot > 0) "${name.substring(0, dot)}_${System.currentTimeMillis()}${name.substring(dot)}"
            else "${name}_${System.currentTimeMillis()}"
            values.put(MediaStore.MediaColumns.DISPLAY_NAME, unique)
            if (resolver.update(uri, values, null, null) > 0) moved++
          }
        }
        moved
      }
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
        else -> null
      }
    }
    return null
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
