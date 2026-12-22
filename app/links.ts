import {
  Armchair,
  MicVocal,
  Shuffle,
} from "lucide-react";

export const MainLinks = [
  {
    badge: "SEAT AUCTION",
    title: "자리 배정 경매",
    description: "A~M 구역 선점 및 실시간 입찰",
    url: "/seats",
    icon: Armchair,
    bgColor:
      "from-indigo-400/80 to-indigo-600 hover:from-indigo-600/80 hover:to-indigo-400/70 transition-colors duration-750",
    desColor: "text-indigo-100",
  },
  {
    badge: "SONG QUEUE",
    title: "노래 큐",
    description: "노래 신청과 실시간 채팅",
    url: "/song",
    icon: MicVocal,
    bgColor:
      "from-ssafy-blue/80 to-ssafy-blue-dark hover:from-ssafy-blue-dark hover:to-ssafy-blue/70 transition-colors duration-750",
    desColor: "text-teal-100",
  },
  {
    badge: "RANDOMIZER",
    title: "제비뽑기",
    description: "현재 반 학생 순서 무작위 추첨",
    url: "/shuffle",
    icon: Shuffle,
    bgColor:
      "from-emerald-400/80 to-emerald-600 hover:from-emerald-600/80 hover:to-emerald-400/70 transition-colors duration-750",
    desColor: "text-emerald-100",
  },
];
