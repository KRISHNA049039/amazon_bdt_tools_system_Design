import type { DatasetRegistration, SearchQuery, SearchResult, DatasetSummary } from '@bdp/shared';
import { dataCentralRepository } from '../repository.js';

export function searchDatasets(query: SearchQuery): SearchResult {
  const allDatasets = dataCentralRepository.getAllDatasets();
  const page = query.page || 1;
  const pageSize = query.pageSize || 20;

  let results = allDatasets.map(ds => ({
    dataset: ds,
    score: computeRelevanceScore(ds, query.query),
  }));

  // Filter by query string
  if (query.query) {
    results = results.filter(r => r.score > 0);
  }

  // Apply filters
  if (query.filters) {
    const f = query.filters;
    if (f.classification && f.classification.length > 0) {
      results = results.filter(r => f.classification!.includes(r.dataset.classification));
    }
    if (f.owner && f.owner.length > 0) {
      results = results.filter(r => f.owner!.includes(r.dataset.owner));
    }
    if (f.tags && f.tags.length > 0) {
      results = results.filter(r => f.tags!.some(t => r.dataset.tags.includes(t)));
    }
    if (f.freshnessMinDays !== undefined) {
      const cutoff = new Date(Date.now() - f.freshnessMinDays * 86400000).toISOString();
      results = results.filter(r => (r.dataset.updatedAt || '') >= cutoff);
    }
  }

  // Sort by relevance
  results.sort((a, b) => b.score - a.score);

  const totalCount = results.length;
  const start = (page - 1) * pageSize;
  const paged = results.slice(start, start + pageSize);

  return {
    datasets: paged.map(r => toSummary(r.dataset, r.score)),
    totalCount,
    page,
    pageSize,
  };
}

function computeRelevanceScore(ds: DatasetRegistration, query: string): number {
  if (!query) return 1;
  const q = query.toLowerCase();
  let score = 0;

  if (ds.name.toLowerCase().includes(q)) score += 10;
  if (ds.description.toLowerCase().includes(q)) score += 5;
  if (ds.owner.toLowerCase().includes(q)) score += 3;
  if (ds.tags.some(t => t.toLowerCase().includes(q))) score += 4;

  const schemaStr = JSON.stringify(ds.schema).toLowerCase();
  if (schemaStr.includes(q)) score += 2;

  return score;
}

function toSummary(ds: DatasetRegistration, score: number): DatasetSummary {
  return {
    id: ds.id!,
    name: ds.name,
    description: ds.description,
    owner: ds.owner,
    classification: ds.classification,
    freshnessIndicator: ds.freshnessIndicator || ds.updatedAt || '',
    relevanceScore: score,
  };
}
