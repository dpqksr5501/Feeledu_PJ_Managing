export type ReleaseNote = {
  id: string;
  date: string;
  title: string;
  changes: string[];
};
export type AppRelease = {
  revision: string;
  releaseId: string;
  releases: ReleaseNote[];
};

// Newest first. Keep IDs stable so skipped versions can be acknowledged together.
export const appReleases: ReleaseNote[] = [
  {
    id: "2026-11-29.4",
    date: "2026-11-29",
    title: "조회 중인 근무 기간 표시",
    changes: [
      "근무기록과 직원별 달력에서 선택한 주·달의 이름을 확인하고 이번 주나 이번 달로 바로 돌아갈 수 있습니다.",
    ],
  },
  {
    id: "2026-11-29.3",
    date: "2026-11-29",
    title: "관리자 계정과 태블릿 연결 보호",
    changes: [
      "관리자 계정을 추가·변경하거나 태블릿 연결 코드를 발급할 때 개발자 본인의 현재 비밀번호를 확인합니다.",
    ],
  },
  {
    id: "2026-11-29.2",
    date: "2026-11-29",
    title: "가로 화면에서 출퇴근하기",
    changes: [
      "가로 화면에서는 휴대전화 뒷자리를 입력하면 같은 자리에 직원 이름과 번호 수정 버튼이 표시됩니다.",
      "같은 뒷자리의 직원이나 배정된 직무가 많으면 해당 목록을 스크롤해 선택할 수 있습니다.",
    ],
  },
  {
    id: "2026-11-29.1",
    date: "2026-11-29",
    title: "직원별 근무 달력과 출퇴근 확인",
    changes: [
      "직원 이름을 누르면 주간·월간 근무와 날짜별 실제 근무시간을 확인할 수 있습니다.",
      "근무기록은 이번 주부터 열리며 급여의 조회 기간은 따로 유지합니다.",
      "출퇴근 승인 전에 기기 시각, 서버 접수, 연결된 근무와 앞선 대기 기록을 확인할 수 있습니다.",
      "출퇴근과 휴게 시각을 키보드로 직접 입력할 수 있습니다.",
    ],
  },
  {
    id: "2026-11-21.3",
    date: "2026-11-21",
    title: "출퇴근 동기화와 조회 개선",
    changes: [
      "충돌 기록은 태블릿에 보관하고 다른 직원의 출퇴근은 계속 전송합니다.",
      "연결이 끊긴 순간에 입력한 기록도 오프라인 검토 대상으로 보냅니다.",
      "같은 복구 파일을 다시 올릴 때 중복 기기와 작업 이력이 생기지 않습니다.",
      "직원별 시급·직무 조회와 급여 계산에서 반복 읽기를 줄였습니다.",
    ],
  },
  {
    id: "2026-11-21.1",
    date: "2026-11-21",
    title: "직원별 근무 직무와 시급",
    changes: [
      "설정에서 근무 직무를 등록하고 직원·시급에서 사람마다 가능한 직무와 시급을 지정할 수 있습니다.",
      "태블릿에서 배정된 직무로 출근하고 근무 중에 다른 직무로 전환할 수 있습니다.",
      "급여 상세에서 날짜와 직무별 계산을 확인하며 지급액은 직원별로 합산합니다.",
    ],
  },
  {
    id: "2026-11-17.2",
    date: "2026-11-17",
    title: "로고 배경 투명 표시",
    changes: [
      "화면 로고 뒤에 남아 있던 흰 배경을 제거해 투명 PNG가 화면 배경과 자연스럽게 이어지도록 수정했습니다.",
      "작은 화면의 로고에도 흰 바탕 아이콘 대신 투명 원본을 사용합니다.",
    ],
  },
  {
    id: "2026-11-17.1",
    date: "2026-11-17",
    title: "출퇴근 화면 안내·오프라인 재실행 개선",
    changes: [
      "기기나 실행 방식에 관계없이 출퇴근 화면의 앱 다운로드 안내를 제거했습니다. 설치는 기존 다운로드 페이지와 GitHub 릴리즈에서 할 수 있습니다.",
      "오프라인 재실행 시 현재 버전의 화면 캐시를 사용하도록 수정했습니다.",
      "앱 실행 정보가 사라지는 재실행과 오프라인 업데이트 후 재접속을 추가 검증했습니다. 출퇴근 대기 기록과 연결은 유지됩니다.",
    ],
  },
  {
    id: "2026-11-14.6",
    date: "2026-11-14",
    title: "연결 기기 이름 변경",
    changes: [
      "연결을 해제하거나 재등록하지 않고 기기의 표시 이름만 바꿀 수 있습니다. 출퇴근 기록과 연결은 유지됩니다.",
    ],
  },
  {
    id: "2026-11-14.5",
    date: "2026-11-14",
    title: "투명 PNG 로고 적용",
    changes: [
      "관리자·출퇴근·로그인·다운로드 화면과 웹 아이콘에 새 PNG 로고를 적용했습니다.",
      "작은 화면에서 로고가 잘리지 않도록 맞추고, 업데이트 후 최신 로고를 우선 표시하도록 캐시를 개선했습니다.",
    ],
  },
  {
    id: "2026-11-14.4",
    date: "2026-11-14",
    title: "휴일 색상·앱 안내·계정 표시",
    changes: [
      "근무일은 토요일 파란색, 일요일·공휴일 빨간색으로 표시합니다. 대체·임시공휴일도 저장된 공식 달력에 반영되면 함께 표시합니다.",
      "설치된 앱에서는 앱 다운로드 안내를 숨기고, 일반 브라우저에서는 유지합니다.",
      "운영자 권한의 표시 이름을 개발자로 바꿨습니다. 실제 권한은 유지됩니다.",
      "설정에서 로그인 유지 상태로 본인의 표시 이름을 변경할 수 있습니다.",
    ],
  },
  {
    id: "2026-11-14.3",
    date: "2026-11-14",
    title: "근무일 요일 표시",
    changes: [
      "근무기록의 근무일과 다음 날 퇴근 날짜에 요일을 표시합니다.",
      "같은 연도는 11-13(금)처럼 간단하게, 연도를 넘는 조회는 연도도 함께 표시합니다.",
    ],
  },
  {
    id: "2026-11-14.2",
    date: "2026-11-14",
    title: "야간수당·실제 휴게 구간",
    changes: [
      "22:00~다음 날 06:00 실제 근로의 야간가산을 계산하고 휴일가산과 별도로 합산합니다.",
      "날짜별 야간시간·수당을 계산 내역과 CSV에서 확인할 수 있습니다.",
      "근무기록에 실제 휴게 구간을 입력해 날짜·시급·야간 경계를 정확하게 계산합니다.",
      "휴게 합계만 있어 금액이 불명확한 기록은 정산 확정 전에 확인합니다. 기존 확정본은 유지됩니다.",
    ],
  },
  {
    id: "2026-11-14.1",
    date: "2026-11-14",
    title: "관리자 로그인 유지",
    changes: [
      "관리자 화면의 미사용·백그라운드·12시간 자동 잠금을 해제했습니다.",
      "로그인은 7일 동안 유지되며 사용 중 자동으로 연장됩니다.",
      "직접 로그아웃하거나 계정을 해제하면 접속을 종료합니다.",
    ],
  },
  {
    id: "2026-11-13.3",
    date: "2026-11-13",
    title: "야간 근무·월 시급",
    changes: [
      "자정을 넘는 근무와 누락 기록을 날짜·시간으로 직접 입력할 수 있습니다.",
      "월 시급과 하루 시급을 나누고, 같은 달 변경 충돌을 확인합니다.",
      "메모만 정정할 때 원래 기록의 초 단위 시각을 유지합니다.",
      "출퇴근 화면은 계속 유지하며, 관리자의 2분 미사용 잠금을 제거했습니다.",
    ],
  },
  {
    id: "2026-11-13.2",
    date: "2026-11-13",
    title: "업데이트 안내·조회 개선",
    changes: [
      "업데이트 전에 안내하고, 적용 후 변경 내역을 확인할 수 있습니다.",
      "여러 업데이트를 한 목록에 모아 스크롤로 볼 수 있습니다.",
      "관리자 화면의 중복 조회와 불필요한 자료 요청을 줄였습니다.",
    ],
  },
  {
    id: "2026-11-13.1",
    date: "2026-11-13",
    title: "한국 공휴일 자동 반영",
    changes: [
      "공식 자료에 등록된 공휴일·대체·임시공휴일을 자동 반영합니다.",
      "공휴일 변경 검토와 갱신 상태를 설정에서 확인할 수 있습니다.",
      "연결 오류가 나도 기존 휴일과 확정 정산본은 유지됩니다.",
    ],
  },
  {
    id: "2026-11-12.1",
    date: "2026-11-12",
    title: "출퇴근 안정성·백업",
    changes: [
      "동시 입력과 통신 재시도 때 중복 기록을 방지합니다.",
      "근무·급여 조회를 개선하고, 백업 파일 검사 기능을 추가했습니다.",
    ],
  },
];

export function parseAppRelease(value: unknown): AppRelease | null {
  if (!value || typeof value !== "object") return null;
  const info = value as AppRelease;
  if (
    typeof info.revision !== "string" ||
    !/^[a-f0-9]{16}$/.test(info.revision) ||
    typeof info.releaseId !== "string" ||
    !Array.isArray(info.releases) ||
    !info.releases.length ||
    info.releases.length > 30
  )
    return null;
  const ids = new Set<string>();
  for (const note of info.releases) {
    if (
      !note ||
      typeof note.id !== "string" ||
      note.id.length > 60 ||
      ids.has(note.id) ||
      typeof note.title !== "string" ||
      note.title.length > 100 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(note.date) ||
      !Array.isArray(note.changes) ||
      !note.changes.length ||
      note.changes.length > 20 ||
      note.changes.some((item) => typeof item !== "string" || item.length > 300)
    )
      return null;
    ids.add(note.id);
  }
  return ids.has(info.releaseId) ? info : null;
}

export function releaseNotesSince(info: AppRelease, priorId?: string) {
  const current = info.releases.findIndex((note) => note.id === info.releaseId);
  const previous = info.releases.findIndex((note) => note.id === priorId);
  if (previous >= 0 && previous <= current) return [];
  return info.releases.slice(current, previous >= 0 ? previous : undefined);
}
