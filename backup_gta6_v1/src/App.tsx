/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {useEffect, useState} from 'react';
import {BookmarksDrawer} from './components/BookmarksDrawer';
import {DossierDrawer} from './components/DossierDrawer';
import {EventsAndMapView} from './components/EventsAndMapView';
import {AppSection, Navbar} from './components/Navbar';
import {NewsArchiveView} from './components/NewsArchiveView';
import {OverviewPage} from './components/OverviewPage';
import {SecretCodesVault} from './components/SecretCodesVault';
import {DossierItem} from './data/gta6Data';

const SAVED_DOSSIERS_KEY = 'vice_intel_saved_dossiers_v1';
const SAVED_CODES_KEY = 'vice_intel_saved_codes_v1';

function readStoredIds(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [activeSection, setActiveSection] = useState<AppSection>('overview');
  const [activeDossier, setActiveDossier] = useState<DossierItem | null>(null);
  const [bookmarksOpen, setBookmarksOpen] = useState(false);

  const [savedDossierIds, setSavedDossierIds] = useState<string[]>(() =>
    readStoredIds(SAVED_DOSSIERS_KEY)
  );
  const [savedCodeIds, setSavedCodeIds] = useState<string[]>(() =>
    readStoredIds(SAVED_CODES_KEY)
  );

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_DOSSIERS_KEY, JSON.stringify(savedDossierIds));
    } catch {
      // Ignore storage quota issues
    }
  }, [savedDossierIds]);

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_CODES_KEY, JSON.stringify(savedCodeIds));
    } catch {
      // Ignore storage quota issues
    }
  }, [savedCodeIds]);

  const toggleSaveDossier = (id: string) => {
    setSavedDossierIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSaveCode = (id: string) => {
    setSavedCodeIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const totalSaved = savedDossierIds.length + savedCodeIds.length;

  return (
    <div className="min-h-screen flex flex-col bg-[#0D0D10] text-[#F4F2ED]">
      <Navbar
        activeSection={activeSection}
        onNavigate={setActiveSection}
        savedCount={totalSaved}
        onOpenBookmarks={() => setBookmarksOpen(true)}
      />

      <main className="flex-1">
        {activeSection === 'overview' && (
          <OverviewPage
            onNavigate={setActiveSection}
            onOpenDossier={setActiveDossier}
            savedDossierIds={savedDossierIds}
            onToggleSaveDossier={toggleSaveDossier}
          />
        )}

        {activeSection === 'news' && (
          <NewsArchiveView
            onOpenDossier={setActiveDossier}
            savedDossierIds={savedDossierIds}
            onToggleSaveDossier={toggleSaveDossier}
          />
        )}

        {activeSection === 'events' && <EventsAndMapView />}

        {activeSection === 'codes' && (
          <SecretCodesVault
            savedCodeIds={savedCodeIds}
            onToggleSaveCode={toggleSaveCode}
          />
        )}
      </main>

      <footer className="mt-16 border-t border-white/10 bg-[#0D0D10]">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="text-xs text-[#9CA3AF]">
            فايس إنتل 6 — أرشيف مستقل لتوثيق أخبار وتسريبات وأسرار Grand Theft Auto VI باللغة العربية.
          </div>
          <div className="flex flex-wrap items-center gap-5 text-xs text-[#9CA3AF]">
            <button
              type="button"
              onClick={() => {
                setActiveSection('news');
                window.scrollTo({top: 0, behavior: 'smooth'});
              }}
              className="hover:text-[#F4F2ED] cursor-pointer"
            >
              الأخبار والتسريبات
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveSection('events');
                window.scrollTo({top: 0, behavior: 'smooth'});
              }}
              className="hover:text-[#F4F2ED] cursor-pointer"
            >
              خريطة ليونيدا
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveSection('codes');
                window.scrollTo({top: 0, behavior: 'smooth'});
              }}
              className="hover:text-[#F4F2ED] cursor-pointer"
            >
              الأكواد السرية
            </button>
          </div>
        </div>
      </footer>

      <DossierDrawer
        item={activeDossier}
        isSaved={activeDossier ? savedDossierIds.includes(activeDossier.id) : false}
        onToggleSave={toggleSaveDossier}
        onClose={() => setActiveDossier(null)}
      />

      <BookmarksDrawer
        open={bookmarksOpen}
        onClose={() => setBookmarksOpen(false)}
        savedDossierIds={savedDossierIds}
        savedCodeIds={savedCodeIds}
        onRemoveDossier={toggleSaveDossier}
        onRemoveCode={toggleSaveCode}
        onOpenDossier={(item) => setActiveDossier(item)}
        onGoToCodes={() => {
          setActiveSection('codes');
          window.scrollTo({top: 0, behavior: 'smooth'});
        }}
      />
    </div>
  );
}
