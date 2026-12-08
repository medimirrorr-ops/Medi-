
const os = require('os');
const { spawn } = require('child_process');
const path = require('path');

let qrcode;
try {
  qrcode = require('qrcode-terminal');
} catch (e) {
  try {
    qrcode = require(path.join(os.homedir(), 'node_modules', 'qrcode-terminal'));
  } catch (err) {
    qrcode = null;
  }
}

// 1. Find local Wi-Fi or LAN IPv4 address
function getLocalIp() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      // Skip internal (127.0.0.1) and non-ipv4 addresses
      if (iface.family === 'IPv4' && !iface.internal) {
        // Prefer 192.168.x.x or 10.x.x.x
        if (iface.address.startsWith('192.168.') || iface.address.startsWith('10.')) {
          return iface.address;
        }
      }
    }
  }
  // Fallback to first non-internal IPv4
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return 'localhost';
}

const localIp = getLocalIp();
const mobileUrl = `http://${localIp}:3000/app`;
const localUrl = 'http://localhost:3000';

console.clear();
console.log('\n============================================================');
console.log('  📱  MEDIMIRROR ON-DEVICE MOBILE SCANNER');
console.log('============================================================\n');

if (qrcode) {
  console.log('  Scan this QR code with your phone camera to open:\n');
  qrcode.generate(mobileUrl, { small: true });
} else {
  console.log('  Open this link on your phone:\n');
}

console.log('\n  👉 Mobile URL : ' + mobileUrl);
console.log('  👉 Desktop URL: ' + localUrl);
console.log('  (Make sure phone and PC are on the same Wi-Fi)\n');
console.log('============================================================\n');

// 2. Start Next.js dev server listening on 0.0.0.0
const nextBin = path.join(__dirname, '..', 'node_modules', '.bin', process.platform === 'win32' ? 'next.cmd' : 'next');
const child = spawn(nextBin, ['dev', '-H', '0.0.0.0', '-p', '3000'], {
  stdio: 'inherit',
  shell: true,
  cwd: path.join(__dirname, '..')
});

child.on('error', (err) => {
  console.error('Failed to start Next.js dev server:', err);
});

process.on('SIGINT', () => {
  child.kill('SIGINT');
  process.exit();
});
process.on('SIGTERM', () => {
  child.kill('SIGTERM');
  process.exit();
});
