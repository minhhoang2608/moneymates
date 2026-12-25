package com.moneymates.backupcrypto

import android.util.Base64
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.nio.ByteBuffer
import java.nio.charset.CodingErrorAction
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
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

    // AES-256-GCM (16-byte tag appended to the body, same layout as @noble/ciphers) on a background queue.
    // Typed arrays cross JSI directly, so the ~15 MB buffers are never base64-encoded or decoded in JS.
    AsyncFunction("aesGcmDecryptUtf8") { key: ByteArray, nonce: ByteArray, aad: ByteArray, body: ByteArray ->
      val cipher = Cipher.getInstance("AES/GCM/NoPadding")
      cipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, nonce))
      cipher.updateAAD(aad)
      val plain = try {
        cipher.doFinal(body)
      } catch (e: AEADBadTagException) {
        throw CodedException("bad_tag", "authentication failed", e)
      }
      // A strict decoder, like TextDecoder with fatal: true. Invalid UTF-8 is an error, not a replacement char.
      Charsets.UTF_8.newDecoder()
        .onMalformedInput(CodingErrorAction.REPORT)
        .onUnmappableCharacter(CodingErrorAction.REPORT)
        .decode(ByteBuffer.wrap(plain))
        .toString()
    }

    AsyncFunction("aesGcmEncryptUtf8") { key: ByteArray, nonce: ByteArray, aad: ByteArray, plain: String ->
      val cipher = Cipher.getInstance("AES/GCM/NoPadding")
      cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, nonce))
      cipher.updateAAD(aad)
      cipher.doFinal(plain.toByteArray(Charsets.UTF_8))
    }
  }
}
