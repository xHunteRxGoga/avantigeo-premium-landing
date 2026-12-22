const ALLOWED_ORIGINS = [
  "https://xhunterxgoga.github.io",
  "http://127.0.0.1:8765",
  "http://localhost:8765",
];

const SERVICES = new Set([
  "Бурение скважины",
  "Малогабаритное бурение",
  "Обустройство скважины",
  "Водоочистка",
  "Монтаж септика",
  "Комплекс под ключ",
]);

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

function normalizePhone(value) {
  let digits = String(value || "").replace(/\D/g, "");
  if (digits.length === 11 && (digits.startsWith("7") || digits.startsWith("8"))) {
    digits = digits.slice(1);
  }
  if (digits.length !== 10) return "";
  return "+7" + digits;
}

function isRealPhone(phone) {
  const digits = phone.replace(/\D/g, "").slice(-10);
  if (!/^[3489]\d{9}$/.test(digits)) return false;
  if (/^(\d)\1{9}$/.test(digits)) return false;
  if (new Set(digits).size < 3) return false;
  if (digits === "1234567890" || digits === "9876543210" || digits === "0123456789") return false;
  if (/^(\d)\1{6,}/.test(digits)) return false;
  return true;
}

async function readLeads(env) {
  const listed = await env.LEADS.list({ prefix: "lead:" });
  const leads = [];
  for (const key of listed.keys) {
    const item = await env.LEADS.get(key.name, "json");
    if (item) leads.push(item);
  }
  leads.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return leads;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const url = new URL(request.url);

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

    if (url.pathname === "/admin/leads") {
      const password = clean(body.password, 80);
      if (!password || password !== env.ADMIN_PASSWORD) {
        return json({ ok: false, error: "auth" }, 401, origin);
      }
      const leads = await readLeads(env);
      return json({ ok: true, leads }, 200, origin);
    }

    if (clean(body.company, 80)) {
      return json({ ok: true }, 200, origin);
    }

    const name = clean(body.name, 80);
    const phone = normalizePhone(body.phone);
    const service = clean(body.service, 80);

    if (name.length < 2 || !isRealPhone(phone) || !SERVICES.has(service)) {
      return json({ ok: false, error: "fields" }, 400, origin);
    }

    const lead = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      name,
      phone,
      service,
    };

    await env.LEADS.put("lead:" + lead.createdAt + ":" + lead.id, JSON.stringify(lead));

    const text = [
      "Новая заявка с сайта AvantiGeo",
      "Имя: " + name,
      "Телефон: " + phone,
      "Услуга: " + service,
    ].join("\n");

    const chatIds = String(env.TELEGRAM_CHAT_ID || "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean);

    let telegramOk = chatIds.length > 0;
    for (const chatId of chatIds) {
      try {
        const telegramResponse = await fetch(
          "https://api.telegram.org/bot" + env.TELEGRAM_BOT_TOKEN + "/sendMessage",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: chatId,
              text,
            }),
          }
        );
        const telegramResult = await telegramResponse.json();
        if (!telegramResponse.ok || !telegramResult.ok) telegramOk = false;
      } catch {
        telegramOk = false;
      }
    }

    return json({ ok: true, telegram: telegramOk }, 200, origin);
  },
};
