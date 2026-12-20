import type { BoardState, UiOp } from '../shared/types';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export async function getBoard(): Promise<BoardState> {
  const response = await fetch('/api/board');
  if (!response.ok) throw new ApiError(response.status, 'load_failed', 'Could not load the board');
  return response.json();
}

export async function postOp(
  op: UiOp,
  expectedRevision: number,
): Promise<{ state: BoardState; result: unknown }> {
  const response = await fetch('/api/board', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ expectedRevision, op }),
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new ApiError(
      response.status,
      payload.error ?? 'request_failed',
      payload.message ?? 'Action failed',
    );
  }
  return payload;
}

export function onBoardUpdated(listener: () => void, offline: () => void, presence: (waiting: boolean) => void, point:(id:string,expires:number)=>void): () => void {
  const stream = new EventSource('/api/events');
  stream.addEventListener('presence', event => presence(event.data === 'true'));
  stream.addEventListener('pointer',event=>{const {id,expires}=JSON.parse(event.data);point(id,expires)});
  stream.onmessage = listener;
  stream.onerror = offline;
  return () => stream.close();
}
