import React, { useState, useMemo } from 'react';
import { Network, X, ArrowRight, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import { SegmentedControl } from './ui/Primitives.js';

interface GraphNodeItem {
  id: string;
  label: string;
  cluster: 'center' | 'skill' | 'related' | 'crosswalk';
  weight?: number;
  subtitle?: string;
  code?: string;
}

interface KnowledgeGraphExplorerProps {
  neighborhood: any | null;
  isLoading: boolean;
  onSelectOccupationCode: (code: string) => void;
  onClose?: () => void;
}

type LayerFilter = 'all' | 'skills' | 'related' | 'crosswalks';

function truncateLabel(text: string, maxLen: number): string {
  if (!text) return '';
  return text.length > maxLen ? `${text.slice(0, maxLen - 1)}…` : text;
}

export const KnowledgeGraphExplorer: React.FC<KnowledgeGraphExplorerProps> = ({
  neighborhood,
  isLoading,
  onSelectOccupationCode,
  onClose
}) => {
  const [layerFilter, setLayerFilter] = useState<LayerFilter>('all');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [zoomScale, setZoomScale] = useState<number>(1);

  const layout = useMemo(() => {
    if (!neighborhood?.occupation) return null;

    const occ = neighborhood.occupation;
    const rawSkills: Array<{ skill: string; weight: number }> = (neighborhood.requiredSkills || []).slice(0, 8);
    const rawRelated: Array<{ code?: string; label: string; weight: number }> = (
      neighborhood.relatedOccupations || []
    ).slice(0, 6);
    const rawCrosswalks: Array<any> = (neighborhood.crosswalks || []).slice(0, 4);

    const centerNode: GraphNodeItem = {
      id: `occ:${occ.code}`,
      label: occ.title,
      cluster: 'center',
      subtitle: `${occ.dataset_source} · ${occ.code}`,
      code: occ.code
    };

    const skillNodes: GraphNodeItem[] = rawSkills.map((s, idx) => ({
      id: `skill:${idx}:${s.skill}`,
      label: s.skill,
      cluster: 'skill',
      weight: Number(s.weight || 0),
      subtitle: 'Required Skill'
    }));

    const relatedNodes: GraphNodeItem[] = rawRelated.map((r, idx) => ({
      id: `rel:${idx}:${r.code || r.label}`,
      label: r.label,
      cluster: 'related',
      weight: Number(r.weight || 0),
      code: r.code,
      subtitle: 'Related Occupation'
    }));

    const crosswalkNodes: GraphNodeItem[] = rawCrosswalks.map((c, idx) => {
      const isSource = c.source_code === occ.code;
      const targetCode = isSource ? c.target_code : c.source_code;
      const targetTax = isSource ? c.target_taxonomy : c.source_taxonomy;
      return {
        id: `cw:${idx}:${targetCode}`,
        label: `${targetTax}: ${targetCode}`,
        cluster: 'crosswalk',
        weight: Number(c.confidence || 0),
        code: targetCode,
        subtitle: 'Crosswalk Alignment'
      };
    });

    return { centerNode, skillNodes, relatedNodes, crosswalkNodes };
  }, [neighborhood]);

  const activeNode = useMemo(() => {
    if (!layout) return null;
    const all = [
      layout.centerNode,
      ...layout.skillNodes,
      ...layout.relatedNodes,
      ...layout.crosswalkNodes
    ];
    return all.find((n) => n.id === selectedNodeId) || layout.centerNode;
  }, [layout, selectedNodeId]);

  if (!isLoading && !neighborhood) return null;

  const showSkills = layerFilter === 'all' || layerFilter === 'skills';
  const showRelated = layerFilter === 'all' || layerFilter === 'related';
  const showCrosswalks = layerFilter === 'all' || layerFilter === 'crosswalks';

  const svgWidth = 920;
  const svgHeight = 440;
  const centerX = 460;
  const centerY = 220;

  return (
    <section className="bg-[#432A20] border border-[#684632] rounded-xl p-6 space-y-5">
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-4 border-b border-[#684632]">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[#FFAB70] flex items-center gap-1.5">
            <Network className="w-3.5 h-3.5 text-[#F47732]" />
            <span>Knowledge Graph Neighborhood</span>
          </div>
          {neighborhood?.occupation && (
            <h3 className="text-lg font-semibold text-[#FFF0E5] mt-1">
              {neighborhood.occupation.title}{' '}
              <span className="text-xs font-mono font-normal text-[#FFAB70]">
                ({neighborhood.occupation.dataset_source} · {neighborhood.occupation.code})
              </span>
            </h3>
          )}
          <p className="text-xs text-[#D8C2B2] mt-0.5">
            Structured relationship map linking core skills, adjacent occupations, and aligned role standards. Click any node to inspect.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <SegmentedControl
            value={layerFilter}
            onChange={setLayerFilter}
            options={[
              { value: 'all', label: 'All' },
              { value: 'skills', label: 'Skills' },
              { value: 'related', label: 'Related' },
              { value: 'crosswalks', label: 'Crosswalks' }
            ]}
          />

          <div className="hidden md:inline-flex items-center rounded-lg border border-[#684632] bg-[#261912] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setZoomScale((z) => Math.max(0.85, Number((z - 0.15).toFixed(2))))}
              aria-label="Zoom out graph"
              className="p-1.5 text-[#D8C2B2] hover:text-[#FFF0E5] cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoomScale(1)}
              aria-label="Reset graph zoom"
              className="px-2 py-1 font-mono ciq-tabular text-[11px] text-[#FFF0E5] hover:text-[#F47732] cursor-pointer"
            >
              {Math.round(zoomScale * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoomScale((z) => Math.min(1.45, Number((z + 0.15).toFixed(2))))}
              aria-label="Zoom in graph"
              className="p-1.5 text-[#D8C2B2] hover:text-[#FFF0E5] cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoomScale(1);
                setSelectedNodeId(null);
              }}
              aria-label="Fit graph to view"
              className="p-1.5 text-[#D8C2B2] hover:text-[#FFF0E5] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-[#B99D89] hover:text-[#FFF0E5] hover:bg-[#593522] cursor-pointer"
              aria-label="Close graph inspector"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="py-12 text-center text-xs text-[#D8C2B2]">
          Loading structured Knowledge Graph neighborhood...
        </div>
      ) : layout ? (
        <>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[11px] text-[#D8C2B2]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-[#F47732] inline-block" aria-hidden="true" />
              Selected Occupation
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rotate-45 border border-[#FFAB70] bg-[#754126] inline-block" aria-hidden="true" />
              Core Skills ({neighborhood.requiredSkills?.length || 0})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full border border-[#F47732] bg-[#593522] inline-block" aria-hidden="true" />
              Related Roles ({neighborhood.relatedOccupations?.length || 0})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm border border-dashed border-[#FFAB70] bg-[#261912] inline-block" aria-hidden="true" />
              Crosswalk Alignments ({neighborhood.crosswalks?.length || 0})
            </span>
          </div>

          {/* Mobile-friendly Knowledge Graph navigator */}
          <div className="md:hidden space-y-4">
            <div className="p-4 rounded-lg border-2 border-[#F47732] bg-[#754126]/65 space-y-1">
              <div className="text-[11px] font-mono font-semibold text-[#FFAB70]">
                {layout.centerNode.subtitle}
              </div>
              <div className="text-base font-semibold text-[#FFF0E5]">
                {layout.centerNode.label}
              </div>
              <div className="text-xs text-[#D8C2B2]">
                {layout.skillNodes.length} core skills · {layout.relatedNodes.length} related roles ·{' '}
                {layout.crosswalkNodes.length} crosswalks
              </div>
            </div>

            {showSkills && (
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#FFAB70]">
                  Core Skills ({layout.skillNodes.length})
                </div>
                {layout.skillNodes.length === 0 ? (
                  <p className="text-xs text-[#B99D89]">No structured skill links for this entry.</p>
                ) : (
                  <div className="divide-y divide-[#684632] border border-[#684632] rounded-lg bg-[#261912]">
                    {layout.skillNodes.map((node) => {
                      const isSel = selectedNodeId === node.id;
                      const pct = Math.round((node.weight || 0) * 100);
                      return (
                        <button
                          key={node.id}
                          type="button"
                          onClick={() => setSelectedNodeId(node.id)}
                          className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                            isSel ? 'bg-[#754126]' : 'hover:bg-[#432A20]'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2 h-2 rotate-45 bg-[#FFAB70] shrink-0"
                              aria-hidden="true"
                            />
                            <span className="text-xs font-medium text-[#FFF0E5] truncate">
                              {node.label}
                            </span>
                          </div>
                          <span className="text-xs font-mono ciq-tabular text-[#FFAB70] shrink-0">
                            {pct}%
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {showRelated && (
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#FFAB70]">
                  Related Occupations ({layout.relatedNodes.length})
                </div>
                {layout.relatedNodes.length === 0 ? (
                  <p className="text-xs text-[#B99D89]">No direct related occupation links.</p>
                ) : (
                  <div className="divide-y divide-[#684632] border border-[#684632] rounded-lg bg-[#261912]">
                    {layout.relatedNodes.map((node) => {
                      const isSel = selectedNodeId === node.id;
                      const pct = Math.round((node.weight || 0) * 100);
                      return (
                        <div
                          key={node.id}
                          className={`px-3.5 py-2.5 flex items-center justify-between gap-2 ${
                            isSel ? 'bg-[#754126]' : ''
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedNodeId(node.id)}
                            className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <span
                              className="w-2 h-2 rounded-full bg-[#F47732] shrink-0"
                              aria-hidden="true"
                            />
                            <span className="text-xs font-medium text-[#FFF0E5] truncate">
                              {node.label}
                            </span>
                          </button>
                          <div className="flex items-center gap-2.5 shrink-0">
                            <span className="text-xs font-mono ciq-tabular text-[#F47732]">
                              {pct}%
                            </span>
                            {node.code && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedNodeId(null);
                                  onSelectOccupationCode(node.code!);
                                }}
                                className="text-[11px] font-semibold text-[#FFAB70] hover:underline cursor-pointer"
                              >
                                Explore
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {showCrosswalks && layout.crosswalkNodes.length > 0 && (
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#FFAB70]">
                  Crosswalk Alignments ({layout.crosswalkNodes.length})
                </div>
                <div className="divide-y divide-[#684632] border border-dashed border-[#FFAB70]/60 rounded-lg bg-[#593522]/50">
                  {layout.crosswalkNodes.map((node) => {
                    const pct = Math.round((node.weight || 0) * 100);
                    return (
                      <div
                        key={node.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-2"
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedNodeId(node.id)}
                          className="text-xs font-medium text-[#FFF0E5] truncate text-left flex-1 cursor-pointer"
                        >
                          {node.label}
                        </button>
                        <div className="flex items-center gap-2.5 shrink-0">
                          <span className="text-xs font-mono ciq-tabular text-[#FFAB70]">
                            {pct}%
                          </span>
                          {node.code && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedNodeId(null);
                                onSelectOccupationCode(node.code!);
                              }}
                              className="text-[11px] font-semibold text-[#F47732] hover:underline cursor-pointer"
                            >
                              Explore
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="hidden md:block w-full overflow-x-auto bg-[#261912] border border-[#684632] rounded-xl p-3">
            <div style={{ width: `${Math.round(zoomScale * 100)}%`, minWidth: '680px' }}>
              <svg
                viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                className="w-full h-auto max-h-[440px] select-none"
                role="img"
                aria-label={`Knowledge Graph for ${layout.centerNode.label}`}
              >
                <defs>
                  <pattern id="chocolateGrid" width="24" height="24" patternUnits="userSpaceOnUse">
                    <circle cx="1" cy="1" r="0.85" fill="#684632" opacity="0.6" />
                  </pattern>
                </defs>
                <rect width={svgWidth} height={svgHeight} fill="url(#chocolateGrid)" />

                <text x="142" y="24" textAnchor="middle" fill="#D8C2B2" fontSize="10.5" fontWeight="600" letterSpacing="1">
                  CORE SKILLS CLUSTER
                </text>
                <text x="460" y="24" textAnchor="middle" fill="#F47732" fontSize="10.5" fontWeight="700" letterSpacing="1">
                  SELECTED OCCUPATION
                </text>
                <text x="777" y="24" textAnchor="middle" fill="#D8C2B2" fontSize="10.5" fontWeight="600" letterSpacing="1">
                  ADJACENT & CROSSWALK ROLES
                </text>

                {/* Edges: Center -> Skills */}
                {showSkills &&
                  layout.skillNodes.map((node, idx) => {
                    const count = layout.skillNodes.length;
                    const startY = count === 1 ? centerY : 64 + (idx * 330) / Math.max(1, count - 1);
                    const isSel = selectedNodeId === node.id;
                    const strokeWidth = isSel ? 2.4 : 1.2 + Math.min(1, node.weight || 0.5) * 1.1;
                    return (
                      <path
                        key={`edge-${node.id}`}
                        d={`M ${centerX - 104} ${centerY} C ${centerX - 165} ${centerY}, 315 ${startY}, 258 ${startY}`}
                        fill="none"
                        stroke={isSel ? '#F47732' : '#9C6A4A'}
                        strokeWidth={strokeWidth}
                        opacity={selectedNodeId && !isSel && selectedNodeId !== layout.centerNode.id ? 0.35 : 0.95}
                      />
                    );
                  })}

                {/* Edges: Center -> Related Occupations */}
                {showRelated &&
                  layout.relatedNodes.map((node, idx) => {
                    const count = layout.relatedNodes.length;
                    const hasCw = showCrosswalks && layout.crosswalkNodes.length > 0;
                    const maxZoneY = hasCw ? 270 : 385;
                    const targetY = count === 1 ? 150 : 68 + (idx * (maxZoneY - 68)) / Math.max(1, count - 1);
                    const isSel = selectedNodeId === node.id;
                    return (
                      <path
                        key={`edge-${node.id}`}
                        d={`M ${centerX + 104} ${centerY} C ${centerX + 170} ${centerY}, 595 ${targetY}, 658 ${targetY}`}
                        fill="none"
                        stroke={isSel ? '#FFAB70' : '#E65D25'}
                        strokeWidth={isSel ? 2.4 : 1.6}
                        opacity={selectedNodeId && !isSel && selectedNodeId !== layout.centerNode.id ? 0.35 : 0.9}
                      />
                    );
                  })}

                {/* Edges: Center -> Crosswalks */}
                {showCrosswalks &&
                  layout.crosswalkNodes.map((node, idx) => {
                    const baseTop = showRelated && layout.relatedNodes.length > 0 ? 315 : 140;
                    const targetY =
                      layout.crosswalkNodes.length === 1
                        ? baseTop + 35
                        : baseTop + idx * 38;
                    const isSel = selectedNodeId === node.id;
                    return (
                      <path
                        key={`edge-${node.id}`}
                        d={`M ${centerX + 104} ${centerY} C ${centerX + 165} ${centerY}, 595 ${targetY}, 658 ${targetY}`}
                        fill="none"
                        stroke={isSel ? '#FFF0E5' : '#D8C2B2'}
                        strokeWidth={isSel ? 2.2 : 1.4}
                        strokeDasharray="5 4"
                        opacity={selectedNodeId && !isSel && selectedNodeId !== layout.centerNode.id ? 0.35 : 0.85}
                      />
                    );
                  })}

                {/* Skill Nodes */}
                {showSkills &&
                  layout.skillNodes.map((node, idx) => {
                    const count = layout.skillNodes.length;
                    const y = count === 1 ? centerY : 64 + (idx * 330) / Math.max(1, count - 1);
                    const isSel = selectedNodeId === node.id;
                    return (
                      <g
                        key={node.id}
                        transform={`translate(22, ${y - 16})`}
                        onClick={() => setSelectedNodeId(node.id)}
                        role="button"
                        aria-label={`Inspect skill ${node.label}`}
                        className="cursor-pointer"
                      >
                        <rect
                          width="236"
                          height="32"
                          rx="6"
                          fill={isSel ? '#F47732' : '#432A20'}
                          stroke={isSel ? '#FFAB70' : '#875C42'}
                          strokeWidth={isSel ? 1.8 : 1.2}
                        />
                        <polygon
                          points="14,10 19,16 14,22 9,16"
                          fill={isSel ? '#20120B' : '#FFAB70'}
                        />
                        <text
                          x="26"
                          y="20"
                          fill={isSel ? '#20120B' : '#FFF0E5'}
                          fontSize="11.5"
                          fontWeight="600"
                        >
                          {truncateLabel(node.label, 23)}
                        </text>
                        <text
                          x="224"
                          y="20"
                          textAnchor="end"
                          fill={isSel ? '#261912' : '#FFAB70'}
                          fontSize="10.5"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {Math.round((node.weight || 0) * 100)}%
                        </text>
                      </g>
                    );
                  })}

                {showSkills && layout.skillNodes.length === 0 && (
                  <text x="142" y="220" textAnchor="middle" fill="#B99D89" fontSize="11.5">
                    No structured skill links
                  </text>
                )}

                {/* Center Occupation Hub */}
                <g
                  transform={`translate(${centerX - 104}, ${centerY - 48})`}
                  onClick={() => setSelectedNodeId(layout.centerNode.id)}
                  role="button"
                  aria-label={`Inspect occupation ${layout.centerNode.label}`}
                  className="cursor-pointer"
                >
                  <rect
                    width="208"
                    height="96"
                    rx="8"
                    fill="#593522"
                    stroke="#F47732"
                    strokeWidth="2"
                  />
                  <rect width="208" height="7" rx="3.5" fill="#F47732" />
                  <text x="104" y="28" textAnchor="middle" fill="#FFAB70" fontSize="10" fontWeight="600" letterSpacing="0.7">
                    {layout.centerNode.subtitle}
                  </text>
                  <text x="104" y="51" textAnchor="middle" fill="#FFF0E5" fontSize="13" fontWeight="700">
                    {truncateLabel(layout.centerNode.label, 23)}
                  </text>
                  <text x="104" y="74" textAnchor="middle" fill="#D8C2B2" fontSize="11">
                    {layout.skillNodes.length} skills · {layout.relatedNodes.length} related
                  </text>
                </g>

                {/* Related Occupation Nodes */}
                {showRelated &&
                  layout.relatedNodes.map((node, idx) => {
                    const count = layout.relatedNodes.length;
                    const hasCw = showCrosswalks && layout.crosswalkNodes.length > 0;
                    const maxZoneY = hasCw ? 270 : 385;
                    const y = count === 1 ? 150 : 68 + (idx * (maxZoneY - 68)) / Math.max(1, count - 1);
                    const isSel = selectedNodeId === node.id;
                    return (
                      <g
                        key={node.id}
                        transform={`translate(658, ${y - 16})`}
                        onClick={() => setSelectedNodeId(node.id)}
                        role="button"
                        aria-label={`Inspect related occupation ${node.label}`}
                        className="cursor-pointer"
                      >
                        <rect
                          width="240"
                          height="32"
                          rx="6"
                          fill={isSel ? '#E65D25' : '#432A20'}
                          stroke={isSel ? '#FFAB70' : '#684632'}
                          strokeWidth={isSel ? 1.8 : 1.2}
                        />
                        <circle
                          cx="14"
                          cy="16"
                          r="4"
                          fill={isSel ? '#FFF0E5' : '#F47732'}
                        />
                        <text
                          x="25"
                          y="20"
                          fill="#FFF0E5"
                          fontSize="11.5"
                          fontWeight="500"
                        >
                          {truncateLabel(node.label, 24)}
                        </text>
                        <text
                          x="228"
                          y="20"
                          textAnchor="end"
                          fill={isSel ? '#FFF0E5' : '#FFAB70'}
                          fontSize="10.5"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {Math.round((node.weight || 0) * 100)}%
                        </text>
                      </g>
                    );
                  })}

                {showRelated && layout.relatedNodes.length === 0 && (
                  <text x="777" y="160" textAnchor="middle" fill="#B99D89" fontSize="11.5">
                    No direct related occupation links
                  </text>
                )}

                {/* Crosswalk Nodes */}
                {showCrosswalks &&
                  layout.crosswalkNodes.map((node, idx) => {
                    const baseTop = showRelated && layout.relatedNodes.length > 0 ? 315 : 140;
                    const y =
                      layout.crosswalkNodes.length === 1
                        ? baseTop + 35
                        : baseTop + idx * 38;
                    const isSel = selectedNodeId === node.id;
                    return (
                      <g
                        key={node.id}
                        transform={`translate(658, ${y - 15})`}
                        onClick={() => setSelectedNodeId(node.id)}
                        role="button"
                        aria-label={`Inspect crosswalk ${node.label}`}
                        className="cursor-pointer"
                      >
                        <rect
                          width="240"
                          height="30"
                          rx="6"
                          fill={isSel ? '#754126' : '#593522'}
                          stroke="#FFAB70"
                          strokeDasharray="4 3"
                          strokeWidth="1.2"
                        />
                        <text
                          x="12"
                          y="19"
                          fill="#FFF0E5"
                          fontSize="11"
                          fontWeight="500"
                        >
                          {truncateLabel(node.label, 25)}
                        </text>
                        <text
                          x="228"
                          y="19"
                          textAnchor="end"
                          fill="#FFAB70"
                          fontSize="10"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {Math.round((node.weight || 0) * 100)}%
                        </text>
                      </g>
                    );
                  })}
              </svg>
            </div>
          </div>

          {activeNode && (
            <div className="bg-[#593522] border border-[#684632] rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5 min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#FFAB70]">
                  {activeNode.subtitle}
                </div>
                <div className="text-sm font-semibold text-[#FFF0E5] truncate">
                  {activeNode.label}
                  {activeNode.weight != null && activeNode.cluster !== 'center' && (
                    <span className="ml-2 font-mono font-normal text-[#D8C2B2]">
                      (Strength: {Math.round(activeNode.weight * 100)}%)
                    </span>
                  )}
                </div>
              </div>

              {activeNode.code && activeNode.cluster !== 'center' && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedNodeId(null);
                    onSelectOccupationCode(activeNode.code!);
                  }}
                  className="ciq-btn-primary px-3 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap"
                >
                  Explore This Role <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </>
      ) : null}
    </section>
  );
};
