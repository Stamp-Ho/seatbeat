export function normalizeMattermostUsername(value: string): string | null {
  const username = value.trim().replace(/^@/, "").toLowerCase();
  if (!username) return null;
  if (!/^[a-z][a-z0-9._-]{2,21}$/.test(username) || ["channel", "here", "all", "everyone"].includes(username)) {
    throw new Error("Mattermost 사용자명은 영문자로 시작하는 3~22자의 영문 소문자·숫자·점·하이픈·밑줄이어야 합니다.");
  }
  return username;
}

export type SeatLossNotification = {
  generation: number; class_number: number; class_id: number; seat_code: string;
  actor: string; previous_group: string; next_group: string; bid_price: number;
  recipients: { user_id: number; username: string; mattermost_username: string | null }[];
};

function plainText(value: string) {
  return value.replace(/@/g, "＠").replace(/[\r\n]/g, " ").replace(/[\\`*_{}\[\]()<>|]/g, "");
}

export function createSeatLossMessage(payload: SeatLossNotification, appUrl?: string): string | null {
  const mentions = new Set<string>();
  for (const recipient of payload.recipients) {
    try {
      const username = normalizeMattermostUsername(recipient.mattermost_username ?? "");
      if (username) mentions.add(`@${username}`);
    } catch { /* Invalid legacy usernames must never become mentions. */ }
  }
  if (!mentions.size) return null;
  const lines = [
    `### 🔔 ${payload.generation}기 ${payload.class_number}반 좌석 선점 변경`,
    [...mentions].join(" "),
    `${plainText(payload.seat_code)} 구역의 선점이 변경되었습니다.`,
    `${plainText(payload.previous_group)} → ${plainText(payload.next_group)}`,
    `입찰자: ${plainText(payload.actor)} · 현재 입찰가: ${payload.bid_price.toLocaleString("ko-KR")}원`,
  ];
  if (appUrl) {
    const url = new URL("/seats", appUrl);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) throw new Error("Invalid APP_URL");
    url.searchParams.set("classId", String(payload.class_id));
    lines.push(`[자리 배정 확인](${url.href})`);
  }
  return lines.join("\n");
}

export function getMattermostWebhook(classId: number, rawConfig: string | undefined): string | null {
  if (!rawConfig?.trim()) return null;
  let config: unknown;
  try { config = JSON.parse(rawConfig); }
  catch { throw new Error("Invalid MATTERMOST_CLASS_WEBHOOKS JSON"); }
  if (typeof config !== "object" || config === null || Array.isArray(config)) throw new Error("Invalid MATTERMOST_CLASS_WEBHOOKS map");
  const value = (config as Record<string, unknown>)[String(classId)];
  if (value === undefined || value === "") return null;
  if (typeof value !== "string") throw new Error("Invalid Mattermost webhook value");
  let url: URL;
  try { url = new URL(value); } catch { throw new Error("Invalid Mattermost webhook URL"); }
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || !/\/hooks\/[a-zA-Z0-9]+\/?$/.test(url.pathname)) {
    throw new Error("Mattermost webhook must be an HTTPS incoming webhook URL");
  }
  return url.href;
}

export async function postMattermostWebhook(webhook: string, text: string, fetcher: typeof fetch = fetch) {
  // Never log the URL or response body: both may contain integration secrets.
  const response = await fetcher(webhook, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }), redirect: "error", signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Mattermost webhook HTTP ${response.status}`);
}
