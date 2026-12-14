/**
 * Nam Thắng Group — Enterprise Device Guard Client Engine (v1.0.0)
 * WebCrypto ECDSA P-256 (extractable: false) + Hardware Fingerprint + Incognito Detection
 */
(function (global) {
  'use strict';

  var DB_NAME = 'nt_device_security_v1';
  var STORE_NAME = 'device_identity';
  var RECORD_KEY = 'primary_device_key_v1';
  var FALLBACK_LS_KEY = 'nt_device_fallback_v1';
  var BACKUP_DEVICE_ID_KEY = 'nt_device_id_backup_v1';
  var BACKUP_DEVICE_COOKIE = 'nt_device_id_v1';

  function readBackupDeviceId() {
    try {
      if (global.localStorage) {
        var lsId = global.localStorage.getItem(BACKUP_DEVICE_ID_KEY);
        if (lsId && /^nt[df]_[a-f0-9]{16,64}$/i.test(lsId.trim())) {
          return lsId.trim();
        }
      }
    } catch (e) {}
    try {
      if (typeof document !== 'undefined' && document.cookie) {
        var parts = document.cookie.split(';');
        for (var i = 0; i < parts.length; i++) {
          var kv = parts[i].trim();
          if (kv.indexOf(BACKUP_DEVICE_COOKIE + '=') === 0) {
            var val = decodeURIComponent(kv.slice(BACKUP_DEVICE_COOKIE.length + 1)).trim();
            if (/^nt[df]_[a-f0-9]{16,64}$/i.test(val)) {
              return val;
            }
          }
        }
      }
    } catch (e) {}
    return '';
  }

  function writeBackupDeviceId(deviceId) {
    if (!deviceId) return;
    try {
      if (global.localStorage) {
        global.localStorage.setItem(BACKUP_DEVICE_ID_KEY, deviceId);
      }
    } catch (e) {}
    try {
      if (typeof document !== 'undefined') {
        document.cookie =
          BACKUP_DEVICE_COOKIE +
          '=' +
          encodeURIComponent(deviceId) +
          '; path=/; max-age=315360000; SameSite=Lax';
      }
    } catch (e) {}
  }

  function bufToBase64(buffer) {
    var bytes = new Uint8Array(buffer);
    var binary = '';
    for (var i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }

  function bufToHex(buffer) {
    var bytes = new Uint8Array(buffer);
    var hex = '';
    for (var i = 0; i < bytes.byteLength; i++) {
      hex += bytes[i].toString(16).padStart(2, '0');
    }
    return hex;
  }

  // Pure JS SHA-256 fallback when crypto.subtle is unavailable (plain HTTP)
  function sha256PureHex(ascii) {
    function rightRotate(value, amount) {
      return (value >>> amount) | (value << (32 - amount));
    }
    var mathPow = Math.pow;
    var maxWord = mathPow(2, 32);
    var lengthProperty = 'length';
    var i, j;
    var result = '';
    var words = [];
    var asciiBitLength = ascii[lengthProperty] * 8;
    var hash = [];
    var k = [];
    var primeCounter = 0;
    var isComposite = {};
    for (var candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (i = 0; i < 313; i += candidate) {
          isComposite[i] = candidate;
        }
        hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
      }
    }
    ascii += '\x80';
    while ((ascii[lengthProperty] % 64) - 56) ascii += '\x00';
    for (i = 0; i < ascii[lengthProperty]; i++) {
      j = ascii.charCodeAt(i);
      if (j >> 8) return '';
      words[i >> 2] |= j << (((3 - i) % 4) * 8);
    }
    words[words[lengthProperty]] = (asciiBitLength / maxWord) | 0;
    words[words[lengthProperty]] = asciiBitLength;
    for (j = 0; j < words[lengthProperty]; ) {
      var w = words.slice(j, (j += 16));
      var oldHash = hash;
      hash = hash.slice(0, 8);
      for (i = 0; i < 64; i++) {
        var i2 = i + j;
        var w15 = w[i - 15],
          w2 = w[i - 2];
        var a = hash[0],
          e = hash[4];
        var temp1 =
          hash[7] +
          (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
          ((e & hash[5]) ^ (~e & hash[6])) +
          k[i] +
          (w[i] =
            i < 16
              ? w[i]
              : (w[i - 16] +
                  (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                  w[i - 7] +
                  (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
                0);
        var temp2 =
          (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
          ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(temp1 + temp2) | 0].concat(hash);
        hash[4] = (hash[4] + temp1) | 0;
      }
      for (i = 0; i < 8; i++) {
        hash[i] = (hash[i] + oldHash[i]) | 0;
      }
    }
    for (i = 0; i < 8; i++) {
      for (j = 3; j + 1; j--) {
        var b = (hash[i] >> (j * 8)) & 255;
        result += (b < 16 ? 0 : '') + b.toString(16);
      }
    }
    return result;
  }

  async function sha256Hex(str) {
    var utf8 = unescape(encodeURIComponent(str));
    if (global.crypto && global.crypto.subtle) {
      var data = new TextEncoder().encode(str);
      var digest = await global.crypto.subtle.digest('SHA-256', data);
      return bufToHex(digest);
    }
    return sha256PureHex(utf8);
  }

  function randomHex(bytesLen) {
    var arr = new Uint8Array(bytesLen);
    if (global.crypto && global.crypto.getRandomValues) {
      global.crypto.getRandomValues(arr);
    } else {
      for (var i = 0; i < bytesLen; i++) arr[i] = Math.floor(Math.random() * 256);
    }
    return bufToHex(arr.buffer);
  }

  function openIdb() {
    return new Promise(function (resolve, reject) {
      if (!global.indexedDB) {
        return reject(new Error('IndexedDB unavailable'));
      }
      var req = global.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = function (ev) {
        resolve(ev.target.result);
      };
      req.onerror = function () {
        reject(req.error || new Error('IndexedDB open failed'));
      };
    });
  }

  function idbGet(db, key) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE_NAME, 'readonly');
      var store = tx.objectStore(STORE_NAME);
      var req = store.get(key);
      req.onsuccess = function () {
        resolve(req.result || null);
      };
      req.onerror = function () {
        reject(req.error);
      };
    });
  }

  function idbPut(db, key, val) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE_NAME, 'readwrite');
      var store = tx.objectStore(STORE_NAME);
      var req = store.put(val, key);
      req.onsuccess = function () {
        resolve(true);
      };
      req.onerror = function () {
        reject(req.error);
      };
    });
  }

  function getGpuInfo() {
    try {
      var canvas = document.createElement('canvas');
      var gl =
        canvas.getContext('webgl') ||
        canvas.getContext('experimental-webgl');
      if (!gl) return { vendor: 'Unknown', renderer: 'No WebGL' };
      var dbg = gl.getExtension('WEBGL_debug_renderer_info');
      var vendor = dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR);
      var renderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      return {
        vendor: String(vendor || 'Unknown').trim(),
        renderer: String(renderer || 'Unknown').trim(),
      };
    } catch (e) {
      return { vendor: 'Unknown', renderer: 'Blocked' };
    }
  }

  function getCanvasSignature() {
    try {
      var canvas = document.createElement('canvas');
      canvas.width = 220;
      canvas.height = 50;
      var ctx = canvas.getContext('2d');
      if (!ctx) return 'no-canvas';
      ctx.textBaseline = 'top';
      ctx.font = '14px Arial';
      ctx.fillStyle = '#2E7D32';
      ctx.fillRect(10, 5, 80, 22);
      ctx.fillStyle = '#0F172A';
      ctx.fillText('NamThangGroup-HW-v1', 12, 10);
      ctx.strokeStyle = '#8BC34A';
      ctx.arc(170, 25, 16, 0, Math.PI * 1.5, false);
      ctx.stroke();
      return canvas.toDataURL();
    } catch (e) {
      return 'canvas-err';
    }
  }

  function parseEnvDetails() {
    var ua = navigator.userAgent || '';
    var browser = 'Trình duyệt Web';
    if (/Edg\/([\d.]+)/.test(ua)) browser = 'Microsoft Edge ' + RegExp.$1.split('.')[0];
    else if (/CocCocBrowser\/([\d.]+)/.test(ua) || /coc_coc_browser\/([\d.]+)/.test(ua))
      browser = 'Cốc Cốc ' + (RegExp.$1 || '').split('.')[0];
    else if (/OPR\/([\d.]+)/.test(ua)) browser = 'Opera ' + RegExp.$1.split('.')[0];
    else if (/Chrome\/([\d.]+)/.test(ua)) browser = 'Google Chrome ' + RegExp.$1.split('.')[0];
    else if (/Firefox\/([\d.]+)/.test(ua)) browser = 'Firefox ' + RegExp.$1.split('.')[0];
    else if (/Version\/([\d.]+).*Safari/.test(ua)) browser = 'Safari ' + RegExp.$1.split('.')[0];

    var os = 'Hệ điều hành khác';
    var shortDev = 'Thiết bị';
    if (/Windows NT 10\.0/.test(ua)) {
      os = 'Windows 10/11';
      shortDev = 'Máy tính Windows';
    } else if (/Windows NT/.test(ua)) {
      os = 'Windows';
      shortDev = 'Máy tính Windows';
    } else if (/Android ([\d.]+)/.test(ua)) {
      os = 'Android ' + RegExp.$1;
      shortDev = 'Điện thoại Android';
    } else if (/iPhone|iPad|iPod/.test(ua)) {
      os = 'iOS / iPadOS';
      shortDev = /iPad/.test(ua) ? 'iPad' : 'iPhone';
    } else if (/Mac OS X ([\d_]+)/.test(ua)) {
      os = 'macOS ' + RegExp.$1.replace(/_/g, '.');
      shortDev = 'Máy Mac';
    } else if (/Linux/.test(ua)) {
      os = 'Linux';
      shortDev = 'Máy tính Linux';
    }

    var cores = navigator.hardwareConcurrency || 0;
    var ram = navigator.deviceMemory || 0;
    var specs = [];
    if (cores) specs.push(cores + ' nhân CPU');
    if (ram) specs.push(ram + 'GB RAM');
    var deviceName = shortDev + ' — ' + browser + (specs.length ? ' (' + specs.join(', ') + ')' : '');

    var screenInfo =
      (global.screen ? global.screen.width + 'x' + global.screen.height : '0x0') +
      ' (' +
      (global.screen ? global.screen.colorDepth : 24) +
      '-bit)';

    return {
      browserInfo: browser,
      osInfo: os,
      deviceName: deviceName,
      screenInfo: screenInfo,
      cores: cores,
      ram: ram,
      platform: navigator.platform || '',
      colorDepth: global.screen ? global.screen.colorDepth || 24 : 24,
      timezone:
        (global.Intl &&
          Intl.DateTimeFormat &&
          Intl.DateTimeFormat().resolvedOptions().timeZone) ||
        'Asia/Ho_Chi_Minh',
    };
  }

  async function detectIncognito() {
    try {
      if (navigator.storage && navigator.storage.estimate) {
        var est = await navigator.storage.estimate();
        var quota = est && typeof est.quota === 'number' ? est.quota : 0;
        // In Chrome / Edge / Brave Incognito, quota is RAM-based and typically < 350MB
        // whereas normal browser profiles on desktop/phones allocate multiple GBs.
        var heapLimit =
          global.performance &&
          global.performance.memory &&
          global.performance.memory.jsHeapSizeLimit
            ? global.performance.memory.jsHeapSizeLimit
            : 0;
        if (quota > 0 && quota < 130 * 1024 * 1024) {
          return true;
        }
        if (quota > 0 && heapLimit > 1024 * 1024 * 1024 && quota < 380 * 1024 * 1024) {
          return true;
        }
      }
    } catch (e) {}
    return false;
  }

  async function getOrCreateIdentity() {
    if (global.crypto && global.crypto.subtle) {
      try {
        var db = await openIdb();
        var existing = await idbGet(db, RECORD_KEY);
        if (
          existing &&
          existing.deviceId &&
          existing.privateKey &&
          existing.publicKeySpki &&
          existing.keyMode === 'WEBCRYPTO'
        ) {
          writeBackupDeviceId(existing.deviceId);
          return existing;
        }

        var keyPair = await global.crypto.subtle.generateKey(
          { name: 'ECDSA', namedCurve: 'P-256' },
          false, // extractable: false -> Private key CANNOT be exported
          ['sign', 'verify']
        );
        var spkiBuf = await global.crypto.subtle.exportKey('spki', keyPair.publicKey);
        var preservedId = readBackupDeviceId();
        var nextDeviceId = preservedId || 'ntd_' + randomHex(16);
        var record = {
          deviceId: nextDeviceId,
          keyMode: 'WEBCRYPTO',
          privateKey: keyPair.privateKey,
          publicKeySpki: bufToBase64(spkiBuf),
          createdAt: new Date().toISOString(),
        };
        await idbPut(db, RECORD_KEY, record);
        writeBackupDeviceId(nextDeviceId);
        return record;
      } catch (e) {
        // Fallback if IndexedDB or WebCrypto blocked
      }
    }

    // Fallback Token mode (e.g. plain HTTP internal IP)
    var savedRaw = null;
    try {
      savedRaw = global.localStorage.getItem(FALLBACK_LS_KEY);
    } catch (e) {}
    if (savedRaw) {
      try {
        var parsed = JSON.parse(savedRaw);
        if (parsed && parsed.deviceId && parsed.secretToken) {
          writeBackupDeviceId(parsed.deviceId);
          return {
            deviceId: parsed.deviceId,
            keyMode: 'FALLBACK_TOKEN',
            secretToken: parsed.secretToken,
            publicKeySpki: parsed.tokenHash,
          };
        }
      } catch (e) {}
    }

    var secretToken = randomHex(32);
    var tokenHash = await sha256Hex('NT_FALLBACK_COMMIT:' + secretToken);
    var fbDeviceId = readBackupDeviceId() || 'ntf_' + randomHex(16);
    var fb = {
      deviceId: fbDeviceId,
      keyMode: 'FALLBACK_TOKEN',
      secretToken: secretToken,
      tokenHash: tokenHash,
    };
    try {
      global.localStorage.setItem(FALLBACK_LS_KEY, JSON.stringify(fb));
    } catch (e) {}
    writeBackupDeviceId(fbDeviceId);
    return {
      deviceId: fb.deviceId,
      keyMode: 'FALLBACK_TOKEN',
      secretToken: fb.secretToken,
      publicKeySpki: fb.tokenHash,
    };
  }

  async function prepareLoginPayload(username) {
    var cleanUser = String(username || '').trim().toLowerCase();
    var env = parseEnvDetails();
    var gpu = getGpuInfo();

    // Chỉ băm các thuộc tính cố định của phần cứng máy (lược bỏ colorDepth/canvas/GPU renderer dễ đổi khi cắm màn hình rời)
    var hwRaw = [
      String(env.cores),
      String(env.ram),
      env.platform,
      env.timezone,
    ].join('|');
    var hwFingerprint = await sha256Hex(hwRaw);

    var isIncognito = await detectIncognito();
    var identity = await getOrCreateIdentity();
    var timestamp = Math.floor(Date.now() / 1000);
    var msgToSign = [identity.deviceId, cleanUser, String(timestamp), hwFingerprint].join('|');

    var signature = '';
    if (identity.keyMode === 'WEBCRYPTO' && identity.privateKey && global.crypto && global.crypto.subtle) {
      var msgBytes = new TextEncoder().encode(msgToSign);
      var sigBuf = await global.crypto.subtle.sign(
        { name: 'ECDSA', hash: { name: 'SHA-256' } },
        identity.privateKey,
        msgBytes
      );
      signature = bufToBase64(sigBuf);
    } else {
      signature = await sha256Hex((identity.publicKeySpki || '') + '|' + msgToSign);
    }

    return {
      device_id: identity.deviceId,
      key_mode: identity.keyMode,
      public_key: identity.publicKeySpki || '',
      signature: signature,
      timestamp: timestamp,
      is_incognito: isIncognito,
      hw_fingerprint: hwFingerprint,
      device_name: env.deviceName,
      browser_info: env.browserInfo,
      os_info: env.osInfo,
      gpu_info: gpu.vendor + ' — ' + gpu.renderer,
      screen_info: env.screenInfo,
    };
  }

  global.NTDeviceGuard = {
    prepareLoginPayload: prepareLoginPayload,
  };
})(typeof window !== 'undefined' ? window : globalThis);
