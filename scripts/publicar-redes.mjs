import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";

const ROOT = "https://radikalsonoro.es";
const PODCAST_FEED_URL = "https://www.agorasolradio.org/podcast/radikalsonoro/feed/";
const API_VERSION = process.env.META_GRAPH_API_VERSION || "v27.0";
const TOKEN = process.env.META_ACCESS_TOKEN;
const PAGE_ID = process.env.META_PAGE_ID;
const IG_USER_ID = process.env.META_IG_USER_ID;
const EVENT_NAME = process.env.GITHUB_EVENT_NAME || "workflow_dispatch";
const BEFORE = process.env.GITHUB_EVENT_BEFORE;
const AFTER = process.env.GITHUB_SHA || "HEAD";
const STATE_PATH = "data/social-publicaciones.json";
const FILES = { noticia: "data/noticias.json", concierto: "data/conciertos.json", difusion: "data/difusion.json" };

function gitFile(ref, file) {
  try { return execFileSync("git", ["show", ref + ":" + file], { encoding: "utf8" }); }
  catch { return "[]"; }
}
function parseJson(text, label) {
  try { const value = JSON.parse(text); if (!Array.isArray(value)) throw new Error("se esperaba una lista"); return value; }
  catch (error) { throw new Error("No se pudo leer " + label + ": " + error.message); }
}
function normalizedType(type, item) {
  return type === "difusion" ? String(item.tipo || "actividad").toLowerCase() : type;
}
function keyFor(type, item) {
  const normalized = normalizedType(type, item);
  const identity = item.url || [item.fecha, item.titulo || item.evento || item.artistas || item.nombre].join("|");
  return normalized + ":" + identity;
}
function absoluteUrl(value) {
  if (!value) return "";
  try { const url = new URL(value, ROOT); return url.protocol === "https:" ? url.toString() : ""; }
  catch { return ""; }
}
function madridToday() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = name => parts.find(item => item.type === name)?.value;
  return part("year") + "-" + part("month") + "-" + part("day");
}
function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function decodeXml(value) {
  return String(value || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'");
}
function xmlTag(block, tag) {
  const match = block.match(new RegExp("<" + tag + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + tag + ">", "i"));
  return match ? decodeXml(match[1]).trim() : "";
}
function xmlAttribute(block, tag, attribute) {
  const match = block.match(new RegExp("<" + tag + "\\b[^>]*\\b" + attribute + "=[\"']([^\"']+)[\"']", "i"));
  return match ? decodeXml(match[1]).trim() : "";
}
function madridDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const part = name => parts.find(item => item.type === name)?.value;
  return part("year") + "-" + part("month") + "-" + part("day");
}
async function pagePreviewImage(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
    if (!response.ok) return "";
    const html = await response.text();
    const meta = html.match(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)["'][^>]+content=["']([^"']+)["']/i)
      || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|twitter:image)["']/i);
    return meta ? absoluteUrl(decodeXml(meta[1])) : "";
  } catch {
    return "";
  }
}
async function fetchPodcastEpisodes(today) {
  const response = await fetch(PODCAST_FEED_URL, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error("RSS de Ágora Sol respondió HTTP " + response.status);
  const xml = await response.text();
  const blocks = [...xml.matchAll(/<item\b[\s\S]*?<\/item>/gi)].map(match => match[0]);
  const episodes = [];
  for (const block of blocks) {
    const title = xmlTag(block, "title");
    const link = absoluteUrl(xmlTag(block, "link"));
    const published = xmlTag(block, "pubDate") || xmlTag(block, "dc:date");
    const fecha = madridDate(published);
    if (!title || !link || !fecha) continue;
    const age = (Date.parse(today + "T00:00:00Z") - Date.parse(fecha + "T00:00:00Z")) / 86400000;
    if (age < 0 || age > 7) continue;
    const description = xmlTag(block, "content:encoded") || xmlTag(block, "description");
    let imagen = xmlAttribute(block, "itunes:image", "href") || xmlAttribute(block, "media:thumbnail", "url");
    const mediaContent = xmlAttribute(block, "media:content", "url");
    const mediaType = xmlAttribute(block, "media:content", "type");
    if (!imagen && mediaContent && mediaType.startsWith("image/")) imagen = mediaContent;
    if (!imagen) {
      const enclosure = xmlAttribute(block, "enclosure", "url");
      const enclosureType = xmlAttribute(block, "enclosure", "type");
      if (enclosure && enclosureType.startsWith("image/")) imagen = enclosure;
    }
    if (!imagen) {
      const imageTag = description.match(/<img[^>]+src=["']([^"']+)["']/i);
      if (imageTag) imagen = imageTag[1];
    }
    if (!imagen) imagen = await pagePreviewImage(link);
    episodes.push({
      tipo: "podcast",
      titulo: title,
      resumen: description.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").slice(0, 420),
      fecha,
      url: link,
      imagen: absoluteUrl(imagen)
    });
  }
  return episodes;
}

function isEligible(type, item, today) {
  if (!validDate(item.fecha)) return false;
  if (type === "concierto") return item.fecha >= today && String(item.ciudad || "").trim().toLocaleLowerCase("es") === "madrid";
  if (type === "programa") {
    const daysUntil = (Date.parse(item.fecha + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) / 86400000;
    return daysUntil >= 0 && daysUntil <= 14;
  }
  const age = (Date.parse(today + "T00:00:00Z") - Date.parse(item.fecha + "T00:00:00Z")) / 86400000;
  return age >= 0 && age <= 7;
}
function captionFor(type, item) {
  const title = item.titulo || item.evento || item.artistas || item.nombre || "Novedad de Radikal Sonoro";
  const summary = item.resumen || item.descripcion || "";
  const link = absoluteUrl(item.url);
  if (type === "concierto") {
    const time = item.hora ? " · " + item.hora : "";
    const place = [item.sala, item.ciudad].filter(Boolean).join(", ");
    return ["📍 " + title, [item.fecha + time, place].filter(Boolean).join(" · "), "Información y entradas: " + link, "#RadikalSonoro #Conciertos #Punk #Hardcore"].filter(Boolean).join("\n\n").slice(0, 2100);
  }
  const labels = { noticia: "📰 NOTICIA", podcast: "🎙️ NUEVO PODCAST", lanzamiento: "💿 NUEVO LANZAMIENTO", programa: "📻 PRÓXIMO PROGRAMA", actividad: "⚡ NOVEDAD EN LA WEB" };
  const hashtag = type === "podcast" ? "#Podcast #RadioUnderground" : type === "lanzamiento" ? "#NuevosLanzamientos #Underground" : type === "programa" ? "#RadioEnDirecto #AgoraSolRadio" : "#Punk #Hardcore #Ska #Metal";
  return [(labels[type] || labels.actividad) + " · " + title, summary, (type === "podcast" ? "Escúchalo: " : type === "lanzamiento" ? "Descúbrelo: " : type === "programa" ? "Más información: " : "Entra en la web: ") + link, "#RadikalSonoro " + hashtag].filter(Boolean).join("\n\n").slice(0, 2100);
}
async function graphPost(path, fields) {
  const url = new URL("https://graph.facebook.com/" + API_VERSION + "/" + path);
  const body = new URLSearchParams({ ...fields, access_token: TOKEN });
  const response = await fetch(url, { method: "POST", body });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.error) throw new Error(data.error?.message || "Meta API respondió HTTP " + response.status);
  return data;
}
async function publishFacebook(caption, imageUrl) {
  const result = await graphPost(PAGE_ID + "/photos", { url: imageUrl, caption, published: "true" });
  return result.id;
}
async function publishInstagram(caption, imageUrl) {
  const container = await graphPost(IG_USER_ID + "/media", { image_url: imageUrl, caption });
  if (!container.id) throw new Error("Instagram no devolvió el identificador de la imagen");
  let ready = false;
  for (let attempt = 0; attempt < 18; attempt++) {
    const statusUrl = new URL("https://graph.facebook.com/" + API_VERSION + "/" + container.id);
    statusUrl.search = new URLSearchParams({ fields: "status_code", access_token: TOKEN });
    const response = await fetch(statusUrl);
    const status = await response.json().catch(() => ({}));
    if (!response.ok || status.error) throw new Error(status.error?.message || "No se pudo comprobar el estado de Instagram");
    if (status.status_code === "FINISHED") { ready = true; break; }
    if (status.status_code === "ERROR" || status.status_code === "EXPIRED") throw new Error("Instagram no pudo procesar la imagen (" + status.status_code + ")");
    await new Promise(resolve => setTimeout(resolve, 5000));
  }
  if (!ready) throw new Error("Instagram tardó demasiado en procesar la imagen");
  const published = await graphPost(IG_USER_ID + "/media_publish", { creation_id: container.id });
  return published.id || container.id;
}
async function main() {
  if (!TOKEN || !PAGE_ID || !IG_USER_ID) throw new Error("Faltan secretos de Meta: META_ACCESS_TOKEN, META_PAGE_ID o META_IG_USER_ID.");
  const beforeRef = EVENT_NAME === "push" && BEFORE && !/^0+$/.test(BEFORE) ? BEFORE : AFTER;
  const oldItems = {}, newItems = {};
  for (const [type, file] of Object.entries(FILES)) {
    oldItems[type] = parseJson(gitFile(beforeRef, file), file + " anterior");
    newItems[type] = parseJson(gitFile(AFTER, file), file + " actual");
  }
  try {
    const rssEpisodes = await fetchPodcastEpisodes(madridToday());
    const seen = new Set(newItems.difusion.map(item => keyFor("difusion", item)));
    for (const episode of rssEpisodes) {
      const key = keyFor("difusion", episode);
      if (!seen.has(key)) { newItems.difusion.push(episode); seen.add(key); }
    }
    console.log("Episodios recientes detectados en el RSS: " + rssEpisodes.length);
  } catch (error) {
    console.warn("No se pudo consultar el RSS del podcast; continúo con el resto de novedades: " + error.message);
  }
  let state = { items: {} };
  try { state = JSON.parse(await readFile(STATE_PATH, "utf8")); if (!state.items || typeof state.items !== "object") state.items = {}; } catch {}
  const oldKeys = new Set(Object.entries(oldItems).flatMap(([type, items]) => items.map(item => keyFor(type, item))));
  const additions = Object.entries(newItems).flatMap(([source, items]) => items.filter(item => {
    const key = keyFor(source, item);
    const record = state.items[key];
    // El registro persistente tiene prioridad sobre la comparación entre commits.
    // Es esencial para episodios RSS: se vuelven a detectar cada día aunque no
    // formen parte de data/difusion.json, pero nunca deben republicarse.
    if (record) {
      if (record.skipped && record.skipped.startsWith("Falta imagen pública")) return true;
      return !record.skipped && (!record.facebookPostId || !record.instagramMediaId);
    }
    return !oldKeys.has(key);
  }).map(item => ({ type: normalizedType(source, item), item })));
  if (!additions.length) { console.log("No hay actividad nueva en este cambio."); return; }
  const today = madridToday();
  const failures = [];
  for (const entry of additions) {
    const { type, item } = entry;
    const key = keyFor(type, item);
    const record = state.items[key] || {};
    if (!isEligible(type, item, today)) { record.skipped = type === "concierto" ? "Concierto pasado, fuera de Madrid o con fecha inválida." : "Contenido fuera de los últimos 7 días o con fecha inválida."; state.items[key] = record; continue; }
    const imageUrl = absoluteUrl(type === "noticia" ? item.imagen : type === "concierto" ? item.cartel : (item.imagen || item.portada || item.cartel));
    const contentUrl = absoluteUrl(item.url);
    if (!imageUrl || !contentUrl) { record.skipped = "Falta imagen pública HTTPS o enlace HTTPS; no se publica."; state.items[key] = record; continue; }
    delete record.skipped;
    const caption = captionFor(type, item);
    if (!record.facebookPostId) { try { record.facebookPostId = await publishFacebook(caption, imageUrl); } catch (error) { failures.push("Facebook · " + key + ": " + error.message); } }
    if (!record.instagramMediaId) { try { record.instagramMediaId = await publishInstagram(caption, imageUrl); } catch (error) { failures.push("Instagram · " + key + ": " + error.message); } }
    record.updatedAt = new Date().toISOString();
    state.items[key] = record;
  }
  await writeFile(STATE_PATH, JSON.stringify(state, null, 2) + "\n");
  if (failures.length) throw new Error(failures.join("\n"));
  console.log("Proceso terminado. Novedades detectadas: " + additions.length);
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });