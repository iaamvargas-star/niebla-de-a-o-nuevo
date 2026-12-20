import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;

const supabase =
  SUPABASE_URL && SUPABASE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_KEY, {
        auth: { persistSession: false },
      })
    : null;

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function getClientIp(request) {
  const headers = request.headers;
  const candidates = [
    headers.get("x-nf-client-connection-ip"),
    headers.get("cf-connecting-ip"),
    headers.get("x-real-ip"),
    headers.get("x-forwarded-for"),
  ];

  for (const raw of candidates) {
    if (!raw) continue;
    const ip = raw.split(",")[0].trim();
    if (ip) return ip;
  }
  return null;
}

export default async (request) => {
  if (request.method !== "POST") {
    return jsonResponse(405, { error: "Método no permitido." });
  }

  if (!supabase) {
    return jsonResponse(500, {
      error: "Faltan variables de entorno de Supabase en Netlify.",
    });
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return jsonResponse(400, { error: "JSON inválido." });
  }

  const role = String(payload?.role || "").trim();
  const discord = String(payload?.discord || "").trim();
  const dbd_id = String(payload?.dbd_id || "").trim();
  const region = String(payload?.region || "").trim();
  const hours = String(payload?.hours || "").trim();
  const notes = String(payload?.notes || "").trim();

  if (!role || !discord || !dbd_id) {
    return jsonResponse(400, {
      error: "Completa rol, Discord y ID de Dead by Daylight.",
    });
  }

  const ip = getClientIp(request);

  if (ip) {
    const { data: existingIp, error: ipCheckError } = await supabase
      .from("tournament_players")
      .select("id")
      .eq("ip", ip)
      .limit(1);

    if (ipCheckError) {
      return jsonResponse(500, { error: "Error verificando registro previo." });
    }

    if (existingIp && existingIp.length > 0) {
      return jsonResponse(409, {
        error: "Ya existe una inscripción registrada desde esta conexión.",
      });
    }
  }

  const row = {
    role,
    discord,
    dbd_id,
    region: region || null,
    hours: hours || null,
    notes: notes || null,
    ip,
  };

  const { data, error } = await supabase
    .from("tournament_players")
    .insert(row)
    .select("id, role, discord, dbd_id")
    .single();

  if (error) {
    if (error.code === "23505") {
      return jsonResponse(409, {
        error: "Ese Discord, ID o conexión ya está inscrito.",
      });
    }
    return jsonResponse(500, {
      error: "No se pudo guardar la inscripción.",
      details: error.message,
    });
  }

  return jsonResponse(200, { ok: true, player: data });
};