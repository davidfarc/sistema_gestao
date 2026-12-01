/**
 * Transcrição dos áudios das famílias (o arquivo chega no webhook, com
 * "Webhook Base64" ligado na instância). O arquivo vai só na chamada à OpenAI;
 * não é guardado em lugar nenhum. Null em qualquer falha.
 */
const MAX_BYTES = 16 * 1024 * 1024;
const PROMPT =
  "Áudio em português do Brasil, de pai, mãe ou responsável de um aluno falando com a escola (Gestão de Vila): rotina, saída, saúde, material, pedagógico.";

export function decodeBase64(raw: string): Uint8Array | null {
  const b64 = raw.replace(/^data:[^,]*,/, "");
  if (!b64 || b64.length > (MAX_BYTES * 4) / 3 + 8) return null;
  try {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

export async function transcribe(
  apiKey: string,
  model: string,
  audio: { base64: string; mimetype: string },
  fetcher: typeof fetch = fetch,
): Promise<string | null> {
  const bytes = decodeBase64(audio.base64);
  if (!bytes) return null;
  const mimetype = audio.mimetype.split(";")[0]!.trim() || "audio/ogg";
  try {
    const ext = mimetype.includes("mp4") || mimetype.includes("m4a") ? "m4a" : mimetype.includes("mpeg") ? "mp3" : "ogg";
    const form = new FormData();
    form.append("model", model);
    form.append("prompt", PROMPT);
    form.append("file", new Blob([bytes as BlobPart], { type: mimetype }), `audio.${ext}`);
    const res = await fetcher("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) {
      console.error("transcrição HTTP", res.status, (await res.text()).slice(0, 200));
      return null;
    }
    const data = (await res.json()) as { text?: unknown };
    const out = typeof data.text === "string" ? data.text.trim() : "";
    return out ? out.slice(0, 3500) : null;
  } catch (e) {
    console.error("transcrição", e instanceof Error ? e.name : "erro");
    return null;
  }
}
