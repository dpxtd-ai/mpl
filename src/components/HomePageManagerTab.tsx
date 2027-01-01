import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, ImagePlus, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import {
  compressSlidePhoto,
  removeHomeSlide,
  sanitizeId,
  saveHomeSlide,
  saveTeamProfile,
} from '../lib/cricketService';
import type { HomeSlide, TeamProfile } from '../types/cricket';

interface HomePageManagerTabProps {
  profile: TeamProfile;
  slides: HomeSlide[];
  busy: boolean;
  setBusy: (v: boolean) => void;
  showNotice: (type: 'ok' | 'err', text: string) => void;
}

export function HomePageManagerTab({
  profile,
  slides,
  busy,
  setBusy,
  showNotice,
}: HomePageManagerTabProps) {
  const [name, setName] = useState(profile.name);
  const [division, setDivision] = useState(profile.division);
  const [homeGround, setHomeGround] = useState(profile.homeGround);
  const [tagline, setTagline] = useState(profile.tagline);

  const [slideTitle, setSlideTitle] = useState('');
  const [slideSubtitle, setSlideSubtitle] = useState('');
  const [slideImage, setSlideImage] = useState('');

  const [editingSlideId, setEditingSlideId] = useState<string | null>(null);
  const [editSlideTitle, setEditSlideTitle] = useState('');
  const [editSlideSubtitle, setEditSlideSubtitle] = useState('');
  const [editSlideImage, setEditSlideImage] = useState('');

  useEffect(() => {
    setName(profile.name);
    setDivision(profile.division);
    setHomeGround(profile.homeGround);
    setTagline(profile.tagline);
  }, [profile.id, profile.name, profile.division, profile.homeGround, profile.tagline]);

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      showNotice('err', 'League name must be at least 2 characters.');
      return;
    }
    setBusy(true);
    try {
      await saveTeamProfile({
        ...profile,
        name: name.trim(),
        division: division.trim() || profile.division,
        homeGround: homeGround.trim() || profile.homeGround,
        tagline: tagline.trim(),
      });
      showNotice('ok', 'Home page details updated.');
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to save home page details.');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadSlide = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const compressed = await compressSlidePhoto(file);
      setSlideImage(compressed);
      showNotice('ok', 'Slide image resized and ready to add.');
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to process image.');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleAddSlide = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slideImage.trim()) {
      showNotice('err', 'Upload a photo or paste an HTTPS image URL first.');
      return;
    }
    setBusy(true);
    try {
      const nextOrder =
        slides.length > 0 ? Math.max(...slides.map((s) => s.sortOrder)) + 1 : 1;
      await saveHomeSlide({
        id: sanitizeId(`slide-${Date.now()}`),
        title: slideTitle.trim(),
        subtitle: slideSubtitle.trim(),
        imageUrl: slideImage.trim(),
        sortOrder: nextOrder,
        isPublic: true,
      });
      setSlideTitle('');
      setSlideSubtitle('');
      setSlideImage('');
      showNotice('ok', 'Added new slide to the Home Page carousel.');
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Could not add slide.');
    } finally {
      setBusy(false);
    }
  };

  const handleMove = async (index: number, delta: -1 | 1) => {
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= slides.length) return;
    const current = slides[index];
    const swap = slides[targetIndex];
    setBusy(true);
    try {
      await Promise.all([
        saveHomeSlide({ ...current, sortOrder: swap.sortOrder === current.sortOrder ? targetIndex + 1 : swap.sortOrder }),
        saveHomeSlide({ ...swap, sortOrder: current.sortOrder === swap.sortOrder ? index + 1 : current.sortOrder }),
      ]);
      showNotice('ok', 'Slide order updated.');
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Could not reorder slides.');
    } finally {
      setBusy(false);
    }
  };

  const handleStartEditSlide = (slide: HomeSlide) => {
    setEditingSlideId(slide.id);
    setEditSlideTitle(slide.title);
    setEditSlideSubtitle(slide.subtitle);
    setEditSlideImage(slide.imageUrl);
  };

  const handleUploadEditSlide = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const compressed = await compressSlidePhoto(file);
      setEditSlideImage(compressed);
      showNotice('ok', 'Replacement image resized and ready to save.');
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to process image.');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleSaveEditSlide = async (slide: HomeSlide) => {
    if (!editSlideImage.trim()) {
      showNotice('err', 'Slide image cannot be empty.');
      return;
    }
    setBusy(true);
    try {
      await saveHomeSlide({
        ...slide,
        title: editSlideTitle.trim(),
        subtitle: editSlideSubtitle.trim(),
        imageUrl: editSlideImage.trim(),
      });
      setEditingSlideId(null);
      showNotice('ok', 'Slide updated.');
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Could not update slide.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (slide: HomeSlide) => {
    setBusy(true);
    try {
      await removeHomeSlide(slide.id);
      if (editingSlideId === slide.id) setEditingSlideId(null);
      showNotice('ok', 'Slide removed from Home Page.');
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Could not remove slide.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      <form onSubmit={handleSaveDetails} className="space-y-3 pb-6 border-b border-[#DCE3DE]">
        <p className="text-xs font-semibold text-[#141E1A]">Home page headline details</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <input
            required
            disabled={busy}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="League title"
            className="px-3 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A]"
          />
          <input
            required
            disabled={busy}
            value={division}
            onChange={(e) => setDivision(e.target.value)}
            placeholder="Division / subtitle"
            className="px-3 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A]"
          />
        </div>
        <input
          required
          disabled={busy}
          value={homeGround}
          onChange={(e) => setHomeGround(e.target.value)}
          placeholder="Home ground / venue"
          className="w-full px-3 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A]"
        />
        <textarea
          rows={2}
          disabled={busy}
          value={tagline}
          onChange={(e) => setTagline(e.target.value)}
          placeholder="Short tagline shown on the home page"
          className="w-full px-3 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A]"
        />
        <button
          type="submit"
          disabled={busy}
          className="px-4 py-2 text-xs font-medium bg-[#141E1A] text-white rounded-md hover:bg-[#23322C] disabled:opacity-50 cursor-pointer"
        >
          Save Home Details
        </button>
      </form>

      <form onSubmit={handleAddSlide} className="space-y-4 pb-6 border-b border-[#DCE3DE]">
        <p className="text-xs font-semibold text-[#141E1A]">Add slideshow image</p>

        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          {slideImage ? (
            <img
              src={slideImage}
              alt="Slide preview"
              className="w-full sm:w-44 aspect-[16/10] rounded-md object-cover border border-[#DCE3DE] shrink-0"
            />
          ) : (
            <span className="w-full sm:w-44 aspect-[16/10] rounded-md bg-[#EEF2EF] border border-[#DCE3DE] inline-flex items-center justify-center text-[#4B5B54] shrink-0">
              <ImagePlus className="w-6 h-6" aria-hidden="true" />
            </span>
          )}
          <div className="flex-1 space-y-2">
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#CBD5CE] bg-white text-[#141E1A] rounded-md hover:bg-[#F6F8F6] cursor-pointer">
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Upload Slide Photo</span>
              <input
                type="file"
                accept="image/*"
                disabled={busy}
                onChange={handleUploadSlide}
                className="hidden"
              />
            </label>
            <input
              type="url"
              disabled={busy}
              value={slideImage.startsWith('data:') ? '' : slideImage}
              onChange={(e) => setSlideImage(e.target.value)}
              placeholder="Or paste HTTPS image URL"
              className="w-full px-3 py-1.5 text-xs border border-[#DCE3DE] rounded-md text-[#141E1A]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <input
            disabled={busy}
            value={slideTitle}
            onChange={(e) => setSlideTitle(e.target.value)}
            maxLength={80}
            placeholder="Caption title (optional)"
            className="px-3 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A]"
          />
          <input
            disabled={busy}
            value={slideSubtitle}
            onChange={(e) => setSlideSubtitle(e.target.value)}
            maxLength={140}
            placeholder="Caption subtitle (optional)"
            className="px-3 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A]"
          />
        </div>

        <button
          type="submit"
          disabled={busy || !slideImage.trim()}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#124E36] text-white rounded-md hover:bg-[#0D3C2A] disabled:opacity-40 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          Add Slide to Home Page
        </button>
      </form>

      <div className="space-y-3">
        <p className="text-xs font-semibold text-[#141E1A]">
          Custom slideshow images ({slides.length})
        </p>

        {slides.length === 0 ? (
          <p className="text-xs text-[#4B5B54] py-3 border-t border-[#DCE3DE]">
            Default league photos are currently showing in the slideshow. Add a custom image above to replace them.
          </p>
        ) : (
          <ul className="divide-y divide-[#DCE3DE] border-t border-b border-[#DCE3DE]">
            {slides.map((slide, idx) => (
              <li key={slide.id} className="py-3 space-y-3">
                <div className="flex items-center gap-3">
                  <img
                    src={editingSlideId === slide.id ? editSlideImage || slide.imageUrl : slide.imageUrl}
                    alt={slide.title || `Slide ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-20 aspect-[16/10] rounded-sm object-cover bg-[#EEF2EF] border border-[#DCE3DE] shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-[#141E1A] truncate">
                      {slide.title || `Slide ${idx + 1}`}
                    </p>
                    {slide.subtitle && (
                      <p className="text-xs text-[#4B5B54] truncate">{slide.subtitle}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={busy || idx === 0}
                      onClick={() => void handleMove(idx, -1)}
                      aria-label="Move slide up"
                      className="p-1.5 text-[#4B5B54] hover:text-[#141E1A] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={busy || idx === slides.length - 1}
                      onClick={() => void handleMove(idx, 1)}
                      aria-label="Move slide down"
                      className="p-1.5 text-[#4B5B54] hover:text-[#141E1A] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        editingSlideId === slide.id
                          ? setEditingSlideId(null)
                          : handleStartEditSlide(slide)
                      }
                      aria-label="Edit slide"
                      className="p-1.5 text-[#4B5B54] hover:text-[#124E36] cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDelete(slide)}
                      aria-label="Delete slide"
                      className="p-1.5 text-[#4B5B54] hover:text-[#9E2A2B] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {editingSlideId === slide.id && (
                  <div className="p-3 rounded-md bg-[#F6F8F6] border border-[#DCE3DE] space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-[#CBD5CE] bg-white text-[#141E1A] rounded-md hover:bg-[#FAFBF9] cursor-pointer">
                        <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Replace Photo</span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={busy}
                          onChange={handleUploadEditSlide}
                          className="hidden"
                        />
                      </label>
                      <input
                        type="url"
                        disabled={busy}
                        value={editSlideImage.startsWith('data:') ? '' : editSlideImage}
                        onChange={(e) => setEditSlideImage(e.target.value)}
                        placeholder="Or paste new HTTPS image URL"
                        className="flex-1 min-w-[180px] px-2.5 py-1.5 text-xs border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        disabled={busy}
                        maxLength={80}
                        value={editSlideTitle}
                        onChange={(e) => setEditSlideTitle(e.target.value)}
                        placeholder="Caption title"
                        className="px-2.5 py-1.5 text-xs border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                      />
                      <input
                        disabled={busy}
                        maxLength={140}
                        value={editSlideSubtitle}
                        onChange={(e) => setEditSlideSubtitle(e.target.value)}
                        placeholder="Caption subtitle"
                        className="px-2.5 py-1.5 text-xs border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSaveEditSlide(slide)}
                        className="px-3 py-1.5 text-xs font-medium bg-[#124E36] text-white rounded-md hover:bg-[#0D3C2A] disabled:opacity-50 cursor-pointer"
                      >
                        Save Slide
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setEditingSlideId(null)}
                        className="px-3 py-1.5 text-xs font-medium border border-[#DCE3DE] bg-white text-[#4B5B54] rounded-md cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
