import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const androidDir = path.join(__dirname, 'android');
const appMainDir = path.join(androidDir, 'app', 'src', 'main');
const manifestPath = path.join(appMainDir, 'AndroidManifest.xml');
const mainActivityPath = path.join(appMainDir, 'java', 'io', 'navalops', 'mobile', 'MainActivity.java');
const resDir = path.join(appMainDir, 'res');

if (!fs.existsSync(manifestPath)) {
  console.error('[ERROR] AndroidManifest.xml not found. Run "npx cap add android" first.');
  process.exit(1);
}

// 1. Patch AndroidManifest.xml for landscape lock, hardware acceleration & network permissions
let manifest = fs.readFileSync(manifestPath, 'utf8');

if (!manifest.includes('android.permission.INTERNET')) {
  manifest = manifest.replace(
    '<application',
    '    <uses-permission android:name="android.permission.INTERNET" />\n    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />\n\n    <application'
  );
} else if (!manifest.includes('android.permission.ACCESS_NETWORK_STATE')) {
  manifest = manifest.replace(
    '<uses-permission android:name="android.permission.INTERNET" />',
    '<uses-permission android:name="android.permission.INTERNET" />\n    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />'
  );
}

if (!manifest.includes('android:hardwareAccelerated=')) {
  manifest = manifest.replace('<application', '<application\n        android:hardwareAccelerated="true"');
}

if (!manifest.includes('android:usesCleartextTraffic=')) {
  manifest = manifest.replace('<application', '<application\n        android:usesCleartextTraffic="true"');
}

if (manifest.includes('android:screenOrientation=')) {
  manifest = manifest.replace(
    /android:screenOrientation="[^"]*"/,
    'android:screenOrientation="sensorLandscape"'
  );
} else {
  manifest = manifest.replace(
    '<activity',
    '<activity\n            android:screenOrientation="sensorLandscape"'
  );
}

fs.writeFileSync(manifestPath, manifest, 'utf8');
console.log('[OK] Configured AndroidManifest.xml (sensorLandscape + hardware acceleration + network)');

// 2. Patch MainActivity.java for immersive fullscreen landscape & Android Back-button handling
const mainActivityJava = `package io.navalops.mobile;

import android.os.Bundle;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        enableImmersiveFullscreen();

        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            WebSettings settings = webView.getSettings();
            settings.setDomStorageEnabled(true);
            settings.setMediaPlaybackRequiresUserGesture(false);
        }

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    getBridge().getWebView().evaluateJavascript(
                        "(function(){ var st = document.body.dataset.state || 'title'; if (st === 'playing' || st === 'paused') { window.dispatchEvent(new Event('navalops:backbutton')); return 'handled'; } return 'exit'; })()",
                        result -> {
                            if (result != null && result.contains("exit")) {
                                moveTaskToBack(true);
                            }
                        }
                    );
                } else {
                    moveTaskToBack(true);
                }
            }
        });
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            enableImmersiveFullscreen();
        }
    }

    private void enableImmersiveFullscreen() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.setSystemBarsBehavior(
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            );
            controller.hide(WindowInsetsCompat.Type.systemBars());
        }
    }
}
`;

fs.mkdirSync(path.dirname(mainActivityPath), { recursive: true });
fs.writeFileSync(mainActivityPath, mainActivityJava, 'utf8');
console.log('[OK] Configured MainActivity.java (immersive fullscreen + hardware back pause)');

// 3. Copy NavalOps.io launcher icons into mipmap-* folders
const icon512 = path.join(rootDir, 'public', 'pwa-512x512.png');
const icon192 = path.join(rootDir, 'public', 'pwa-192x192.png');
const iconFallback = path.join(rootDir, 'windows-exe', 'icon.png');
const srcIconLarge = fs.existsSync(icon512) ? icon512 : fs.existsSync(iconFallback) ? iconFallback : icon192;
const srcIconSmall = fs.existsSync(icon192) ? icon192 : srcIconLarge;

if (srcIconLarge && fs.existsSync(srcIconLarge)) {
  const mipmapDensities = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];
  for (const density of mipmapDensities) {
    const targetDir = path.join(resDir, `mipmap-${density}`);
    fs.mkdirSync(targetDir, { recursive: true });
    const src = density === 'mdpi' || density === 'hdpi' ? srcIconSmall : srcIconLarge;
    fs.copyFileSync(src, path.join(targetDir, 'ic_launcher.png'));
    fs.copyFileSync(src, path.join(targetDir, 'ic_launcher_round.png'));
    fs.copyFileSync(src, path.join(targetDir, 'ic_launcher_foreground.png'));
  }
  console.log('[OK] Installed NavalOps.io Android launcher icons');
}

// 4. Write dark slate adaptive icon background color (#020617)
const valuesColorsPath = path.join(resDir, 'values', 'ic_launcher_background.xml');
fs.mkdirSync(path.dirname(valuesColorsPath), { recursive: true });
fs.writeFileSync(
  valuesColorsPath,
  '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#020617</color>\n</resources>\n',
  'utf8'
);

// 5. Update Android app versionCode & versionName to 1.1
const appGradlePath = path.join(androidDir, 'app', 'build.gradle');
if (fs.existsSync(appGradlePath)) {
  let gradle = fs.readFileSync(appGradlePath, 'utf8');
  gradle = gradle.replace(/versionCode\s+\d+/, 'versionCode 2');
  gradle = gradle.replace(/versionName\s+"[^"]*"/, 'versionName "1.1"');
  fs.writeFileSync(appGradlePath, gradle, 'utf8');
  console.log('[OK] Configured Android app versionName 1.1 (versionCode 2)');
}

// 6. Harden Gradle timeouts + pre-download smaller -bin.zip with resume/retries on Windows
const gradlePropsPath = path.join(androidDir, 'gradle.properties');
if (fs.existsSync(gradlePropsPath)) {
  let props = fs.readFileSync(gradlePropsPath, 'utf8');
  if (!props.includes('org.gradle.internal.http.connectionTimeout')) {
    props += '\nsystemProp.org.gradle.internal.http.connectionTimeout=120000\n';
  }
  if (!props.includes('org.gradle.internal.http.socketTimeout')) {
    props += 'systemProp.org.gradle.internal.http.socketTimeout=120000\n';
  }
  fs.writeFileSync(gradlePropsPath, props, 'utf8');
}

function isValidZipArchive(filePath) {
  try {
    if (!fs.existsSync(filePath) || fs.statSync(filePath).size < 10_000_000) return false;
    if (process.platform === 'win32') {
      execFileSync(
        'powershell',
        [
          '-NoProfile',
          '-ExecutionPolicy',
          'Bypass',
          '-Command',
          `Add-Type -AssemblyName System.IO.Compression.FileSystem; $z=[System.IO.Compression.ZipFile]::OpenRead('${filePath.replace(/'/g, "''")}'); $c=$z.Entries.Count; $z.Dispose(); if ($c -lt 100) { exit 1 }`,
        ],
        { stdio: 'ignore' }
      );
      return true;
    }
    return true;
  } catch {
    return false;
  }
}

const wrapperPropsPath = path.join(androidDir, 'gradle', 'wrapper', 'gradle-wrapper.properties');
if (fs.existsSync(wrapperPropsPath)) {
  let wrapperProps = fs.readFileSync(wrapperPropsPath, 'utf8');

  // Bump Gradle Wrapper network timeout from default 10000ms to 120000ms
  if (/networkTimeout=\d+/.test(wrapperProps)) {
    wrapperProps = wrapperProps.replace(/networkTimeout=\d+/, 'networkTimeout=120000');
  } else {
    wrapperProps += '\nnetworkTimeout=120000\n';
  }

  // Extract remote Gradle distribution URL and prefer smaller -bin.zip over -all.zip
  const urlMatch = wrapperProps.match(/^distributionUrl=(.+)$/m);
  if (urlMatch) {
    let rawUrl = urlMatch[1].trim().replace(/\\:/g, ':');
    if (rawUrl.startsWith('file:')) {
      try {
        const localZip = fileURLToPath(rawUrl);
        if (!isValidZipArchive(localZip)) {
          rawUrl = `https://services.gradle.org/distributions/${path.basename(localZip)}`;
        }
      } catch {
        rawUrl = 'https://services.gradle.org/distributions/gradle-8.11.1-bin.zip';
      }
    }
    if (rawUrl.startsWith('http') && rawUrl.endsWith('-all.zip')) {
      rawUrl = rawUrl.replace(/-all\.zip$/, '-bin.zip');
    }

    if (rawUrl.startsWith('http')) {
      const zipName = path.basename(new URL(rawUrl).pathname);
      const toolchainDir = path.join(__dirname, '.toolchain');
      const cachedZipPath = path.join(toolchainDir, zipName);
      const partZipPath = `${cachedZipPath}.part`;

      if (!isValidZipArchive(cachedZipPath) && process.platform === 'win32') {
        fs.mkdirSync(toolchainDir, { recursive: true });
        console.log(`[INFO] Downloading Gradle (${zipName}) with automatic retry & resume...`);

        let downloaded = false;
        const curlRes = spawnSync(
          'curl.exe',
          ['-fL', '--retry', '5', '--retry-delay', '3', '--connect-timeout', '30', '-C', '-', '-o', partZipPath, rawUrl],
          { stdio: 'inherit' }
        );
        if (curlRes.status === 0 && isValidZipArchive(partZipPath)) {
          fs.renameSync(partZipPath, cachedZipPath);
          downloaded = true;
        } else {
          // Clean corrupt partial file and retry cleanly once with PowerShell
          try { if (fs.existsSync(partZipPath)) fs.unlinkSync(partZipPath); } catch {}
          console.log('[WARN] Retrying Gradle download via PowerShell...');
          const psRes = spawnSync(
            'powershell',
            [
              '-NoProfile',
              '-ExecutionPolicy',
              'Bypass',
              '-Command',
              `$ProgressPreference='SilentlyContinue'; Invoke-WebRequest -Uri '${rawUrl}' -OutFile '${partZipPath.replace(/'/g, "''")}' -UseBasicParsing -TimeoutSec 300`,
            ],
            { stdio: 'inherit' }
          );
          if (psRes.status === 0 && isValidZipArchive(partZipPath)) {
            fs.renameSync(partZipPath, cachedZipPath);
            downloaded = true;
          } else {
            try { if (fs.existsSync(partZipPath)) fs.unlinkSync(partZipPath); } catch {}
          }
        }
        if (downloaded) {
          console.log(`[OK] Cached Gradle locally at ${cachedZipPath}`);
        }
      }

      const finalUrl = isValidZipArchive(cachedZipPath)
        ? pathToFileURL(cachedZipPath).href
        : rawUrl;
      const escapedPropsUrl = finalUrl.replace(/:/g, '\\:');
      wrapperProps = wrapperProps.replace(/^distributionUrl=.+$/m, `distributionUrl=${escapedPropsUrl}`);
    }
  }

  fs.writeFileSync(wrapperPropsPath, wrapperProps, 'utf8');
  console.log('[OK] Configured Gradle wrapper timeouts & distribution cache');
}

