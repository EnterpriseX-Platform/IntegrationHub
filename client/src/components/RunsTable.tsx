import { Link, useNavigate } from 'react-router-dom';
import { API_URL } from '../config/api';
import { ago, duration } from '../lib/time';
import { RunState } from './ui/State';

export interface Run {
  id: string; flowId?: string; projectId?: string; status: string; startedAt: string; durationMs?: number | null;
  sourceId?: string; error?: string | null;
  flow?: { name: string } | null; project?: { name: string } | null; repoTable?: { name: string } | null;
}

export async function getData<T>(path: string): Promise<T> {
  const body = await (await fetch(`${API_URL}${path}`)).json();
  if (!body.success) throw new Error(body.error || 'The server did not answer');
  return body.data;
}

export const countRuns = async (query: string) =>
  (await getData<{ pagination: { totalCount: number } }>(`/executions?limit=1&${query}`)).pagination.totalCount;

/** Midnight today, as the query the runs API takes. */
export function sinceMidnight(): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return `since=${encodeURIComponent(d.toISOString())}`;
}

/** Runs, newest first. A row opens the run's log. */
export function RunsTable({ runs, projects = true, none }: { runs: Run[]; projects?: boolean; none: string }) {
  const navigate = useNavigate();
  return (
    <div className="app-table">
      <table>
        <thead>
          <tr>
            <th>Flow</th>
            {projects && <th className="app-hide-s">Project</th>}
            <th>Status</th><th className="app-hide-s">Time taken</th><th>Started</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => {
            const to = r.flowId ? `/schedulers/${r.flowId}/logs?run=${r.id}` : '';
            return (
              <tr key={r.id} className={to ? 'cursor-pointer' : ''} onClick={() => to && navigate(to)} title={r.error || undefined}>
                <td className="app-table__main">
                  {to ? <Link to={to} onClick={(e) => e.stopPropagation()}>{r.flow?.name || 'Deleted flow'}</Link> : `Import: ${r.repoTable?.name || r.sourceId || 'table'}`}
                </td>
                {projects && <td className="app-hide-s app-table__clip">{r.project?.name || 'Data repository'}</td>}
                <td><RunState status={r.status} /></td>
                <td className="app-hide-s">{duration(r.durationMs)}</td>
                <td>{ago(r.startedAt)}</td>
              </tr>
            );
          })}
          {!runs.length && <tr><td colSpan={5} className="app-none">{none}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
