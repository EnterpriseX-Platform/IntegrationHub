import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ContentSwitcher, Loading, Switch, Toggle } from '@carbon/react';
import { Download } from '@carbon/icons-react';
import { API_URL } from '../config/api';
import { Button } from '../components/ui/Button';
import { Facts } from '../components/ui/Facts';
import { RunsTable, getData, type Run } from '../components/RunsTable';
import { duration } from '../lib/time';

const HOUR = 3600_000;
const LIMIT = 5000;
// How far back each range goes and how wide one bar of the charts is
const RANGES = {
  '24h': { hours: 24, bar: HOUR },
  '7d': { hours: 168, bar: 24 * HOUR },
  '30d': { hours: 720, bar: 72 * HOUR },
} as const;
type Range = keyof typeof RANGES;

const isDone = (r: Run) => ['success', 'completed'].includes(r.status.toLowerCase());
const isFailed = (r: Run) => r.status.toLowerCase() === 'failed';

function measure(runs: Run[]) {
  const times = runs.map((r) => r.durationMs).filter((ms): ms is number => !!ms).sort((a, b) => a - b);
  return {
    total: runs.length,
    done: runs.filter(isDone).length,
    failed: runs.filter(isFailed).length,
    average: times.length ? times.reduce((a, b) => a + b, 0) / times.length : 0,
    p95: times[Math.min(times.length - 1, Math.floor(times.length * 0.95))] ?? 0,
  };
}

const share = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : '0%');

const axis = { tick: { fontSize: 11, fill: 'var(--muted)' }, stroke: 'var(--line)', tickLine: false };
const tip = {
  contentStyle: { borderRadius: 6, border: '1px solid var(--line)', background: 'var(--card)', color: 'var(--ink)', fontSize: 12 },
  labelStyle: { color: 'var(--ink-2)' }, cursor: { fill: 'var(--hover)', stroke: 'var(--line)' },
};

export default function Executions() {
  const navigate = useNavigate();
  const [range, setRange] = useState<Range>('24h');
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [found, setFound] = useState(0);
  const [error, setError] = useState('');
  const [live, setLive] = useState(true);
  const [exporting, setExporting] = useState(false);

  const asked = useRef(0);
  const load = useCallback(async () => {
    const mine = ++asked.current; // an answer for a range chosen earlier is dropped
    const since = new Date(Date.now() - RANGES[range].hours * HOUR).toISOString();
    try {
      const data = await getData<{ executions: Run[]; pagination: { totalCount: number } }>(`/executions?limit=${LIMIT}&since=${encodeURIComponent(since)}`);
      if (mine !== asked.current) return;
      setRuns(data.executions);
      setFound(data.pagination.totalCount);
      setError('');
    } catch (e) {
      if (mine === asked.current) setError(`Could not load the runs: ${(e as Error).message}`);
    }
  }, [range]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [live, load]);

  const all = useMemo(() => measure(runs || []), [runs]);

  const projects = useMemo(() => {
    const groups = new Map<string, Run[]>();
    for (const r of runs || []) groups.set(r.projectId || '', [...(groups.get(r.projectId || '') || []), r]);
    return [...groups].map(([id, list]) => ({
      id, name: id ? list[0].project?.name || 'Deleted project' : 'Data repository', ...measure(list),
    })).sort((a, b) => b.total - a.total);
  }, [runs]);

  const bars = useMemo(() => {
    const { hours, bar } = RANGES[range];
    const count = Math.round((hours * HOUR) / bar);
    const now = Date.now();
    const groups: Run[][] = Array.from({ length: count }, () => []);
    for (const r of runs || []) {
      const at = count - 1 - Math.floor((now - new Date(r.startedAt).getTime()) / bar);
      if (groups[at]) groups[at].push(r);
    }
    return groups.map((list, i) => {
      const from = new Date(now - (count - i) * bar);
      const m = measure(list);
      return {
        time: range === '24h'
          ? from.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
          : from.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
        Completed: m.done, Failed: m.failed, Average: Math.round(m.average) || null,
      };
    });
  }, [runs, range]);

  const exportReport = async () => {
    setExporting(true);
    try {
      const params = new URLSearchParams({ range, format: 'xlsx' });

      const headers: Record<string, string> = {};
      const token = localStorage.getItem('token');
      if (token) headers.Authorization = `Bearer ${token}`;
      // HTTP headers are ASCII only, so the name is percent-encoded; the server decodes it
      const userStr = localStorage.getItem('user');
      const rawName = userStr ? (JSON.parse(userStr).name || JSON.parse(userStr).email || '') : '';
      if (rawName) headers['X-User-Name'] = encodeURIComponent(rawName);

      const res = await fetch(`${API_URL}/executions/export?${params}`, { headers });
      if (!res.ok) {
        let msg = 'Export failed';
        try { msg = (await res.json()).error || msg; } catch { /* not JSON */ }
        setError(msg);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `run-history-${new Date().toISOString().slice(0, 10)}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Error exporting report:', error);
      setError('Export failed');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="app-page">
      <div className="app-page__head">
        <h1>Executions</h1>
        <div className="app-page__tools">
          <Toggle id="executions-live" size="sm" labelText="Refresh by itself" labelA="Paused" labelB="Live" hideLabel={false} className="app-live" toggled={live} onToggle={setLive} />
          <ContentSwitcher
            size="md"
            className="!w-[15.5rem] shrink-0"
            selectedIndex={Object.keys(RANGES).indexOf(range)}
            onChange={({ name }) => { setRuns(null); setRange(name as Range); }}
          >
            <Switch name="24h" text="24 h" />
            <Switch name="7d" text="7 days" />
            <Switch name="30d" text="30 days" />
          </ContentSwitcher>
          <Button variant="secondary" onClick={exportReport} isLoading={exporting} title="Download the run history as a file" leftIcon={<Download />}>Export</Button>
        </div>
      </div>
      {error && <p className="app-error">{error}</p>}
      {!runs && !error && <div className="app-wait"><Loading small withOverlay={false} description="Loading runs" /></div>}
      {runs && (
        <>
          <Facts items={[
            { label: 'Runs', value: found.toLocaleString(), note: found > runs.length ? `Numbers below use the latest ${LIMIT.toLocaleString()}` : `${(found / RANGES[range].hours).toFixed(1)} an hour` },
            { label: 'Completed', value: share(all.done, all.total), note: `${all.done} of ${all.total}` },
            { label: 'Failed', value: all.failed, note: `${share(all.failed, all.total)} of runs`, bad: all.failed > 0 },
            { label: 'Running now', value: runs.filter((r) => r.status.toLowerCase() === 'running').length },
            { label: 'Average time', value: duration(all.average) || '0 ms', note: `95% under ${duration(all.p95)}` },
          ]} />
          <div className="app-two app-two--even">
            <section>
              <div className="app-section"><h2>Runs</h2><span className="app-key"><i className="bg-green-500" />Completed <i className="bg-red-500" />Failed</span></div>
              <div className="app-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={bars} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                    <CartesianGrid vertical={false} stroke="var(--line-soft)" />
                    <XAxis dataKey="time" {...axis} interval="preserveStartEnd" minTickGap={16} />
                    <YAxis {...axis} axisLine={false} width={32} allowDecimals={false} />
                    <Tooltip {...tip} />
                    <Bar dataKey="Completed" stackId="runs" fill="#24a148" isAnimationActive={false} />
                    <Bar dataKey="Failed" stackId="runs" fill="#fa4d56" isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
            <section>
              <div className="app-section"><h2>Average time</h2></div>
              <div className="app-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={bars} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                    <CartesianGrid vertical={false} stroke="var(--line-soft)" />
                    <XAxis dataKey="time" {...axis} interval="preserveStartEnd" minTickGap={16} />
                    <YAxis {...axis} axisLine={false} width={52} tickFormatter={(ms: number) => duration(ms)} />
                    <Tooltip {...tip} formatter={(ms) => duration(Number(ms))} />
                    <Line dataKey="Average" type="linear" stroke="var(--brand-ink)" strokeWidth={2} dot={{ r: 2 }} connectNulls isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>
          <div className="app-two">
            <section>
              <div className="app-section"><h2>Latest runs</h2></div>
              <RunsTable runs={runs.slice(0, 15)} none="No runs in this period." />
            </section>
            <section>
              <div className="app-section"><h2>By project</h2></div>
              <div className="app-table">
                <table>
                  <thead><tr><th>Project</th><th>Runs</th><th>Failed</th></tr></thead>
                  <tbody>
                    {projects.map((p) => (
                      <tr key={p.id} className={p.id ? 'cursor-pointer' : ''} onClick={() => p.id && navigate(`/projects/${p.id}/executions`)}>
                        <td className="app-table__main">{p.id ? <Link to={`/projects/${p.id}/executions`} onClick={(e) => e.stopPropagation()}>{p.name}</Link> : p.name}</td>
                        <td>{p.total}</td>
                        <td className={p.failed ? 'text-red-600' : ''}>{p.failed ? `${p.failed} (${share(p.failed, p.total)})` : 0}</td>
                      </tr>
                    ))}
                    {!projects.length && <tr><td colSpan={3} className="app-none">Nothing to show.</td></tr>}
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
