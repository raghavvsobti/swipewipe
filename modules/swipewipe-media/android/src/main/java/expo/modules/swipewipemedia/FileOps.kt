package expo.modules.swipewipemedia

import android.content.ContentUris
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Environment
import android.os.ParcelFileDescriptor
import android.provider.MediaStore
import android.util.Xml
import org.xmlpull.v1.XmlPullParser
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import java.io.RandomAccessFile
import java.security.MessageDigest
import java.util.zip.ZipFile

/** Document helpers: listing, moving, deleting, previews, duplicates. */
object FileOps {
  val KINDS: Map<String, List<String>> = mapOf(
    "pdf" to listOf("pdf"),
    "doc" to listOf("doc", "docx", "odt", "rtf", "txt", "md", "json", "xml", "html", "htm", "log"),
    "sheet" to listOf("xls", "xlsx", "ods", "csv", "tsv"),
    "slide" to listOf("ppt", "pptx", "odp"),
    "archive" to listOf("zip", "rar", "7z", "tar", "gz"),
    "apk" to listOf("apk"),
    "ebook" to listOf("epub", "mobi")
  )
  private val ALL_EXT: List<String> = KINDS.values.flatten()

  private val filesUri: Uri get() = MediaStore.Files.getContentUri("external")
  private val root: File get() = Environment.getExternalStorageDirectory()

  private fun extOf(name: String): String = name.substringAfterLast('.', "").lowercase()

  private fun kindOf(ext: String): String = KINDS.entries.firstOrNull { ext in it.value }?.key ?: "other"

  private fun hidden(path: String): Boolean =
    path.contains("/Android/data/") || path.contains("/Android/obb/") || path.split('/').any { it.startsWith(".") && it.length > 1 }

  private fun row(f: File, mime: String?): Map<String, Any?> = mapOf(
    "id" to f.absolutePath,
    "path" to f.absolutePath,
    "name" to f.name,
    "size" to f.length().toDouble(),
    "date" to f.lastModified().toDouble(),
    "mime" to mime,
    "kind" to kindOf(extOf(f.name))
  )

  /** All matching document rows from MediaStore, newest first, existing files only. */
  private fun scan(context: Context, kinds: List<String>, from: Double?, to: Double?, folder: String?, sort: String): List<Pair<File, String?>> {
    val exts = (if (kinds.isEmpty()) ALL_EXT else kinds.flatMap { KINDS[it] ?: emptyList() }).distinct()
    val sel = StringBuilder("(")
    val args = ArrayList<String>()
    exts.forEachIndexed { i, e ->
      if (i > 0) sel.append(" OR ")
      sel.append("${MediaStore.Files.FileColumns.DATA} LIKE ?")
      args.add("%.$e")
    }
    sel.append(")")
    if (from != null) {
      sel.append(" AND ${MediaStore.Files.FileColumns.DATE_MODIFIED} >= ?")
      args.add((from / 1000).toLong().toString())
    }
    if (to != null) {
      sel.append(" AND ${MediaStore.Files.FileColumns.DATE_MODIFIED} < ?")
      args.add((to / 1000).toLong().toString())
    }
    if (folder != null) {
      sel.append(" AND ${MediaStore.Files.FileColumns.DATA} LIKE ? AND ${MediaStore.Files.FileColumns.DATA} NOT LIKE ?")
      args.add("$folder/%")
      args.add("$folder/%/%")
    }
    val order = when (sort) {
      "date_asc" -> "${MediaStore.Files.FileColumns.DATE_MODIFIED} ASC"
      "size_desc" -> "${MediaStore.Files.FileColumns.SIZE} DESC"
      else -> "${MediaStore.Files.FileColumns.DATE_MODIFIED} DESC"
    }
    val out = ArrayList<Pair<File, String?>>()
    context.contentResolver.query(
      filesUri,
      arrayOf(MediaStore.Files.FileColumns.DATA, MediaStore.Files.FileColumns.MIME_TYPE),
      sel.toString(),
      args.toTypedArray(),
      order
    )?.use { c ->
      while (c.moveToNext()) {
        val path = c.getString(0) ?: continue
        if (hidden(path)) continue
        val f = File(path)
        if (!f.isFile) continue
        out.add(f to c.getString(1))
      }
    }
    return out
  }

  fun query(context: Context, kinds: List<String>, sort: String, offset: Int, limit: Int, from: Double?, to: Double?, folder: String?): Map<String, Any?> {
    val all = scan(context, kinds, from, to, folder, sort)
    val page = all.drop(offset).take(limit).map { row(it.first, it.second) }
    return mapOf("items" to page, "hasMore" to (offset + limit < all.size), "total" to all.size)
  }

  fun dates(context: Context): List<Map<String, Any?>> =
    scan(context, emptyList(), null, null, null, "date_desc").map { mapOf("id" to it.first.absolutePath, "date" to it.first.lastModified().toDouble()) }

  fun folders(context: Context): List<Map<String, Any?>> =
    scan(context, emptyList(), null, null, null, "date_desc")
      .groupBy { it.first.parentFile?.absolutePath ?: "" }
      .filterKeys { it.isNotEmpty() }
      .map { (dir, list) -> mapOf("id" to dir, "path" to dir, "title" to File(dir).name, "count" to list.size) }
      .sortedByDescending { it["count"] as Int }

  private fun scanPaths(context: Context, paths: List<String>) {
    if (paths.isEmpty()) return
    MediaScannerConnection.scanFile(context, paths.toTypedArray(), null, null)
  }

  private fun uniqueIn(dir: File, name: String): File {
    var f = File(dir, name)
    if (!f.exists()) return f
    val base = name.substringBeforeLast('.', name)
    val ext = if (name.contains('.')) "." + name.substringAfterLast('.') else ""
    var i = 1
    while (f.exists()) {
      f = File(dir, "$base ($i)$ext")
      i++
    }
    return f
  }

  /** Moves files into <storage>/<folder>. folder may be relative ("Documents/Trips") or absolute. */
  fun move(context: Context, paths: List<String>, folder: String): Map<String, String> {
    val dir = if (folder.startsWith("/")) File(folder) else File(root, folder.trim('/'))
    if (!dir.exists()) dir.mkdirs()
    val out = HashMap<String, String>()
    val touched = ArrayList<String>()
    for (p in paths) {
      val src = File(p)
      if (!src.isFile) continue
      if (src.parentFile?.absolutePath == dir.absolutePath) {
        out[p] = p
        continue
      }
      val dest = uniqueIn(dir, src.name)
      val ok = src.renameTo(dest) || run {
        src.inputStream().use { input -> FileOutputStream(dest).use { input.copyTo(it) } }
        src.delete()
      }
      if (ok && dest.exists()) {
        out[p] = dest.absolutePath
        touched.add(p)
        touched.add(dest.absolutePath)
        context.contentResolver.delete(filesUri, "${MediaStore.Files.FileColumns.DATA}=?", arrayOf(p))
      }
    }
    scanPaths(context, touched)
    return out
  }

  fun renameFolder(context: Context, path: String, newName: String): String {
    val dir = File(path)
    val dest = File(dir.parentFile, newName.replace("/", " ").trim())
    if (dest.exists()) throw IllegalStateException("A folder with that name already exists")
    val old = dir.listFiles()?.map { it.absolutePath } ?: emptyList()
    if (!dir.renameTo(dest)) throw IllegalStateException("Could not rename folder")
    for (p in old) context.contentResolver.delete(filesUri, "${MediaStore.Files.FileColumns.DATA}=?", arrayOf(p))
    scanPaths(context, dest.listFiles()?.map { it.absolutePath } ?: emptyList())
    return dest.absolutePath
  }

  fun delete(context: Context, paths: List<String>): Int {
    var n = 0
    for (p in paths) {
      val f = File(p)
      if (f.delete() || !f.exists()) n++
      try {
        context.contentResolver.delete(filesUri, "${MediaStore.Files.FileColumns.DATA}=?", arrayOf(p))
      } catch (e: Exception) {
      }
    }
    return n
  }

  fun contentUri(context: Context, path: String): String? {
    context.contentResolver.query(
      filesUri,
      arrayOf(MediaStore.Files.FileColumns._ID),
      "${MediaStore.Files.FileColumns.DATA}=?",
      arrayOf(path),
      null
    )?.use { c ->
      if (c.moveToFirst()) return ContentUris.withAppendedId(filesUri, c.getLong(0)).toString()
    }
    return null
  }

  /** Photos and videos sorted by size, biggest first, with size and rotated dimensions. */
  fun mediaBySize(context: Context, onlyVideo: Boolean, offset: Int, limit: Int): Map<String, Any?> {
    val image = MediaStore.Files.FileColumns.MEDIA_TYPE_IMAGE
    val video = MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO
    val sel = if (onlyVideo) "${MediaStore.Files.FileColumns.MEDIA_TYPE}=$video"
    else "${MediaStore.Files.FileColumns.MEDIA_TYPE} IN ($image, $video)"
    val full = arrayOf("_id", "_data", "_display_name", "_size", "datetaken", "date_modified", "mime_type", "media_type", "width", "height", "orientation", "duration")
    val out = ArrayList<Map<String, Any?>>()
    var total = 0
    val cursor = try {
      context.contentResolver.query(filesUri, full, sel, null, "_size DESC")
    } catch (e: Exception) {
      context.contentResolver.query(filesUri, full.take(10).toTypedArray(), sel, null, "_size DESC")
    }
    cursor?.use { c ->
      total = c.count
      if (offset < total && c.moveToPosition(offset)) {
        do {
          val path = c.getString(1) ?: continue
          if (!File(path).isFile) continue
          val col = { name: String -> c.getColumnIndex(name) }
          val oi = col("orientation")
          val di = col("duration")
          val orientation = if (oi >= 0) c.getInt(oi) else 0
          var w = c.getInt(col("width"))
          var h = c.getInt(col("height"))
          if (orientation == 90 || orientation == 270) {
            val t = w
            w = h
            h = t
          }
          val ti = col("datetaken")
          val taken = if (ti >= 0) c.getLong(ti) else 0L
          out.add(
            mapOf(
              "id" to c.getLong(0).toString(),
              "path" to path,
              "name" to (c.getString(2) ?: File(path).name),
              "size" to c.getLong(3).toDouble(),
              "date" to (if (taken > 0) taken.toDouble() else c.getLong(col("date_modified")) * 1000.0),
              "mime" to c.getString(col("mime_type")),
              "isVideo" to (c.getInt(col("media_type")) == video),
              "width" to w,
              "height" to h,
              "duration" to (if (di >= 0) c.getLong(di) / 1000.0 else 0.0),
              "kind" to "media"
            )
          )
        } while (out.size < limit && c.moveToNext())
      }
    }
    return mapOf("items" to out, "hasMore" to (offset + limit < total), "total" to total)
  }

  /** Reads an AsyncStorage value straight from its SQLite file in chunks (no 2 MB cursor limit). */
  fun rkRead(context: Context, key: String): String? {
    val file = context.getDatabasePath("RKStorage")
    if (!file.exists()) return null
    val db = android.database.sqlite.SQLiteDatabase.openDatabase(file.path, null, android.database.sqlite.SQLiteDatabase.OPEN_READONLY)
    try {
      var len = 0
      db.rawQuery("SELECT length(value) FROM catalystLocalStorage WHERE key=?", arrayOf(key)).use { c ->
        if (!c.moveToFirst() || c.isNull(0)) return null
        len = c.getInt(0)
      }
      val sb = StringBuilder(len)
      var pos = 1
      val step = 300_000
      while (pos <= len) {
        db.rawQuery("SELECT substr(value, ?, ?) FROM catalystLocalStorage WHERE key=?", arrayOf(pos.toString(), step.toString(), key)).use { c ->
          if (c.moveToFirst()) sb.append(c.getString(0) ?: "")
        }
        pos += step
      }
      return sb.toString()
    } finally {
      db.close()
    }
  }

  /** Current path and size for gallery ids that still exist. */
  fun mediaPaths(context: Context, ids: List<String>): Map<String, Map<String, Any?>> {
    val out = HashMap<String, Map<String, Any?>>()
    for (chunk in ids.filter { it.toLongOrNull() != null }.chunked(400)) {
      val sel = "_id IN (${chunk.joinToString(",")})"
      context.contentResolver.query(filesUri, arrayOf("_id", "_data", "_size"), sel, null, null)?.use { c ->
        while (c.moveToNext()) {
          val path = c.getString(1) ?: continue
          out[c.getLong(0).toString()] = mapOf("path" to path, "size" to c.getLong(2).toDouble())
        }
      }
    }
    return out
  }

  /** Finds gallery items by file name (and size when given), for ids that changed. */
  fun findByName(context: Context, names: List<String>, sizes: List<Double>): List<Map<String, Any?>?> =
    names.mapIndexed { i, name ->
      val size = sizes.getOrNull(i)?.toLong() ?: 0L
      var hit: Map<String, Any?>? = null
      context.contentResolver.query(
        filesUri,
        arrayOf("_id", "_data", "_size"),
        "_display_name=? AND media_type IN (1,3)",
        arrayOf(name),
        null
      )?.use { c ->
        while (c.moveToNext() && hit == null) {
          if (size <= 0 || c.getLong(2) == size) {
            hit = mapOf("id" to c.getLong(0).toString(), "path" to (c.getString(1) ?: ""))
          }
        }
      }
      hit
    }

  /**
   * Small cached thumbnail for a photo or video, made off the main thread.
   * Uses Android's own thumbnail cache (fast, no full-file decode), falls back to a frame grab.
   */
  fun thumb(context: Context, id: String, path: String, isVideo: Boolean, size: Int): String? {
    val src = File(path)
    val key = "${id}_${size}_${src.lastModified()}".hashCode().toUInt().toString(16)
    val dir = File(context.cacheDir, "thumbs").apply { mkdirs() }
    val out = File(dir, "$key.jpg")
    if (out.exists() && out.length() > 0) return "file://${out.absolutePath}"
    var bmp: Bitmap? = null
    val longId = id.toLongOrNull()
    if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.Q) {
      if (longId != null) {
        val base = if (isVideo) MediaStore.Video.Media.EXTERNAL_CONTENT_URI else MediaStore.Images.Media.EXTERNAL_CONTENT_URI
        bmp = try {
          context.contentResolver.loadThumbnail(ContentUris.withAppendedId(base, longId), android.util.Size(size, size), null)
        } catch (e: Exception) {
          null
        }
      }
      if (bmp == null && isVideo && src.isFile) {
        bmp = try {
          android.media.ThumbnailUtils.createVideoThumbnail(src, android.util.Size(size, size), null)
        } catch (e: Exception) {
          null
        }
      }
    } else if (isVideo && src.isFile) {
      @Suppress("DEPRECATION")
      bmp = android.media.ThumbnailUtils.createVideoThumbnail(path, MediaStore.Video.Thumbnails.MINI_KIND)
    }
    val b = bmp ?: return null
    FileOutputStream(out).use { b.compress(Bitmap.CompressFormat.JPEG, 85, it) }
    b.recycle()
    return "file://${out.absolutePath}"
  }

  // ---------- previews ----------

  fun pdfCount(path: String): Int =
    ParcelFileDescriptor.open(File(path), ParcelFileDescriptor.MODE_READ_ONLY).use { pfd ->
      PdfRenderer(pfd).use { it.pageCount }
    }

  fun pdfPage(context: Context, path: String, page: Int, width: Int): Map<String, Any?> {
    val src = File(path)
    val key = (path + src.lastModified()).hashCode().toString(16)
    val dir = File(context.cacheDir, "pdf").apply { mkdirs() }
    val out = File(dir, "${key}_${page}_$width.jpg")
    return ParcelFileDescriptor.open(src, ParcelFileDescriptor.MODE_READ_ONLY).use { pfd ->
      PdfRenderer(pfd).use { r ->
        val count = r.pageCount
        val idx = page.coerceIn(0, count - 1)
        r.openPage(idx).use { p ->
          val h = (width.toDouble() * p.height / p.width).toInt().coerceAtLeast(1)
          if (!out.exists()) {
            val bmp = Bitmap.createBitmap(width, h, Bitmap.Config.ARGB_8888)
            bmp.eraseColor(Color.WHITE)
            p.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
            FileOutputStream(out).use { bmp.compress(Bitmap.CompressFormat.JPEG, 88, it) }
            bmp.recycle()
          }
          return mapOf("uri" to "file://${out.absolutePath}", "width" to width, "height" to h, "count" to count)
        }
      }
    }
  }

  fun readText(path: String, maxBytes: Int): String {
    val f = File(path)
    val n = minOf(f.length(), maxBytes.toLong()).toInt()
    val buf = ByteArray(n)
    RandomAccessFile(f, "r").use { it.readFully(buf) }
    return String(buf, Charsets.UTF_8)
  }

  private fun parser(input: InputStream): XmlPullParser =
    Xml.newPullParser().apply {
      setFeature(XmlPullParser.FEATURE_PROCESS_NAMESPACES, false)
      setInput(input, "UTF-8")
    }

  /** Text out of Office files: docx paragraphs, pptx slides, xlsx first sheet rows. */
  fun office(path: String): Map<String, Any?> {
    val ext = extOf(path)
    return ZipFile(File(path)).use { zip ->
      when (ext) {
        "docx" -> {
          val entry = zip.getEntry("word/document.xml") ?: return mapOf("kind" to "none")
          val paras = ArrayList<String>()
          val cur = StringBuilder()
          zip.getInputStream(entry).use { s ->
            val x = parser(s)
            var inText = false
            while (x.next() != XmlPullParser.END_DOCUMENT) {
              when (x.eventType) {
                XmlPullParser.START_TAG -> when (x.name) {
                  "w:t" -> inText = true
                  "w:tab" -> cur.append('\t')
                  "w:br" -> cur.append('\n')
                }
                XmlPullParser.TEXT -> if (inText) cur.append(x.text)
                XmlPullParser.END_TAG -> when (x.name) {
                  "w:t" -> inText = false
                  "w:p" -> {
                    paras.add(cur.toString())
                    cur.setLength(0)
                  }
                }
              }
              if (paras.size > 3000) break
            }
          }
          return mapOf("kind" to "docx", "paragraphs" to paras)
        }
        "pptx" -> {
          val names = zip.entries().toList().map { it.name }
            .filter { Regex("ppt/slides/slide\\d+\\.xml").matches(it) }
            .sortedBy { it.removePrefix("ppt/slides/slide").removeSuffix(".xml").toIntOrNull() ?: 0 }
          val slides = names.take(200).map { n ->
            val lines = ArrayList<String>()
            val cur = StringBuilder()
            zip.getInputStream(zip.getEntry(n)).use { s ->
              val x = parser(s)
              var inText = false
              while (x.next() != XmlPullParser.END_DOCUMENT) {
                when (x.eventType) {
                  XmlPullParser.START_TAG -> if (x.name == "a:t") inText = true
                  XmlPullParser.TEXT -> if (inText) cur.append(x.text)
                  XmlPullParser.END_TAG -> when (x.name) {
                    "a:t" -> inText = false
                    "a:p" -> {
                      if (cur.isNotBlank()) lines.add(cur.toString())
                      cur.setLength(0)
                    }
                  }
                }
              }
            }
            lines
          }
          return mapOf("kind" to "pptx", "slides" to slides)
        }
        "xlsx" -> {
          val shared = ArrayList<String>()
          zip.getEntry("xl/sharedStrings.xml")?.let { e ->
            zip.getInputStream(e).use { s ->
              val x = parser(s)
              val cur = StringBuilder()
              var inT = false
              while (x.next() != XmlPullParser.END_DOCUMENT) {
                when (x.eventType) {
                  XmlPullParser.START_TAG -> if (x.name == "t") inT = true
                  XmlPullParser.TEXT -> if (inT) cur.append(x.text)
                  XmlPullParser.END_TAG -> when (x.name) {
                    "t" -> inT = false
                    "si" -> {
                      shared.add(cur.toString())
                      cur.setLength(0)
                    }
                  }
                }
              }
            }
          }
          val sheet = zip.getEntry("xl/worksheets/sheet1.xml") ?: return mapOf("kind" to "none")
          val rows = ArrayList<List<String>>()
          zip.getInputStream(sheet).use { s ->
            val x = parser(s)
            var row = ArrayList<String>()
            var col = 0
            var type: String? = null
            var inV = false
            var inIs = false
            val value = StringBuilder()
            while (x.next() != XmlPullParser.END_DOCUMENT) {
              when (x.eventType) {
                XmlPullParser.START_TAG -> when (x.name) {
                  "row" -> row = ArrayList()
                  "c" -> {
                    type = x.getAttributeValue(null, "t")
                    val ref = x.getAttributeValue(null, "r") ?: ""
                    col = ref.takeWhile { it.isLetter() }.fold(0) { acc, ch -> acc * 26 + (ch.uppercaseChar() - 'A' + 1) } - 1
                    value.setLength(0)
                  }
                  "v" -> inV = true
                  "t" -> inIs = true
                }
                XmlPullParser.TEXT -> if (inV || inIs) value.append(x.text)
                XmlPullParser.END_TAG -> when (x.name) {
                  "v" -> inV = false
                  "t" -> inIs = false
                  "c" -> {
                    val raw = value.toString()
                    val text = if (type == "s") raw.toIntOrNull()?.let { shared.getOrNull(it) } ?: raw else raw
                    if (col in 0..40) {
                      while (row.size < col) row.add("")
                      if (row.size == col) row.add(text)
                    }
                  }
                  "row" -> rows.add(row)
                }
              }
              if (rows.size >= 300) break
            }
          }
          return mapOf("kind" to "xlsx", "rows" to rows)
        }
        else -> return mapOf("kind" to "none")
      }
    }
  }

  // ---------- duplicates ----------

  private fun md5Hex(bytes: ByteArray): String = bytes.joinToString("") { "%02x".format(it) }

  /** Full hash for files up to 20 MB; head + tail + size for bigger ones. */
  private fun fingerprint(f: File): String {
    val md = MessageDigest.getInstance("MD5")
    val size = f.length()
    RandomAccessFile(f, "r").use { r ->
      if (size <= 20L * 1024 * 1024) {
        val buf = ByteArray(64 * 1024)
        while (true) {
          val n = r.read(buf)
          if (n <= 0) break
          md.update(buf, 0, n)
        }
      } else {
        val buf = ByteArray(256 * 1024)
        r.readFully(buf)
        md.update(buf)
        r.seek(size - buf.size)
        r.readFully(buf)
        md.update(buf)
        md.update(size.toString().toByteArray())
      }
    }
    return md5Hex(md.digest())
  }

  fun duplicates(context: Context, kind: String, progress: (Int, Int) -> Unit): List<List<Map<String, Any?>>> {
    val media = kind == "media" || kind == "audio"
    val typeSel = if (kind == "audio") "${MediaStore.Files.FileColumns.MEDIA_TYPE}=${MediaStore.Files.FileColumns.MEDIA_TYPE_AUDIO}"
    else "${MediaStore.Files.FileColumns.MEDIA_TYPE} IN (${MediaStore.Files.FileColumns.MEDIA_TYPE_IMAGE}, ${MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO})"
    data class Entry(val id: String, val file: File, val mime: String?, val mediaType: Int)
    val entries = ArrayList<Entry>()
    if (media) {
      context.contentResolver.query(
        filesUri,
        arrayOf(MediaStore.Files.FileColumns._ID, MediaStore.Files.FileColumns.DATA, MediaStore.Files.FileColumns.MIME_TYPE, MediaStore.Files.FileColumns.MEDIA_TYPE),
        typeSel,
        null,
        null
      )?.use { c ->
        while (c.moveToNext()) {
          val path = c.getString(1) ?: continue
          val f = File(path)
          if (!f.isFile || hidden(path)) continue
          entries.add(Entry(c.getLong(0).toString(), f, c.getString(2), c.getInt(3)))
        }
      }
    } else {
      for ((f, mime) in scan(context, emptyList(), null, null, null, "date_desc")) {
        entries.add(Entry(f.absolutePath, f, mime, 0))
      }
    }
    val bySize = entries.filter { it.file.length() > 0 }.groupBy { it.file.length() }.values.filter { it.size > 1 }
    val total = bySize.sumOf { it.size }
    var done = 0
    val groups = ArrayList<List<Map<String, Any?>>>()
    for (group in bySize) {
      val byHash = HashMap<String, ArrayList<Entry>>()
      for (e in group) {
        try {
          byHash.getOrPut(fingerprint(e.file)) { ArrayList() }.add(e)
        } catch (e: Exception) {
        }
        done++
        if (done % 20 == 0) progress(done, total)
      }
      for (same in byHash.values) {
        if (same.size < 2) continue
        groups.add(
          same.sortedBy { it.file.lastModified() }.map { e ->
            mapOf(
              "id" to e.id,
              "path" to e.file.absolutePath,
              "name" to e.file.name,
              "size" to e.file.length().toDouble(),
              "date" to e.file.lastModified().toDouble(),
              "mime" to e.mime,
              "isVideo" to (e.mediaType == MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO),
              "kind" to kindOf(extOf(e.file.name))
            )
          }
        )
      }
    }
    progress(total, total)
    return groups.sortedByDescending { g -> (g.first()["size"] as Double) * (g.size - 1) }
  }

  /** A 64-bit look fingerprint: shrink to 9x8 gray, then note where each pixel is brighter than its right neighbour. */
  @Suppress("DEPRECATION")
  private fun lookHash(context: Context, id: Long): Long? {
    var src: Bitmap? = null
    if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.Q) {
      val uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id)
      src = context.contentResolver.loadThumbnail(uri, android.util.Size(96, 96), null)
    } else {
      src = MediaStore.Images.Thumbnails.getThumbnail(context.contentResolver, id, MediaStore.Images.Thumbnails.MICRO_KIND, null)
    }
    var bmp: Bitmap = src ?: return null
    if (bmp.config != Bitmap.Config.ARGB_8888) {
      val soft = bmp.copy(Bitmap.Config.ARGB_8888, false)
      bmp.recycle()
      bmp = soft ?: return null
    }
    val small = Bitmap.createScaledBitmap(bmp, 9, 8, true)
    val px = IntArray(72)
    small.getPixels(px, 0, 9, 0, 0, 9, 8)
    if (small !== bmp) small.recycle()
    bmp.recycle()
    var hash = 0L
    for (y in 0 until 8) {
      for (x in 0 until 8) {
        val a = px[y * 9 + x]
        val b = px[y * 9 + x + 1]
        val ga = Color.red(a) * 299 + Color.green(a) * 587 + Color.blue(a) * 114
        val gb = Color.red(b) * 299 + Color.green(b) * 587 + Color.blue(b) * 114
        if (ga > gb) hash = hash or (1L shl (y * 8 + x))
      }
    }
    return hash
  }

  private class Shot(val id: Long, val path: String, val size: Long, val date: Long, val mime: String?, val w: Int, val h: Int) {
    @Volatile var hash: Long = 0L
    @Volatile var ok: Boolean = false
  }

  /**
   * Look-alikes: burst shots and retakes. Photos taken within a few minutes of each other
   * with near-equal fingerprints form a group. The largest file leads each group.
   * max > 0 limits the scan to the newest photos.
   */
  fun similar(context: Context, max: Int, progress: (Int, Int) -> Unit): List<List<Map<String, Any?>>> {
    val shots = ArrayList<Shot>()
    context.contentResolver.query(
      MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
      arrayOf(
        MediaStore.Images.Media._ID,
        MediaStore.Images.Media.DATA,
        MediaStore.Images.Media.SIZE,
        MediaStore.Images.Media.DATE_TAKEN,
        MediaStore.Images.Media.DATE_MODIFIED,
        MediaStore.Images.Media.MIME_TYPE,
        MediaStore.Images.Media.WIDTH,
        MediaStore.Images.Media.HEIGHT
      ),
      null,
      null,
      null
    )?.use { c ->
      while (c.moveToNext()) {
        val path = c.getString(1) ?: continue
        if (hidden(path)) continue
        val taken = c.getLong(3)
        val date = if (taken > 0L) taken else c.getLong(4) * 1000L
        shots.add(Shot(c.getLong(0), path, c.getLong(2), date, c.getString(5), c.getInt(6), c.getInt(7)))
      }
    }
    shots.sortByDescending { it.date }
    val list: List<Shot> = if (max > 0 && shots.size > max) shots.subList(0, max) else shots
    val total = list.size
    val done = java.util.concurrent.atomic.AtomicInteger(0)
    val pool = java.util.concurrent.Executors.newFixedThreadPool(4)
    try {
      val jobs = list.map { s ->
        pool.submit(Runnable {
          try {
            val h = lookHash(context, s.id)
            if (h != null) {
              s.hash = h
              s.ok = true
            }
          } catch (e: Throwable) {
          }
          val n = done.incrementAndGet()
          if (n % 25 == 0) progress(n, total)
        })
      }
      for (j in jobs) j.get()
    } finally {
      pool.shutdown()
    }

    val ok = list.filter { it.ok }
    val parent = IntArray(ok.size) { it }
    fun find(i: Int): Int {
      var r = i
      while (parent[r] != r) {
        parent[r] = parent[parent[r]]
        r = parent[r]
      }
      return r
    }
    val window = 3L * 60L * 1000L
    for (i in ok.indices) {
      var j = i + 1
      while (j < ok.size && j <= i + 12 && ok[i].date - ok[j].date <= window) {
        if (java.lang.Long.bitCount(ok[i].hash xor ok[j].hash) <= 8) {
          val a = find(i)
          val b = find(j)
          if (a != b) parent[b] = a
        }
        j++
      }
    }
    val byRoot = HashMap<Int, ArrayList<Shot>>()
    for (i in ok.indices) byRoot.getOrPut(find(i)) { ArrayList() }.add(ok[i])
    val groups = ArrayList<List<Map<String, Any?>>>()
    for (g in byRoot.values) {
      if (g.size < 2) continue
      groups.add(
        g.sortedByDescending { it.size }.map { e ->
          mapOf(
            "id" to e.id.toString(),
            "path" to e.path,
            "name" to e.path.substringAfterLast('/'),
            "size" to e.size.toDouble(),
            "date" to e.date.toDouble(),
            "mime" to e.mime,
            "isVideo" to false,
            "width" to e.w,
            "height" to e.h,
            "kind" to "other"
          )
        }
      )
    }
    progress(total, total)
    return groups.sortedByDescending { g -> g.drop(1).sumOf { it["size"] as Double } }
  }
}
