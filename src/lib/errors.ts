// 화면에 보여 줄 오류 문장. 우리가 만든 오류는 그 문장을 그대로, 그 밖의 오류는 안내 문장으로 바꾼다.
export class AppError extends Error {}

export const LOGIN_LOST = "관리자 로그인이 풀렸어요. 다시 로그인해 주세요";

export const ownerApiError = (e: unknown) => (e instanceof AppError ? e.message : "잠시 뒤 다시 시도해 주세요");
