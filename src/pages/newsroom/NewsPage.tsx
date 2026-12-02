/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import {
  Newspaper,
  Plus,
  Search,
  Megaphone,
  FileText,
  RotateCcw,
} from 'lucide-react';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { usePermission } from '../../hooks/usePermission';
import { useTenant } from '../../hooks/useTenant';
import { NewsArticle } from '../../types/news';
import { newsSubmissionService } from '../../services/newsSubmissionService';
import { AdvertisementUploadManager } from '../../components/advertising/AdvertisementUploadManager';
import { NEWS_CATEGORIES, NEWS_LANGUAGES } from '../../data/indiaLocations';
import { navigateTo } from '../../utils/navigation';

function resolveLanguageLabel(code?: string): string | null {
  if (!code) return null;
  const match = NEWS_LANGUAGES.find((l) => l.code === code);
  return match ? match.label : code.toUpperCase();
}

export const NewsPage: React.FC = () => {
  const { can } = usePermission();
  const { currentTenant } = useTenant();

  const [activeMainTab, setActiveMainTab] = useState<'news_articles' | 'advertisements'>('news_articles');
  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedEditorialStatus, setSelectedEditorialStatus] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'words_desc'>('newest');

  const reload = () => {
    setArticles(newsSubmissionService.getArticles(currentTenant.tenantId));
  };

  useEffect(() => {
    reload();
    const handleStoryCreated = () => reload();
    window.addEventListener('story_created', handleStoryCreated);
    return () => window.removeEventListener('story_created', handleStoryCreated);
  }, [currentTenant.tenantId]);

  const filteredArticles = articles
    .filter((a) => {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        a.headline.toLowerCase().includes(q) ||
        a.byline.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q) ||
        (a.mandal && a.mandal.toLowerCase().includes(q)) ||
        (a.district && a.district.toLowerCase().includes(q)) ||
        (a.state && a.state.toLowerCase().includes(q)) ||
        (a.location && a.location.toLowerCase().includes(q));

      const catLower = a.category.toLowerCase();
      const selLower = selectedCategory.toLowerCase();
      const matchesCategory =
        selectedCategory === 'all' ||
        catLower === selLower ||
        catLower.includes(selLower) ||
        (selectedCategory === 'Civic & Metro' && (catLower.includes('metro') || catLower.includes('city'))) ||
        (selectedCategory === 'Business & Economy' && (catLower.includes('business') || catLower.includes('commerce') || catLower.includes('shipping')));

      const matchesStatus =
        selectedEditorialStatus === 'all' || a.editorialStatus === selectedEditorialStatus;

      return matchesSearch && matchesCategory && matchesStatus;
    })
    .sort((a, b) => {
      if (sortBy === 'oldest') {
        return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
      }
      if (sortBy === 'words_desc') {
        return (b.wordCount || 0) - (a.wordCount || 0);
      }
      return new Date(b.createdAt || b.updatedAt || 0).getTime() - new Date(a.createdAt || a.updatedAt || 0).getTime();
    });

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    selectedCategory !== 'all' ||
    selectedEditorialStatus !== 'all' ||
    sortBy !== 'newest';

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedCategory('all');
    setSelectedEditorialStatus('all');
    setSortBy('newest');
  };

  const categories = [
    { id: 'all', label: 'All' },
    ...NEWS_CATEGORIES.map((c) => ({ id: c.value, label: c.label })),
  ];

  return (
    <div className="space-y-4 sm:space-y-5">
      <PageHeader
        title="Stories"
        subtitle={currentTenant.organizationName}
        actions={
          activeMainTab === 'news_articles' && can('news.create') ? (
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Plus className="w-4 h-4" />}
              onClick={() => navigateTo('/newsroom/compose')}
            >
              New Story
            </Button>
          ) : undefined
        }
      />

      {/* Clean Desk Switcher */}
      <div className="flex items-center gap-1 border-b border-[#e0e3e7]">
        <button
          type="button"
          onClick={() => setActiveMainTab('news_articles')}
          className={`min-h-[44px] px-4 text-sm font-semibold inline-flex items-center gap-2 border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
            activeMainTab === 'news_articles'
              ? 'border-[#1a73e8] text-[#1a73e8]'
              : 'border-transparent text-[#1f1f1f] hover:text-black'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>Stories</span>
          <span className="text-xs text-[#262626] tabular-nums">({articles.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveMainTab('advertisements')}
          className={`min-h-[44px] px-4 text-sm font-semibold inline-flex items-center gap-2 border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
            activeMainTab === 'advertisements'
              ? 'border-[#1a73e8] text-[#1a73e8]'
              : 'border-transparent text-[#1f1f1f] hover:text-black'
          }`}
        >
          <Megaphone className="w-4 h-4" />
          <span>Ads</span>
        </button>
      </div>

      {activeMainTab === 'advertisements' ? (
        <AdvertisementUploadManager />
      ) : (
        <>
          {/* Compact Filter Bar */}
          <div className="p-3.5 sm:p-4 rounded-2xl bg-white border border-[#e0e3e7] space-y-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="flex-1">
                <Input
                  placeholder="Search headline, reporter, state, district, or mandal..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  leftIcon={<Search className="w-4 h-4" />}
                />
              </div>

              <div className="grid grid-cols-2 sm:flex items-center gap-2">
                <select
                  aria-label="Filter by status"
                  value={selectedEditorialStatus}
                  onChange={(e) => setSelectedEditorialStatus(e.target.value)}
                  className="min-h-[44px] sm:min-h-[40px] px-3 rounded-xl border border-[#dadce0] bg-white text-xs font-semibold text-black focus:outline-none focus:border-[#1a73e8] cursor-pointer"
                >
                  <option value="all">All Statuses</option>
                  <option value="approved">Approved</option>
                  <option value="submitted">Pending Review</option>
                  <option value="in_review">In Review</option>
                  <option value="draft">Draft</option>
                  <option value="published">Published</option>
                </select>

                <select
                  aria-label="Sort stories"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                  className="min-h-[44px] sm:min-h-[40px] px-3 rounded-xl border border-[#dadce0] bg-white text-xs font-semibold text-black focus:outline-none focus:border-[#1a73e8] cursor-pointer"
                >
                  <option value="newest">Newest</option>
                  <option value="oldest">Oldest</option>
                  <option value="words_desc">Longest</option>
                </select>
              </div>
            </div>

            {/* Horizontally Scrollable Category Rail */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`min-h-[36px] px-3 rounded-xl text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedCategory === cat.id
                      ? 'bg-[#1a73e8] text-white font-bold'
                      : 'bg-[#f1f3f4] text-black hover:bg-[#e8eaed] font-semibold'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {/* Subtle Results Count */}
            <div className="pt-2 border-t border-[#eceff1] flex items-center justify-between text-xs text-[#1f1f1f] tabular-nums">
              <span>
                <strong className="text-black font-bold">{filteredArticles.length}</strong> of {articles.length} stories
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1 text-[#1a73e8] font-semibold hover:underline cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset
                </button>
              )}
            </div>
          </div>

          {/* Stories Feed */}
          {filteredArticles.length === 0 ? (
            <div className="text-center py-12 px-5 rounded-2xl border border-dashed border-[#dadce0] bg-white">
              <Newspaper className="w-9 h-9 mx-auto text-[#262626] mb-2.5 stroke-1.5" />
              <h4 className="text-base font-bold text-black">No stories found</h4>
              <p className="text-xs sm:text-sm text-[#1f1f1f] mt-1">
                Adjust your search or clear active filters.
              </p>
              {hasActiveFilters && (
                <div className="mt-4">
                  <Button variant="secondary" size="sm" onClick={resetFilters}>
                    Clear Filters
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredArticles.map((article) => {
                const thumbUrl = article.coverImageUrl || article.heroImageUrl || article.imageUrl;
                const displayLocation =
                  [article.mandal, article.district, article.state].filter(Boolean).join(', ') ||
                  article.district ||
                  article.location;
                const langLabel = resolveLanguageLabel(article.language);

                return (
                  <article
                    key={article.articleId}
                    className="p-3.5 sm:p-4 rounded-2xl border border-[#e0e3e7] bg-white hover:border-[#bdc1c6] transition-colors flex flex-col sm:flex-row gap-3.5 items-start"
                  >
                    {thumbUrl && (
                      <div className="w-full sm:w-36 h-40 sm:h-24 rounded-xl overflow-hidden shrink-0 bg-[#f1f3f4] border border-[#e0e3e7]">
                        <img
                          src={thumbUrl}
                          alt={article.coverImageCaption || article.headline}
                          className="w-full h-full object-cover"
                          loading="lazy"
                        />
                      </div>
                    )}

                    <div className="flex-1 min-w-0 space-y-1.5 w-full">
                      <div className="flex items-center justify-between gap-2 text-xs text-[#1f1f1f]">
                        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                          <span className="font-bold text-[#1a73e8]">{article.category}</span>
                          {langLabel && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-black">{langLabel}</span>
                            </>
                          )}
                          {displayLocation && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate font-medium text-[#1f1f1f]">{displayLocation}</span>
                            </>
                          )}
                        </div>
                        <StatusBadge status={article.editorialStatus} />
                      </div>

                      <h3 className="text-base sm:text-lg font-bold text-black leading-snug line-clamp-2">
                        {article.headline}
                      </h3>

                      {(article.leadParagraph || article.bodyContent) && (
                        <p className="text-xs sm:text-sm text-[#1f1f1f] leading-relaxed line-clamp-2">
                          {article.leadParagraph || article.bodyContent}
                        </p>
                      )}

                      <div className="pt-1 flex items-center gap-2 text-xs text-[#262626] flex-wrap tabular-nums">
                        <span className="font-bold text-black">{article.byline}</span>
                        <span aria-hidden="true">·</span>
                        <span>{article.wordCount} words</span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
};
