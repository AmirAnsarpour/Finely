import java.util.Properties

plugins { id("com.android.application") }

val site = providers.gradleProperty("finely.site").get().trimEnd('/')
val wantsRelease = gradle.startParameter.taskNames.any { it.contains("release", ignoreCase = true) || it.contains("bundle", ignoreCase = true) }
if (wantsRelease && !site.startsWith("https://")) throw GradleException("A release needs the public address: -Pfinely.site=https://...")
// Four lines kept out of git: file, password, alias, keyPassword.
val signing = rootProject.file("keystore.properties").takeIf { it.exists() }?.let { file -> Properties().apply { file.inputStream().use { load(it) } } }

android {
    namespace = "ir.finely.app"
    compileSdk { version = release(37) { minorApiLevel = 0 } }
    buildToolsVersion = "36.0.0"
    defaultConfig {
        applicationId = "ir.finely.app"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "1.0"
        buildConfigField("String", "SITE", "\"$site\"")
    }
    signingConfigs { if (signing != null) create("release") { storeFile = rootProject.file(signing.getProperty("file")); storePassword = signing.getProperty("password"); keyAlias = signing.getProperty("alias"); keyPassword = signing.getProperty("keyPassword") } }
    buildTypes { release { isMinifyEnabled = true; isShrinkResources = true; proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt")); signingConfig = signingConfigs.findByName("release") } }
    buildFeatures { buildConfig = true }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
}

dependencies {
    implementation("androidx.webkit:webkit:1.17.1")
    testImplementation("junit:junit:4.13.2")
}
