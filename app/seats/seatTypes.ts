import type { SeatAllocationRow, SeatGroupRow, SeatRoundRow } from "@/types/db";

export type GroupDisplay = SeatGroupRow & {
  member_1: string | null; member_2: string | null; member_3: string | null;
};
export type AllocationDisplay = SeatAllocationRow & {
  member_left: string | null; member_middle: string | null; member_right: string | null;
  seat_group: { group_name: string } | null;
};
export type RoundMeta = SeatRoundRow & {
  roundId: number; roundNumber: number; numberPerGroup: 2 | 3;
  isClosed: boolean; isGambleEnabled: boolean;
};
export type RoundDetail = RoundMeta & {
  groups: (GroupDisplay & { groupId: string; groupName: string; m1: string | null; m2: string | null; m3: string | null })[];
  seats: (Omit<AllocationDisplay, "id"> & {
    id: string; current_group_id: string | null; current_group_name: string | null;
    current_bid_price: number; locked: boolean;
  })[];
};
