/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef } from 'react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { useAuth } from '../../hooks/useAuth';
import { useTenant } from '../../hooks/useTenant';
import { newsSubmissionService } from '../../services/newsSubmissionService';
import {
  NEWS_CATEGORIES,
  NEWS_LANGUAGES,
  INDIAN_STATES,
  CUSTOM_LOCATION_OPTION,
  getDistrictsForState,
  getMandalsForDistrict,
} from '../../data/indiaLocations';
import {
  ArrowLeft,
  CheckCircle2,
  FileEdit,
  Send,
  ShieldCheck,
  Newspaper,
  Plus,
  BookOpen,
  ImagePlus,
  Trash2,
  MapPin,
  Globe,
  ClipboardCheck,
  Clock,
} from 'lucide-react';

export interface QuickStoryComposerPageProps {
  onNavigate: (path: string) => void;
}

const DEFAULT_STATE = 'Andhra Pradesh';

function deriveLeadSummary(bodyText: string, headlineText: string): string {
  const cleaned = bodyText.trim();
  if (!cleaned) return headlineText.trim();
  const firstBreak = cleaned.split(/\n+/)[0]?.trim() || cleaned;
  if (firstBreak.length <= 220) return firstBreak;
  return `${firstBreak.slice(0, 217).trim()}...`;
}

export const QuickStoryComposerPage: React.FC<QuickStoryComposerPageProps> = ({
  onNavigate,
}) => {
  const { user } = useAuth();
  const { currentTenant } = useTenant();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [headline, setHeadline] = useState('');
  const [category, setCategory] = useState(NEWS_CATEGORIES[0].value);
  const [language, setLanguage] = useState('te');

  const [selectedState, setSelectedState] = useState(DEFAULT_STATE);
  const [selectedDistrict, setSelectedDistrict] = useState<string>(
    () => getDistrictsForState(DEFAULT_STATE)[0] || ''
  );
  const [customDistrict, setCustomDistrict] = useState('');
  const [selectedMandal, setSelectedMandal] = useState<string>(() => {
    const firstDist = getDistrictsForState(DEFAULT_STATE)[0] || '';
    return getMandalsForDistrict(DEFAULT_STATE, firstDist)[0] || '';
  });
  const [customMandal, setCustomMandal] = useState('');

  const [bodyContent, setBodyContent] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState<string>('');
  const [imageFileName, setImageFileName] = useState<string>('');
  const [imageCaption, setImageCaption] = useState<string>('');
  const [editingNeeded, setEditingNeeded] = useState<boolean>(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedToQueue, setSubmittedToQueue] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const availableDistricts = getDistrictsForState(selectedState);
  const availableMandals =
    selectedDistrict && selectedDistrict !== CUSTOM_LOCATION_OPTION
      ? getMandalsForDistrict(selectedState, selectedDistrict)
      : [];

  const resolvedDistrict =
    selectedDistrict === CUSTOM_LOCATION_OPTION
      ? customDistrict.trim()
      : selectedDistrict.trim();

  const resolvedMandal =
    selectedMandal === CUSTOM_LOCATION_OPTION
      ? customMandal.trim()
      : selectedMandal.trim();

  const formattedLocation = [resolvedMandal, resolvedDistrict, selectedState]
    .filter(Boolean)
    .join(', ');

  const handleStateChange = (nextState: string) => {
    setSelectedState(nextState);
    const districts = getDistrictsForState(nextState);
    const firstDist = districts[0] || CUSTOM_LOCATION_OPTION;
    setSelectedDistrict(firstDist);
    setCustomDistrict('');
    if (firstDist !== CUSTOM_LOCATION_OPTION) {
      const mandals = getMandalsForDistrict(nextState, firstDist);
      setSelectedMandal(mandals[0] || CUSTOM_LOCATION_OPTION);
    } else {
      setSelectedMandal(CUSTOM_LOCATION_OPTION);
    }
    setCustomMandal('');
  };

  const handleDistrictChange = (nextDistrict: string) => {
    setSelectedDistrict(nextDistrict);
    setCustomDistrict('');
    if (nextDistrict === CUSTOM_LOCATION_OPTION) {
      setSelectedMandal(CUSTOM_LOCATION_OPTION);
    } else {
      const mandals = getMandalsForDistrict(selectedState, nextDistrict);
      setSelectedMandal(mandals[0] || CUSTOM_LOCATION_OPTION);
    }
    setCustomMandal('');
  };

  const handleMandalChange = (nextMandal: string) => {
    setSelectedMandal(nextMandal);
    if (nextMandal !== CUSTOM_LOCATION_OPTION) {
      setCustomMandal('');
    }
  };

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setErrorMessage('Please choose a valid image file (JPG, PNG, or WebP).');
      return;
    }

    if (file.size > 6 * 1024 * 1024) {
      setErrorMessage('Image must be under 6 MB.');
      return;
    }

    setErrorMessage('');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageDataUrl(reader.result);
        setImageFileName(file.name);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveImage = () => {
    setImageDataUrl('');
    setImageFileName('');
    setImageCaption('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleReset = () => {
    setHeadline('');
    setCategory(NEWS_CATEGORIES[0].value);
    setBodyContent('');
    setImageDataUrl('');
    setImageFileName('');
    setImageCaption('');
    setEditingNeeded(false);
    setSubmittedToQueue(false);
    setSuccessMessage('');
    setErrorMessage('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (saveAsDraftOnly: boolean = false) => {
    if (!headline.trim()) {
      setErrorMessage('Headline is required.');
      return;
    }

    setErrorMessage('');
    setIsSubmitting(true);
    try {
      const cleanHeadline = headline.trim();
      const cleanBody = bodyContent.trim() || cleanHeadline;
      const derivedSummary = deriveLeadSummary(bodyContent, cleanHeadline);

      const draft = await newsSubmissionService.createDraft({
        tenantId: currentTenant.tenantId,
        authorId: user?.uid || 'user-sofia-chen',
        byline: user?.displayName || 'Editorial Desk',
        headline: cleanHeadline,
        summary: derivedSummary,
        leadParagraph: derivedSummary,
        bodyContent: cleanBody,
        category,
        language,
        state: selectedState,
        district: resolvedDistrict,
        mandal: resolvedMandal,
        location: formattedLocation || 'National Desk',
        coverImageUrl: imageDataUrl || undefined,
        heroImageUrl: imageDataUrl || undefined,
        imageUrl: imageDataUrl || undefined,
        coverImageCaption: imageCaption.trim() || undefined,
        hasPhotography: Boolean(imageDataUrl),
        editingNeeded,
        reporterDeclaration: 'original_field_report',
      });

      if (!saveAsDraftOnly) {
        await newsSubmissionService.submitNews({
          articleId: draft.articleId,
          reporterId: user?.uid || 'user-sofia-chen',
          declaration: 'original_field_report',
          clientCapturedAt: new Date().toISOString(),
        });

        if (!editingNeeded) {
          await newsSubmissionService.approveArticle(
            draft.articleId,
            user?.uid || 'user-news-editor',
            'Published directly via Quick Story Composer'
          );
        }
      }

      window.dispatchEvent(new CustomEvent('story_created'));
      setSubmittedToQueue(!saveAsDraftOnly && editingNeeded);

      if (saveAsDraftOnly) {
        setSuccessMessage('Story saved as a draft in your newsroom.');
      } else if (editingNeeded) {
        setSuccessMessage('Story sent to Pending Review for editorial checking.');
      } else {
        setSuccessMessage('Story published directly to the newsroom!');
      }
      setIsSubmitting(false);
    } catch (err: any) {
      setErrorMessage(`Could not save story: ${err.message}`);
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5 font-sans">
      {/* Page Header Card */}
      <div className="rounded-2xl bg-white border border-[#e0e3e7] overflow-hidden shadow-xs">
        <div className="h-1 w-full google-spectrum-bar" />
        <div className="p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <button
              type="button"
              onClick={() => onNavigate('/dashboard')}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1a73e8] hover:text-[#1557b0] cursor-pointer mb-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Dashboard</span>
            </button>
            <h1 className="text-xl sm:text-[1.75rem] font-extrabold tracking-tight text-black">
              Quick Story Composer
            </h1>
            <p className="text-xs sm:text-sm text-[#1f1f1f]">
              File your headline, category, language, location, and photo for print or review.
            </p>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('/newsroom/news')}
            className="self-start sm:self-center min-h-[42px] px-4 rounded-full border border-[#dadce0] bg-white hover:bg-[#f8fafd] text-black text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Newspaper className="w-4 h-4 text-[#1a73e8]" />
            <span>All Stories</span>
          </button>
        </div>
      </div>

      {/* Main Composer Card */}
      <div className="rounded-2xl bg-white border border-[#e0e3e7] shadow-xs overflow-hidden">
        {successMessage ? (
          <div className="p-6 sm:p-10 text-center space-y-5">
            <div
              className={`w-14 h-14 rounded-full flex items-center justify-center mx-auto ${
                submittedToQueue
                  ? 'bg-[#fef7e0] text-[#b06000]'
                  : 'bg-[#e6f4ea] text-[#1e8e3e]'
              }`}
            >
              {submittedToQueue ? (
                <Clock className="w-8 h-8" />
              ) : (
                <CheckCircle2 className="w-8 h-8" />
              )}
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg sm:text-xl font-extrabold text-black">
                {successMessage}
              </h2>
              <p className="text-xs sm:text-sm text-[#1f1f1f] max-w-lg mx-auto">
                {submittedToQueue
                  ? 'Editors can now review, edit, and approve this report from Pending Review.'
                  : 'Your story is saved in the newsroom pipeline and ready for print layout.'}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={handleReset}
                className="min-h-[44px] px-5 rounded-full bg-[#1a73e8] hover:bg-[#1557b0] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Write Another Story</span>
              </button>
              {submittedToQueue ? (
                <button
                  type="button"
                  onClick={() => onNavigate('/newsroom/editorial-queue')}
                  className="min-h-[44px] px-5 rounded-full border border-[#dadce0] bg-white hover:bg-[#f8fafd] text-black text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ClipboardCheck className="w-4 h-4 text-[#b06000]" />
                  <span>Open Pending Review</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate('/newsroom/news')}
                  className="min-h-[44px] px-5 rounded-full border border-[#dadce0] bg-white hover:bg-[#f8fafd] text-black text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Newspaper className="w-4 h-4 text-[#1a73e8]" />
                  <span>View Stories</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('/newspaper/print-edition')}
                className="min-h-[44px] px-5 rounded-full bg-[#e6f4ea] hover:bg-[#ceead6] text-[#137333] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <BookOpen className="w-4 h-4" />
                <span>Open Print Edition</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="p-4 sm:p-6 space-y-5">
              {errorMessage && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-sm text-[#c5221f] font-semibold">
                  {errorMessage}
                </div>
              )}

              {/* 1. Headline */}
              <div>
                <label
                  htmlFor="composer-headline"
                  className="block text-xs sm:text-sm font-bold text-black mb-1.5"
                >
                  Headline <span className="text-[#d93025]">*</span>
                </label>
                <Input
                  id="composer-headline"
                  placeholder="Enter the main news headline..."
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  className="font-semibold text-base"
                  autoFocus
                />
              </div>

              {/* 2. Category Dropdown & Language Dropdown */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="composer-category"
                    className="block text-xs sm:text-sm font-bold text-black mb-1.5"
                  >
                    Category <span className="text-[#d93025]">*</span>
                  </label>
                  <select
                    id="composer-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full min-h-[44px] bg-white border border-[#dadce0] hover:border-[#9aa0a6] rounded-xl px-3.5 py-2 text-sm font-semibold text-black focus:outline-none focus:border-[#1a73e8] focus:ring-2 focus:ring-[#1a73e8]/20 cursor-pointer"
                  >
                    {NEWS_CATEGORIES.map((cat) => (
                      <option key={cat.value} value={cat.value}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="composer-language"
                    className="block text-xs sm:text-sm font-bold text-black mb-1.5"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5 text-[#1a73e8]" />
                      <span>Language</span>
                    </span>
                  </label>
                  <select
                    id="composer-language"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    className="w-full min-h-[44px] bg-white border border-[#dadce0] hover:border-[#9aa0a6] rounded-xl px-3.5 py-2 text-sm font-semibold text-black focus:outline-none focus:border-[#1a73e8] focus:ring-2 focus:ring-[#1a73e8]/20 cursor-pointer"
                  >
                    {NEWS_LANGUAGES.map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 3. Location: State -> District -> Mandal Cascading Dropdowns */}
              <div className="p-4 rounded-xl bg-[#f8fafd] border border-[#e0e3e7] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-black">
                    <MapPin className="w-4 h-4 text-[#ea4335] shrink-0" />
                    <span>Story Location (India)</span>
                  </div>
                  {formattedLocation && (
                    <span className="text-xs font-medium text-[#1f1f1f] truncate max-w-full">
                      {formattedLocation}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {/* State */}
                  <div>
                    <label
                      htmlFor="composer-state"
                      className="block text-xs font-bold text-black mb-1"
                    >
                      State / UT
                    </label>
                    <select
                      id="composer-state"
                      value={selectedState}
                      onChange={(e) => handleStateChange(e.target.value)}
                      className="w-full min-h-[44px] bg-white border border-[#dadce0] rounded-xl px-3 py-2 text-sm font-medium text-black focus:outline-none focus:border-[#1a73e8] cursor-pointer"
                    >
                      {INDIAN_STATES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* District */}
                  <div className="space-y-2">
                    <label
                      htmlFor="composer-district"
                      className="block text-xs font-bold text-black mb-1"
                    >
                      District
                    </label>
                    <select
                      id="composer-district"
                      value={selectedDistrict}
                      onChange={(e) => handleDistrictChange(e.target.value)}
                      className="w-full min-h-[44px] bg-white border border-[#dadce0] rounded-xl px-3 py-2 text-sm font-medium text-black focus:outline-none focus:border-[#1a73e8] cursor-pointer"
                    >
                      {availableDistricts.map((dist) => (
                        <option key={dist} value={dist}>
                          {dist}
                        </option>
                      ))}
                      <option value={CUSTOM_LOCATION_OPTION}>
                        + Other (Type District Name)
                      </option>
                    </select>
                    {selectedDistrict === CUSTOM_LOCATION_OPTION && (
                      <Input
                        placeholder="Enter district name..."
                        value={customDistrict}
                        onChange={(e) => setCustomDistrict(e.target.value)}
                      />
                    )}
                  </div>

                  {/* Mandal / Sub-District */}
                  <div className="space-y-2">
                    <label
                      htmlFor="composer-mandal"
                      className="block text-xs font-bold text-black mb-1"
                    >
                      Mandal / Sub-District
                    </label>
                    <select
                      id="composer-mandal"
                      value={selectedMandal}
                      onChange={(e) => handleMandalChange(e.target.value)}
                      className="w-full min-h-[44px] bg-white border border-[#dadce0] rounded-xl px-3 py-2 text-sm font-medium text-black focus:outline-none focus:border-[#1a73e8] cursor-pointer"
                    >
                      {availableMandals.map((mandal) => (
                        <option key={mandal} value={mandal}>
                          {mandal}
                        </option>
                      ))}
                      <option value={CUSTOM_LOCATION_OPTION}>
                        + Other (Type Mandal Name)
                      </option>
                    </select>
                    {selectedMandal === CUSTOM_LOCATION_OPTION && (
                      <Input
                        placeholder="Enter mandal / town name..."
                        value={customMandal}
                        onChange={(e) => setCustomMandal(e.target.value)}
                      />
                    )}
                  </div>
                </div>
              </div>

              {/* 4. Story Image Upload */}
              <div className="space-y-2.5">
                <label className="block text-xs sm:text-sm font-bold text-black">
                  Story Photo / Image (Optional)
                </label>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={handleImageSelect}
                  className="hidden"
                />

                {imageDataUrl ? (
                  <div className="p-3.5 rounded-xl border border-[#dadce0] bg-[#f8fafd] space-y-3">
                    <div className="flex flex-col sm:flex-row gap-4 items-start">
                      <img
                        src={imageDataUrl}
                        alt={imageCaption || headline || 'Story photo preview'}
                        className="w-full sm:w-48 h-40 sm:h-32 object-cover rounded-lg border border-[#e0e3e7] bg-white shrink-0"
                      />
                      <div className="flex-1 min-w-0 w-full space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-black truncate">
                            {imageFileName || 'Attached photo'}
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="px-3 py-1.5 rounded-lg border border-[#dadce0] bg-white hover:bg-[#f1f3f4] text-xs font-semibold text-black cursor-pointer"
                            >
                              Replace
                            </button>
                            <button
                              type="button"
                              onClick={handleRemoveImage}
                              className="px-2.5 py-1.5 rounded-lg border border-[#fad2cf] bg-[#fef1f0] hover:bg-[#fce8e6] text-xs font-semibold text-[#c5221f] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Remove</span>
                            </button>
                          </div>
                        </div>
                        <Input
                          placeholder="Photo caption or credit (optional)..."
                          value={imageCaption}
                          onChange={(e) => setImageCaption(e.target.value)}
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full min-h-[104px] rounded-xl border-2 border-dashed border-[#dadce0] hover:border-[#1a73e8] bg-[#f8fafd] hover:bg-[#eef4ff]/60 transition-colors p-4 flex flex-col items-center justify-center gap-1.5 cursor-pointer text-center"
                  >
                    <ImagePlus className="w-6 h-6 text-[#1a73e8]" />
                    <span className="text-sm font-bold text-black">
                      Click to upload story photo
                    </span>
                    <span className="text-xs text-[#262626]">
                      JPG, PNG, or WebP up to 6 MB
                    </span>
                  </button>
                )}
              </div>

              {/* 5. Story Copy / Full Content */}
              <div>
                <label
                  htmlFor="composer-body"
                  className="block text-xs sm:text-sm font-bold text-black mb-1.5"
                >
                  Story Copy / Full Content (Optional)
                </label>
                <textarea
                  id="composer-body"
                  rows={7}
                  placeholder="Write the full report or paste reporter dispatches here..."
                  value={bodyContent}
                  onChange={(e) => setBodyContent(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm font-medium bg-white border border-[#dadce0] rounded-xl text-black placeholder-[#52525b] focus:outline-none focus:border-[#1a73e8] focus:ring-2 focus:ring-[#1a73e8]/15 font-sans resize-y"
                />
              </div>

              {/* 6. Editing Needed Checkbox */}
              <label
                htmlFor="composer-editing-needed"
                className={`flex items-start gap-3 p-4 rounded-xl border cursor-pointer transition-colors ${
                  editingNeeded
                    ? 'bg-[#fef7e0] border-[#fbbc04]'
                    : 'bg-[#f8fafd] border-[#e0e3e7] hover:border-[#bdc1c6]'
                }`}
              >
                <input
                  id="composer-editing-needed"
                  type="checkbox"
                  checked={editingNeeded}
                  onChange={(e) => setEditingNeeded(e.target.checked)}
                  className="mt-0.5 w-5 h-5 rounded border-[#bdc1c6] text-[#1a73e8] focus:ring-[#1a73e8] cursor-pointer shrink-0"
                />
                <span className="space-y-0.5">
                  <span className="block text-sm font-bold text-black">
                    Editing Needed
                  </span>
                  <span className="block text-xs text-[#1f1f1f]">
                    {editingNeeded
                      ? 'Checked: This story will be sent to the Pending Review queue for sub-editor editing before publication.'
                      : 'Unchecked: This story will be published directly without waiting in the review queue.'}
                  </span>
                </span>
              </label>

              {/* Byline / Author badge */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#1f1f1f] bg-[#f8fafd] p-3 rounded-xl border border-[#e0e3e7]">
                <span>
                  Byline:{' '}
                  <strong className="text-black">
                    {user?.displayName || 'Editorial Desk'}
                  </strong>
                  <span className="mx-1.5 text-[#70757a]">·</span>
                  <span>{currentTenant.organizationName}</span>
                </span>
                <span
                  className={`flex items-center gap-1 font-bold ${
                    editingNeeded ? 'text-[#b06000]' : 'text-[#137333]'
                  }`}
                >
                  {editingNeeded ? (
                    <>
                      <Clock className="w-3.5 h-3.5" />
                      <span>Routes to Pending Review</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Direct Publishing Enabled</span>
                    </>
                  )}
                </span>
              </div>
            </div>

            {/* Action Bar */}
            <div className="px-4 sm:px-6 py-4 bg-[#f8fafd] border-t border-[#e0e3e7] flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onNavigate('/dashboard')}
                disabled={isSubmitting}
                className="w-full sm:w-auto justify-center min-h-[44px]"
              >
                Cancel
              </Button>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<FileEdit className="w-4 h-4" />}
                  onClick={() => handleSubmit(true)}
                  disabled={isSubmitting || !headline.trim()}
                  className="w-full sm:w-auto justify-center min-h-[44px]"
                >
                  Save as Draft
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={editingNeeded ? <ClipboardCheck className="w-4 h-4" /> : <Send className="w-4 h-4" />}
                  onClick={() => handleSubmit(false)}
                  disabled={isSubmitting || !headline.trim()}
                  className="w-full sm:w-auto justify-center min-h-[44px]"
                >
                  {isSubmitting
                    ? editingNeeded
                      ? 'Submitting...'
                      : 'Publishing...'
                    : editingNeeded
                    ? 'Send to Pending Review'
                    : 'Publish Story'}
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
