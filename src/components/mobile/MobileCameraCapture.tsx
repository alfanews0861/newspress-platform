/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * NewsPress Phase 13 — Mobile Camera Capture & Evidence Component
 * Simulates mobile camera shutter, gallery selection, user-disclosed GPS tagging,
 * and media metadata preservation with zero generative AI manipulation.
 */

import React, { useState } from 'react';
import { Camera, Image as ImageIcon, MapPin, Check, X, ShieldAlert, Sparkles } from 'lucide-react';
import { MobileEvidenceItem, EvidenceLocation } from '../../types/mobile';
import { MobileUploadManager } from '../../services/mobileUploadManager';

interface MobileCameraCaptureProps {
  tenantId: string;
  reporterId: string;
  storyId?: string;
  assignmentId?: string;
  onEvidenceCaptured: (item: MobileEvidenceItem) => void;
  onCancel?: () => void;
}

const SAMPLE_PHOTO_PRESETS = [
  {
    title: 'Metro Transit Platform Incident',
    uri: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?w=800&auto=format&fit=crop&q=80',
    location: { latitude: 40.7527, longitude: -73.9772, label: 'Grand Central Station Platform 4B', timestamp: new Date().toISOString(), disclosedByUser: true },
  },
  {
    title: 'City Council Public Hearing',
    uri: 'https://images.unsplash.com/photo-1541872703-74c5e44368f9?w=800&auto=format&fit=crop&q=80',
    location: { latitude: 40.7128, longitude: -74.0060, label: 'City Hall Chamber Room 302', timestamp: new Date().toISOString(), disclosedByUser: true },
  },
  {
    title: 'High Street Bridge Repair Site',
    uri: 'https://images.unsplash.com/photo-1504307651254-35680f356dfd?w=800&auto=format&fit=crop&q=80',
    location: { latitude: 40.7061, longitude: -73.9969, label: 'Brooklyn Bridge Northern Pylon', timestamp: new Date().toISOString(), disclosedByUser: true },
  },
];

export const MobileCameraCapture: React.FC<MobileCameraCaptureProps> = ({
  tenantId,
  reporterId,
  storyId,
  assignmentId,
  onEvidenceCaptured,
  onCancel,
}) => {
  const [selectedPresetIndex, setSelectedPresetIndex] = useState<number>(0);
  const [caption, setCaption] = useState<string>('Uncropped field photograph');
  const [includeGps, setIncludeGps] = useState<boolean>(true);
  const [capturedPhotoUri, setCapturedPhotoUri] = useState<string | null>(null);

  const handleSnapPhoto = () => {
    const preset = SAMPLE_PHOTO_PRESETS[selectedPresetIndex];
    setCapturedPhotoUri(preset.uri);
    setCaption(preset.title);
  };

  const handleAttach = () => {
    if (!capturedPhotoUri) return;

    const preset = SAMPLE_PHOTO_PRESETS[selectedPresetIndex];
    const loc: EvidenceLocation | undefined = includeGps
      ? {
          latitude: preset.location.latitude,
          longitude: preset.location.longitude,
          label: preset.location.label,
          accuracyMeters: 4.5,
          timestamp: new Date().toISOString(),
          disclosedByUser: true,
        }
      : undefined;

    const item = MobileUploadManager.createEvidenceItem({
      tenantId,
      reporterId,
      type: 'PHOTO',
      fileName: `field_photo_${Date.now()}.jpg`,
      mimeType: 'image/jpeg',
      fileSizeBytes: 2450000,
      dataUri: capturedPhotoUri,
      caption,
      notes: `Captured via Mobile Lens. GPS Tagged: ${includeGps ? 'YES' : 'NO'}`,
      storyId,
      assignmentId,
      location: loc,
    });

    onEvidenceCaptured(item);
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-[#e0e3e7] dark:border-slate-800 rounded-xl p-4 text-[#202124] dark:text-white space-y-4 font-sans shadow-xs">
      <div className="flex items-center justify-between pb-2 border-b border-[#e0e3e7] dark:border-slate-800">
        <div className="flex items-center space-x-2">
          <div className="p-2 rounded-full bg-[#e8f0fe] text-[#1a73e8] dark:bg-blue-500/20 dark:text-[#8ab4f8]">
            <Camera className="w-5 h-5" />
          </div>
          <div>
            <h4 className="font-semibold text-sm text-[#202124] dark:text-slate-100">Field Camera &amp; Evidence Capture</h4>
            <p className="text-xs text-[#5f6368] dark:text-slate-400">Authentic unmanipulated photo verification</p>
          </div>
        </div>
      </div>

      {!capturedPhotoUri ? (
        <div className="space-y-3">
          <label className="block text-xs font-medium text-[#3c4043] dark:text-slate-400">Select Field Scene / Lens Target</label>
          <div className="grid grid-cols-3 gap-2">
            {SAMPLE_PHOTO_PRESETS.map((preset, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setSelectedPresetIndex(idx)}
                className={`relative rounded-lg overflow-hidden border-2 transition-all p-1 text-left cursor-pointer ${
                  selectedPresetIndex === idx
                    ? 'border-[#1a73e8] bg-[#e8f0fe]/60 dark:bg-slate-800/80'
                    : 'border-[#e0e3e7] bg-[#f8fafd] hover:border-[#bdc1c6] dark:border-slate-800 dark:bg-slate-950 dark:hover:border-slate-700'
                }`}
              >
                <img
                  src={preset.uri}
                  alt={preset.title}
                  className="w-full h-16 object-cover rounded"
                />
                <p className="text-[10px] text-[#202124] dark:text-slate-300 font-medium truncate mt-1">{preset.title}</p>
              </button>
            ))}
          </div>

          <div className="pt-2 flex justify-center">
            <button
              type="button"
              onClick={handleSnapPhoto}
              className="flex items-center space-x-2 px-6 py-2.5 bg-[#1a73e8] hover:bg-[#1557b0] active:scale-95 text-white font-bold rounded-lg text-sm transition shadow-sm cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              <span>Capture Photo Evidence</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Photo Preview */}
          <div className="relative rounded-lg overflow-hidden border border-[#e0e3e7] dark:border-slate-800 bg-slate-950 max-h-56">
            <img
              src={capturedPhotoUri}
              alt="Preview"
              className="w-full h-44 object-cover"
            />
            <div className="absolute top-2 right-2 bg-slate-950/80 backdrop-blur-md px-2 py-1 rounded text-[10px] text-slate-200 font-mono border border-slate-700">
              Raw JPEG • 2.45 MB
            </div>
          </div>

          {/* Caption Input */}
          <div>
            <label className="block text-xs font-medium text-[#3c4043] dark:text-slate-400 mb-1">Caption / Field Description</label>
            <input
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Describe what this photograph documents..."
              className="w-full px-3 py-1.5 bg-white dark:bg-slate-950 border border-[#dadce0] dark:border-slate-800 rounded-lg text-xs text-[#202124] dark:text-slate-200 focus:outline-none focus:border-[#1a73e8]"
            />
          </div>

          {/* GPS Location Opt-in */}
          <div className="flex items-start space-x-2 p-2.5 bg-[#f8fafd] dark:bg-slate-950 rounded-lg border border-[#e0e3e7] dark:border-slate-800/80">
            <input
              type="checkbox"
              id="gps-opt"
              checked={includeGps}
              onChange={(e) => setIncludeGps(e.target.checked)}
              className="mt-0.5 rounded border-[#dadce0] text-[#1a73e8] focus:ring-[#1a73e8]"
            />
            <label htmlFor="gps-opt" className="text-xs text-[#3c4043] dark:text-slate-300 cursor-pointer">
              <span className="font-semibold text-[#202124] dark:text-slate-100 flex items-center space-x-1">
                <MapPin className="w-3.5 h-3.5 text-[#1a73e8] dark:text-[#8ab4f8]" />
                <span>Attach GPS Verification Coordinates</span>
              </span>
              <span className="block text-[11px] text-[#5f6368] dark:text-slate-400 mt-0.5">
                {SAMPLE_PHOTO_PRESETS[selectedPresetIndex].location.label}
              </span>
            </label>
          </div>

          <div className="flex justify-between items-center pt-2">
            <button
              type="button"
              onClick={() => setCapturedPhotoUri(null)}
              className="px-3 py-1.5 text-xs font-medium text-[#5f6368] hover:text-[#202124] dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
            >
              Retake
            </button>
            <div className="flex space-x-2">
              {onCancel && (
                <button
                  type="button"
                  onClick={onCancel}
                  className="px-3 py-1.5 text-xs font-medium text-[#5f6368] hover:text-[#202124] dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
              )}
              <button
                type="button"
                onClick={handleAttach}
                className="flex items-center space-x-1.5 px-4 py-2 bg-[#1a73e8] hover:bg-[#1557b0] active:scale-95 text-white font-bold rounded-lg text-xs transition shadow-xs cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Save Evidence to Story</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
