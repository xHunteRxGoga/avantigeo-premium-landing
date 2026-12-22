const ALLOWED_ORIGINS = [
  "https://xhunterxgoga.github.io",
  "http://127.0.0.1:8765",
  "http://localhost:8765",
];

function corsHeaders(origin) {
  const allowOrigin = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function json(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...corsHeaders(origin),
    },
  });
}

function clean(value, max) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    if (request.method !== "POST") {
      return json({ ok: false, error: "method" }, 405, origin);
    }

    if (origin && !ALLOWED_ORIGINS.includes(origin)) {
      return json({ ok: false, error: "origin" }, 403, origin);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ ok: false, error: "json" }, 400, origin);
    }

    if (clean(body.company, 80)) {
      return json({ ok: true }, 200, origin);
    }

    const name = clean(body.name, 80);
    const phone = clean(body.phone, 40);
    const service = clean(body.service, 80);

    if (name.length < 2 || phone.replace(/\D/g, "").length < 10) {
      return json({ ok: false, error: "fields" }, 400, origin);
    }

    const text = [
      "Новая заявка с сайта AvantiGeo",
      "Имя: " + name,
      "Телефон: " + phone,
      "Услуга: " + (service || "не указана"),
    ].join("\n");

    const telegramResponse = await fetch(
      "https://api.telegram.org/bot" + env.TELEGRAM_BOT_TOKEN + "/sendMessage",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: env.TELEGRAM_CHAT_ID,
          text,
        }),
      }
    );

    const telegramResult = await telegramResponse.json();
    if (!telegramResponse.ok || !telegramResult.ok) {
      return json({ ok: false, error: "telegram" }, 502, origin);
    }

    return json({ ok: true }, 200, origin);
  },
};
