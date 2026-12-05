package expo.modules.swipewipemedia

import android.content.ContentUris
import android.content.Context
import android.graphics.Bitmap
import android.os.Build
import android.provider.MediaStore
import java.io.File
import java.io.FileOutputStream

/** Music, voice notes and recordings from MediaStore. */
object AudioOps {
  private val uri = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI

  private fun selection(filter: String, from: Double?, to: Double?): Pair<String, Array<String>> {
    val parts = ArrayList<String>()
    val args = ArrayList<String>()
    when (filter) {
      "music" -> parts.add("${MediaStore.Audio.Media.IS_MUSIC}=1")
      "voice" -> {
        parts.add("(${MediaStore.Audio.Media.DATA} LIKE ? OR ${MediaStore.Audio.Media.DATA} LIKE ? OR ${MediaStore.Audio.Media.DATA} LIKE ?)")
        args.add("%Voice%")
        args.add("%Recording%")
        args.add("%Recorder%")
      }
      "whatsapp" -> {
        parts.add("${MediaStore.Audio.Media.DATA} LIKE ?")
        args.add("%WhatsApp%")
      }
    }
    if (from != null) {
      parts.add("${MediaStore.Audio.Media.DATE_ADDED} >= ?")
      args.add((from / 1000).toLong().toString())
    }
    if (to != null) {
      parts.add("${MediaStore.Audio.Media.DATE_ADDED} < ?")
      args.add((to / 1000).toLong().toString())
    }
    return (if (parts.isEmpty()) "" else parts.joinToString(" AND ")) to args.toTypedArray()
  }

  fun query(context: Context, filter: String, sort: String, offset: Int, limit: Int, from: Double?, to: Double?): Map<String, Any?> {
    val (sel, args) = selection(filter, from, to)
    val order = when (sort) {
      "date_asc" -> "${MediaStore.Audio.Media.DATE_ADDED} ASC"
      "size_desc" -> "${MediaStore.Audio.Media.SIZE} DESC"
      else -> "${MediaStore.Audio.Media.DATE_ADDED} DESC"
    }
    val proj = arrayOf(
      MediaStore.Audio.Media._ID,
      MediaStore.Audio.Media.DATA,
      MediaStore.Audio.Media.DISPLAY_NAME,
      MediaStore.Audio.Media.TITLE,
      MediaStore.Audio.Media.ARTIST,
      MediaStore.Audio.Media.ALBUM,
      MediaStore.Audio.Media.DURATION,
      MediaStore.Audio.Media.SIZE,
      MediaStore.Audio.Media.DATE_ADDED,
      MediaStore.Audio.Media.MIME_TYPE
    )
    val out = ArrayList<Map<String, Any?>>()
    var total = 0
    context.contentResolver.query(uri, proj, sel.ifEmpty { null }, if (args.isEmpty()) null else args, order)?.use { c ->
      total = c.count
      if (offset < total && c.moveToPosition(offset)) {
        do {
          val path = c.getString(1) ?: continue
          if (!File(path).isFile) continue
          out.add(
            mapOf(
              "id" to c.getLong(0).toString(),
              "path" to path,
              "name" to (c.getString(2) ?: File(path).name),
              "title" to (c.getString(3) ?: ""),
              "artist" to (c.getString(4)?.takeIf { it != "<unknown>" } ?: ""),
              "album" to (c.getString(5) ?: ""),
              "duration" to c.getLong(6) / 1000.0,
              "size" to c.getLong(7).toDouble(),
              "date" to c.getLong(8) * 1000.0,
              "mime" to c.getString(9)
            )
          )
        } while (out.size < limit && c.moveToNext())
      }
    }
    return mapOf("items" to out, "hasMore" to (offset + limit < total), "total" to total)
  }

  fun dates(context: Context): List<Map<String, Any?>> {
    val out = ArrayList<Map<String, Any?>>()
    context.contentResolver.query(uri, arrayOf(MediaStore.Audio.Media._ID, MediaStore.Audio.Media.DATE_ADDED), null, null, null)?.use { c ->
      while (c.moveToNext()) out.add(mapOf("id" to c.getLong(0).toString(), "date" to c.getLong(1) * 1000.0))
    }
    return out
  }

  /** Folders that hold audio, biggest first. */
  fun folders(context: Context): List<Map<String, Any?>> {
    val counts = HashMap<String, Int>()
    context.contentResolver.query(uri, arrayOf(MediaStore.Audio.Media.DATA), null, null, null)?.use { c ->
      while (c.moveToNext()) {
        val dir = File(c.getString(0) ?: continue).parentFile?.absolutePath ?: continue
        counts[dir] = (counts[dir] ?: 0) + 1
      }
    }
    return counts.entries.sortedByDescending { it.value }.map { (dir, n) ->
      mapOf("id" to dir, "path" to dir, "title" to File(dir).name, "count" to n)
    }
  }

  /** Embedded album art, cached as a JPEG. */
  fun art(context: Context, id: String, size: Int): String? {
    val longId = id.toLongOrNull() ?: return null
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return null
    val dir = File(context.cacheDir, "audioart").apply { mkdirs() }
    val out = File(dir, "${id}_$size.jpg")
    if (out.exists()) return if (out.length() > 0) "file://${out.absolutePath}" else null
    val bmp: Bitmap? = try {
      context.contentResolver.loadThumbnail(ContentUris.withAppendedId(uri, longId), android.util.Size(size, size), null)
    } catch (e: Exception) {
      null
    }
    if (bmp == null) {
      out.createNewFile() // remember "no art" so we do not ask again
      return null
    }
    FileOutputStream(out).use { bmp.compress(Bitmap.CompressFormat.JPEG, 85, it) }
    bmp.recycle()
    return "file://${out.absolutePath}"
  }
}
