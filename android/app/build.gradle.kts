plugins { id("com.android.application") }

val signingVariables = listOf("RIFF_KEYSTORE_PATH", "RIFF_KEYSTORE_PASSWORD", "RIFF_KEY_ALIAS", "RIFF_KEY_PASSWORD")
val hasSigning = signingVariables.all { !providers.environmentVariable(it).orNull.isNullOrBlank() }
android {
    namespace = "net.riffworkbench.app"
    compileSdk = 35
    defaultConfig {
        applicationId = "net.riffworkbench.app"
        minSdk = 28
        targetSdk = 35
        versionCode = providers.gradleProperty("appVersionCode").orElse("30101").get().toInt()
        versionName = providers.gradleProperty("appVersionName").orElse("0.3.2").get()
        resValue("string", "app_name", "Riff Workbench")
    }
    buildFeatures { buildConfig = true }
    signingConfigs {
        create("release") {
            if (hasSigning) {
                storeFile = file(providers.environmentVariable("RIFF_KEYSTORE_PATH").get())
                storePassword = providers.environmentVariable("RIFF_KEYSTORE_PASSWORD").get()
                keyAlias = providers.environmentVariable("RIFF_KEY_ALIAS").get()
                keyPassword = providers.environmentVariable("RIFF_KEY_PASSWORD").get()
            }
        }
    }
    buildTypes {
        debug { applicationIdSuffix = ".debug"; versionNameSuffix = "-debug" }
        release {
            isMinifyEnabled = false
            if (hasSigning) signingConfig = signingConfigs.getByName("release")
        }
    }
}
tasks.matching { it.name == "assembleRelease" || it.name == "bundleRelease" }.configureEach {
    doFirst { check(hasSigning) { "All four RIFF signing environment variables are required for release." } }
}
val syncWeb by tasks.registering(Sync::class) {
    val dist = rootProject.file("../project/riff-workbench/dist")
    from(dist)
    into(layout.projectDirectory.dir("src/main/assets/riff"))
    doFirst { check(dist.resolve("index.html").isFile) { "Run npm run build in project/riff-workbench first." } }
}
tasks.named("preBuild") { dependsOn(syncWeb) }
dependencies { implementation("androidx.webkit:webkit:1.12.1") }
