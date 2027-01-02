import { useMemo, useState } from 'react';
import './KnowledgeGraph.css';

const VIEW_W = 920;
const VIEW_H = 500;
const CX = VIEW_W / 2;
const CY = VIEW_H / 2;

function truncateLabel(text, max = 26) {
  if (!text) return '';
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function KnowledgeGraph({ entries, onSelectEntry }) {
  const [hoveredId, setHoveredId] = useState(null);
  const [hoveredCategory, setHoveredCategory] = useState(null);

  // Build honest category-grouped layout strictly from actual stored entries
  const graph = useMemo(() => {
    const byCategory = new Map();
    entries.forEach((entry) => {
      const list = byCategory.get(entry.category) ?? [];
      list.push(entry);
      byCategory.set(entry.category, list);
    });

    const categories = Array.from(byCategory.entries());
    const catCount = categories.length;
    const hubRadius = catCount === 1 ? 128 : 146;

    const hubs = [];
    const nodes = [];
    const hubEdges = [];
    const entryEdges = [];

    categories.forEach(([category, items], catIdx) => {
      const baseAngle =
        catCount === 1
          ? -Math.PI * 0.5
          : (catIdx / catCount) * Math.PI * 2 - Math.PI * 0.5;
      const hx = CX + Math.cos(baseAngle) * hubRadius;
      const hy = CY + Math.sin(baseAngle) * hubRadius;

      hubs.push({ category, count: items.length, x: hx, y: hy, angle: baseAngle });
      hubEdges.push({ id: `hub-${category}`, category, x1: CX, y1: CY, x2: hx, y2: hy });

      const itemCount = items.length;
      const leafSpread = Math.min(Math.PI * 0.78, Math.max(0.55, itemCount * 0.34));
      items.forEach((entry, itemIdx) => {
        const offset =
          itemCount === 1
            ? 0
            : (itemIdx / (itemCount - 1) - 0.5) * leafSpread;
        const leafAngle = baseAngle + offset;
        const leafRadius = 78 + (itemIdx % 2) * 28;
        const nx = Math.max(76, Math.min(VIEW_W - 76, hx + Math.cos(leafAngle) * leafRadius));
        const ny = Math.max(54, Math.min(VIEW_H - 64, hy + Math.sin(leafAngle) * leafRadius));

        nodes.push({ entry, category, x: nx, y: ny });
        entryEdges.push({
          id: `edge-${entry.id}`,
          entryId: entry.id,
          category,
          x1: hx,
          y1: hy,
          x2: nx,
          y2: ny,
        });
      });
    });

    return { hubs, nodes, hubEdges, entryEdges };
  }, [entries]);

  const activeEntry = useMemo(
    () => entries.find((item) => item.id === hoveredId) ?? null,
    [entries, hoveredId]
  );

  return (
    <div className="kg-shell">
      <div className="kg-header">
        <span className="kg-badge font-mono">
          Category-grouped view · Semantic links not inferred
        </span>
        <span className="kg-hint font-mono">
          Select any entry node to inspect
        </span>
      </div>

      <div className="kg-canvas-wrap">
        <svg
          className="kg-svg"
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          role="img"
          aria-label="Interactive knowledge graph grouping actual stored entries by category"
        >
          {/* Subtle polar guide rings for spatial depth */}
          <circle cx={CX} cy={CY} r="102" className="kg-guide-ring kg-guide-ring--inner" />
          <circle cx={CX} cy={CY} r="146" className="kg-guide-ring" />
          <circle cx={CX} cy={CY} r="228" className="kg-guide-ring kg-guide-ring--outer" />

          {/* Edges: Archive Core -> Category Hubs */}
          {graph.hubEdges.map((edge) => {
            const dimmed = hoveredCategory && hoveredCategory !== edge.category;
            return (
              <g key={edge.id}>
                <line
                  x1={edge.x1}
                  y1={edge.y1}
                  x2={edge.x2}
                  y2={edge.y2}
                  className={`kg-edge kg-edge--hub${dimmed ? ' is-dimmed' : ''}`}
                />
                <line
                  x1={edge.x1}
                  y1={edge.y1}
                  x2={edge.x2}
                  y2={edge.y2}
                  className={`kg-edge-signal${dimmed ? ' is-dimmed' : ''}`}
                />
              </g>
            );
          })}

          {/* Edges: Category Hub -> Actual Entry Nodes */}
          {graph.entryEdges.map((edge) => {
            const isActive = hoveredId === edge.entryId || hoveredCategory === edge.category;
            const dimmed =
              (hoveredId && hoveredId !== edge.entryId) ||
              (hoveredCategory && hoveredCategory !== edge.category);
            return (
              <line
                key={edge.id}
                x1={edge.x1}
                y1={edge.y1}
                x2={edge.x2}
                y2={edge.y2}
                className={`kg-edge kg-edge--entry${isActive ? ' is-active' : ''}${dimmed && !isActive ? ' is-dimmed' : ''}`}
              />
            );
          })}

          {/* Central KNOWSPHERE Archive Hub */}
          <g className="kg-core">
            <circle cx={CX} cy={CY} r="44" className="kg-core__breath" />
            <circle cx={CX} cy={CY} r="32" className="kg-core__outer" />
            <circle cx={CX} cy={CY} r="6.5" className="kg-core__dot" />
            <text x={CX} y={CY + 54} textAnchor="middle" className="kg-core__label">
              ARCHIVE ({entries.length})
            </text>
          </g>

          {/* Category Hubs */}
          {graph.hubs.map((hub) => {
            const dimmed = hoveredCategory && hoveredCategory !== hub.category;
            return (
              <g
                key={hub.category}
                className={`kg-hub${dimmed ? ' is-dimmed' : ''}`}
                onMouseEnter={() => setHoveredCategory(hub.category)}
                onMouseLeave={() => setHoveredCategory(null)}
              >
                <circle cx={hub.x} cy={hub.y} r="14" className="kg-hub__circle" />
                <text
                  x={hub.x}
                  y={hub.y + 30}
                  textAnchor="middle"
                  className="kg-hub__label"
                >
                  {hub.category} ({hub.count})
                </text>
              </g>
            );
          })}

          {/* Actual Entry Nodes (clickable buttons inside SVG via role/tabIndex) */}
          {graph.nodes.map((node) => {
            const isActive = hoveredId === node.entry.id;
            const dimmed =
              (hoveredId && !isActive) ||
              (hoveredCategory && hoveredCategory !== node.category);
            return (
              <g
                key={node.entry.id}
                className={`kg-node${isActive ? ' is-active' : ''}${dimmed ? ' is-dimmed' : ''}`}
                role="button"
                tabIndex={0}
                aria-label={`Inspect ${node.entry.title} by ${node.entry.contributor}`}
                onMouseEnter={() => setHoveredId(node.entry.id)}
                onMouseLeave={() => setHoveredId(null)}
                onFocus={() => setHoveredId(node.entry.id)}
                onBlur={() => setHoveredId(null)}
                onClick={() => onSelectEntry(node.entry)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectEntry(node.entry);
                  }
                }}
              >
                <circle cx={node.x} cy={node.y} r="22" fill="transparent" />
                <circle cx={node.x} cy={node.y} r="13" className="kg-node__halo" />
                <circle cx={node.x} cy={node.y} r={isActive ? 9.5 : 7} className="kg-node__dot" />
                <text
                  x={node.x}
                  y={node.y - 16}
                  textAnchor="middle"
                  className="kg-node__label"
                >
                  {truncateLabel(node.entry.title)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Live readout strip */}
      <div className="kg-readout" aria-live="polite">
        {activeEntry ? (
          <>
            <span className="kg-readout__cat font-mono">{activeEntry.category}</span>
            <span className="kg-readout__title">{activeEntry.title}</span>
            <span className="kg-readout__meta">
              by {activeEntry.contributor} · {activeEntry.feedback.useful} useful
            </span>
          </>
        ) : (
          <span className="kg-readout__meta">
            Hover a category hub or entry node to highlight its group. Click any entry to open full source details.
          </span>
        )}
      </div>
    </div>
  );
}
