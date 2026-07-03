# ai-log-debugger-sdk

Node.js SDK jo tumhari app ke andar baithi rehti hai — jab bhi koi uncaught
error ya unhandled promise rejection aaye, khud pakar leti hai aur tumhare
AI Log Debugger backend ko report kar deti hai. Developer ko manually kuch
likhna nahi parta.

## Install

```bash
npm install ai-log-debugger-sdk
```

(Abhi tak local package hai — publish hone se pehle `npm link` ya
relative path se install karo.)

## Basic Usage

```js
const debuggerSdk = require('ai-log-debugger-sdk');

debuggerSdk.init({
  apiToken: 'your-api-token',   // signup/login response se milta hai
  endpoint: 'https://your-backend.com/api/errors/report',
});

// Bas! Ab har uncaught error/rejection automatically backend ko chali jayegi.
```

`endpoint` na do to default `https://your-backend.com/api/errors/report`
use hoga — ise apne real backend URL se replace karna zaroori hai.

## Manual Error Capture

Kabhi kabhi tum khud chahte ho ke koi specific error report ho (jaise
try/catch ke andar):

```js
try {
  riskyOperation();
} catch (err) {
  debuggerSdk.captureError(err); // default severity: MEDIUM
  // ya severity khud specify karo:
  debuggerSdk.captureError(err, { severity: 'CRITICAL' });
}
```

Valid severities: `LOW`, `MEDIUM`, `HIGH`, `CRITICAL` (kisi bhi case mein
de do, SDK khud uppercase kar dega; invalid value pe MEDIUM default hoga).

## Express Middleware

Request-level errors automatically pakarne ke liye, apni error-handling
chain ke SABSE AAKHIR mein lagao:

```js
const express = require('express');
const debuggerSdk = require('ai-log-debugger-sdk');

const app = express();
debuggerSdk.init({ apiToken: 'xxx', endpoint: 'https://your-backend.com/api/errors/report' });

// ... tumhari routes ...

app.use(debuggerSdk.expressErrorHandler()); // sabse aakhir mein
```

## Ye SDK kya NAHI karti (jaan bujh ke)

- Koi AI analysis khud nahi karti — `ai_fix` hamesha `"Analyzing..."` bhejti
  hai, backend khud AI fix generate karta hai.
- Koi log file watch nahi karti.
- Koi breadcrumbs, batching, ya context/tags abhi support nahi karte —
  future version mein aa sakte hain.

## Testing

```bash
npm test
```

Node.js ka built-in test runner (`node --test`) use hota hai — koi extra
dependency install nahi karni parti.
