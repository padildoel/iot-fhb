// Konfigurasi UUID standar modul BLE (HM-10 / ESP32 UART Service)
const BLE_SERVICE_UUID = 0xffe0;
const BLE_CHARACTERISTIC_UUID = 0xffe1;

// State Aplikasi
let bluetoothDevice = null;
let bleCharacteristic = null;
let isConnected = false;
let isSimulationMode = false;
let toastTimer = null;
const activeKeys = new Set();

// Referensi Elemen DOM
const connectBtn = document.getElementById('connectBtn');
const disconnectBtn = document.getElementById('disconnectBtn');
const simModeBtn = document.getElementById('simModeBtn');
const statusBadge = document.getElementById('statusBadge');
const statusText = document.getElementById('statusText');
const deviceNameEl = document.getElementById('deviceName');
const lastCommandEl = document.getElementById('lastCommand');
const toastEl = document.getElementById('toast');

const controlButtons = {
  F: document.getElementById('btnForward'),
  B: document.getElementById('btnBackward'),
  L: document.getElementById('btnLeft'),
  R: document.getElementById('btnRight'),
  S: document.getElementById('btnStop')
};

// Pemetaan Keybind Keyboard ke Karakter Perintah
const keyMap = {
  w: 'F',
  arrowup: 'F',
  s: 'B',
  arrowdown: 'B',
  a: 'L',
  arrowleft: 'L',
  d: 'R',
  arrowright: 'R',
  ' ': 'S',
  escape: 'S'
};

// Menampilkan Notifikasi Toast
function showToast(message, isError = false) {
  toastEl.textContent = message;
  toastEl.className = `toast show ${isError ? 'error' : ''}`;

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.remove('show');
  }, 3200);
}

// Memperbarui Tampilan Status Koneksi
function updateConnectionUI(connected, label = '') {
  isConnected = connected;

  if (connected) {
    statusBadge.classList.add('connected');
    statusText.textContent = `Status: Terhubung${label ? ` (${label})` : ''}`;
    deviceNameEl.textContent = label || 'Perangkat Aktif';
    connectBtn.disabled = true;
    disconnectBtn.disabled = false;
  } else {
    statusBadge.classList.remove('connected');
    statusText.textContent = 'Status: Terputus';
    deviceNameEl.textContent = 'Belum ada perangkat';
    connectBtn.disabled = false;
    disconnectBtn.disabled = true;
  }
}

// 1. Pairing & Koneksi Web Bluetooth API
async function connectBluetooth() {
  if (!navigator.bluetooth) {
    showToast('Browser tidak mendukung Web Bluetooth API. Gunakan Chrome atau Edge.', true);
    return;
  }

  try {
    statusText.textContent = 'Status: Memindai perangkat...';

    bluetoothDevice = await navigator.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: [BLE_SERVICE_UUID, '6e400001-b5a3-f393-e0a9-e50e24dcca9e']
    });

    bluetoothDevice.addEventListener('gattserverdisconnected', handleUnexpectedDisconnect);

    const server = await bluetoothDevice.gatt.connect();
    const services = await server.getPrimaryServices();

    if (!services.length) {
      throw new Error('Layanan GATT tidak ditemukan pada perangkat.');
    }

    for (const service of services) {
      const characteristics = await service.getCharacteristics();
      const writable = characteristics.find(
        (c) => c.properties.write || c.properties.writeWithoutResponse
      );
      if (writable) {
        bleCharacteristic = writable;
        break;
      }
    }

    if (!bleCharacteristic) {
      throw new Error('Characteristic tulis (TX) tidak ditemukan.');
    }

    isSimulationMode = false;
    simModeBtn.classList.remove('active');

    updateConnectionUI(true, bluetoothDevice.name || 'BLE Robot');
    showToast(`Berhasil terhubung ke ${bluetoothDevice.name || 'perangkat Bluetooth'}.`);
  } catch (error) {
    updateConnectionUI(false);
    if (error.name !== 'NotFoundError') {
      showToast(`Gagal menghubungkan: ${error.message}`, true);
    }
  }
}

// Memutuskan Koneksi
function disconnectBluetooth() {
  if (isSimulationMode) {
    isSimulationMode = false;
    simModeBtn.classList.remove('active');
    updateConnectionUI(false);
    showToast('Mode simulasi dinonaktifkan.');
    return;
  }

  if (bluetoothDevice && bluetoothDevice.gatt.connected) {
    bluetoothDevice.gatt.disconnect();
  }
  bleCharacteristic = null;
  updateConnectionUI(false);
  showToast('Koneksi Bluetooth diputuskan.');
}

// Penanganan Saat Koneksi Terputus Tiba-Tiba
function handleUnexpectedDisconnect() {
  bleCharacteristic = null;
  updateConnectionUI(false);
  lastCommandEl.textContent = 'S (Auto-Stop: Koneksi Terputus)';
  showToast('Peringatan: Koneksi Bluetooth terputus! Robot dihentikan.', true);
}

// Toggle Mode Simulasi
function toggleSimulationMode() {
  isSimulationMode = !isSimulationMode;
  simModeBtn.classList.toggle('active', isSimulationMode);

  if (isSimulationMode) {
    updateConnectionUI(true, 'Simulasi Virtual');
    showToast('Mode Simulasi aktif! Tombol & keybind sekarang dapat diuji.');
  } else {
    updateConnectionUI(false);
    showToast('Mode Simulasi dimatikan.');
  }
}

// Mengirim Perintah ke Mikrokontroler / Simulasi
async function sendCommand(cmd) {
  const button = controlButtons[cmd];
  const label = button ? button.dataset.label : cmd;

  // PERBAIKAN: Validasi menggunakan koneksi ATAU mode simulasi yang aktif
  if (!isConnected && !isSimulationMode) {
    showToast('Error: Aktifkan "Mode Simulasi" atau Hubungkan Bluetooth terlebih dahulu!', true);
    return;
  }

  try {
    if (isSimulationMode || !bleCharacteristic) {
      // Jika mode simulasi aktif, langsung tampilkan di layar tanpa error
      lastCommandEl.textContent = `${label} [Simulasi]`;
      return;
    }

    const encoder = new TextEncoder();
    const data = encoder.encode(cmd);

    if (bleCharacteristic.properties.writeWithoutResponse) {
      await bleCharacteristic.writeValueWithoutResponse(data);
    } else {
      await bleCharacteristic.writeValue(data);
    }

    lastCommandEl.textContent = label;
  } catch (error) {
    showToast(`Gagal mengirim perintah (${cmd}): ${error.message}`, true);
  }
}

// Event Listener Tombol Koneksi & Simulasi
connectBtn.addEventListener('click', connectBluetooth);
disconnectBtn.addEventListener('click', disconnectBluetooth);
simModeBtn.addEventListener('click', toggleSimulationMode);

// Event Listener Tombol Navigasi (Klik & Sentuh)
Object.entries(controlButtons).forEach(([cmd, btn]) => {
  if (btn) {
    btn.addEventListener('click', () => sendCommand(cmd));
  }
});

// Event Listener Keybind Keyboard
window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  const cmd = keyMap[key];

  if (!cmd) return;

  event.preventDefault();

  if (activeKeys.has(key)) return;
  activeKeys.add(key);

  const targetBtn = controlButtons[cmd];
  if (targetBtn) {
    targetBtn.classList.add('is-active');
  }

  sendCommand(cmd);
});

window.addEventListener('keyup', (event) => {
  const key = event.key.toLowerCase();
  const cmd = keyMap[key];

  if (!cmd) return;

  activeKeys.delete(key);

  const targetBtn = controlButtons[cmd];
  if (targetBtn) {
    targetBtn.classList.remove('is-active');
  }
});