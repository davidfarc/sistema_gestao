import "server-only";

/**
 * Google Drive do site (documentos das matrículas). Entra como a conta de
 * serviço da escola (segredo GOOGLE_DRIVE_SA_KEY = o arquivo JSON inteiro do
 * Google). Só cria pastas e arquivos dentro da pasta-raiz, que fica num drive
 * compartilhado (conta de serviço não tem espaço próprio).
 */

/** Pasta "Documentos de matrícula" no drive compartilhado (não é segredo; o acesso é pela conta de serviço). */
export const ENROLLMENT_ROOT =
  process.env.DRIVE_ENROLLMENT_FOLDER_ID || "1ehi8YAD5atQrnZPTmnJgyJsSDGF6yqx8";

interface Key {
  client_email: string;
  private_key: string;
}

function key(): Key | null {
  try {
    const k = JSON.parse(process.env.GOOGLE_DRIVE_SA_KEY ?? "") as Partial<Key>;
    return k.client_email && k.private_key
      ? { client_email: k.client_email, private_key: k.private_key }
      : null;
  } catch {
    return null;
  }
}

export const driveConfigured = () => key() !== null;

const b64url = (bytes: Uint8Array): string => {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const utf8 = (text: string) => new TextEncoder().encode(text);

let cached: { token: string; until: number } | null = null;

async function accessToken(): Promise<string> {
  if (cached && cached.until > Date.now()) return cached.token;
  const k = key();
  if (!k)
    throw new Error(
      "A chave do Google Drive não está configurada no servidor.",
    );
  const pem = k.private_key.replace(/\\n/g, "\n");
  const body = pem
    .replace(/-----(BEGIN|END) PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  const der = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  const cryptoKey = await crypto.subtle.importKey(
    "pkcs8",
    der,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(utf8(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claims = b64url(
    utf8(
      JSON.stringify({
        iss: k.client_email,
        scope: "https://www.googleapis.com/auth/drive",
        aud: "https://oauth2.googleapis.com/token",
        iat: now,
        exp: now + 600,
      }),
    ),
  );
  const sig = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    cryptoKey,
    utf8(`${header}.${claims}`),
  );
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${claims}.${b64url(new Uint8Array(sig))}`,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    console.error(
      "drive: login HTTP",
      res.status,
      (await res.text()).slice(0, 200),
    );
    throw new Error("O Google recusou a chave do Drive.");
  }
  const data = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!data.access_token)
    throw new Error("O Google não devolveu o acesso ao Drive.");
  cached = {
    token: data.access_token,
    until: Date.now() + Math.max(60, (data.expires_in ?? 3600) - 120) * 1000,
  };
  return data.access_token;
}

async function idOf(res: Response, what: string): Promise<string> {
  if (!res.ok) {
    const text = (await res.text()).slice(0, 300);
    console.error(`drive: ${what} HTTP`, res.status, text);
    if (res.status === 404)
      throw new Error(
        "A conta de serviço não enxerga a pasta do Drive. Confira se ela é membro do drive compartilhado.",
      );
    throw new Error(`O Google Drive recusou (${what}).`);
  }
  const data = (await res.json()) as { id?: string };
  if (!data.id) throw new Error(`O Google Drive não devolveu o ${what}.`);
  return data.id;
}

export async function createFolder(
  name: string,
  parentId: string,
): Promise<string> {
  const token = await accessToken();
  const res = await fetch(
    "https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: name.slice(0, 200),
        mimeType: "application/vnd.google-apps.folder",
        parents: [parentId],
      }),
      signal: AbortSignal.timeout(15_000),
    },
  );
  return idOf(res, "pasta");
}

export async function uploadFile(
  file: { name: string; mimetype: string; bytes: Uint8Array },
  parentId: string,
): Promise<string> {
  const token = await accessToken();
  const boundary = `ecco${crypto.randomUUID().replace(/-/g, "")}`;
  const head = utf8(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
      JSON.stringify({ name: file.name.slice(0, 200), parents: [parentId] }) +
      `\r\n--${boundary}\r\nContent-Type: ${file.mimetype}\r\n\r\n`,
  );
  const tail = utf8(`\r\n--${boundary}--`);
  const body = new Uint8Array(head.length + file.bytes.length + tail.length);
  body.set(head, 0);
  body.set(file.bytes, head.length);
  body.set(tail, head.length + file.bytes.length);
  const res = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
      body: body as BodyInit,
      signal: AbortSignal.timeout(40_000),
    },
  );
  return idOf(res, "arquivo");
}

export const folderUrl = (id: string) =>
  `https://drive.google.com/drive/folders/${id}`;
export const fileUrl = (id: string) =>
  `https://drive.google.com/file/d/${id}/view`;
