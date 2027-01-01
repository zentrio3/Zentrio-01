/**
 * Lightweight Server-Sent Events (SSE) invalidation hub.
 * Emits ONLY topic names & timestamps (never sensitive payloads) so each client
 * immediately re-fetches its own RBAC-scoped API endpoint.
 */
const clients = new Set();
const isServerless = Boolean(process.env.VERCEL || process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME);

function sendEvent(res, eventName, data) {
  try {
    res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch {
    clients.delete(res);
  }
}

function subscribe(req, res) {
  // Serverless functions cannot hold persistent SSE connections across invocations;
  // return 204 so the client cleanly uses visibility-aware polling without hanging.
  if (isServerless) {
    return res.status(204).end();
  }
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-store, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }

  clients.add(res);
  sendEvent(res, 'connected', { ts: Date.now() });

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
      clients.delete(res);
    }
  }, 25000);
  if (typeof heartbeat.unref === 'function') heartbeat.unref();

  req.on('close', () => {
    clearInterval(heartbeat);
    clients.delete(res);
  });
}

function broadcast(topic) {
  if (!topic || clients.size === 0) return;
  const payload = { topic: String(topic), ts: Date.now() };
  for (const res of clients) {
    sendEvent(res, 'update', payload);
  }
}

module.exports = { subscribe, broadcast };
