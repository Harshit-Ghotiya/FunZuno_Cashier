#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const nextVersion = (process.argv[2] || '').trim().replace(/^v/, '');

if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(nextVersion)) {
  console.error('Usage: npm run version:bump -- <semver>   (example: npm run version:bump -- 0.1.1)');
  process.exit(1);
}

const pkgPath = path.join(rootDir, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
pkg.version = nextVersion;
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');

const lockPath = path.join(rootDir, 'package-lock.json');
if (fs.existsSync(lockPath)) {
  const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
  lock.version = nextVersion;
  if (lock.packages && lock.packages['']) {
    lock.packages[''].version = nextVersion;
  }
  fs.writeFileSync(lockPath, JSON.stringify(lock, null, 2) + '\n', 'utf8');
}

const tauriConfPath = path.join(rootDir, 'src-tauri', 'tauri.conf.json');
const tauriConf = JSON.parse(fs.readFileSync(tauriConfPath, 'utf8'));
tauriConf.version = nextVersion;
fs.writeFileSync(tauriConfPath, JSON.stringify(tauriConf, null, 2) + '\n', 'utf8');

const cargoTomlPath = path.join(rootDir, 'src-tauri', 'Cargo.toml');
const cargoToml = fs.readFileSync(cargoTomlPath, 'utf8');
const updatedCargoToml = cargoToml.replace(
  /^(version\s*=\s*)"[^"]+"/m,
  `$1"${nextVersion}"`
);
if (updatedCargoToml === cargoToml && !cargoToml.includes(`version = "${nextVersion}"`)) {
  console.error('Could not update version in src-tauri/Cargo.toml');
  process.exit(1);
}
fs.writeFileSync(cargoTomlPath, updatedCargoToml, 'utf8');

console.log(`Updated Cafe POS version to ${nextVersion} across:`);
console.log('  - cafe-pos/package.json');
console.log('  - cafe-pos/src-tauri/tauri.conf.json');
console.log('  - cafe-pos/src-tauri/Cargo.toml');
console.log('');
console.log('Next steps to publish a remote update:');
console.log('  1. Commit your menu/photo changes and version bump');
console.log(`  2. git tag -a cafe-v${nextVersion} -m "Updated cafe menu items & dish photos"`);
console.log(`  3. git push origin main cafe-v${nextVersion}`);
