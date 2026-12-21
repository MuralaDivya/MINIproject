import React, { useState, useEffect } from 'react';
import { Search, ExternalLink, RefreshCw, Network } from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import { KnowledgeGraphExplorer } from './KnowledgeGraphExplorer.js';
import { LoadingPanel, PageMasthead } from './ui/Primitives.js';

export const KnowledgeBaseSearchView: React.FC = () => {
  const [searchQuery, setSearchQuery] = useState('data');
  const [searchResults, setSearchResults] = useState<{
    occupations: any[];
    skills: any[];
  }>({ occupations: [], skills: [] });
  const [isLoading, setIsLoading] = useState(false);
  const [showAllOccupations, setShowAllOccupations] = useState(false);

  const [graphInspector, setGraphInspector] = useState<any | null>(null);
  const [isLoadingGraph, setIsLoadingGraph] = useState(false);

  const inspectGraphNode = async (code: string) => {
    setIsLoadingGraph(true);
    try {
      const res = await apiFetch(`/api/kg/neighborhood/${encodeURIComponent(code)}`);
      if (res.ok) {
        setGraphInspector(await res.json());
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoadingGraph(false);
    }
  };

  const executeSearch = async (query: string) => {
    if (!query.trim()) return;
    setIsLoading(true);
    setShowAllOccupations(false);
    try {
      const res = await apiFetch(`/api/knowledge-base/search?q=${encodeURIComponent(query)}`);
      const data = await res.json();
      setSearchResults(data);
      if (data.occupations?.length > 0 && !graphInspector) {
        inspectGraphNode(data.occupations[0].code);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    executeSearch('data');
  }, []);

  const visibleOccupations = showAllOccupations
    ? searchResults.occupations
    : searchResults.occupations.slice(0, 6);

  return (
    <div className="px-4 sm:px-8 lg:px-10 py-8 max-w-6xl mx-auto space-y-6">
      <PageMasthead
        eyebrow="Taxonomy & Graph Explorer"
        title="Occupational Knowledge Base"
        description="Search career roles and skills, then inspect how core competencies connect to adjacent roles in the Knowledge Graph."
        footer={
          <div className="space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                executeSearch(searchQuery);
              }}
              className="flex flex-col sm:flex-row gap-2.5"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#B99D89] absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Search roles or skills (e.g. data, software, nurse, finance)..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="ciq-input w-full pl-9 pr-4 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={isLoading}
                className="ciq-btn-primary px-4 py-2 rounded-lg text-sm font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0 whitespace-nowrap"
              >
                {isLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                Search
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#D8C2B2]">
              <span>Quick topics:</span>
              {['data', 'software', 'finance', 'healthcare', 'design'].map((topic) => (
                <button
                  key={topic}
                  type="button"
                  onClick={() => {
                    setSearchQuery(topic);
                    executeSearch(topic);
                  }}
                  className="text-[#FFAB70] hover:text-[#F47732] hover:underline capitalize font-medium cursor-pointer"
                >
                  {topic}
                </button>
              ))}
            </div>
          </div>
        }
      />

      <KnowledgeGraphExplorer
        neighborhood={graphInspector}
        isLoading={isLoadingGraph}
        onSelectOccupationCode={(code) => inspectGraphNode(code)}
        onClose={() => setGraphInspector(null)}
      />

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold text-[#FFF0E5]">
            Matching Occupations ({searchResults.occupations.length})
          </h3>
          {searchResults.occupations.length > 6 && (
            <button
              type="button"
              onClick={() => setShowAllOccupations((prev) => !prev)}
              className="text-xs font-semibold text-[#FFAB70] hover:text-[#F47732] hover:underline cursor-pointer"
            >
              {showAllOccupations
                ? 'Show fewer'
                : `Show all ${searchResults.occupations.length} results`}
            </button>
          )}
        </div>

        {searchResults.occupations.length === 0 ? (
          isLoading ? (
            <LoadingPanel message="Searching occupations and Knowledge Graph..." />
          ) : (
            <div className="bg-[#432A20] border border-[#684632] rounded-xl p-6 text-sm text-[#D8C2B2]">
              No occupations found for "{searchQuery}".
            </div>
          )
        ) : (
          <div className="bg-[#432A20] border border-[#684632] rounded-xl divide-y divide-[#684632]">
            {visibleOccupations.map((occ) => (
              <div key={occ.id} className="p-5 space-y-2.5 hover:bg-[#593522]/60 transition-colors">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-mono text-[#FFAB70]">
                      {occ.dataset_source} · {occ.code}
                    </div>
                    <h4 className="text-base font-semibold text-[#FFF0E5] mt-0.5">{occ.title}</h4>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => inspectGraphNode(occ.code)}
                      className="ciq-btn-ink px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Network className="w-3.5 h-3.5 text-[#F47732]" />
                      Inspect Graph
                    </button>
                    {occ.source_uri && (
                      <a
                        href={occ.source_uri}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-medium text-[#D8C2B2] hover:text-[#FFF0E5] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        Source <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>

                <p className="text-sm text-[#D8C2B2] leading-relaxed line-clamp-2">{occ.description}</p>

                {occ.skills && occ.skills.length > 0 && (
                  <div className="text-xs text-[#D8C2B2] pt-1">
                    <span className="font-semibold text-[#FFAB70]">Key skills: </span>
                    {occ.skills.slice(0, 8).join(', ')}
                    {occ.skills.length > 8 ? ` (+${occ.skills.length - 8} more)` : ''}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {searchResults.skills.length > 0 && (
          <div className="bg-[#593522] border border-[#684632] rounded-xl p-6 space-y-2.5">
            <h3 className="text-base font-semibold text-[#FFF0E5]">
              Related Skills ({searchResults.skills.length})
            </h3>
            <p className="text-sm text-[#D8C2B2] leading-relaxed">
              {searchResults.skills.map((skill) => skill.name).join(' · ')}
            </p>
          </div>
        )}
      </section>
    </div>
  );
};
