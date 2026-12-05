const http = require('node:http');

// This is the only surface published by the development tunnel.
module.exports = function createCallbackServer({ backendPort }) {
  const server = http.createServer((req, res) => {
    const respond = (status, body) => {
      if (!res.headersSent) res.writeHead(status, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
      res.end(body);
    };
    if (req.method !== 'POST' || req.url !== '/payment/payhere/notify') {
      req.resume(); return respond(404, 'Not found');
    }
    if (!/^application\/x-www-form-urlencoded(?:\s*;|$)/i.test(req.headers['content-type'] || '')) {
      req.resume(); return respond(415, 'Form encoding required');
    }
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > 16384) {
        chunks.length = 0;
        if (!res.writableEnded) respond(413, 'Notification too large');
      } else if (!res.writableEnded) chunks.push(chunk);
    });
    req.on('end', () => {
      if (res.writableEnded) return;
      const body = Buffer.concat(chunks);
      const upstream = http.request({
        hostname: '127.0.0.1', port: backendPort, method: 'POST', path: '/payment/payhere/notify',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': body.length },
        timeout: 10000
      }, response => {
        // Relay only the outcome, never backend headers or diagnostic bodies.
        response.resume();
        response.on('end', () => respond(response.statusCode || 502, response.statusCode === 200 ? 'OK' : 'Notification rejected'));
        response.on('error', () => respond(502, 'Backend unavailable'));
      });
      upstream.on('timeout', () => upstream.destroy());
      upstream.on('error', () => respond(502, 'Backend unavailable'));
      res.on('close', () => { if (!res.writableEnded) upstream.destroy(); });
      upstream.end(body);
    });
    req.on('error', () => { if (!res.writableEnded) respond(400, 'Invalid request'); });
  });
  server.headersTimeout = 10000;
  server.requestTimeout = 15000;
  server.setTimeout(15000, socket => socket.destroy());
  return server;
};
