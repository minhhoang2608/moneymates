package com.moneymates.receiptocr

import android.net.Uri
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

class ReceiptOcrModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ReceiptOcr")

    // One entry per recognised line with its bounding box, so label and value columns stay separate.
    // AsyncFunction runs on a background queue, never on the JS thread.
    AsyncFunction("recognize") { uri: String ->
      val context = appContext.reactContext ?: throw CodedException("no_context", "No context", null)
      val image = try {
        if (uri.startsWith("content://") || uri.startsWith("file://")) {
          InputImage.fromFilePath(context, Uri.parse(uri))
        } else {
          InputImage.fromFilePath(context, Uri.fromFile(File(uri)))
        }
      } catch (e: Exception) {
        throw CodedException("open_failed", "Cannot open image", e)
      }
      val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
      try {
        val result = Tasks.await(recognizer.process(image))
        val out = mutableListOf<Map<String, Any>>()
        for (block in result.textBlocks) {
          for (line in block.lines) {
            val box = line.boundingBox ?: continue
            out.add(
              mapOf(
                "text" to line.text,
                "x" to box.left,
                "y" to box.top,
                "width" to box.width(),
                "height" to box.height(),
              ),
            )
          }
        }
        out
      } catch (e: Exception) {
        throw CodedException("recognize_failed", "Recognition failed", e)
      } finally {
        recognizer.close()
      }
    }
  }
}
