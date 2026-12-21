export type UserRole =
  | "super_admin"
  | "song_admin"
  | "teacher"
  | "class_admin"
  | "user";

export type MemberType = "STUDENT" | "TEACHER";
export type ClassStatus = "ACTIVE" | "ARCHIVED";
export type UserStatus = "ACTIVE" | "INACTIVE";
export type SongStatus = "pending" | "singing" | "completed" | "canceled";

export interface ClassRow {
  id: number;
  generation: number;
  class_number: number;
  code: string | null;
  description: string | null;
  status: ClassStatus;
  created_at: string;
  updated_at: string;
}

export interface UserRow {
  id: number;
  class_id: number | null; // super_admin은 null
  username: string;
  role: UserRole;
  member_type: MemberType;
  mattermost_username: string | null;
  status: UserStatus;
  created_at: string;
  auth_user_id: string | null;
  email: string | null;
}

export interface DashboardLinkRow {
  id: number;
  class_id: number | null;
  title: string;
  url: string;
  description: string | null;
  display_order: number;
  created_at: string;
}

export interface SeatRoundRow {
  id: number;
  class_id: number;
  round: number;
  title: string;
  people_per_group: 2 | 3;
  is_closed: boolean;
  is_gamble_enabled: boolean;
  created_at: string;
}

export interface SeatGroupRow {
  id: number;
  round_id: number;
  group_name: string;
  member_1_id: number;
  member_2_id: number | null;
  member_3_id: number | null;
  gamble_locked: boolean;
  created_at: string;
}

export interface SeatAllocationRow {
  id: number;
  round_id: number;
  seat_code: string;
  bid_price: number;
  is_locked: boolean;
  group_id: number | null;
  member_left_id: number | null;
  member_middle_id: number | null;
  member_right_id: number | null;
  updated_at: string;
}

export interface SeatBidHistoryRow {
  id: number;
  round_id: number;
  seat_code: string;
  user_id: number;
  prev_group_name: string | null;
  next_group_name: string | null;
  price_change: number;
  bid_price: number;
  method: string;
  created_at: string;
}

export interface SongRecordRow {
  id: number;
  class_id: number;
  user_id: number;
  reason: string | null;
  song_name: string | null;
  youtube_url: string | null;
  status: SongStatus;
  display_order: number;
  created_at: string;
  updated_at: string | null;
}

export interface SongChatRow {
  id: number;
  song_record_id: number;
  user_id: number;
  nickname: string;
  message: string;
  created_at: string;
}

/** UI 표시용 헬퍼 */
export function formatClassLabel(
  cls: Pick<ClassRow, "generation" | "class_number">,
): string {
  return `${cls.generation}기 ${cls.class_number}반`;
}
