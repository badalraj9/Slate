export async function library<T>(action?:object,project?:string,compact=false):Promise<T>{
  const params=new URLSearchParams(scope);
  if(project)params.set('project',project);
  params.set(action?'manage':'library',compact?'compact':'1');
  const res=await fetch('/api/workspace?'+params,action?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(action)}:undefined);
  const data=await res.json();
  if(!res.ok)throw Error(data.message??'Workspace unavailable');
  return data;
}
import type { BoardState, UiOp } from '../shared/types';

const params=new URLSearchParams(location.search);
export const scope=new URLSearchParams([...params].filter(([k])=>k==='sheet'||k==='project')).toString();
export async function workspace<T>(action?:object,version?:string):Promise<T>{
  const response=await fetch('/api/workspace?'+scope+(version?'&version='+encodeURIComponent(version):''),action?
    {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(action)}:undefined);
  const data=await response.json();
  if(!response.ok)throw Error(data.message??'Workspace unavailable');
  return data;
}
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
  const response = await fetch('/api/board?'+scope);
  if (!response.ok) throw new ApiError(response.status, 'load_failed', 'Could not load the board');
  return response.json();
}

export async function postOp(
  op: UiOp,
  expectedRevision: number,
): Promise<{ state: BoardState; result: unknown }> {
  const response = await fetch('/api/board?'+scope, {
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
  const stream = new EventSource('/api/events?'+scope);
  stream.addEventListener('presence', event => presence(event.data === 'true'));
  stream.addEventListener('pointer',event=>{const {id,expires}=JSON.parse(event.data);point(id,expires)});
  stream.onmessage = listener;
  stream.onerror = offline;
  return () => stream.close();
}
