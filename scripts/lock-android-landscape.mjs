import fs from 'fs';
import path from 'path';

const manifestPath = path.resolve(
  import.meta.dirname,
  '..',
  'android',
  'app',
  'src',
  'main',
  'AndroidManifest.xml',
);

if (!fs.existsSync(manifestPath)) {
  process.exit(0);
}

let xml = fs.readFileSync(manifestPath, 'utf8');

if (/android:screenOrientation=/.test(xml)) {
  xml = xml.replace(
    /android:screenOrientation="[^"]*"/,
    'android:screenOrientation="sensorLandscape"',
  );
} else {
  xml = xml.replace(
    /(<activity\b[^>]*android:name="[^"]*MainActivity")/,
    '$1\n            android:screenOrientation="sensorLandscape"',
  );
}

fs.writeFileSync(manifestPath, xml, 'utf8');
console.log('Locked Android MainActivity to sensorLandscape in AndroidManifest.xml');
