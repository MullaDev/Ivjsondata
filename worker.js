import data from "./netproisv.json";

const MAX_BODY_BYTES = 4096;
const MAX_ONLINE_MS = 7 * 24 * 60 * 60 * 1000;

function jsonResponse(body, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function isCounter(value, max = Number.MAX_SAFE_INTEGER) {
  return Number.isSafeInteger(value) && value >= 0 && value <= max;
}

function validText(value, maxLength) {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= maxLength &&
    !/[\u0000-\u001f\u007f]/.test(value)
  );
}

async function readJsonBody(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;

  const chunks = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

function validUsageBatch(body) {
  return (
    body !== null &&
    typeof body === "object" &&
    !Array.isArray(body) &&
    validText(body.batch_id, 128) &&
    /^[A-Za-z0-9._:-]+$/.test(body.batch_id) &&
    validText(body.tweak_id, 128) &&
    /^[A-Za-z0-9._:-]+$/.test(body.tweak_id) &&
    validText(body.tweak_name, 160) &&
    isCounter(body.online_ms, MAX_ONLINE_MS) &&
    isCounter(body.download_bytes) &&
    isCounter(body.upload_bytes) &&
    isCounter(body.sessions, 10000)
  );
}

async function getUsage(db) {
  const result = await db
    .prepare(
      `SELECT tweak_id, tweak_name,
              SUM(online_ms) AS online_ms,
              SUM(download_bytes) AS download_bytes,
              SUM(upload_bytes) AS upload_bytes,
              SUM(sessions) AS sessions
       FROM usage_events
       GROUP BY tweak_id, tweak_name
       ORDER BY tweak_id`,
    )
    .all();
  return result.results;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if ((url.pathname === "/" || url.pathname === "") && request.method === "GET") {
      if (!env.USAGE_DB) return jsonResponse(data);

      try {
        return jsonResponse({ ...data, tweak_usage: await getUsage(env.USAGE_DB) });
      } catch (error) {
        console.error("Unable to read usage data", error);
        return jsonResponse({ error: "Unable to read usage data" }, 500);
      }
    }

    if (url.pathname !== "/usage") {
      return jsonResponse({ error: "Not found" }, 404);
    }

    if (request.method === "GET") {
      if (!env.USAGE_DB) {
        return jsonResponse({ error: "Usage storage is not configured" }, 503);
      }

      try {
        return jsonResponse({ tweak_usage: await getUsage(env.USAGE_DB) });
      } catch (error) {
        console.error("Unable to read usage data", error);
        return jsonResponse({ error: "Unable to read usage data" }, 500);
      }
    }

    if (request.method !== "POST") {
      return jsonResponse({ error: "Method not allowed" }, 405);
    }

    if (!env.USAGE_DB) {
      return jsonResponse({ error: "Usage storage is not configured" }, 503);
    }

    const contentType = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
    if (contentType !== "application/json") {
      return jsonResponse({ error: "Content-Type must be application/json" }, 415);
    }

    const body = await readJsonBody(request);
    if (!validUsageBatch(body)) {
      return jsonResponse({ error: "Invalid usage batch" }, 400);
    }

    try {
      const result = await env.USAGE_DB
        .prepare(
          `INSERT INTO usage_events
             (batch_id, tweak_id, tweak_name, online_ms, download_bytes, upload_bytes, sessions)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(batch_id) DO NOTHING`,
        )
        .bind(
          body.batch_id,
          body.tweak_id,
          body.tweak_name,
          body.online_ms,
          body.download_bytes,
          body.upload_bytes,
          body.sessions,
        )
        .run();

      const duplicate = result.meta?.changes === 0;
      return jsonResponse({ ok: true, duplicate });
    } catch (error) {
      console.error("Unable to store usage batch", error);
      return jsonResponse({ error: "Unable to store usage batch" }, 500);
    }
  },
};
