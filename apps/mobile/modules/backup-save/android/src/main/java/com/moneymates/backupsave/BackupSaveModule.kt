package com.moneymates.backupsave

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.DocumentsContract
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

private const val REQUEST_CODE = 48211

/** ACTION_CREATE_DOCUMENT needs no storage permission: the user picks the place, the app gets one uri. */
class BackupSaveModule : Module() {
  private var pending: Promise? = null
  private var pendingSrc: String? = null

  override fun definition() = ModuleDefinition {
    Name("BackupSave")

    AsyncFunction("saveAs") { srcPath: String, fileName: String, promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null || pending != null) {
        promise.reject(CodedException("unavailable", "no activity", null))
        return@AsyncFunction
      }
      val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
        addCategory(Intent.CATEGORY_OPENABLE)
        type = "application/octet-stream"
        putExtra(Intent.EXTRA_TITLE, fileName)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          // A hint only: some file managers ignore it.
          putExtra(
            DocumentsContract.EXTRA_INITIAL_URI,
            Uri.parse("content://com.android.externalstorage.documents/document/primary%3ADownload"),
          )
        }
      }
      if (intent.resolveActivity(activity.packageManager) == null) {
        promise.reject(CodedException("unavailable", "no save page", null))
        return@AsyncFunction
      }
      pending = promise
      pendingSrc = srcPath
      try {
        activity.startActivityForResult(intent, REQUEST_CODE)
      } catch (e: ActivityNotFoundException) {
        pending = null
        pendingSrc = null
        promise.reject(CodedException("unavailable", "no save page", e))
      }
    }

    OnActivityResult { _, payload ->
      if (payload.requestCode != REQUEST_CODE) return@OnActivityResult
      val promise = pending ?: return@OnActivityResult
      val src = pendingSrc
      pending = null
      pendingSrc = null
      val uri = payload.data?.data
      if (payload.resultCode != Activity.RESULT_OK || uri == null || src == null) {
        promise.resolve("cancelled")
        return@OnActivityResult
      }
      val resolver = appContext.reactContext?.contentResolver
      try {
        if (resolver == null) throw IllegalStateException("no resolver")
        val path = if (src.startsWith("file://")) Uri.parse(src).path!! else src
        // "wt" truncates, so an existing document of the same name is not left with a stale tail.
        resolver.openOutputStream(uri, "wt")!!.use { out ->
          File(path).inputStream().use { it.copyTo(out) }
        }
        promise.resolve("saved")
      } catch (e: Exception) {
        // Leave no broken file behind.
        try {
          if (resolver != null) DocumentsContract.deleteDocument(resolver, uri)
        } catch (_: Exception) {
        }
        promise.reject(CodedException("write_failed", e.message ?: "write failed", e))
      }
    }
  }
}
