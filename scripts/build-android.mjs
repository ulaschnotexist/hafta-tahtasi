#!/usr/bin/env node
/**
 * weekKit Android APK derleyicisi.
 * 1) Web uygulamasını (dist/) derler ve Android varlıklarına kopyalar.
 * 2) local.properties dosyasını (SDK yolu + Google Web istemci kimliği) hazırlar.
 * 3) Gradle wrapper ile debug APK üretir ve kök dizine weekkit-android.apk olarak kopyalar.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const androidDir = path.join(root, 'android');
const run = (cmd, args, opts = {}) => {
  const res = spawnSync(cmd, args, { stdio: 'inherit', cwd: root, ...opts });
  if (res.status !== 0) process.exit(res.status ?? 1);
};

console.log('▸ Web uygulaması derleniyor…');
run('npm', ['run', 'build']);

console.log('▸ Web varlıkları Android paketine kopyalanıyor…');
const wwwDir = path.join(androidDir, 'app/src/main/assets/www');
fs.rmSync(wwwDir, { recursive: true, force: true });
fs.mkdirSync(wwwDir, { recursive: true });
fs.cpSync(path.join(root, 'dist'), wwwDir, { recursive: true });

// local.properties: SDK yolu ve Google Web istemci kimliği (git dışında tutulur)
const envPath = path.join(root, '.env.local');
const env = {};
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    if (!line.includes('=') || line.trim().startsWith('#')) continue;
    const i = line.indexOf('=');
    env[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^['"]|['"]$/g, '');
  }
}
const sdkDir = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || path.join(os.homedir(), 'Library/Android/sdk');
const localProps = [
  `sdk.dir=${sdkDir}`,
  `googleWebClientId=${env.VITE_GOOGLE_CLIENT_ID ?? ''}`,
].join('\n');
fs.writeFileSync(path.join(androidDir, 'local.properties'), `${localProps}\n`);

const wrapper = path.join(androidDir, 'gradlew');
let gradleCmd = wrapper;
let gradleArgs = ['--no-daemon', 'assembleRelease'];
if (!fs.existsSync(wrapper)) {
  const dists = path.join(os.homedir(), '.gradle/wrapper/dists');
  let cached = null;
  if (fs.existsSync(dists)) {
    for (const d of fs.readdirSync(dists)) {
      if (!d.startsWith('gradle-8.9-bin')) continue;
      for (const sub of fs.readdirSync(path.join(dists, d))) {
        const candidate = path.join(dists, d, sub, 'gradle-8.9/bin/gradle');
        if (fs.existsSync(candidate)) cached = candidate;
      }
    }
  }
  gradleCmd = cached || 'gradle';
}
console.log('▸ Gradle ile APK derleniyor…');
run(gradleCmd, gradleArgs, { cwd: androidDir });

const apk = path.join(androidDir, 'app/build/outputs/apk/release/app-release.apk');
const out = path.join(root, 'weekkit-android.apk');
fs.copyFileSync(apk, out);
console.log(`\n✓ APK hazır: ${out}`);
