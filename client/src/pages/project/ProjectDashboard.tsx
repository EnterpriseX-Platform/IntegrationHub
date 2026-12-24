import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loading } from '@carbon/react';
import { Facts, type Fact } from '../../components/ui/Facts';
import { RunsTable, countRuns, getData, sinceMidnight, type Run } from '../../components/RunsTable';

interface Detail { flows?: { type?: string }[]; baskets?: unknown[]; connections?: unknown[] }

export const ProjectDashboard = ({ project }: { project: { id: string } }) => {
  const [facts, setFacts] = useState<Fact[]>([]);
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const at = `/projects/${project.id}`;
    const today = `projectId=${project.id}&${sinceMidnight()}`;
    try {
      const [detail, latest, count, failed] = await Promise.all([
        getData<Detail>(at),
        getData<{ executions: Run[] }>(`/executions?projectId=${project.id}&limit=10`),
        countRuns(today),
        countRuns(`${today}&status=failed`),
      ]);
      const flows = detail.flows || [];
      const apis = flows.filter((f) => f.type?.toUpperCase() === 'API_SPEC').length;
      setFacts([
        { label: 'Flows', value: flows.length, note: `${apis} API, ${flows.length - apis} triggered`, to: `${at}/flows` },
        { label: 'Runs today', value: count, to: `${at}/executions` },
        { label: 'Failed today', value: failed, bad: failed > 0, to: `${at}/executions` },
        { label: 'Baskets', value: detail.baskets?.length || 0, to: `${at}/baskets` },
        { label: 'Connections', value: detail.connections?.length || 0, to: `${at}/connections` },
      ]);
      setRuns(latest.executions);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }, [project.id]);

  useEffect(() => {
    load();
    const timer = setInterval(() => { if (!document.hidden) load(); }, 15000);
    return () => clearInterval(timer);
  }, [load]);

  if (!runs && !error) return <div className="app-wait"><Loading small withOverlay={false} description="Loading project" /></div>;
  return (
    <div className="app-page">
      {error && <p className="app-error">Could not load the project: {error}</p>}
      {runs && (
        <>
          <Facts items={facts} />
          <section>
            <div className="app-section"><h2>Latest runs</h2><Link to={`/projects/${project.id}/executions`}>All runs</Link></div>
            <RunsTable runs={runs} projects={false} none="No flow has run yet." />
          </section>
        </>
      )}
    </div>
  );
};

export default ProjectDashboard;
