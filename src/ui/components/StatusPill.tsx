export function StatusPill({
  open,tag,name,
  revision,
  live,
  waiting,
  notice,
}: {
  open:()=>void; tag:string; name: string;
  revision: number;
  live: boolean;
  waiting: boolean;
  notice: string | null;
}) {
  return (
    <>
      <button onClick={open} className="identity" aria-label="Projects, versions and shortcuts" title={(live ? 'Connected' : 'Updates paused') + ' · revision ' + revision}>
        <svg
          aria-hidden="true"
          viewBox="0 0 30 30"
          width="27"
          height="27"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinejoin="round"
        >
          <path d="m3 10 12-6 12 6-12 6z" fill="currentColor" />
          <path d="m3 15 12 6 12-6m-24 5 12 6 12-6" />
        </svg>
        <strong>{name}</strong>
        <i className={live ? 'online' : ''} />
        <span>{waiting ? 'Agent listening' : tag}</span>
        <b>⌄</b>
      </button>
      {notice && (
        <div role="status" className="toast">
          {notice}
        </div>
      )}
    </>
  );
}
