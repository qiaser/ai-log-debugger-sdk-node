// ai-log-debugger-sdk — index.js
//
// Kaam sirf itna hai: app ke andar errors pakarna aur backend
// (/api/errors/report) ko report karna. Koi AI analysis, koi log-file
// watching, koi extra feature yahan nahi — wo sab backend/agent ka kaam hai.

const http = require('http');
const https = require('https');
const { URL } = require('url');

const VALID_SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

const config = {
  apiToken: null,
  endpoint: null,
  retryDelayMs: 500, // internal — tests override this to run fast
};

// Hum apne lagaye hooks ka reference rakhte hain taake dobara init() call
// hone par duplicate listeners na lagen, aur taake tests unhe safely hata sakein.
let hooksInstalled = false;
let uncaughtHandler = null;
let rejectionHandler = null;

/**
 * SDK ko initialize karta hai aur process-level error hooks laga deta hai.
 * @param {{apiToken: string, endpoint?: string}} options
 */
function init(options = {}) {
  if (!options || !options.apiToken) {
    throw new Error('[ai-log-debugger-sdk] init() requires an apiToken');
  }

  config.apiToken = options.apiToken;
  config.endpoint = options.endpoint || 'https://your-backend.com/api/errors/report';

  if (hooksInstalled) {
    // init() dobara call hui — config update ho gayi, lekin hooks dobara nahi lagayenge
    return;
  }

  uncaughtHandler = (err) => {
    captureError(err, { severity: 'HIGH' }).catch(() => {});
  };
  rejectionHandler = (reason) => {
    const err = reason instanceof Error ? reason : new Error(String(reason));
    captureError(err, { severity: 'MEDIUM' }).catch(() => {});
  };

  process.on('uncaughtException', uncaughtHandler);
  process.on('unhandledRejection', rejectionHandler);
  hooksInstalled = true;

  console.log('[ai-log-debugger-sdk] initialized');
}

function normalizeSeverity(severity) {
  if (!severity) return 'MEDIUM';
  const upper = String(severity).toUpperCase();
  return VALID_SEVERITIES.includes(upper) ? upper : 'MEDIUM';
}

/**
 * Kisi bhi error ko manually capture aur backend ko report karta hai.
 * @param {Error|any} err
 * @param {{severity?: 'LOW'|'MEDIUM'|'HIGH'|'CRITICAL'}} [options]
 * @returns {Promise<void>}
 */
function captureError(err, options = {}) {
  if (!config.apiToken || !config.endpoint) {
    console.warn('[ai-log-debugger-sdk] captureError() called before init() — skipping');
    return Promise.resolve();
  }

  const message = err && err.message ? err.message : String(err);
  const payload = {
    api_token: config.apiToken,
    error_text: message,
    ai_fix: 'Analyzing...',
    severity: normalizeSeverity(options.severity),
  };

  return sendToBackend(payload);
}

// HTTP POST — backend ko bhejta hai. Ek retry with short delay agar network fail ho.
// Kabhi bhi throw nahi karta — SDK ki wajah se host app kabhi crash/slow nahi honi chahiye.
function sendToBackend(payload, attempt = 1) {
  return new Promise((resolve) => {
    let url;
    try {
      url = new URL(config.endpoint);
    } catch {
      console.warn('[ai-log-debugger-sdk] invalid endpoint URL — skipping report');
      return resolve();
    }

    const client = url.protocol === 'http:' ? http : https;
    const data = JSON.stringify(payload);

    const req = client.request(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(data),
          Authorization: `Bearer ${config.apiToken}`,
        },
      },
      (res) => {
        res.on('data', () => {}); // response drain karo, hume body nahi chahiye
        res.on('end', () => resolve());
      }
    );

    req.on('error', (err) => {
      if (attempt < 2) {
        setTimeout(() => {
          sendToBackend(payload, attempt + 1).then(resolve);
        }, config.retryDelayMs);
      } else {
        console.warn(`[ai-log-debugger-sdk] failed to report error after retry: ${err.message}`);
        resolve();
      }
    });

    req.write(data);
    req.end();
  });
}

/**
 * Express middleware — request-level errors automatically capture karta hai.
 * Use: app.use(debuggerSdk.expressErrorHandler())  — sabse aakhir mein lagayein.
 */
function expressErrorHandler() {
  return function (err, req, res, next) {
    captureError(err, { severity: 'HIGH' }).catch(() => {});
    next(err);
  };
}

module.exports = { init, captureError, expressErrorHandler };

// ── Sirf testing ke liye — production usage isay ignore kare ──
module.exports._resetForTests = function () {
  if (uncaughtHandler) process.removeListener('uncaughtException', uncaughtHandler);
  if (rejectionHandler) process.removeListener('unhandledRejection', rejectionHandler);
  uncaughtHandler = null;
  rejectionHandler = null;
  hooksInstalled = false;
  config.apiToken = null;
  config.endpoint = null;
  config.retryDelayMs = 500;
};
module.exports._setRetryDelayForTests = function (ms) {
  config.retryDelayMs = ms;
};
module.exports._isInitializedForTests = function () {
  return hooksInstalled;
};
