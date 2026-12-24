package com.moneymates.backupcrypto

import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

class BackupCryptoModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("BackupCrypto")

    // PBKDF2-HMAC-SHA256 (RFC 8018) on raw bytes, so non-ASCII passwords give the same key as the JS path.
    // AsyncFunction runs on a background queue, never on the JS thread.
    AsyncFunction("pbkdf2Sha256") { passwordB64: String, saltB64: String, iterations: Int, dkLen: Int ->
      val password = Base64.decode(passwordB64, Base64.NO_WRAP)
      val salt = Base64.decode(saltB64, Base64.NO_WRAP)
      require(iterations >= 1 && dkLen >= 1) { "bad parameters" }
      val mac = Mac.getInstance("HmacSHA256")
      // SecretKeySpec rejects an empty key, so an empty password is padded with a zero byte (HMAC pads with zeros anyway).
      mac.init(SecretKeySpec(if (password.isEmpty()) ByteArray(1) else password, "HmacSHA256"))
      val hLen = mac.macLength
      val out = ByteArray(dkLen)
      var block = 1
      var pos = 0
      while (pos < dkLen) {
        mac.update(salt)
        mac.update(byteArrayOf((block ushr 24).toByte(), (block ushr 16).toByte(), (block ushr 8).toByte(), block.toByte()))
        var u = mac.doFinal()
        val t = u.copyOf()
        for (i in 1 until iterations) {
          u = mac.doFinal(u)
          for (j in t.indices) t[j] = (t[j].toInt() xor u[j].toInt()).toByte()
        }
        val n = minOf(hLen, dkLen - pos)
        System.arraycopy(t, 0, out, pos, n)
        pos += n
        block++
      }
      Base64.encodeToString(out, Base64.NO_WRAP)
    }
  }
}
