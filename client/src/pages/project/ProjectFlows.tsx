import { useState, useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Globe, Clock, Plus, Pencil, Trash2, AlertCircle, ChevronDown, ChevronRight } from 'lucide-react';
import { ContentSwitcher, Switch, Search, Loading, IconButton } from '@carbon/react';
import { CreateFlowModal } from '../../components/modals/CreateFlowModal';
import { Button } from '../../components/ui/Button';
import { State, isActive } from '../../components/ui/State';
import { Modal } from '../../components/ui/Modal';
import ApiFlowDesigner from '../ApiFlowDesigner';
import EventFlowDesigner from '../EventFlowDesigner';

import { API_URL, apiFetch } from '../../config/api';

interface Project {
  id: string;
  name: string;
}

interface Flow {
  id: string;
  name: string;
  type: 'API_SPEC' | 'TRIGGER';
  status: string;
  description?: string;
  process?: string;
  tags?: string[];
  displayOrder?: number;
  createdAt: string;
  nodes?: any;
}

// Group Header Component - Same as Projects page
interface GroupHeaderProps {
  title: string;
  count: number;
  isExpanded: boolean;
  onToggle: () => void;
}

const GroupHeader = ({ title, count, isExpanded, onToggle }: GroupHeaderProps) => (
  <button type="button" className="app-group" aria-expanded={isExpanded} onClick={onToggle}>
    {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
    {title}
    <span className="font-normal tabular-nums text-gray-500">{count}</span>
  </button>
);

const FLOW_TABS = ['all', 'api', 'trigger'] as const;

export const ProjectFlows = ({ project }: { project: Project }) => {
  const navigate = useNavigate();
  const { flowId } = useParams();
  const [flows, setFlows] = useState<Flow[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'all' | 'api' | 'trigger'>('all');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [flowToEdit, setFlowToEdit] = useState<Flow | null>(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [flowToDelete, setFlowToDelete] = useState<Flow | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  
  // Search filter
  const [searchTerm, setSearchTerm] = useState('');
  
  // Drag and drop states
  const [draggedFlow, setDraggedFlow] = useState<Flow | null>(null);
  const [dragOverFlowId, setDragOverFlowId] = useState<string | null>(null);

  useEffect(() => {
    if (!project?.id) return;
    const projectData = project as any;
    if (Array.isArray(projectData?.flows)) {
      setFlows(projectData.flows);
      setLoading(false);
    } else {
      fetchFlows();
    }
  }, [project?.id]);

  const fetchFlows = async () => {
    if (!project?.id) return;
    try {
      const response = await fetch(`${API_URL}/projects/${project.id}`);
      const result = await response.json();
      if (result.success) {
        setFlows(result.data.flows || []);
      }
    } catch (error) {
      console.error('Error fetching flows:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteFlow = async () => {
    if (!flowToDelete) return;
    
    setIsDeleting(true);
    try {
      const response = await apiFetch(`${API_URL}/flows/${flowToDelete.id}`, {
        method: 'DELETE',
      });
      
      const result = await response.json();
      if (result.success) {
        setFlows(prev => prev.filter(f => f.id !== flowToDelete.id));
        setShowDeleteModal(false);
        setFlowToDelete(null);
      } else {
        alert(result.error || 'Failed to delete flow');
      }
    } catch (error) {
      console.error('Error deleting flow:', error);
      alert('Failed to delete flow');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleDeleteClick = (e: React.MouseEvent, flow: Flow) => {
    e.stopPropagation();
    setFlowToDelete(flow);
    setShowDeleteModal(true);
  };

  const handleEditClick = (e: React.MouseEvent, flow: Flow) => {
    e.stopPropagation();
    setFlowToEdit(flow);
    setShowEditModal(true);
  };

  const handleEditFlow = async (_type: 'rest-api' | 'trigger', name: string, description: string, process: string, tags: string[]) => {
    if (!flowToEdit) return;
    
    try {
      const response = await apiFetch(`${API_URL}/flows/${flowToEdit.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          description,
          process,
          tags,
        }),
      });

      const result = await response.json();
      if (result.success) {
        setFlows(prev => prev.map(f => f.id === flowToEdit.id ? { ...f, name, description, process, tags } : f));
        setShowEditModal(false);
        setFlowToEdit(null);
      }
    } catch (error) {
      console.error('Error updating flow:', error);
    }
  };

  const handleCreateFlow = async (type: 'rest-api' | 'trigger', name: string, description: string, process: string, tags: string[]) => {
    try {
      const response = await fetch(`${API_URL}/projects/${project.id}/flows`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          description,
          type: type === 'rest-api' ? 'API_SPEC' : 'TRIGGER',
          process,
          tags,
        }),
      });

      const result = await response.json();
      if (result.success) {
        // Navigate to appropriate designer
        if (type === 'rest-api') {
          navigate(`/projects/${project.id}/flows/${result.data.id}/designer`);
        } else {
          navigate(`/projects/${project.id}/event-flows/${result.data.id}/designer`);
        }
      }
    } catch (error) {
      console.error('Error creating flow:', error);
    }
  };

  const toggleGroup = (groupKey: string) => {
    setExpandedGroups(prev => ({
      ...prev,
      [groupKey]: !prev[groupKey]
    }));
  };

  // Drag and drop handlers
  const handleDragStart = (e: React.DragEvent, flow: Flow) => {
    setDraggedFlow(flow);
    
    // Set drag image
    const dragImage = document.createElement('div');
    dragImage.className = 'bg-white border border-blue-400 rounded-lg p-3 shadow-lg text-sm font-medium';
    dragImage.textContent = flow.name;
    dragImage.style.position = 'absolute';
    dragImage.style.top = '-1000px';
    document.body.appendChild(dragImage);
    e.dataTransfer.setDragImage(dragImage, 0, 0);
    setTimeout(() => document.body.removeChild(dragImage), 0);
  };

  const handleDragOver = (e: React.DragEvent, targetFlow: Flow) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (draggedFlow && draggedFlow.id !== targetFlow.id) {
      setDragOverFlowId(targetFlow.id);
    }
  };

  const handleDragLeave = () => {
    setDragOverFlowId(null);
  };

  const handleDrop = async (e: React.DragEvent, targetFlow: Flow, processFlows: Flow[]) => {
    e.preventDefault();
    setDragOverFlowId(null);
    
    if (!draggedFlow || draggedFlow.id === targetFlow.id) {
      setDraggedFlow(null);
      return;
    }
    
    // Check if same process
    if (draggedFlow.process !== targetFlow.process) {
      alert('Can only reorder flows within the same process');
      setDraggedFlow(null);
      return;
    }
    
    // Reorder flows within the same process
    const currentList = [...processFlows];
    const draggedIndex = currentList.findIndex(f => f.id === draggedFlow.id);
    const targetIndex = currentList.findIndex(f => f.id === targetFlow.id);
    
    if (draggedIndex === -1 || targetIndex === -1) {
      setDraggedFlow(null);
      return;
    }
    
    // Swap positions
    const [removed] = currentList.splice(draggedIndex, 1);
    currentList.splice(targetIndex, 0, removed);
    
    // Update flows state - replace flows in the same process with reordered list
    const processKey = draggedFlow.process || 'No Process';
    const updatedFlows = flows.map(f => {
      // Only update flows in the same process
      if ((f.process || 'No Process') === processKey) {
        const newIndex = currentList.findIndex(cf => cf.id === f.id);
        if (newIndex !== -1) {
          return { ...f, displayOrder: newIndex };
        }
      }
      return f;
    });
    
    // Sort flows by displayOrder to reflect new order
    updatedFlows.sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0));
    setFlows(updatedFlows);
    setDraggedFlow(null);
    
    // Auto-save positions to backend
    try {
      const positions = currentList.map((f, index) => ({
        flowId: f.id,
        position: index,
      }));
      await fetch(`${API_URL}/flows/position`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ positions }),
      });
    } catch (err) {
      console.error('Failed to save flow positions:', err);
    }
  };

  const handleDragEnd = () => {
    setDraggedFlow(null);
    setDragOverFlowId(null);
  };

  // Group flows by process
  const groupFlowsByProcess = (flows: Flow[]) => {
    const groups: Record<string, Flow[]> = {};
    const ungrouped: Flow[] = [];

    flows.forEach(flow => {
      const processKey = flow.process || 'No Process';
      
      if (!groups[processKey]) {
        groups[processKey] = [];
      }
      groups[processKey].push(flow);
    });

    // Sort flows within each group by displayOrder
    Object.keys(groups).forEach(key => {
      groups[key].sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0));
    });

    return { groups, ungrouped };
  };

  const filteredFlows = flows.filter(flow => {
    // Tab filter
    if (activeTab === 'api' && flow.type !== 'API_SPEC') return false;
    if (activeTab === 'trigger' && flow.type?.toLowerCase() !== 'trigger') return false;
    
    // Search filter
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      const tags = Array.isArray(flow.tags) 
        ? flow.tags 
        : (typeof flow.tags === 'string' ? JSON.parse(flow.tags || '[]') : []);
      
      const matchesSearch = 
        flow.name.toLowerCase().includes(term) ||
        flow.description?.toLowerCase().includes(term) ||
        flow.process?.toLowerCase().includes(term) ||
        tags.some((tag: string) => tag.toLowerCase().includes(term));
      
      if (!matchesSearch) return false;
    }
    
    return true;
  });

  const { groups } = groupFlowsByProcess(filteredFlows);
  const sortedGroupKeys = Object.keys(groups).sort((a, b) => {
    if (a === 'No Process') return 1;
    if (b === 'No Process') return -1;
    return a.localeCompare(b);
  });

  // Get unique process names from all flows (excluding 'No Process')
  const availableProcesses = sortedGroupKeys.filter(key => key !== 'No Process');

  // Get flow type for designer
  const getFlowType = (flowId: string): 'api' | 'trigger' => {
    const flow = flows.find(f => f.id === flowId);
    if (flow?.type === 'API_SPEC') return 'api';
    if (flow?.type === 'TRIGGER') return 'trigger';
    // Detect by nodes if type is unclear
    try {
      const nodes = typeof flow?.nodes === 'string' ? JSON.parse(flow.nodes) : flow?.nodes;
      const hasEventTrigger = nodes?.some((n: any) => ['basket-trigger'].includes(n.type));
      if (hasEventTrigger) return 'trigger';
    } catch {}
    return 'api';
  };

  // If in designer mode (flowId present)
  if (flowId) {
    const flowType = getFlowType(flowId);
    return flowType === 'api' ? <ApiFlowDesigner /> : <EventFlowDesigner />;
  }

  return (
    <div className="p-4 sm:p-6">
      {/* Header with Tabs and Search */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 mb-4 sm:mb-6">
        <ContentSwitcher
          size="md"
          className="max-w-md"
          selectedIndex={FLOW_TABS.indexOf(activeTab)}
          onChange={({ index }) => setActiveTab(FLOW_TABS[index ?? 0])}
        >
          <Switch name="all" text={`All ${flows.length}`} />
          <Switch name="api" text={`REST API ${flows.filter(f => f.type === 'API_SPEC').length}`} />
          <Switch name="trigger" text={`Triggered ${flows.filter(f => f.type?.toLowerCase() === 'trigger').length}`} />
        </ContentSwitcher>

        <div className="flex items-center gap-2 sm:gap-3">
          {/* Search Bar */}
          <div className="flex-1 lg:flex-none lg:w-64">
            <Search
              id="project-flows-search"
              size="md"
              labelText="Search flows"
              value={searchTerm}
              onChange={(e: any) => setSearchTerm(e.target?.value ?? '')}
              onClear={() => setSearchTerm('')}
              placeholder="Search flows"
            />
          </div>

          <Button
            className="shrink-0"
            onClick={() => setShowCreateModal(true)}
            title="New flow"
            leftIcon={<Plus className="h-4 w-4" />}
          >
            <span className="hidden sm:inline">New flow</span>
          </Button>
        </div>
      </div>

      {/* Flows Grouped by Process */}
      {loading ? (
        <div className="flex items-center justify-center h-64">
          <Loading withOverlay={false} small description="Loading flows" />
        </div>
      ) : filteredFlows.length > 0 ? (
        <div className="space-y-4">
          {sortedGroupKeys.map((processKey) => {
            const processFlows = groups[processKey];
            const isGroupExpanded = expandedGroups[processKey] !== false; // Default expanded

            return (
              <div key={processKey}>
                {/* Process Group Header */}
                <GroupHeader
                  title={processKey === 'No Process' ? 'Other flows' : processKey}
                  count={processFlows.length}
                  isExpanded={isGroupExpanded}
                  onToggle={() => toggleGroup(processKey)}
                />

                {isGroupExpanded && (
                  <div className="app-list">
                    {processFlows.map(flow => {
                      const isApi = flow.type === 'API_SPEC';
                      const to = `/projects/${project.id}/${isApi ? 'flows' : 'event-flows'}/${flow.id}/designer`;
                      const tags: string[] = Array.isArray(flow.tags)
                        ? flow.tags
                        : (typeof flow.tags === 'string' ? JSON.parse(flow.tags || '[]') : []);
                      const isTarget = dragOverFlowId === flow.id && draggedFlow?.id !== flow.id;
                      return (
                        <div
                          key={flow.id}
                          onClick={() => navigate(to)}
                          draggable
                          onDragStart={(e) => handleDragStart(e, flow)}
                          onDragOver={(e) => handleDragOver(e, flow)}
                          onDragLeave={handleDragLeave}
                          onDrop={(e) => handleDrop(e, flow, processFlows)}
                          onDragEnd={handleDragEnd}
                          className={`app-row cursor-pointer ${isTarget ? 'app-row--drop' : ''} ${draggedFlow?.id === flow.id ? 'opacity-40' : ''}`}
                        >
                          <span className="shrink-0 text-gray-500" title={isApi ? 'REST API' : 'Triggered'}>
                            {isApi ? <Globe className="h-4 w-4" /> : <Clock className="h-4 w-4" />}
                          </span>
                          <div className="min-w-0 flex-1">
                            <Link to={to} onClick={(e) => e.stopPropagation()} className="block truncate font-medium hover:underline" title={flow.name}>{flow.name}</Link>
                            {flow.description && <p className="truncate text-xs text-gray-500">{flow.description}</p>}
                          </div>
                          {tags.length > 0 && <span className="hidden max-w-[14rem] truncate text-xs text-gray-500 lg:block" title={tags.join(', ')}>{tags.join(', ')}</span>}
                          <span className="hidden w-20 shrink-0 text-gray-600 md:block">{isApi ? 'REST API' : 'Triggered'}</span>
                          <span className="hidden w-28 shrink-0 text-gray-500 md:block" title={new Date(flow.createdAt).toLocaleString('en-GB')}>
                            {new Date(flow.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                          </span>
                          <span className="w-20 shrink-0">{isActive(flow.status) ? <State tone="ok">Active</State> : <State tone="quiet">Inactive</State>}</span>
                          <span className="flex shrink-0" onClick={(e) => e.stopPropagation()}>
                            <IconButton kind="ghost" size="sm" align="left" label={`Edit ${flow.name}`} onClick={(e: React.MouseEvent) => handleEditClick(e, flow)}><Pencil className="h-4 w-4" /></IconButton>
                            <IconButton kind="ghost" size="sm" align="left" label={`Delete ${flow.name}`} onClick={(e: React.MouseEvent) => handleDeleteClick(e, flow)}><Trash2 className="h-4 w-4" /></IconButton>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="app-empty">
          <h2>
            {searchTerm ? 'No flow matches' : 'No flows yet'}
          </h2>
          <p>
            {searchTerm 
              ? 'Try adjusting your search' 
              : 'Create your first flow to start building integrations'}
          </p>
          {!searchTerm && (
            <Button onClick={() => setShowCreateModal(true)}>
              New flow
            </Button>
          )}
        </div>
      )}

      {/* Create Flow Modal */}
      <CreateFlowModal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        onCreate={handleCreateFlow}
        projectId={project.id}
        availableProcesses={availableProcesses}
      />

      {/* Edit Flow Modal */}
      <CreateFlowModal
        isOpen={showEditModal}
        onClose={() => {
          setShowEditModal(false);
          setFlowToEdit(null);
        }}
        onCreate={handleCreateFlow}
        onUpdate={handleEditFlow}
        projectId={project.id}
        flow={flowToEdit}
        availableProcesses={availableProcesses}
      />

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={showDeleteModal && !!flowToDelete}
        onClose={() => setShowDeleteModal(false)}
        title="Delete Flow"
        size="sm"
      >
        {flowToDelete && (
          <>
            <div className="flex items-center gap-3 text-amber-500 mb-3">
              <AlertCircle className="h-8 w-8" />
            </div>
            <p className="text-sm text-gray-600">
              Are you sure you want to delete <strong>{flowToDelete.name}</strong>?
            </p>
            <p className="text-sm text-gray-500 mt-2">
              This action cannot be undone. All executions and data associated with this flow will be permanently deleted.
            </p>
            <div className="flex items-center justify-end gap-3 pt-4 mt-4 border-t border-gray-200">
              <Button variant="ghost" onClick={() => setShowDeleteModal(false)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                onClick={handleDeleteFlow}
                isLoading={isDeleting}
              >
                Delete Flow
              </Button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
};

export default ProjectFlows;
