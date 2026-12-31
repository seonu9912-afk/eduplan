/** Short-lived recovery copies, never a source for school calculations or automatic writes. */
export type LocalDraft<T = unknown> = {
  key: string;
  userId: string;
  workspaceId: string;
  baseVersion: number;
  document: T;
  // Drafts written before revision checks are identified by their save time.
  revision?: string;
  savedAt: number;
  expiresAt: number;
};
let activeOwner: string | null = null;
export function beginDraftSession(userId: string) {
  activeOwner = userId;
  return pruneDrafts(userId);
}
const NAME = "eduplan-recovery-v1",
  STORE = "drafts",
  TTL = 4 * 60 * 60 * 1000;
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(NAME, 1);
    r.onupgradeneeded = () =>
      r.result.createObjectStore(STORE, { keyPath: "key" });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () =>
      reject(Error("이 기기에서 임시 보존을 사용할 수 없습니다."));
  });
}
async function transaction<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode),
        r = action(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(r.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
export class DraftConflict extends Error {}

// A read and its conditional write must share the same transaction. Another
// tab can save or restore this course even while this tab has a dialog open.
async function changeDraft(
  key: string,
  userId: string,
  expected: LocalDraft | null,
  next: LocalDraft | null,
) {
  let changed = false;
  await transaction("readwrite", (store) => {
    const request: IDBRequest<LocalDraft | undefined> = store.get(key);
    request.onsuccess = () => {
      const current = request.result;
      if (activeOwner !== userId || (current && current.userId !== userId))
        return;
      if (expected) {
        // Never recreate a draft discarded or saved elsewhere.
        if (!current && next) return;
        if (current && (current.revision !== expected.revision ||
            current.savedAt !== expected.savedAt)) return;
      } else if (current && current.expiresAt > Date.now()) return;
      if (next) store.put(next);
      else store.delete(key);
      changed = true;
    };
    return request;
  });
  if (!changed) throw new DraftConflict("기기 초안이나 로그인 계정이 변경되었습니다.");
}

export async function writeDraft<T>(
  input: Omit<LocalDraft<T>, "savedAt" | "expiresAt" | "revision">,
  expected: LocalDraft | null,
) {
  const savedAt = Date.now();
  const next = { ...input, revision: crypto.randomUUID(), savedAt, expiresAt: input.key.startsWith("lab-saved-v2:") ? Number.MAX_SAFE_INTEGER : savedAt + TTL };
  await changeDraft(input.key, input.userId, expected, next);
  return next;
}
export async function readDraft<T>(
  key: string,
  userId: string,
): Promise<LocalDraft<T> | null> {
  const d = await transaction<LocalDraft<T> | undefined>("readonly", (s) =>
    s.get(key),
  );
  return activeOwner === userId && d?.userId === userId && d.expiresAt > Date.now()
    ? d
    : null;
}
export async function removeDraft(expected: LocalDraft) {
  await changeDraft(expected.key, expected.userId, expected, null);
}
export async function clearDrafts() {
  activeOwner = null;
  await transaction("readwrite", (s) => s.clear());
}
async function pruneDrafts(userId: string) {
  await transaction("readwrite", (store) => {
    const request = store.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor || activeOwner !== userId) return;
      const draft: LocalDraft = cursor.value;
      if (draft.userId !== userId || draft.expiresAt <= Date.now())
        cursor.delete();
      cursor.continue();
    };
    return request;
  });
}
