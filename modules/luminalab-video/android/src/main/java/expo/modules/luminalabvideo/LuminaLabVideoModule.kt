package expo.modules.luminalabvideo

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.location.Geocoder
import android.location.Location
import android.location.LocationManager
import android.media.ExifInterface
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import androidx.core.content.ContextCompat
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import com.android.billingclient.api.AcknowledgePurchaseParams
import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingFlowParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.PendingPurchasesParams
import com.android.billingclient.api.ProductDetails
import com.android.billingclient.api.Purchase
import com.android.billingclient.api.PurchasesUpdatedListener
import com.android.billingclient.api.QueryProductDetailsParams
import com.android.billingclient.api.QueryPurchasesParams
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.ByteArrayInputStream
import java.io.File
import java.security.KeyStore
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import java.util.Locale
import javax.crypto.KeyGenerator

class LuminaLabVideoModule : Module() {
  private val mainHandler = Handler(Looper.getMainLooper())
  private var activeTransformer: Transformer? = null
  private var pendingIntent: Intent? = null
  private var lastHandledIntentHash: Int = 0
  private var authPromise: Promise? = null
  private var billingClient: BillingClient? = null
  private var purchasePromise: Promise? = null
  private var activeProductId: String = "luminalab_pro"

  companion object {
    private const val AUTH_REQUEST_CODE = 47119
    private const val KEYSTORE_ALIAS = "luminalab_trial_anchor_v1"
    private const val PREFS_NAME = "luminalab_trial_guard"
    private const val KEY_MAX_SEEN_MS = "max_seen_ms"
    private val ISO_6709_REGEX = Regex("""([+-]\d{1,2}\.\d+)([+-]\d{1,3}\.\d+)""")
  }

  override fun definition() = ModuleDefinition {
    Name("LuminaLabVideo")

    OnNewIntent { intent ->
      pendingIntent = intent
    }

    OnActivityResult { _, payload ->
      if (payload.requestCode == AUTH_REQUEST_CODE) {
        val pending = authPromise
        authPromise = null
        pending?.resolve(payload.resultCode == Activity.RESULT_OK)
      }
    }

    AsyncFunction("authenticateDevice") { title: String, subtitle: String, promise: Promise ->
      authenticate(title, subtitle, promise)
    }

    AsyncFunction("probeVideo") { uri: String ->
      probe(uri)
    }

    AsyncFunction("probeImage") { uri: String ->
      probeImageGps(uri)
    }

    AsyncFunction("getCurrentLocation") {
      readLastKnownLocation()
    }

    AsyncFunction("reverseGeocode") { latitude: Double, longitude: Double ->
      lookupPlaceName(latitude, longitude)
    }

    AsyncFunction("getTrialState") {
      readTrialState()
    }

    AsyncFunction("getBillingStatus") { productId: String, promise: Promise ->
      queryBillingStatus(productId, promise)
    }

    AsyncFunction("purchasePro") { productId: String, promise: Promise ->
      startPurchaseFlow(productId, promise)
    }

    AsyncFunction("trimVideo") { inputUri: String, startMs: Double, endMs: Double, outputUri: String, removeAudio: Boolean, promise: Promise ->
      trim(inputUri, startMs.toLong(), endMs.toLong(), outputUri, removeAudio, promise)
    }

    Function("consumeSharedMedia") {
      extractSharedMedia()
    }

    OnDestroy {
      mainHandler.post {
        activeTransformer?.cancel()
        activeTransformer = null
        billingClient?.endConnection()
        billingClient = null
      }
    }
  }
  private fun isDeveloperSigned(context: Context): Boolean {
    val debugFlag = (context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0
    if (debugFlag) {
      return true
    }
    return try {
      val pm = context.packageManager
      val pkgName = context.packageName
      val sigBytes: ByteArray? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        val info = pm.getPackageInfo(pkgName, PackageManager.GET_SIGNING_CERTIFICATES)
        info.signingInfo?.apkContentsSigners?.firstOrNull()?.toByteArray()
      } else {
        @Suppress("DEPRECATION")
        val info = pm.getPackageInfo(pkgName, PackageManager.GET_SIGNATURES)
        @Suppress("DEPRECATION")
        info.signatures?.firstOrNull()?.toByteArray()
      }
      if (sigBytes == null) {
        return false
      }
      val certFactory = CertificateFactory.getInstance("X.509")
      val cert = certFactory.generateCertificate(ByteArrayInputStream(sigBytes)) as? X509Certificate
      val subject = cert?.subjectX500Principal?.name ?: ""
      subject.contains("CN=Android Debug", ignoreCase = true)
    } catch (_: Exception) {
      false
    }
  }

  private fun getOrCreateKeystoreAnchorMs(): Long {
    return try {
      val ks = KeyStore.getInstance("AndroidKeyStore")
      ks.load(null)
      if (!ks.containsAlias(KEYSTORE_ALIAS)) {
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        val spec = KeyGenParameterSpec.Builder(
          KEYSTORE_ALIAS,
          KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
        )
          .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
          .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
          .build()
        generator.init(spec)
        generator.generateKey()
      }
      val created = ks.getCreationDate(KEYSTORE_ALIAS)?.time ?: 0L
      if (created > 0L) created else System.currentTimeMillis()
    } catch (_: Exception) {
      System.currentTimeMillis()
    }
  }

  private fun readTrialState(): Map<String, Any> {
    val context = appContext.reactContext ?: return mapOf(
      "isDeveloperBuild" to false,
      "firstInstallMs" to System.currentTimeMillis().toDouble(),
      "effectiveNowMs" to System.currentTimeMillis().toDouble(),
      "clockTampered" to false,
    )
    val devBuild = isDeveloperSigned(context)
    val anchorMs = getOrCreateKeystoreAnchorMs()
    val pkgInstallMs = try {
      context.packageManager.getPackageInfo(context.packageName, 0).firstInstallTime
    } catch (_: Exception) {
      anchorMs
    }
    val startMs = if (anchorMs > 0L && pkgInstallMs > 0L) minOf(anchorMs, pkgInstallMs) else maxOf(anchorMs, pkgInstallMs)

    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val prevMaxSeen = prefs.getLong(KEY_MAX_SEEN_MS, startMs)
    val wallNow = System.currentTimeMillis()
    val clockTampered = wallNow + 3_600_000L < prevMaxSeen
    val effectiveNow = maxOf(wallNow, prevMaxSeen, startMs)
    if (effectiveNow > prevMaxSeen) {
      prefs.edit().putLong(KEY_MAX_SEEN_MS, effectiveNow).apply()
    }

    return mapOf(
      "isDeveloperBuild" to devBuild,
      "firstInstallMs" to startMs.toDouble(),
      "effectiveNowMs" to effectiveNow.toDouble(),
      "clockTampered" to clockTampered,
    )
  }
  private val purchasesUpdatedListener = PurchasesUpdatedListener { billingResult, purchases ->
    val pending = purchasePromise
    if (pending == null) {
      if (billingResult.responseCode == BillingClient.BillingResponseCode.OK && purchases != null) {
        for (purchase in purchases) {
          acknowledgeIfNeeded(purchase) {}
        }
      }
      return@PurchasesUpdatedListener
    }

    if (billingResult.responseCode == BillingClient.BillingResponseCode.OK && purchases != null) {
      val match = purchases.firstOrNull { it.products.contains(activeProductId) }
      if (match != null && match.purchaseState == Purchase.PurchaseState.PURCHASED) {
        acknowledgeIfNeeded(match) {
          purchasePromise = null
          pending.resolve(mapOf("purchased" to true, "pending" to false, "cancelled" to false))
        }
        return@PurchasesUpdatedListener
      }
      if (match != null && match.purchaseState == Purchase.PurchaseState.PENDING) {
        purchasePromise = null
        pending.resolve(mapOf("purchased" to false, "pending" to true, "cancelled" to false))
        return@PurchasesUpdatedListener
      }
    }

    purchasePromise = null
    if (billingResult.responseCode == BillingClient.BillingResponseCode.USER_CANCELED) {
      pending.resolve(mapOf("purchased" to false, "pending" to false, "cancelled" to true))
    } else if (billingResult.responseCode == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) {
      pending.resolve(mapOf("purchased" to true, "pending" to false, "cancelled" to false))
    } else {
      pending.reject(
        "ERR_BILLING",
        billingResult.debugMessage.ifEmpty { "Billing error ${billingResult.responseCode}" },
        null,
      )
    }
  }

  private fun ensureBillingClient(onReady: (BillingClient?) -> Unit) {
    val context = appContext.reactContext?.applicationContext
    if (context == null) {
      onReady(null)
      return
    }
    val existing = billingClient
    if (existing != null && existing.isReady) {
      onReady(existing)
      return
    }
    val client = BillingClient.newBuilder(context)
      .setListener(purchasesUpdatedListener)
      .enablePendingPurchases(
        PendingPurchasesParams.newBuilder()
          .enableOneTimeProducts()
          .build(),
      )
      .build()
    billingClient = client
    client.startConnection(object : BillingClientStateListener {
      override fun onBillingSetupFinished(result: BillingResult) {
        if (result.responseCode == BillingClient.BillingResponseCode.OK) {
          onReady(client)
        } else {
          onReady(null)
        }
      }

      override fun onBillingServiceDisconnected() {
        // Wird beim naechsten Aufruf neu verbunden
      }
    })
  }

  private fun acknowledgeIfNeeded(purchase: Purchase, onDone: () -> Unit) {
    if (purchase.isAcknowledged) {
      onDone()
      return
    }
    val client = billingClient
    if (client == null || !client.isReady) {
      onDone()
      return
    }
    val params = AcknowledgePurchaseParams.newBuilder()
      .setPurchaseToken(purchase.purchaseToken)
      .build()
    client.acknowledgePurchase(params) {
      onDone()
    }
  }

  private fun fetchProductDetails(client: BillingClient, productId: String, onResult: (ProductDetails?) -> Unit) {
    val productList = listOf(
      QueryProductDetailsParams.Product.newBuilder()
        .setProductId(productId)
        .setProductType(BillingClient.ProductType.INAPP)
        .build(),
    )
    val params = QueryProductDetailsParams.newBuilder()
      .setProductList(productList)
      .build()
    client.queryProductDetailsAsync(params) { billingResult, productDetailsList ->
      if (billingResult.responseCode == BillingClient.BillingResponseCode.OK) {
        onResult(productDetailsList.firstOrNull())
      } else {
        onResult(null)
      }
    }
  }

  private fun queryBillingStatus(productId: String, promise: Promise) {
    activeProductId = productId
    ensureBillingClient { client ->
      if (client == null) {
        promise.resolve(mapOf("available" to false, "purchased" to false, "price" to ""))
        return@ensureBillingClient
      }
      val purchasesParams = QueryPurchasesParams.newBuilder()
        .setProductType(BillingClient.ProductType.INAPP)
        .build()
      client.queryPurchasesAsync(purchasesParams) { purchaseResult, purchases ->
        var owned = false
        if (purchaseResult.responseCode == BillingClient.BillingResponseCode.OK) {
          val match = purchases.firstOrNull {
            it.products.contains(productId) && it.purchaseState == Purchase.PurchaseState.PURCHASED
          }
          if (match != null) {
            owned = true
            acknowledgeIfNeeded(match) {}
          }
        }
        fetchProductDetails(client, productId) { details ->
          val formattedPrice = details?.oneTimePurchaseOfferDetails?.formattedPrice ?: ""
          promise.resolve(
            mapOf(
              "available" to (details != null),
              "purchased" to owned,
              "price" to formattedPrice,
            ),
          )
        }
      }
    }
  }

  private fun startPurchaseFlow(productId: String, promise: Promise) {
    val activity = appContext.currentActivity
    if (activity == null) {
      promise.reject("ERR_NO_ACTIVITY", "Keine aktive Ansicht verfuegbar.", null)
      return
    }
    if (purchasePromise != null) {
      promise.reject("ERR_BUSY", "Ein Kaufvorgang laeuft bereits.", null)
      return
    }
    activeProductId = productId
    ensureBillingClient { client ->
      if (client == null) {
        promise.reject("ERR_BILLING_UNAVAILABLE", "Google Play Billing ist nicht verfuegbar.", null)
        return@ensureBillingClient
      }
      fetchProductDetails(client, productId) { details ->
        if (details == null) {
          promise.reject("ERR_PRODUCT_NOT_FOUND", "Das Produkt wurde im Play Store nicht gefunden.", null)
          return@fetchProductDetails
        }
        val productDetailsParams = BillingFlowParams.ProductDetailsParams.newBuilder()
          .setProductDetails(details)
          .build()
        val flowParams = BillingFlowParams.newBuilder()
          .setProductDetailsParamsList(listOf(productDetailsParams))
          .build()
        purchasePromise = promise
        mainHandler.post {
          val launchResult = client.launchBillingFlow(activity, flowParams)
          if (launchResult.responseCode != BillingClient.BillingResponseCode.OK) {
            purchasePromise = null
            if (launchResult.responseCode == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) {
              promise.resolve(mapOf("purchased" to true, "pending" to false, "cancelled" to false))
            } else {
              promise.reject("ERR_BILLING_LAUNCH", launchResult.debugMessage, null)
            }
          }
        }
      }
    }
  }
  private fun probeImageGps(uriString: String): Map<String, Double?> {
    val context = appContext.reactContext ?: return emptyMap()
    val rawUri = Uri.parse(uriString)
    val candidates = mutableListOf<Uri>()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && rawUri.scheme == "content") {
      try {
        candidates.add(MediaStore.setRequireOriginal(rawUri))
      } catch (_: Exception) {
      }
    }
    candidates.add(rawUri)

    for (candidate in candidates) {
      try {
        val exif = if (candidate.scheme == "file" || candidate.scheme.isNullOrEmpty()) {
          val path = candidate.path ?: uriString
          ExifInterface(path)
        } else {
          val stream = context.contentResolver.openInputStream(candidate) ?: continue
          stream.use { ExifInterface(it) }
        }
        val latLong = FloatArray(2)
        @Suppress("DEPRECATION")
        if (exif.getLatLong(latLong)) {
          val lat = latLong[0].toDouble()
          val lon = latLong[1].toDouble()
          if (lat != 0.0 || lon != 0.0) {
            val altRaw = exif.getAltitude(Double.NaN)
            val alt = if (altRaw.isNaN()) null else altRaw
            val dir = exif.getAttributeDouble(ExifInterface.TAG_GPS_IMG_DIRECTION, Double.NaN)
            val direction = if (dir.isNaN() || dir < 0.0 || dir > 360.0) null else dir
            return mapOf(
              "latitude" to lat,
              "longitude" to lon,
              "altitudeMeters" to alt,
              "directionDegrees" to direction,
            )
          }
        }
      } catch (_: Exception) {
      }
    }
    return emptyMap()
  }

  @SuppressLint("MissingPermission")
  private fun readLastKnownLocation(): Map<String, Double?>? {
    val context = appContext.reactContext ?: return null
    val fine = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
    val coarse = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
    if (!fine && !coarse) {
      return null
    }
    return try {
      val manager = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return null
      val providers = manager.getProviders(true)
      var best: Location? = null
      for (provider in providers) {
        val loc = try {
          manager.getLastKnownLocation(provider)
        } catch (_: Exception) {
          null
        } ?: continue
        if (best == null || loc.accuracy < best.accuracy) {
          best = loc
        }
      }
      val chosen = best ?: return null
      mapOf(
        "latitude" to chosen.latitude,
        "longitude" to chosen.longitude,
        "altitudeMeters" to if (chosen.hasAltitude()) chosen.altitude else null,
      )
    } catch (_: Exception) {
      null
    }
  }

  private fun lookupPlaceName(latitude: Double, longitude: Double): String? {
    val context = appContext.reactContext ?: return null
    return try {
      if (!Geocoder.isPresent()) {
        return null
      }
      val geocoder = Geocoder(context, Locale.getDefault())
      @Suppress("DEPRECATION")
      val list = geocoder.getFromLocation(latitude, longitude, 1)
      val addr = list?.firstOrNull() ?: return null
      addr.locality ?: addr.subAdminArea ?: addr.adminArea ?: addr.countryName
    } catch (_: Exception) {
      null
    }
  }
  private fun authenticate(title: String, subtitle: String, promise: Promise) {
    val activity = appContext.currentActivity
    if (activity == null) {
      promise.resolve(false)
      return
    }
    val keyguard = activity.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
    if (keyguard == null || !keyguard.isDeviceSecure) {
      promise.resolve(true)
      return
    }
    if (authPromise != null) {
      promise.resolve(false)
      return
    }
    @Suppress("DEPRECATION")
    val confirmIntent = keyguard.createConfirmDeviceCredentialIntent(title, subtitle)
    if (confirmIntent == null) {
      promise.resolve(true)
      return
    }
    authPromise = promise
    try {
      activity.startActivityForResult(confirmIntent, AUTH_REQUEST_CODE)
    } catch (_: Exception) {
      authPromise = null
      promise.resolve(false)
    }
  }

  private fun extractSharedMedia(): List<Map<String, String>> {
    val activity = appContext.currentActivity ?: return emptyList()
    val intent = pendingIntent ?: activity.intent ?: return emptyList()
    val action = intent.action ?: return emptyList()
    if (action != Intent.ACTION_SEND && action != Intent.ACTION_SEND_MULTIPLE) {
      return emptyList()
    }

    val intentHash = System.identityHashCode(intent)
    if (intentHash == lastHandledIntentHash) {
      return emptyList()
    }
    lastHandledIntentHash = intentHash
    pendingIntent = null

    val uris = mutableListOf<Uri>()
    if (action == Intent.ACTION_SEND) {
      val singleUri = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
      } else {
        @Suppress("DEPRECATION")
        intent.getParcelableExtra(Intent.EXTRA_STREAM)
      }
      if (singleUri != null) {
        uris.add(singleUri)
      }
    } else if (action == Intent.ACTION_SEND_MULTIPLE) {
      val list = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java)
      } else {
        @Suppress("DEPRECATION")
        intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM)
      }
      if (list != null) {
        uris.addAll(list)
      }
    }

    val resolver = activity.contentResolver
    val results = mutableListOf<Map<String, String>>()
    for (uri in uris) {
      var displayName = ""
      try {
        resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
          if (cursor.moveToFirst()) {
            val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            if (idx >= 0) {
              displayName = cursor.getString(idx) ?: ""
            }
          }
        }
      } catch (_: Exception) {
      }
      val mimeType = resolver.getType(uri) ?: intent.type ?: ""
      results.add(
        mapOf(
          "uri" to uri.toString(),
          "filename" to displayName,
          "mimeType" to mimeType,
        )
      )
    }

    intent.action = ""
    return results
  }

  private fun toPath(value: String): String {
    val uri = Uri.parse(value)
    return if (uri.scheme == "file") (uri.path ?: value) else value
  }
  private fun probe(uriString: String): Map<String, Double?> {
    val context = appContext.reactContext
      ?: throw CodedException("ERR_CONTEXT", "Kein Android-Kontext verfuegbar.", null)
    val retriever = MediaMetadataRetriever()
    try {
      retriever.setDataSource(context, Uri.parse(uriString))
      val durationMs = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toDoubleOrNull() ?: 0.0
      var width = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toDoubleOrNull() ?: 0.0
      var height = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toDoubleOrNull() ?: 0.0
      val rotation = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
      if (rotation == 90 || rotation == 270) {
        val swapped = width
        width = height
        height = swapped
      }
      var latitude: Double? = null
      var longitude: Double? = null
      val locationRaw = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_LOCATION)
      if (locationRaw != null) {
        val match = ISO_6709_REGEX.find(locationRaw)
        if (match != null) {
          latitude = match.groupValues[1].toDoubleOrNull()
          longitude = match.groupValues[2].toDoubleOrNull()
        }
      }
      return mapOf(
        "durationMs" to durationMs,
        "width" to width,
        "height" to height,
        "latitude" to latitude,
        "longitude" to longitude,
      )
    } catch (error: Exception) {
      throw CodedException("ERR_PROBE", error.message ?: "Das Video konnte nicht gelesen werden.", error)
    } finally {
      retriever.release()
    }
  }

  private fun trim(
    inputUri: String,
    startMs: Long,
    endMs: Long,
    outputUri: String,
    removeAudio: Boolean,
    promise: Promise,
  ) {
    val context = appContext.reactContext?.applicationContext
    if (context == null) {
      promise.reject("ERR_CONTEXT", "Kein Android-Kontext verfuegbar.", null)
      return
    }
    if (startMs < 0 || endMs <= startMs) {
      promise.reject("ERR_RANGE", "Ungueltiger Zeitbereich.", null)
      return
    }

    mainHandler.post {
      if (activeTransformer != null) {
        promise.reject("ERR_BUSY", "Es laeuft bereits ein Schnitt.", null)
        return@post
      }
      try {
        val outputFile = File(toPath(outputUri))
        outputFile.parentFile?.mkdirs()
        if (outputFile.exists()) {
          outputFile.delete()
        }

        val mediaItem = MediaItem.Builder()
          .setUri(Uri.parse(inputUri))
          .setClippingConfiguration(
            MediaItem.ClippingConfiguration.Builder()
              .setStartPositionMs(startMs)
              .setEndPositionMs(endMs)
              .build(),
          )
          .build()
        val editedMediaItem = EditedMediaItem.Builder(mediaItem)
          .setRemoveAudio(removeAudio)
          .build()

        val transformer = Transformer.Builder(context)
          .setVideoMimeType(MimeTypes.VIDEO_H264)
          .setAudioMimeType(MimeTypes.AUDIO_AAC)
          .addListener(object : Transformer.Listener {
            override fun onCompleted(composition: Composition, exportResult: ExportResult) {
              activeTransformer = null
              promise.resolve(null)
            }

            override fun onError(
              composition: Composition,
              exportResult: ExportResult,
              exportException: ExportException,
            ) {
              activeTransformer = null
              promise.reject("ERR_TRIM", exportException.message ?: "Der Schnitt ist fehlgeschlagen.", exportException)
            }
          })
          .build()

        activeTransformer = transformer
        transformer.start(editedMediaItem, outputFile.absolutePath)
      } catch (error: Exception) {
        activeTransformer = null
        promise.reject("ERR_TRIM", error.message ?: "Der Schnitt ist fehlgeschlagen.", error)
      }
    }
  }
}

