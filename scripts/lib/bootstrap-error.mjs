export function describeBootstrapError(error, secrets = []) {
  const fields = typeof error === "object" && error !== null
    ? ["message", "code", "details", "hint", "status"].map((key) => {
      const value = error[key];
      return (typeof value === "string" && value.trim()) || typeof value === "number"
        ? `${key}: ${value}` : null;
    }).filter(Boolean)
    : typeof error === "string" && error.trim() ? [error] : [];
  let message = fields.join("\n") || "서버가 오류 내용을 반환하지 않았습니다. Supabase API 설정과 서버 상태를 확인해 주세요.";
  for (const secret of secrets) {
    if (typeof secret === "string" && secret) message = message.split(secret).join("[REDACTED]");
  }
  return message;
}
