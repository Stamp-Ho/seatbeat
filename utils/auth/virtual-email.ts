import "server-only";

export function getVirtualEmail(username: string) {
  const normalizedUsername = username.trim();
  if (!normalizedUsername) {
    throw new Error("Username is required to generate the Auth email");
  }

  const usernameHex = Buffer.from(normalizedUsername, "utf8").toString("hex");
  return `seatbeat_${usernameHex}@seatbeat.local`;
}
