export type SaveMode = {
  /** 양을 증감분으로 저장해 다른 기기의 변경과 합친다. */
  relative?: boolean
  /** 서버의 최신 값이 화면과 같을 때만 한꺼번에 저장한다. 인터넷 연결이 필요하다. */
  checked?: boolean
  /** 되돌리는 저장이면 원래 순서도 되살린다. */
  undo?: boolean
}
export type SaveProblem = 'conflict' | 'offline' | 'failed'
export class SaveError extends Error {
  constructor(readonly problem: SaveProblem) {
    super(problem)
  }
}
/** 저장하지 못한 이유. 모두 저장했으면 undefined. */
export function problemOf(error: unknown): SaveProblem {
  if (error instanceof SaveError) return error.problem
  return (error as { code?: string } | undefined)?.code === 'unavailable' ? 'offline' : 'failed'
}
