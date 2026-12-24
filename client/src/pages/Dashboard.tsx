import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { IconButton, Loading } from '@carbon/react';
import { Renew } from '@carbon/icons-react';
import { RunsTable, countRuns, getData, sinceMidnight, type Run } from '../components/RunsTable';
import { Facts, type Fact } from '../components/ui/Facts';
import { State, isActive } from '../components/ui/State';

interface Project { id: string; name: string; status: string; flowCount?: number; lastActivity?: string; updatedAt: string }
interface Data { projects: Project[]; runs: Run[]; facts: Fact[] }

export default function Dashboard() {
  const navigate = useNavigate();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const today = sinceMidnight();
    setBusy(true);
    try {
      const [projects, latest, runs, failed, running, schedulers] = await Promise.all([
        getData<Project[]>('/projects'),
        getData<{ executions: Run[] }>('/executions?limit=8'),
        countRuns(today),
        countRuns(`${today}&status=failed`),
        countRuns('status=running'),
        getData<{ enabled: boolean }[]>('/schedulers').catch(() => null),
      ]);
      const on = (schedulers || []).filter((s) => s.enabled).length;
      setData({
        projects: projects.slice(0, 8),
        runs: latest.executions,
        facts: [
          { label: 'Projects', value: projects.length, note: `${projects.filter((p) => isActive(p.status)).length} active`, to: '/projects' },
          { label: 'Flows', value: projects.reduce((n, p) => n + (p.flowCount || 0), 0), to: '/tasks' },
          { label: 'Runs today', value: runs, note: runs ? `${Math.round(((runs - failed) / runs) * 100)}% without errors` : undefined, to: '/executions' },
          { label: 'Failed today', value: failed, bad: failed > 0, to: '/executions' },
          { label: 'Running now', value: running, to: '/executions' },
          ...(schedulers ? [{ label: 'Schedulers on', value: on, note: schedulers.length > on ? `${schedulers.length - on} paused` : undefined, to: '/schedulers' }] : []),
        ],
      });
      setError('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="app-page">
      <div className="app-page__head">
        <h1>Dashboard</h1>
        <IconButton kind="ghost" label="Refresh" align="bottom-end" disabled={busy} onClick={load}><Renew size={20} /></IconButton>
      </div>
      {error && <p className="app-error">Could not load the dashboard: {error}</p>}
      {!data && !error && <div className="app-wait"><Loading small withOverlay={false} description="Loading dashboard" /></div>}
      {data && (
        <>
          <Facts items={data.facts} />
          <div className="app-two">
            <section>
              <div className="app-section"><h2>Latest runs</h2><Link to="/executions">All runs</Link></div>
              <RunsTable runs={data.runs} none="No flow has run yet." />
            </section>
            <section>
              <div className="app-section"><h2>Projects</h2><Link to="/projects">All projects</Link></div>
              <div className="app-table">
                <table>
                  <thead><tr><th>Name</th><th>Flows</th><th>State</th></tr></thead>
                  <tbody>
                    {data.projects.map((p) => (
                      <tr key={p.id} className="cursor-pointer" onClick={() => navigate(`/projects/${p.id}`)}>
                        <td className="app-table__main"><Link to={`/projects/${p.id}`} onClick={(e) => e.stopPropagation()}>{p.name}</Link></td>
                        <td>{p.flowCount || 0}</td>
                        <td>{isActive(p.status) ? <State tone="ok">Active</State> : <State tone="quiet">Inactive</State>}</td>
                      </tr>
                    ))}
                    {!data.projects.length && <tr><td colSpan={3} className="app-none">No projects yet.</td></tr>}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
