import { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft, Download, Calendar,
  CheckCircle2, AlertCircle, RefreshCw,
  ChevronLeft, ChevronRight, ChevronDown,
  Trash2,
  Play
} from 'lucide-react';

import { API_URL, apiFetch } from '../../config/api';
import { Facts } from '../../components/ui/Facts';
import { RunState } from '../../components/ui/State';
import { Button } from '../../components/ui/Button';
import { IconButton, Search as CdsSearch, TextInput, ContentSwitcher, Switch, Loading, Select, SelectItem } from '@carbon/react';

interface Execution {
  id: string;
  status: 'running' | 'completed' | 'failed' | 'pending';
  triggerType?: string;
  startedAt: string;
  endedAt?: string;
  duration?: number;
  error?: string;
  pid?: string;
  logs: LogEntry[];
}

interface LogEntry {
  timestamp: string;
  level: 'info' | 'success' | 'error' | 'warning' | 'debug';
  message: string;
  nodeId?: string;
  nodeName?: string;
  details?: any;
  data?: any;
}

interface Scheduler {
  id: string;
  flowId: string;
  flowName: string;
  projectName: string;
  projectColor: string;
  schedule: string;
}

const ITEMS_PER_PAGE = 20;

const STARTED: Record<string, string> = {
  schedule: 'on schedule', manual: 'started by hand', api: 'called by API', basket: 'started by a basket',
};

// Format duration
const formatDuration = (seconds?: number) => {
  if (!seconds) return '-';
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}m ${secs.toString().padStart(2, '0')}s`;
};

export default function SchedulerLogs() {
  const navigate = useNavigate();
  const { flowId } = useParams();
  const [query] = useSearchParams();
  const logContainerRef = useRef<HTMLDivElement>(null);
  
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [scheduler, setScheduler] = useState<Scheduler | null>(null);
  const [executions, setExecutions] = useState<Execution[]>([]);
  const [selectedExecution, setSelectedExecution] = useState<Execution | null>(null);
  const [logsLoading, setLogsLoading] = useState(false);

  const [expandedLog, setExpandedLog] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [forceRunning, setForceRunning] = useState(false);

  // Delete all executions for this flow
  const deleteExecutions = async () => {
    if (!scheduler?.flowId) return;
    
    const year = new Date().getFullYear();
    if (!confirm(`Delete every run and log of this flow from ${year}?\n\nThe flow can then run again for that period.`)) {
      return;
    }
    
    setDeleting(true);
    try {
      const res = await apiFetch(`${API_URL}/executions/flow/${scheduler.flowId}?year=${year}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      
      if (data.success) {
        
        fetchData();
      } else {
        alert('Could not delete the runs: ' + data.error);
      }
    } catch (e) {
      alert('Error: ' + e);
    } finally {
      setDeleting(false);
    }
  };

  // Force run the flow
  const forceRun = async () => {
    if (!scheduler?.flowId) return;
    
    if (!confirm('Run this flow now? It runs even if it already ran for this period.')) {
      return;
    }
    
    setForceRunning(true);
    try {
      const year = new Date().getFullYear();
      const res = await fetch(`${API_URL}/flows/${scheduler.flowId}/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          params: { year },
          force: true 
        }),
      });
      const data = await res.json();
      
      if (data.success) {
        alert('The flow has started. Run ID: ' + data.data?.id);
        fetchData();
      } else {
        alert('Could not start the flow: ' + data.error);
      }
    } catch (e) {
      alert('Error: ' + e);
    } finally {
      setForceRunning(false);
    }
  };

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [logLevelFilter, setLogLevelFilter] = useState<string>('all');
  const [page, setPage] = useState(1);
  
  // Date Filters
  const [dateFilter, setDateFilter] = useState<string>('all');
  const [customDateRange, setCustomDateRange] = useState<{ start: string; end: string }>({ start: '', end: '' });
  const [showDatePicker, setShowDatePicker] = useState(false);

  // Date filter options
  const dateFilterOptions = [
    { value: 'all', label: 'All Time' },
    { value: 'today', label: 'Today' },
    { value: 'yesterday', label: 'Yesterday' },
    { value: '7days', label: 'Last 7 Days' },
    { value: '30days', label: 'Last 30 Days' },
    { value: 'custom', label: 'Custom Range...' },
  ];

  // Get date range for filter
  const getDateRange = (filter: string) => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    
    switch (filter) {
      case 'today':
        return { start: today, end: new Date(today.getTime() + 86400000) };
      case 'yesterday':
        const yesterday = new Date(today.getTime() - 86400000);
        return { start: yesterday, end: today };
      case '7days':
        return { start: new Date(today.getTime() - 7 * 86400000), end: new Date(today.getTime() + 86400000) };
      case '30days':
        return { start: new Date(today.getTime() - 30 * 86400000), end: new Date(today.getTime() + 86400000) };
      case 'custom':
        if (customDateRange.start && customDateRange.end) {
          return { 
            start: new Date(customDateRange.start), 
            end: new Date(new Date(customDateRange.end).getTime() + 86400000) 
          };
        }
        return { start: null, end: null };
      default:
        return { start: null, end: null };
    }
  };

  // Load logs for a specific execution
  const loadExecutionLogs = async (exec: Execution): Promise<void> => {
    setLogsLoading(true);
    try {
      const res = await fetch(`${API_URL}/executions/${exec.id}/logs`);
      const data = await res.json();
      
      if (data.success && data.data.logs) {
        const logsWithParsedDetails = data.data.logs.map((log: LogEntry) => ({
          ...log,
          // Parse details if it's a string
          details: typeof log.details === 'string' ? JSON.parse(log.details) : log.details,
        }));
        
        const execWithLogs = { ...exec, logs: logsWithParsedDetails };
        setExecutions(prev => prev.map(e => e.id === exec.id ? execWithLogs : e));
        setSelectedExecution(execWithLogs);
      } else {
        setSelectedExecution(exec);
      }
    } catch (err) {
      console.error('Error loading logs:', err);
      setSelectedExecution(exec);
    } finally {
      setLogsLoading(false);
    }
  };

  // Loads the runs and opens `wanted` (from a link), else the newest
  const fetchData = async (wanted?: string | null) => {
    if (!flowId) {
      setError('No flow ID provided');
      setLoading(false);
      return;
    }
    
    // Reset state when flowId changes
    setExecutions([]);
    setSelectedExecution(null);
    
    try {
      setLoading(true);
      setError(null);
      
      // Fetch flow details + linked schedulers
      const [flowRes, schRes] = await Promise.all([
        fetch(`${API_URL}/flows/${flowId}`),
        fetch(`${API_URL}/schedulers/by-flow/${flowId}`),
      ]);
      const flowData = await flowRes.json();
      const schData = await schRes.json();

      if (!flowData.success) {
        setError('Flow not found');
        setLoading(false);
        return;
      }

      const flow = flowData.data;
      const schedulers = schData.success ? schData.data : [];
      const primaryScheduler = schedulers[0];

      setScheduler({
        id: primaryScheduler?.id || `sched-${flow.id}`,
        flowId: flow.id,
        flowName: flow.name,
        projectName: flow.project?.name || 'Unknown Project',
        projectColor: flow.project?.color || 'blue',
        schedule: primaryScheduler?.schedule || 'No schedule',
      });
      
      // Fetch executions from API
      const execRes = await fetch(`${API_URL}/executions?flowId=${flowId}&limit=100`);
      const execData = await execRes.json();
      
      if (execData.success && execData.data.executions?.length > 0) {
        const toExecution = (e: any): Execution => ({
          id: e.id,
          status: e.status === 'Running' ? 'running' : 
                  e.status === 'Completed' || e.status === 'Success' ? 'completed' : 
                  e.status === 'Failed' ? 'failed' : 'pending',
          triggerType: e.triggerType,
          startedAt: e.startedAt,
          endedAt: e.endedAt,
          duration: e.endedAt ? Math.round((new Date(e.endedAt).getTime() - new Date(e.startedAt).getTime()) / 1000) : undefined,
          error: e.error,
          pid: e.pid,
          logs: [],
        });
        const execs: Execution[] = execData.data.executions.map(toExecution);

        if (wanted && !execs.some((e) => e.id === wanted)) {
          // Older than the runs listed here
          const older = await fetch(`${API_URL}/executions/${wanted}/logs`).then((r) => r.json()).catch(() => null);
          if (older?.success && older.data.execution.flowId === flowId) execs.push(toExecution(older.data.execution));
        }
        const at = Math.max(0, execs.findIndex((e) => e.id === wanted));
        setExecutions(execs);
        setPage(Math.floor(at / ITEMS_PER_PAGE) + 1);
        await loadExecutionLogs(execs[at]);
      } else {
        setExecutions([]);
        setSelectedExecution(null);
      }
    } catch (err) {
      console.error('Error fetching data:', err);
      setError('Failed to fetch scheduler data');
    } finally {
      setLoading(false);
    }
  };

  // Fetch data when flowId changes
  useEffect(() => {
    fetchData(query.get('run'));
  }, [flowId]);

  // Load logs when selecting execution
  const handleSelectExecution = async (exec: Execution) => {
    if (exec.logs.length === 0) {
      await loadExecutionLogs(exec);
    } else {
      setSelectedExecution(exec);
    }
  };

  useEffect(() => { setPage(1); }, [searchTerm, statusFilter, dateFilter, customDateRange]);

  // Filter executions
  const filteredExecutions = useMemo(() => {
    return executions.filter(exec => {
      const matchesSearch = !searchTerm || 
        exec.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
        exec.error?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        exec.pid?.includes(searchTerm);
      
      const matchesStatus = statusFilter === 'all' || exec.status === statusFilter;
      
      // Date filtering
      let matchesDate = true;
      if (dateFilter !== 'all') {
        const { start, end } = getDateRange(dateFilter);
        if (start && end) {
          const execDate = new Date(exec.startedAt);
          matchesDate = execDate >= start && execDate < end;
        }
      }
      
      return matchesSearch && matchesStatus && matchesDate;
    });
  }, [executions, searchTerm, statusFilter, dateFilter, customDateRange]);

  // Filter logs
  const filteredLogs = useMemo(() => {
    if (!selectedExecution) return [];
    
    return selectedExecution.logs.filter(log => {
      const matchesLevel = logLevelFilter === 'all' || log.level === logLevelFilter;
      const matchesSearch = !searchTerm || 
        log.message.toLowerCase().includes(searchTerm.toLowerCase()) ||
        log.nodeName?.toLowerCase().includes(searchTerm.toLowerCase());
      return matchesLevel && matchesSearch;
    });
  }, [selectedExecution, logLevelFilter, searchTerm]);

  // Calculate stats
  const stats = useMemo(() => {
    const total = executions.length;
    const success = executions.filter(e => e.status === 'completed').length;
    const failed = executions.filter(e => e.status === 'failed').length;
    const running = executions.filter(e => e.status === 'running').length;
    const avgDuration = executions.length > 0 
      ? Math.round(executions.reduce((acc, e) => acc + (e.duration || 0), 0) / executions.length)
      : 0;
    
    return { total, success, failed, running, avgDuration, successRate: total > 0 ? Math.round((success / total) * 100) : 0 };
  }, [executions]);

  // Pagination
  const totalPages = Math.ceil(filteredExecutions.length / ITEMS_PER_PAGE);
  const paginatedExecutions = filteredExecutions.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);

  // Log level counts
  const logLevelCounts = useMemo(() => {
    if (!selectedExecution) return {};
    const counts: Record<string, number> = {};
    selectedExecution.logs.forEach(log => {
      counts[log.level] = (counts[log.level] || 0) + 1;
    });
    return counts;
  }, [selectedExecution]);

  const exportLogs = () => {
    if (!selectedExecution) return;
    
    const content = filteredLogs.map(log => 
      `[${new Date(log.timestamp).toISOString()}] [${log.level}] [${log.nodeName || 'system'}] ${log.message}`
    ).join('\n');
    
    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${scheduler?.flowName || 'scheduler'}-${selectedExecution.id.slice(0, 8)}.log`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50">
        <Loading withOverlay={false} description="Loading scheduler data" />
        <p className="text-gray-500">Loading scheduler data...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50">
        <AlertCircle className="h-16 w-16 text-red-400 mb-4" />
        <p className="text-lg font-medium text-gray-900">{error}</p>
        <Button
          onClick={() => navigate('/schedulers')}
          className="mt-4"
          leftIcon={<ArrowLeft className="h-4 w-4" />}
        >
          Back to Schedulers
        </Button>
      </div>
    );
  }

  return (
    <div className="app-page app-logs">
      <header>
        <div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <IconButton kind="ghost" size="md" label="Back" align="bottom-start" onClick={() => navigate(-1)}>
                <ArrowLeft className="h-5 w-5" />
              </IconButton>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-lg font-bold text-gray-900">{scheduler?.flowName}</h1>
                </div>
                <p className="truncate text-[13px] text-gray-600">{[scheduler?.projectName, scheduler?.schedule].filter(Boolean).join(', ')}</p>
              </div>
            </div>
            
            <div className="flex flex-wrap items-center gap-2">
              {/* Date Range Filter */}
              <div className="relative">
                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => setShowDatePicker(!showDatePicker)}
                  leftIcon={<Calendar className="h-4 w-4" />}
                  rightIcon={<ChevronDown className={`h-4 w-4 transition-transform ${showDatePicker ? 'rotate-180' : ''}`} />}
                >
                  {dateFilterOptions.find(o => o.value === dateFilter)?.label}
                </Button>
                
                {showDatePicker && (
                  <div className="absolute top-full right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg z-30 min-w-[180px]">
                    {dateFilterOptions.map((option) => (
                      <button
                        key={option.value}
                        onClick={() => {
                          setDateFilter(option.value);
                          if (option.value !== 'custom') {
                            setShowDatePicker(false);
                          }
                        }}
                        className={`w-full text-left px-4 py-2.5 text-sm hover:bg-gray-50 first:rounded-t-lg last:rounded-b-lg flex items-center gap-2 ${
                          dateFilter === option.value ? 'bg-blue-50 text-blue-700' : 'text-gray-700'
                        }`}
                      >
                        {dateFilter === option.value && <CheckCircle2 className="h-4 w-4" />}
                        <span className={dateFilter === option.value ? 'ml-0' : 'ml-6'}>{option.label}</span>
                      </button>
                    ))}
                  </div>
                )}
                
                {/* Custom Date Range Popup */}
                {showDatePicker && dateFilter === 'custom' && (
                  <div className="absolute top-full right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg z-40 p-4 w-72">
                    <p className="text-sm font-medium text-gray-900 mb-3">Custom Date Range</p>
                    <div className="space-y-3">
                      <div>
                        <TextInput
                          id="scheduler-logs-start-date"
                          labelText="Start Date"
                          type="date"
                          value={customDateRange.start}
                          onChange={(e) => setCustomDateRange(prev => ({ ...prev, start: e.target.value }))}
                        />
                      </div>
                      <div>
                        <TextInput
                          id="scheduler-logs-end-date"
                          labelText="End Date"
                          type="date"
                          value={customDateRange.end}
                          onChange={(e) => setCustomDateRange(prev => ({ ...prev, end: e.target.value }))}
                        />
                      </div>
                      <div className="flex gap-2 pt-2">
                        <Button size="sm" className="flex-1" onClick={() => setShowDatePicker(false)}>
                          Apply
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setDateFilter('all');
                            setCustomDateRange({ start: '', end: '' });
                            setShowDatePicker(false);
                          }}
                        >
                          Reset
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
              
              <IconButton kind="ghost" size="md" label="Refresh" onClick={() => fetchData()}>
                <RefreshCw className="h-4 w-4" />
              </IconButton>
              
              {/* Force Run Button */}
              <Button
                variant="secondary"
                onClick={forceRun}
                disabled={forceRunning}
                title="Run this flow now"
                leftIcon={<Play className="h-4 w-4" />}
              >
                {forceRunning ? 'Running' : 'Run now'}
              </Button>
              
              {/* Delete Executions Button */}
              <Button
                variant="secondary"
                onClick={deleteExecutions}
                disabled={deleting}
                title="Delete execution logs for this year"
                leftIcon={<Trash2 className="h-4 w-4" />}
              >
                {deleting ? 'Deleting' : 'Clear logs'}
              </Button>
            </div>
          </div>
        </div>
      </header>

      <Facts items={[
        { label: 'Runs', value: stats.total },
        { label: 'Completed', value: `${stats.successRate}%` },
        { label: 'Failed', value: stats.failed, bad: stats.failed > 0 },
        { label: 'Running now', value: stats.running },
        { label: 'Average time', value: formatDuration(stats.avgDuration) },
      ]} />

      <div className="app-logs__panes">
          {/* Left Panel - Execution List */}
          <div className="app-logs__list cds--tile app-tile !p-0 flex flex-col">
            {/* Filters - Compact */}
            <div className="p-3 border-b border-gray-200">
              <div className="mb-2">
                <CdsSearch
                  id="scheduler-logs-search"
                  size="md"
                  labelText="Search executions"
                  value={searchTerm}
                  onChange={(e: any) => setSearchTerm(e.target.value)}
                  onClear={() => setSearchTerm('')}
                  placeholder="Search runs"
                />
              </div>

              <ContentSwitcher
                size="sm"
                selectedIndex={Math.max(0, (['all', 'running', 'completed', 'failed'] as const).indexOf(statusFilter as any))}
                onChange={({ name }: any) => setStatusFilter(name)}
              >
                {([['all', 'All'], ['running', 'Running'], ['completed', 'Done'], ['failed', 'Failed']] as const).map(([status, label]) => (
                  <Switch key={status} name={status} text={label} />
                ))}
              </ContentSwitcher>
            </div>

            {/* Execution List - Compact Cards */}
            <div className="flex-1 overflow-auto">
              {paginatedExecutions.length > 0 ? paginatedExecutions.map((exec) => {
                const isSelected = selectedExecution?.id === exec.id;
                return (
                  <button
                    key={exec.id}
                    onClick={() => handleSelectExecution(exec)}
                    aria-current={isSelected || undefined}
                    className="app-logs__run"
                  >
                    <span className="flex items-center justify-between gap-2">
                      <b>{new Date(exec.startedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' })}</b>
                      <RunState status={exec.status} />
                    </span>
                    <small>{formatDuration(exec.duration)}, {STARTED[exec.triggerType || ''] || 'started by the system'} <code>{exec.id.slice(0, 8)}</code></small>
                  </button>
                );
              }) : (
                <div className="flex flex-col items-center justify-center h-full text-gray-400">
                  <p className="text-sm">No executions found</p>
                  {searchTerm && (
                    <Button variant="ghost" size="sm" className="mt-2" onClick={() => setSearchTerm('')}>
                      Clear search
                    </Button>
                  )}
                </div>
              )}
            </div>

            {/* Pagination - Compact */}
            {totalPages > 1 && (
              <div className="p-3 border-t border-gray-200 flex items-center justify-between">
                <IconButton kind="ghost" size="sm" label="Previous page" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}>
                  <ChevronLeft className="h-4 w-4" />
                </IconButton>
                <span className="text-xs text-gray-500">
                  {page} / {totalPages}
                </span>
                <IconButton kind="ghost" size="sm" label="Next page" onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}>
                  <ChevronRight className="h-4 w-4" />
                </IconButton>
              </div>
            )}
          </div>

          {/* Right Panel - Logs */}
          <div className="app-logs__log flex min-w-0 flex-col">
            {selectedExecution ? (
              <div className="cds--tile app-tile !p-0 flex flex-col h-full overflow-hidden">
                {/* Log Header - Compact */}
                <div className="px-3 py-2 border-b border-gray-200 bg-gray-50 rounded-t-lg">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 min-w-0">
                      <h2 className="font-semibold whitespace-nowrap">Log</h2>
                      <span className="text-xs text-gray-400 font-mono truncate">{selectedExecution.id.slice(0, 16)}</span>
                      {selectedExecution.status === 'running' && (
                        <span className="flex items-center gap-1 text-[12px] text-emerald-600">
                          <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse" />
                          Live
                        </span>
                      )}
                    </div>
                    
                    <div className="flex items-center gap-2">
                      <Select id="log-level" size="sm" labelText="Level" hideLabel className="w-36" value={logLevelFilter}
                        onChange={(e) => setLogLevelFilter(e.target.value as typeof logLevelFilter)}>
                        {(['all', 'debug', 'info', 'success', 'warning', 'error'] as const).map((level) => (
                          <SelectItem key={level} value={level} text={`${level === 'all' ? 'All levels' : level[0].toUpperCase() + level.slice(1)}${logLevelCounts[level] ? ` ${logLevelCounts[level]}` : ''}`} />
                        ))}
                      </Select>
                      <Button variant="secondary" size="sm" onClick={exportLogs} leftIcon={<Download className="h-4 w-4" />}>
                        Export
                      </Button>

                    </div>
                  </div>
                  
                  {/* Execution Info Bar - Compact */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1.5 text-xs text-gray-500">
                    <span>Started: {new Date(selectedExecution.startedAt).toLocaleString('en-GB')}</span>
                    {selectedExecution.endedAt && (
                      <span>Ended: {new Date(selectedExecution.endedAt).toLocaleString('en-GB')}</span>
                    )}
                    {selectedExecution.duration && (
                      <span>Duration: {formatDuration(selectedExecution.duration)}</span>
                    )}
                    {selectedExecution.pid && (
                      <span className="font-mono text-gray-400">PID: {selectedExecution.pid}</span>
                    )}
                  </div>
                  
                  {selectedExecution.error && (
                    <div className="mt-2 px-2 py-1.5 bg-red-50 border border-red-200 rounded text-xs text-red-700 font-mono">
                      <span className="font-bold">Error:</span> {selectedExecution.error}
                    </div>
                  )}
                </div>

                {/* Content Area */}
                {/* Log Content */}
                <div 
                  ref={logContainerRef}
                  className="flex-1 overflow-auto bg-white rounded-b-lg p-3 font-mono text-xs"
                >
                  {logsLoading ? (
                    <div className="flex flex-col items-center justify-center h-full text-gray-400">
                      <Loading withOverlay={false} small description="Loading logs" />
                      <p className="mt-2">Loading logs...</p>
                    </div>
                  ) : filteredLogs.length > 0 ? (
                    <div className="space-y-1">
                      {filteredLogs.map((log, idx) => {
                        const isExpanded = expandedLog === idx;
                        
                        return (
                          <div 
                            key={idx}
                            className="group"
                          >
                            <div 
                              onClick={() => log.details && setExpandedLog(isExpanded ? null : idx)}
                              className="flex items-start gap-3 hover:bg-gray-50 rounded cursor-pointer px-1 py-0.5"
                            >
                              <span className="text-gray-400 flex-shrink-0 tabular-nums leading-5">
                                {new Date(log.timestamp).toLocaleTimeString('en-GB')}
                              </span>
                              
                              <span className={`flex-shrink-0 self-start w-16 text-center px-1.5 rounded text-[12px] font-semibold leading-5 ${
                                log.level === 'error' ? 'text-red-700 bg-red-50' :
                                log.level === 'warning' ? 'text-amber-700 bg-amber-50' :
                                log.level === 'debug' ? 'text-purple-700 bg-purple-50' :
                                log.level === 'success' ? 'text-green-700 bg-green-50' :
                                'text-blue-700 bg-blue-50'
                              }`}>
                                {log.level}
                              </span>
                              
                              <span className="text-gray-800 flex-1 min-w-0 break-words leading-5">
                                {log.nodeName && <span className="text-blue-600">[{log.nodeName}] </span>}
                                {log.message}
                              </span>
                              
                              {log.details && (
                                <span className="text-gray-400 flex-shrink-0 leading-5">
                                  {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                                </span>
                              )}
                            </div>
                            
                            {isExpanded && log.details && (
                              <div className="ml-16 p-3 bg-gray-50 rounded text-xs text-gray-700 font-mono max-h-96 overflow-auto">
                                <pre className="whitespace-pre-wrap break-all">{JSON.stringify(log.details, null, 2)}</pre>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center h-full text-gray-500">
                      <p>Nothing at this level</p>
                      <Button variant="ghost" size="sm" className="mt-2" onClick={() => { setLogLevelFilter('all'); setSearchTerm(''); }}>
                        Show all levels
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="cds--tile app-tile flex items-center justify-center h-full">
                <div className="text-center text-gray-400">
                  <p className="text-lg font-medium text-gray-600">Select an execution</p>
                  <p className="text-sm mt-1">Click on an execution from the list to view its logs</p>
                </div>
              </div>
            )}
          </div>
        </div>
    </div>
  );
}
