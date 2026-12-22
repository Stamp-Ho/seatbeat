"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { deliverSeatLossNotification } from "@/utils/mattermost-server";
import { requireAuth } from "@/utils/auth";
import { requireClassAccess } from "@/utils/auth/guards";
import { createClient } from "@/utils/supabase/server";
import type { SeatAllocationRow, SeatGroupRow, SeatRoundRow, SeatBidHistoryRow } from "@/types/db";

export interface GroupRequest {
  groupName: string;
  member_1_id: number;
  member_2_id?: number | null;
  member_3_id?: number | null;
}
export interface CreateRoundRequest {
  classId: number;
  round: number;
  title: string;
  peoplePerGroup: number;
  isGambleEnabled?: boolean;
  seatCodes?: string[];
  initialGroups?: GroupRequest[];
}
export interface BidRequest { allocationId: number; nextGroupId: number }
export interface GambleRequest { allocationId: number }
export interface DetailAssignRequest {
  allocationId: number;
  memberLeftId: number | null;
  memberMiddleId: number | null;
  memberRightId: number | null;
}
export type ActionResult<T> = { success: true; data: T } | { success: false; message: string };
type Member = { id: number; username: string; mattermost_username: string | null };
type GroupJoin = SeatGroupRow & { member_1: Member; member_2: Member | null; member_3: Member | null };
type AllocationJoin = SeatAllocationRow & {
  member_left: Member | null; member_middle: Member | null; member_right: Member | null;
  seat_group: { group_name: string } | null;
};
const groupSelect = `*, member_1:users!seat_groups_member_1_id_fkey(id,username,mattermost_username),
  member_2:users!seat_groups_member_2_id_fkey(id,username,mattermost_username),
  member_3:users!seat_groups_member_3_id_fkey(id,username,mattermost_username)`;
const allocationSelect = `*, seat_group:seat_groups!fk_seat_allocations_group_round(group_name),
  member_left:users!seat_allocations_member_left_id_fkey(id,username,mattermost_username),
  member_middle:users!seat_allocations_member_middle_id_fkey(id,username,mattermost_username),
  member_right:users!seat_allocations_member_right_id_fkey(id,username,mattermost_username)`;
const seatAdmins = ["super_admin", "teacher", "class_admin"] as const;
const roundManagers = ["super_admin", "teacher"] as const;

async function run<T>(work: () => Promise<T>): Promise<ActionResult<T>> {
  try { return { success: true, data: await work() }; }
  catch (error) { return { success: false, message: error instanceof Error ? error.message : "좌석 작업에 실패했습니다." }; }
}
function validId(id: number) {
  if (!Number.isSafeInteger(id) || id < 1) throw new Error("올바르지 않은 ID입니다.");
}
async function roundContext(roundId: number, write = false, admin = false, manageRound = false) {
  validId(roundId);
  const { status, profile } = await requireAuth();
  if (status !== "AUTHORIZED" || !profile) throw new Error("로그인이 필요합니다.");
  const supabase = await createClient();
  const { data, error } = await supabase.from("seat_rounds").select("*")
    .eq("id", roundId).maybeSingle();
  const round = data as SeatRoundRow | null;
  if (error) throw new Error(error.message);
  if (!round) throw new Error("회차를 찾을 수 없거나 접근 권한이 없습니다.");
  await requireClassAccess(round.class_id, {
    write, roles: manageRound ? roundManagers : admin ? seatAdmins : undefined,
  });
  return { supabase, round, profile };
}
async function allocationContext(allocationId: number, admin = false) {
  validId(allocationId);
  const { status } = await requireAuth();
  if (status !== "AUTHORIZED") throw new Error("로그인이 필요합니다.");
  const supabase = await createClient();
  const { data, error } = await supabase.from("seat_allocations").select("round_id")
    .eq("id", allocationId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("좌석을 찾을 수 없거나 접근 권한이 없습니다.");
  return roundContext(data.round_id, true, admin);
}
function displayGroup(group: GroupJoin) {
  return { ...group, member_1: group.member_1?.username ?? null,
    member_2: group.member_2?.username ?? null, member_3: group.member_3?.username ?? null };
}
function displayAllocation(seat: AllocationJoin) {
  return { ...seat, member_left: seat.member_left?.username ?? null,
    member_middle: seat.member_middle?.username ?? null, member_right: seat.member_right?.username ?? null };
}

export async function getAllRounds(classId: number) {
  return run(async () => {
    await requireClassAccess(classId);
    const supabase = await createClient();
    const { data, error } = await supabase.from("seat_rounds").select("*")
      .eq("class_id", classId).order("round", { ascending: false })
      .overrideTypes<SeatRoundRow[], { merge: false }>();
    if (error) throw new Error(error.message);
    return data;
  });
}
export async function createRound(request: CreateRoundRequest) {
  return run(async () => {
    await requireClassAccess(request.classId, { write: true, roles: roundManagers });
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("create_seat_round", {
      p_class_id: request.classId, p_round: request.round, p_title: request.title,
      p_people_per_group: request.peoplePerGroup, p_is_gamble_enabled: request.isGambleEnabled ?? true,
      p_seat_codes: request.seatCodes ?? (request.peoplePerGroup === 3
        ? [..."ABCDEFGHIJ"] : [..."ABCDEFGHIJKLM", "가", "나", "다"]),
      p_initial_groups: (request.initialGroups ?? []).map((g) => ({
        group_name: g.groupName, member_1_id: g.member_1_id,
        member_2_id: g.member_2_id ?? null, member_3_id: g.member_3_id ?? null,
      })),
    });
    if (error) throw new Error(error.message);
    revalidatePath("/seats");
    return data;
  });
}
async function updateRound(roundId: number, update: { is_closed?: boolean; is_gamble_enabled?: boolean }) {
  const { supabase } = await roundContext(roundId, true, false, true);
  const { data, error } = await supabase.from("seat_rounds").update(update).eq("id", roundId).select().single();
  if (error) throw new Error(error.message);
  revalidatePath("/seats");
  return data;
}
export async function closeRound(roundId: number) { return run(() => updateRound(roundId, { is_closed: true })); }
export async function openRound(roundId: number) { return run(() => updateRound(roundId, { is_closed: false })); }
export async function toggleGamble(roundId: number) {
  return run(async () => {
    const { round } = await roundContext(roundId, true, false, true);
    return updateRound(roundId, { is_gamble_enabled: !round.is_gamble_enabled });
  });
}
export async function deleteRound(roundId: number) {
  return run(async () => {
    const { supabase } = await roundContext(roundId, true, false, true);
    const { error } = await supabase.rpc("delete_seat_round", { p_round_id: roundId });
    if (error) throw new Error(error.message);
    revalidatePath("/seats");
    return true;
  });
}
export async function getGroupsByRound(roundId: number) {
  return run(async () => {
    const { supabase } = await roundContext(roundId);
    const { data, error } = await supabase.from("seat_groups").select(groupSelect).eq("round_id", roundId)
      .order("id").overrideTypes<GroupJoin[], { merge: false }>();
    if (error) throw new Error(error.message);
    return data.map(displayGroup);
  });
}
export async function createGroup(roundId: number, request: GroupRequest) {
  return run(async () => {
    const { supabase } = await roundContext(roundId, true, true);
    const { data, error } = await supabase.from("seat_groups").insert({
      round_id: roundId, group_name: request.groupName, member_1_id: request.member_1_id,
      member_2_id: request.member_2_id ?? null, member_3_id: request.member_3_id ?? null,
    }).select().single();
    if (error) throw new Error(error.message);
    revalidatePath("/seats");
    return data;
  });
}
export async function getSeatsDataByRounds(roundIds: number[]) {
  return run(async () => {
    if (!Array.isArray(roundIds) || roundIds.length > 100) throw new Error("회차 목록이 올바르지 않습니다.");
    const { status } = await requireAuth();
    if (status !== "AUTHORIZED") throw new Error("로그인이 필요합니다.");
    await Promise.all(roundIds.map((id) => roundContext(id)));
    const supabase = await createClient();
    const [groups, allocations] = await Promise.all([
      supabase.from("seat_groups").select(groupSelect).in("round_id", roundIds).order("id")
        .overrideTypes<GroupJoin[], { merge: false }>(),
      supabase.from("seat_allocations").select(allocationSelect).in("round_id", roundIds).order("seat_code")
        .overrideTypes<AllocationJoin[], { merge: false }>(),
    ]);
    if (groups.error) throw new Error(groups.error.message);
    if (allocations.error) throw new Error(allocations.error.message);
    return { groups: groups.data.map(displayGroup), allocations: allocations.data.map(displayAllocation) };
  });
}
export async function getAllocationsByRound(roundId: number) {
  return run(async () => {
    const result = await getSeatsDataByRounds([roundId]);
    if (!result.success) throw new Error(result.message);
    return result.data.allocations;
  });
}
export async function placeBid(request: BidRequest) {
  return run(async () => {
    validId(request.nextGroupId);
    const { supabase } = await allocationContext(request.allocationId);
    const { data, error } = await supabase.rpc("place_bid_with_shield", {
      p_allocation_id: request.allocationId, p_next_group_id: request.nextGroupId,
    });
    if (error) throw new Error(error.message);
    if (typeof data?.notification_id === "number") {
      const eventId = data.notification_id;
      try {
        after(async () => {
          try { await deliverSeatLossNotification(eventId); }
          catch { console.error("Mattermost notification processing failed", { eventId }); }
        });
      } catch { console.error("Mattermost notification scheduling failed", { eventId }); }
    }
    revalidatePath("/seats");
    return data;
  });
}
export async function gambleBid(request: GambleRequest) {
  return run(async () => {
    const { supabase } = await allocationContext(request.allocationId);
    const { data, error } = await supabase.rpc("gamble_bid", { p_allocation_id: request.allocationId });
    if (error) throw new Error(error.message);
    revalidatePath("/seats");
    return data as { record: SeatAllocationRow; isWin: boolean };
  });
}
export async function assignDetailedSeat(request: DetailAssignRequest) {
  return run(async () => {
    const { supabase } = await allocationContext(request.allocationId);
    const { data, error } = await supabase.rpc("assign_detailed_seat", {
      p_allocation_id: request.allocationId, p_member_left_id: request.memberLeftId,
      p_member_middle_id: request.memberMiddleId, p_member_right_id: request.memberRightId,
    });
    if (error) throw new Error(error.message);
    revalidatePath("/seats");
    return data;
  });
}
async function updateAllocation(allocationId: number, update: Partial<SeatAllocationRow>) {
  const { supabase } = await allocationContext(allocationId, true);
  const { data, error } = await supabase.from("seat_allocations").update(update)
    .eq("id", allocationId).select().single();
  if (error) throw new Error(error.message);
  revalidatePath("/seats");
  return data;
}
export async function deleteAllocation(allocationId: number) {
  return run(() => updateAllocation(allocationId, { group_id: null, member_left_id: null,
    member_middle_id: null, member_right_id: null, bid_price: 0, updated_at: new Date().toISOString() }));
}
export async function toggleLockSeat(allocationId: number) {
  return run(async () => {
    const { supabase } = await allocationContext(allocationId, true);
    const { data, error } = await supabase.from("seat_allocations").select("is_locked").eq("id", allocationId).single();
    if (error) throw new Error(error.message);
    return updateAllocation(allocationId, { is_locked: !data.is_locked });
  });
}
export async function getHistoriesByRound(roundId: number) {
  return run(async () => {
    const { supabase } = await roundContext(roundId);
    const { data, error } = await supabase.from("seat_bid_histories")
      .select("*, actor:users!seat_bid_histories_user_id_fkey(username,mattermost_username)")
      .eq("round_id", roundId).order("created_at", { ascending: false })
      .overrideTypes<(SeatBidHistoryRow & { actor: Pick<Member, "username" | "mattermost_username"> | null })[], { merge: false }>();
    if (error) throw new Error(error.message);
    return data.map((row) => ({ ...row, user_name: row.actor?.username ?? "알 수 없음" }));
  });
}
async function resetShields(roundId: number, emptyOnly: boolean) {
  const { supabase } = await roundContext(roundId, true, true);
  let query = supabase.from("seat_allocations").update({ updated_at: new Date().toISOString() }).eq("round_id", roundId);
  if (emptyOnly) query = query.is("group_id", null);
  const { error } = await query;
  if (error) throw new Error(error.message);
  revalidatePath("/seats");
  return null;
}
export async function resetEmptyShield(roundId: number) { return run(() => resetShields(roundId, true)); }
export async function resetAllShields(roundId: number) { return run(() => resetShields(roundId, false)); }
export async function updatePriceForcefully(roundId: number, seatCode: string, newPrice: number) {
  return run(async () => {
    if (!Number.isSafeInteger(newPrice) || newPrice < 0 || newPrice > 2147483647) throw new Error("올바른 금액을 입력해 주세요.");
    const { supabase } = await roundContext(roundId, true, true);
    const { data, error } = await supabase.from("seat_allocations")
      .update({ bid_price: newPrice, updated_at: new Date().toISOString() })
      .eq("round_id", roundId).eq("seat_code", seatCode).select("id").single();
    if (error) throw new Error(error.message);
    revalidatePath("/seats");
    return data;
  });
}
