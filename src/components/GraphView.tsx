import { inferredLinks } from '../lib/discovery';
import React, { useRef, useEffect, useState } from 'react';
import { 
  Share2, 
  ZoomIn, 
  ZoomOut, 
  RotateCcw, 
  Filter, 
  Info,
  Maximize2, FolderKanban, FileText, CheckSquare, Boxes
} from 'lucide-react';
import { AppNote, AppProject, AppTask, AppObject, AppLink } from '../lib/types';

interface GraphViewProps {
  notes: AppNote[];
  projects: AppProject[];
  tasks: AppTask[];
  objects: AppObject[];
  links: AppLink[];
  onNavigateToEntity: (id: string, type: string) => void;
}

interface Node {
  id: string;
  title: string;
  type: 'note' | 'project' | 'task' | 'object';
  color: string;
  icon: keyof typeof glyphs;
  label: string;
  radius: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  knowledgeType?: string;
  paraCategory?: string;
}

const glyphs = {
  folder: 'M3 7V5a1 1 0 011-1h5l3 3h8a1 1 0 011 1v11a1 1 0 01-1 1H4a1 1 0 01-1-1V7Z',
  note: 'M6 3h8l4 4v14H6ZM14 3v5h4M9 12h6m-6 4h6',
  task: 'M20 11v9H4V4h12m-7 7 4 4 8-9',
  object: 'M12 2 21 7v10l-9 5-9-5V7l9-5Zm0 20V12m-9-5 9 5 9-5M7 5l9 5',
  person: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2',
  company: 'M3 21h18M6 21V3h12v18M9 7h1m4 0h1m-6 4h1m4 0h1m-6 4h1m4 0h1',
  place: 'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Zm-5 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  book: 'M3 4h5a4 4 0 0 1 4 4v13a4 4 0 0 0-4-3H3Zm18 0h-5a4 4 0 0 0-4 4m0 13a4 4 0 0 1 4-3h5V4',
  idea: 'M9 18v-2c0-2-4-3-4-7a7 7 0 0 1 14 0c0 4-4 5-4 7v2Zm1 4h4',
  trip: 'M21 3 3 10l7 4 4 7 7-18Zm0 0L10 14',
  meeting: 'M4 5h16v16H4ZM8 3v4m8-4v4M4 10h16m-11 5h6',
  link: 'M10 13l4-4m-6 8-2 2a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m4-2 2-2a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0',
  image: 'M3 4h18v16H3ZM3 17l6-6 5 5 3-3 4 4M16 8h1',
  audio: 'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 11a7 7 0 0 0 14 0m-7 7v4m-3 0h6',
  quote: 'M4 6h6v6H6q0 4-2 5Zm10 0h6v6h-4q0 4-2 5Z',
} as const;

const objectIcons: Record<string, [Node['icon'], string]> = {
  person: ['person', '#38bdf8'], company: ['company', '#fb7185'],
  page: ['note', '#818cf8'], place: ['place', '#34d399'],
  book: ['book', '#c084fc'], trip: ['trip', '#2dd4bf'],
  idea: ['idea', '#facc15'], concept: ['idea', '#eab308'],
  atomic_note: ['note', '#22d3ee'], book_quote: ['quote', '#a78bfa'],
  book_idea: ['idea', '#fbbf24'], resource: ['link', '#34d399'],
  meeting: ['meeting', '#fb923c'],
};

function graphLabel(value: string) {
  const title = value.replace(/\s+/g, ' ').trim();
  const chars = Array.from(title);
  return chars.length > 27 ? chars.slice(0, 26).join('') + '…' : title;
}

interface Edge {
  source: string;
  target: string;
  label?: string;
}

export const GraphView: React.FC<GraphViewProps> = ({
  notes,
  projects,
  tasks,
  objects,
  links,
  onNavigateToEntity
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  
  // Filters
  const [showNotes, setShowNotes] = useState(true);
  const [showProjects, setShowProjects] = useState(true);
  const [showTasks, setShowTasks] = useState(true);
  const [showObjects, setShowObjects] = useState(true);
  const [knowledgeTypeFilter, setKnowledgeTypeFilter] = useState('all');
  const [paraFilter, setParaFilter] = useState('all');
  const [showOrphansOnly, setShowOrphansOnly] = useState(false);

  // Pan & Zoom
  const [transform, setTransform] = useState({ x: 0, y: 0, scale: 1 });
  const gesture = useRef<{
    pointerId: number;
    x: number;
    y: number;
    originX: number;
    originY: number;
    node: Node | null;
    moved: boolean;
  } | null>(null);
  const lastTap = useRef<{ nodeId: string; time: number; pointerType: string } | null>(null);
  const [hoveredNode, setHoveredNode] = useState<Node | null>(null);

  // Internal Nodes and Edges state for physics
  const nodesRef = useRef<Node[]>([]);
  const edgesRef = useRef<Edge[]>([]);

  // Build graph data
  useEffect(() => {
    const rawNodes: Node[] = [];
    const width = 800;
    const height = 600;

    if (showProjects) {
      projects.forEach(p => {
        rawNodes.push({
          id: p.id,
          title: p.title,
          label: graphLabel(p.title),
          icon: 'folder',
          type: 'project',
          color: '#3b82f6',
          radius: 14,
          x: (Math.random() - 0.5) * width,
          y: (Math.random() - 0.5) * height,
          vx: 0,
          vy: 0
        });
      });
    }

    if (showNotes) {
      notes.forEach(n => {
        const knowledgeType = String(n.properties?.knowledge_type || 'unclassified');
        const paraCategory = String(n.para_category || n.properties?.para_category || 'inbox');
        if (knowledgeTypeFilter !== 'all' && knowledgeType !== knowledgeTypeFilter) return;
        if (paraFilter !== 'all' && paraCategory !== paraFilter) return;
        rawNodes.push({
          id: n.id,
          title: n.title,
          label: graphLabel(n.title),
          icon: n.note_type === 'image' ? 'image' : n.note_type === 'audio' ? 'audio' : n.note_type === 'tasks' ? 'task' : n.note_type === 'link' ? 'link' : 'note',
          type: 'note',
          knowledgeType,
          paraCategory,
          color: '#a855f7',
          radius: 10,
          x: (Math.random() - 0.5) * width,
          y: (Math.random() - 0.5) * height,
          vx: 0,
          vy: 0
        });
      });
    }

    if (showTasks) {
      tasks.forEach(t => {
        rawNodes.push({
          id: t.id,
          title: t.title,
          label: graphLabel(t.title),
          icon: 'task',
          type: 'task',
          color: '#f59e0b',
          radius: 8,
          x: (Math.random() - 0.5) * width,
          y: (Math.random() - 0.5) * height,
          vx: 0,
          vy: 0
        });
      });
    }

    if (showObjects) {
      objects.forEach(o => {
        const [icon, color] = Object.prototype.hasOwnProperty.call(objectIcons, o.object_type) ? objectIcons[o.object_type] : ['object', '#10b981'] as const;
        rawNodes.push({
          id: o.id,
          title: o.title,
          label: graphLabel(o.title),
          icon,
          type: 'object',
          color,
          radius: 9,
          x: (Math.random() - 0.5) * width,
          y: (Math.random() - 0.5) * height,
          vx: 0,
          vy: 0
        });
      });
    }

    // Build edges from explicit links + relational links (notes->project, tasks->project, tasks->note)
    const rawEdges: Edge[] = [];
    const nodeIds = new Set(rawNodes.map(n => n.id));

    // Explicit links
    links.forEach(l => {
      const sourceId = l.from_id || l.source_id;
      let targetId = l.to_id || l.target_id;
      if (!targetId && l.target_title) {
        const found = rawNodes.find(n => n.title.toLowerCase() === l.target_title?.toLowerCase());
        if (found) targetId = found.id;
      }
      if (sourceId && nodeIds.has(sourceId) && targetId && nodeIds.has(targetId)) {
        rawEdges.push({ source: sourceId, target: targetId, label: l.relation_label || l.link_type });
      }
    });

    if (showNotes) {
      const pairs = new Set(rawEdges.map(e => [e.source, e.target].sort().join(':')));
      for (const edge of inferredLinks(notes)) {
        if (nodeIds.has(edge.source) && nodeIds.has(edge.target) &&
          !pairs.has([edge.source, edge.target].sort().join(':'))) rawEdges.push(edge);
      }
    }

    // Relational links
    notes.forEach(n => {
      if (n.project_id && nodeIds.has(n.id) && nodeIds.has(n.project_id)) {
        rawEdges.push({ source: n.id, target: n.project_id, label: 'project' });
      }
    });

    tasks.forEach(t => {
      if (t.project_id && nodeIds.has(t.id) && nodeIds.has(t.project_id)) {
        rawEdges.push({ source: t.id, target: t.project_id, label: 'project' });
      }
      if (t.note_id && nodeIds.has(t.id) && nodeIds.has(t.note_id)) {
        rawEdges.push({ source: t.id, target: t.note_id, label: 'note' });
      }
    });

    const visibleNodes = showOrphansOnly
      ? rawNodes.filter(node => !rawEdges.some(edge => edge.source === node.id || edge.target === node.id))
      : rawNodes;
    const visibleIds = new Set(visibleNodes.map(node => node.id));
    nodesRef.current = visibleNodes;
    edgesRef.current = showOrphansOnly ? [] : rawEdges.filter(edge => visibleIds.has(edge.source) && visibleIds.has(edge.target));
  }, [notes, projects, tasks, objects, links, showNotes, showProjects, showTasks, showObjects, knowledgeTypeFilter, paraFilter, showOrphansOnly]);

  // Simulation Loop
  useEffect(() => {
    let animationFrameId: number;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const paths = new Map(Object.entries(glyphs).map(([key, commands]) => [key, new Path2D(commands)]));
    // Physics constants
    const repulsion = 4700;
    const springLength = 120;
    const springK = 0.04;
    const damping = 0.85;
    const centerGravity = 0.02;

    const tick = () => {
      const nodes = nodesRef.current;
      const nodeLookup = new Map(nodes.map(n => [n.id, n]));
      const edges = edgesRef.current;

      // 1. Repulsion between all nodes (Coulomb)
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const dx = nodes[j].x - nodes[i].x;
          const dy = nodes[j].y - nodes[i].y;
          const distSq = dx * dx + dy * dy || 1;
          const dist = Math.sqrt(distSq);
          if (dist < 400) {
            const force = repulsion / distSq;
            const fx = (dx / dist) * force;
            const fy = (dy / dist) * force;
            nodes[i].vx -= fx;
            nodes[i].vy -= fy;
            nodes[j].vx += fx;
            nodes[j].vy += fy;
          }
        }
      }

      // 2. Spring attraction along edges (Hooke)
      for (const edge of edges) {
        const source = nodeLookup.get(edge.source);
        const target = nodeLookup.get(edge.target);
        if (source && target) {
          const dx = target.x - source.x;
          const dy = target.y - source.y;
          const dist = Math.sqrt(dx * dx + dy * dy) || 1;
          const displacement = dist - springLength;
          const force = displacement * springK;
          const fx = (dx / dist) * force;
          const fy = (dy / dist) * force;
          source.vx += fx;
          source.vy += fy;
          target.vx -= fx;
          target.vy -= fy;
        }
      }

      // 3. Center Gravity & Position update
      for (const node of nodes) {
        if (gesture.current?.node === node) continue;
        node.vx -= node.x * centerGravity;
        node.vy -= node.y * centerGravity;
        node.vx *= damping;
        node.vy *= damping;
        node.x += node.vx;
        node.y += node.vy;
      }

      // 4. Render
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.scale(canvas.width / Math.max(1, canvas.clientWidth), canvas.height / Math.max(1, canvas.clientHeight));
      ctx.translate(canvas.clientWidth / 2 + transform.x, canvas.clientHeight / 2 + transform.y);
      ctx.scale(transform.scale, transform.scale);

      // Draw Edges
      ctx.lineWidth = 1.2;
      for (const edge of edges) {
        const source = nodeLookup.get(edge.source);
        const target = nodeLookup.get(edge.target);
        if (source && target) {
          const isHighlighted = hoveredNode && (hoveredNode.id === source.id || hoveredNode.id === target.id);
          ctx.setLineDash(edge.label === 'Afinidad temática' ? [4, 5] : []);
          ctx.strokeStyle = isHighlighted ? 'rgba(168, 85, 247, 0.8)' : 'rgba(75, 85, 99, 0.35)';
          ctx.beginPath();
          ctx.moveTo(source.x, source.y);
          ctx.lineTo(target.x, target.y);
          ctx.stroke();
        }
      }

      ctx.setLineDash([]);
      const occupied = nodes.map(node => ({
        x: node.x - node.radius - 2,
        y: node.y - node.radius - 2,
        right: node.x + node.radius + 2,
        bottom: node.y + node.radius + 2,
      }));

      for (const node of nodes) {
        const hovered = hoveredNode?.id === node.id;
        const radius = node.radius + (hovered ? 2 : 0);
        ctx.fillStyle = '#15151f';
        ctx.beginPath();
        ctx.roundRect(node.x - radius, node.y - radius, radius * 2, radius * 2, 5);
        ctx.fill();
        ctx.fillStyle = node.color + (hovered ? '62' : '30');
        ctx.fill();
        ctx.strokeStyle = node.color + (hovered ? 'ff' : 'a0');
        ctx.lineWidth = hovered ? 1.8 : 1.1;
        ctx.stroke();

        const path = paths.get(node.icon);
        if (path) {
          ctx.save();
          const glyphScale = radius * 1.17 / 24;
          ctx.translate(node.x - 12 * glyphScale, node.y - 12 * glyphScale);
          ctx.scale(glyphScale, glyphScale);
          ctx.lineWidth = 1.9;
          ctx.lineJoin = 'round';
          ctx.lineCap = 'round';
          ctx.strokeStyle = '#f0eefa';
          ctx.stroke(path);
          ctx.restore();
        }
      }

      // Keep labels from overlapping each other or obscuring nearby nodes.
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const focused = nodes.find(node => hoveredNode?.id === node.id);
      const labelOrder = focused ? [focused, ...nodes.filter(node => node !== focused)] : nodes;
      for (const node of labelOrder) {
        const hovered = node === focused;
        if (!hovered && transform.scale < 0.75) break;
        if (!node.label) continue;
        ctx.font = hovered ? '600 11px Inter, sans-serif' : '10px Inter, sans-serif';
        const width = ctx.measureText(node.label).width + 10;
        const y = node.y + node.radius + 12;
        const box = { x: node.x - width / 2, y: y - 7, right: node.x + width / 2, bottom: y + 7 };
        if (!hovered && occupied.some(other =>
          box.x < other.right && box.right > other.x && box.y < other.bottom && box.bottom > other.y
        )) continue;
        occupied.push(box);
        ctx.beginPath();
        ctx.roundRect(box.x, box.y, width, 14, 4);
        ctx.fillStyle = hovered ? '#292439' : '#171720db';
        ctx.fill();
        ctx.fillStyle = hovered ? '#ffffff' : '#d4d1df';
        ctx.fillText(node.label, node.x, y);
      }

      ctx.restore();
      animationFrameId = requestAnimationFrame(tick);
    };

    animationFrameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animationFrameId);
  }, [transform, hoveredNode]);

  // Handle Resize
  useEffect(() => {
    const handleResize = () => {
      if (canvasRef.current) {
        const canvas = canvasRef.current;
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.max(1, Math.round(canvas.clientWidth * ratio));
        canvas.height = Math.max(1, Math.round(canvas.clientHeight * ratio));
      }
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  function findNode(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = event.currentTarget;
    const bounds = canvas.getBoundingClientRect();
    const x = (event.clientX - bounds.left - canvas.clientWidth / 2 - transform.x) / transform.scale;
    const y = (event.clientY - bounds.top - canvas.clientHeight / 2 - transform.y) / transform.scale;
    return nodesRef.current.find(node => {
      const padding = Math.max(4, (event.pointerType === 'touch' ? 16 : 6) / transform.scale - node.radius);
      return Math.abs(node.x - x) <= node.radius + padding && Math.abs(node.y - y) <= node.radius + padding;
    }) ?? null;
  }

  function startGesture(event: React.PointerEvent<HTMLCanvasElement>) {
    if (event.button !== 0 || gesture.current) return;
    const node = findNode(event);
    gesture.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      originX: node?.x ?? transform.x,
      originY: node?.y ?? transform.y,
      node,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setHoveredNode(node);
  }

  function moveGesture(event: React.PointerEvent<HTMLCanvasElement>) {
    const active = gesture.current;
    if (!active) {
      if (event.pointerType === 'mouse') setHoveredNode(findNode(event));
      return;
    }
    if (active.pointerId !== event.pointerId) return;
    const dx = event.clientX - active.x;
    const dy = event.clientY - active.y;
    if (!active.moved && Math.hypot(dx, dy) < 6) return;
    active.moved = true;
    lastTap.current = null;
    if (active.node) {
      active.node.x = active.originX + dx / transform.scale;
      active.node.y = active.originY + dy / transform.scale;
      active.node.vx = 0;
      active.node.vy = 0;
    } else {
      setTransform(previous => ({ ...previous, x: active.originX + dx, y: active.originY + dy }));
    }
  }

  function endGesture(event: React.PointerEvent<HTMLCanvasElement>) {
    const active = gesture.current;
    if (!active || active.pointerId !== event.pointerId) return;
    gesture.current = null;
    if (!active.node || active.moved || Math.hypot(event.clientX - active.x, event.clientY - active.y) >= 6) {
      lastTap.current = null;
      return;
    }
    const time = performance.now();
    const previous = lastTap.current;
    const interval = event.pointerType === 'touch' ? 350 : 500;
    if (previous?.nodeId === active.node.id && previous.pointerType === event.pointerType && time - previous.time <= interval) {
      lastTap.current = null;
      onNavigateToEntity(active.node.id, active.node.type);
    } else {
      lastTap.current = { nodeId: active.node.id, time, pointerType: event.pointerType };
    }
  }

  function cancelGesture(event: React.PointerEvent<HTMLCanvasElement>) {
    if (gesture.current?.pointerId !== event.pointerId) return;
    gesture.current = null;
    lastTap.current = null;
  }

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const zoomFactor = e.deltaY < 0 ? 1.1 : 0.9;
    setTransform(prev => ({
      ...prev,
      scale: Math.max(0.2, Math.min(3, prev.scale * zoomFactor))
    }));
  };

  return (
    <div className="flex-1 flex flex-col h-screen bg-[#111116] overflow-hidden select-none relative">
      {/* Top Floating Controls */}
      <div className="absolute top-[max(0.75rem,env(safe-area-inset-top,0px))] left-3 sm:left-6 right-3 sm:right-auto z-10 bg-[#191922]/90 backdrop-blur-md px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl border border-[#2d2d3d] shadow-xl flex flex-wrap items-center gap-2 sm:gap-4 max-w-full">
        <div className="flex items-center gap-2">
          <Share2 className="w-4 h-4 text-purple-400 flex-shrink-0" />
          <span className="text-xs font-bold text-white tracking-wide">Grafo de Red</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#252536] text-gray-400 font-mono hidden xs:inline">
            {nodesRef.current.length} nodos • {edgesRef.current.length} vínculos
          </span>
        </div>

        {/* Node Filter Pills */}
        <div className="flex items-center gap-1.5 sm:gap-2 border-t xs:border-t-0 xs:border-l border-[#2e2e40] pt-1.5 xs:pt-0 xs:pl-3 sm:pl-4 text-xs overflow-x-auto no-scrollbar w-full xs:w-auto">
          <button
            onClick={() => setShowProjects(!showProjects)}
            className={`flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-medium transition whitespace-nowrap ${
              showProjects ? 'bg-blue-950/60 text-blue-300 border border-blue-800/40' : 'text-gray-400 bg-transparent opacity-50'
            }`}
          >
            <FolderKanban aria-hidden="true" className="size-3 text-blue-400" />
            Proyectos
          </button>

          <button
            onClick={() => setShowNotes(!showNotes)}
            className={`flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-medium transition whitespace-nowrap ${
              showNotes ? 'bg-purple-950/60 text-purple-300 border border-purple-800/40' : 'text-gray-400 bg-transparent opacity-50'
            }`}
          >
            <FileText aria-hidden="true" className="size-3 text-purple-400" />
            Notas
          </button>

          <button
            onClick={() => setShowTasks(!showTasks)}
            className={`flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-medium transition whitespace-nowrap ${
              showTasks ? 'bg-amber-950/60 text-amber-300 border border-amber-800/40' : 'text-gray-400 bg-transparent opacity-50'
            }`}
          >
            <CheckSquare aria-hidden="true" className="size-3 text-amber-400" />
            Tareas
          </button>

          <button
            onClick={() => setShowObjects(!showObjects)}
            className={`flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-medium transition whitespace-nowrap ${
              showObjects ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-800/40' : 'text-gray-400 bg-transparent opacity-50'
            }`}
          >
            <Boxes aria-hidden="true" className="size-3 text-emerald-400" />
            Objetos
          </button>
        </div>
        {showNotes && (
          <div className="flex flex-wrap items-center gap-2 w-full border-t border-[#2e2e40] pt-2">
            <label className="text-[10px] text-gray-400 flex items-center gap-1.5">Tipo
              <select value={knowledgeTypeFilter} onChange={e => setKnowledgeTypeFilter(e.target.value)} className="bg-[#12121b] border border-[#343442] rounded-md px-2 py-1 text-[11px] text-gray-200">
                <option value="all">Todos</option><option value="fleeting">Fugaces</option><option value="literature">Literatura</option><option value="permanent">Permanentes</option><option value="structure">Estructurales</option><option value="unclassified">Sin clasificar</option>
              </select>
            </label>
            <label className="text-[10px] text-gray-400 flex items-center gap-1.5">PARA
              <select value={paraFilter} onChange={e => setParaFilter(e.target.value)} className="bg-[#12121b] border border-[#343442] rounded-md px-2 py-1 text-[11px] text-gray-200">
                <option value="all">Todas</option><option value="inbox">Inbox</option><option value="project">Proyectos</option><option value="area">Áreas</option><option value="resource">Recursos</option><option value="archive">Archivo</option>
              </select>
            </label>
          </div>
        )}
        <span className="text-[11px] text-gray-400">Líneas discontinuas · afinidad temática</span>
        <button type="button" onClick={() => setShowOrphansOnly(value => !value)} className={`text-[11px] px-2.5 py-1.5 rounded-lg border transition ${showOrphansOnly ? 'bg-rose-950/50 text-rose-200 border-rose-700/50' : 'bg-[#12121b] text-gray-400 border-[#343442]'}`}>
          {showOrphansOnly ? 'Mostrar todas las conexiones' : 'Solo nodos aislados'}
        </button>
      </div>

      {/* Zoom / Reset Controls */}
      <div className="absolute bottom-6 right-6 z-10 bg-[#191922]/90 backdrop-blur-md p-1.5 rounded-xl border border-[#2d2d3d] shadow-xl flex flex-col gap-1">
        <button
          onClick={() => setTransform(prev => ({ ...prev, scale: Math.min(3, prev.scale * 1.2) }))}
          className="p-2 rounded-lg text-gray-300 hover:text-white hover:bg-[#252535] transition"
          title="Acercar (Zoom In)"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <button
          onClick={() => setTransform(prev => ({ ...prev, scale: Math.max(0.2, prev.scale / 1.2) }))}
          className="p-2 rounded-lg text-gray-300 hover:text-white hover:bg-[#252535] transition"
          title="Alejar (Zoom Out)"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <button
          onClick={() => setTransform({ x: 0, y: 0, scale: 1 })}
          className="p-2 rounded-lg text-gray-300 hover:text-white hover:bg-[#252535] transition"
          title="Centrar Grafo"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>

      {/* Canvas Viewport */}
      <div className="flex-1 w-full h-full cursor-grab active:cursor-grabbing">
        <canvas
          ref={canvasRef}
          onPointerDown={startGesture}
          onPointerMove={moveGesture}
          onPointerUp={endGesture}
          onPointerCancel={cancelGesture}
          onLostPointerCapture={cancelGesture}
          onWheel={handleWheel}
          className="w-full h-full block touch-none"
        />
      </div>

      {/* Hovered Node Tooltip */}
      {hoveredNode && (
        <div className="absolute bottom-6 left-6 z-10 bg-[#1c1c28] border border-purple-500/40 p-3 rounded-lg shadow-2xl text-xs space-y-1 max-w-[calc(100%_-_3rem)] sm:max-w-sm pointer-events-none">
          <div className="font-semibold text-white break-words line-clamp-4">{hoveredNode.title}</div>
          <div className="text-[10px] text-gray-400 uppercase font-mono">Tipo: {hoveredNode.type}</div>
          {hoveredNode.type === 'note' && <div className="text-[10px] text-gray-400">Zettelkasten: {hoveredNode.knowledgeType || 'Sin clasificar'} · PARA: {hoveredNode.paraCategory || 'Inbox'}</div>}
          <div className="text-[10px] text-purple-300 font-medium">Doble clic o doble toque para abrir</div>
        </div>
      )}
    </div>
  );
};
