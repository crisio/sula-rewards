import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
}

// La llave de subida a Google Play (ver docs/google-play.md). En CI llega de los secretos de GitHub; sin ella el AAB
// sale sin firmar.
val keystorePath: String? = System.getenv("ANDROID_KEYSTORE_PATH")

android {
    namespace = "com.cristopherpineda.sularewards"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.cristopherpineda.sularewards"
        minSdk = 26
        targetSdk = 36
        // Cada compilación de CI sube el número (Google Play no acepta dos veces el mismo).
        versionCode = (System.getenv("VERSION_CODE") ?: "1").toInt()
        versionName = "1.0"
    }

    signingConfigs {
        if (keystorePath != null) {
            create("upload") {
                storeFile = file(keystorePath)
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("ANDROID_KEY_ALIAS") ?: "upload"
                keyPassword = System.getenv("ANDROID_KEY_PASSWORD") ?: System.getenv("ANDROID_KEYSTORE_PASSWORD")
            }
        }
    }

    // Una app por marca (brands/<id>/ en la raíz del repo): mismo código, otro paquete, nombre, colores y API.
    flavorDimensions += "brand"
    productFlavors {
        create("sula") {
            dimension = "brand"
            isDefault = true
            applicationId = "com.cristopherpineda.sularewards"
            buildConfigField("String", "BRAND_ID", "\"sula\"")
            buildConfigField("String", "BRAND_NAME", "\"Sula Rewards\"")
            buildConfigField("String", "BRAND_FOOTER", "\"Hecho en San Pedro Sula\"")
            buildConfigField("String", "API_URL", "\"https://sula-rewards-api.cristopheropineda.workers.dev\"")
            buildConfigField("String", "WEB_URL", "\"https://crisio.github.io/sula-rewards/\"")
        }
        create("clinpays") {
            dimension = "brand"
            applicationId = "com.pensolabs.clinpaysrewards"
            buildConfigField("String", "BRAND_ID", "\"clinpays\"")
            buildConfigField("String", "BRAND_NAME", "\"ClinPays Rewards\"")
            buildConfigField("String", "BRAND_FOOTER", "\"Demo con la tecnología de Sula Rewards\"")
            buildConfigField("String", "API_URL", "\"https://clinpays-rewards-api.cristopheropineda.workers.dev\"")
            buildConfigField("String", "WEB_URL", "\"https://clinpays-rewards.pensolabs.com/\"")
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            if (keystorePath != null) signingConfig = signingConfigs.getByName("upload")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    lint {
        checkReleaseBuilds = false
        abortOnError = true
        disable += setOf("GradleDependency", "NewerVersionAvailable", "AndroidGradlePluginVersion", "OldTargetApi")
    }

    packaging {
        resources.excludes += setOf("/META-INF/{AL2.0,LGPL2.1}", "/META-INF/versions/9/OSGI-INF/MANIFEST.MF")
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
        freeCompilerArgs.addAll(
            "-opt-in=androidx.compose.material3.ExperimentalMaterial3Api",
            "-opt-in=kotlinx.serialization.ExperimentalSerializationApi",
        )
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.ui.tooling.preview)
    implementation(libs.compose.material3)
    implementation(libs.compose.material.icons)
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.okhttp)
    implementation(libs.coil.compose)
    implementation(libs.zxing.core)
    implementation(libs.play.code.scanner)
    implementation(libs.androidx.credentials)
    implementation(libs.androidx.credentials.play)
    implementation(libs.googleid)
    debugImplementation(libs.compose.ui.tooling)

    testImplementation(libs.junit)
}
