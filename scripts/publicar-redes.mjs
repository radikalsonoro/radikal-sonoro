import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";

const ROOT = "https://radikalsonoro.es";
const API_VERSION = process.env.META_GRAPH_API_VERSION || "v27.0";
const TOKEN = process.env.META_ACCESS_TOKEN;
const PAGE_ID = process.env.META_PAGE_ID;
const IG_USER_ID = process.env.META_IG_USER_ID;
const EVENT_NAME = process.env.GITHUB_EVENT_NAME || "workflow_dispatch";
const BEFORE = process.env.GITHUB_EVENT_BEFORE;
const AFTER = process.env.GITHUB_SHA || "HEAD";
const STATE_PATH = "data/social-publicaciones.json";
const NEWS_MAX_AGE_DAYS = 7;

function gitFile(ref, file) {
  try {
    return execFileSync("git", ["show", `${ref}:${file}`], { encoding: "utf8" });
  } catch {
    return "[]";
  }
}

function parseJson(text, label) {
  try {
    const value = JSON.parse(text);
    if (!Array.isArray(value)) throw new Error("se esperaba una lista");
    return value;
  } catch (error) {
    throw new Error(`No se pudo leer ${label}: ${error.message}`);
  }
}

function keyFor(type, item) {
  const identity = item.url || [item.fecha, item.titulo || item.evento || item.artistas].join("|");
  return `${type}:${identity}`;
}

function absoluteUrl(value) {
  if (!value) return "";
  try {
    const url = new URL(value, ROOT);
    return url.protocol === "https:" ? url.toString() : "";
  } catch {
    return "";
  }
}

function madridToday() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());
  const part = name => parts.find(item => item.type === name)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function isValidDate(value) {
  return typeof value === "string" && /^\\d{4}-\\d{2}-\\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

function isEligible(type, item, today) {
  if (!isValidDate(item.fecha)) return false;
  if (type === "noticia") {
    const ageDays = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${item.fecha}T00:00:00Z`)) / 86400000;
    return ageDays >= 0 && ageDays <= NEWS_MAX_AGE_DAYS;
  }
  const city = String(item.ciudad || "").trim().toLocaleLowerCase("es");
  return item.fecha >= today && city === "madrid";
}

function captionFor(type, item) {
  if (type === "noticia") {
    return [
      `📰 ${item.titulo || "Nueva noticia"}`,
      item.resumen || "",
      `Lee la noticia: ${absoluteUrl(item.url)}`,
      `#RadikalSonoro #${String(item.categoria || "Punk").replace(/[^\\p{L}\\p{N}]+/gu, "")}`
    ].filter(Boolean).join("\\n\\n").slice(0, 2100);
  }
  const time = item.hora ? ` · ${item.hora}` : "";
  const place = [item.sala, item.ciudad].filter(Boolean).join(", ");
  return [
    `📍 ${item.evento || item.artistas || "Nuevo concierto"}`,
    [item.fecha + time, place].filter(Boolean).join(" · "),
    `Información y entradas: ${absoluteUrl(item.url)}`,
    "#RadikalSonoro #Conciertos #Punk #Hardcore"
  ].filter(Boolean).join("\\n\\n").slice(0, 2100);
}

async function graphPost(path, fields) {
  const url = new URL(`https://graph.facebook.com/${API_VERSION}/${path}`);
  const body = new URLSearchParams({ ...fields, access_token: TOKEN });
  const response = await fetch(url, { method: "POST", body });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.error) {
    throw new Error(data.error?.message || `Meta API respondió HTTP ${response.status}`);
  }
  return data;
}

async function publishFacebook(caption, imageUrl) {
  const result = await graphPost(`${PAGE_ID}/photos`, {
    url: imageUrl,
    caption,
    published: "true"
  });
  return result.id;
}

async function publishInstagram(caption, imageUrl) {
  const container = await graphPost(`${IG_USER_ID}/media`, {
    image_url: imageUrl,
    caption
  });
  if (!container.id) throw new Error("Instagram no devolvió el identificador de la imagen");

  let ready = false;
  for (let attempt = 0; attempt < 18; attempt++) {
    const statusUrl = new URL(`https://graph.facebook.com/${API_VERSION}/${container.id}`);
    statusUrl.search = new URLSearchParams({ fields: "status_code", access_token: TOKEN });
    const response = await fetch(statusUrl);
    const status = await response.json().catch(() => ({}));
    if (!response.ok || status.error) {
      throw new Error(status.error?.message || "No se pudo comprobar el estado de Instagram");
    }
    if (status.status_code === "FINISHED") {
      ready = true;
      break;
    }
    if (status.status_code === "ERROR" || status.status_code === "EXPIRED") {
      throw new Error(`Instagram no pudo procesar la imagen (${status.status_code})`);
    }
    await new Promise(resolve => setTimeout(resolve, 5000));
  }
  if (!ready) throw new Error("Instagram tardó demasiado en procesar la imagen");

  const published = await graphPost(`${IG_USER_ID}/media_publish`, {
    creation_id: container.id
  });
  return published.id || container.id;
}

async function main() {
  if (!TOKEN || !PAGE_ID || !IG_USER_ID) {
    throw new Error("Faltan secretos de Meta: META_ACCESS_TOKEN, META_PAGE_ID o META_IG_USER_ID.");
  }

  // Los lanzamientos manuales no deben volver a recorrer el histórico.
  const beforeRef = EVENT_NAME === "push" && BEFORE && !/^0+$/.test(BEFORE) ? BEFORE : AFTER;
  const oldNews = parseJson(gitFile(beforeRef, "data/noticias.json"), "noticias.json anterior");
  const oldEvents = parseJson(gitFile(beforeRef, "data/conciertos.json"), "conciertos.json anterior");
  const news = parseJson(gitFile(AFTER, "data/noticias.json"), "noticias.json actual");
  const events = parseJson(gitFile(AFTER, "data/conciertos.json"), "conciertos.json actual");

  let state = { items: {} };
  try {
    state = JSON.parse(await readFile(STATE_PATH, "utf8"));
    if (!state.items || typeof state.items !== "object") state.items = {};
  } catch {
    // El registro se crea en la primera ejecución.
  }

  const oldKeys = new Set([
    ...oldNews.map(item => keyFor("noticia", item)),
    ...oldEvents.map(item => keyFor("concierto", item))
  ]);
  const additions = [
    ...news.filter(item => !oldKeys.has(keyFor("noticia", item))).map(item => ({ type: "noticia", item })),
    ...events.filter(item => !oldKeys.has(keyFor("concierto", item))).map(item => ({ type: "concierto", item }))
  ];

  if (!additions.length) {
    console.log("No hay noticias ni conciertos nuevos en este cambio.");
    return;
  }

  const today = madridToday();
  const failures = [];
  for (const entry of additions) {
    const { type, item } = entry;
    const key = keyFor(type, item);
    const record = state.items[key] || {};

    if (!isEligible(type, item, today)) {
      record.skipped = type === "noticia"
        ? `Noticia fuera de la ventana de ${NEWS_MAX_AGE_DAYS} días o con fecha inválida.`
        : "Concierto pasado, fuera de Madrid o con fecha inválida.";
      state.items[key] = record;
      console.log(`Omitido por fecha/ubicación: ${key}`);
      continue;
    }

    const imageUrl = absoluteUrl(type === "noticia" ? item.imagen : item.cartel);
    const contentUrl = absoluteUrl(item.url);
    if (!imageUrl) {
      record.skipped = "No tiene una imagen pública HTTPS; no se publica.";
      state.items[key] = record;
      console.log(`Omitido sin imagen válida: ${key}`);
      continue;
    }
    if (!contentUrl) {
      record.skipped = "No tiene un enlace HTTPS válido.";
      state.items[key] = record;
      console.log(`Omitido sin enlace válido: ${key}`);
      continue;
    }

    delete record.skipped;
    const caption = captionFor(type, item);
    if (!record.facebookPostId) {
      try {
        record.facebookPostId = await publishFacebook(caption, imageUrl);
        console.log(`Facebook publicado: ${key}`);
      } catch (error) {
        failures.push(`Facebook · ${key}: ${error.message}`);
      }
    }
    if (!record.instagramMediaId) {
      try {
        record.instagramMediaId = await publishInstagram(caption, imageUrl);
        console.log(`Instagram publicado: ${key}`);
      } catch (error) {
        failures.push(`Instagram · ${key}: ${error.message}`);
      }
    }
    record.updatedAt = new Date().toISOString();
    state.items[key] = record;
  }

  await writeFile(STATE_PATH, JSON.stringify(state, null, 2) + "\\n");
  if (failures.length) throw new Error(failures.join("\\n"));
  console.log(`Proceso terminado. Novedades revisadas: ${additions.length}`);
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
