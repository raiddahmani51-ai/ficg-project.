import {useState} from 'react';
import {DossierItem} from '../data/gta6Data';
import {BookmarksDrawer} from './BookmarksDrawer';
import {DossierDrawer} from './DossierDrawer';
import {EventsAndMapView} from './EventsAndMapView';
import {NewsArchiveView} from './NewsArchiveView';
import {OverviewPage} from './OverviewPage';
import {SecretCodesVault} from './SecretCodesVault';

type Gta6SubSection = 'overview' | 'news' | 'events' | 'codes';

export function Gta6HubView() {
  const [subSection, setSubSection] = useState<Gta6SubSection>('overview');
  const [activeDossier, setActiveDossier] = useState<DossierItem | null>(null);
  const [bookmarksOpen, setBookmarksOpen] = useState(false);
  const [savedDossierIds, setSavedDossierIds] = useState<string[]>([]);
  const [savedCodeIds, setSavedCodeIds] = useState<string[]>([]);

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

  const tabs: {id: Gta6SubSection; label: string}[] = [
    {id: 'overview', label: 'ملف GTA 6 الرئيسي'},
    {id: 'news', label: 'التسريبات والأخبار'},
    {id: 'events', label: 'خريطة ليونيدا والأحداث'},
    {id: 'codes', label: 'أكواد GTA 6 السرية'},
  ];

  return (
    <div className="bg-[#0D0D10] text-[#F4F2ED]">
      {/* Sub-navigation bar preserving full original GTA 6 experience */}
      <div className="border-b border-white/10 bg-[#141418]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-1.5">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubSection(tab.id)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                  subSection === tab.id
                    ? 'bg-[#F43F5E] text-white'
                    : 'text-[#9CA3AF] hover:text-[#F4F2ED]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setBookmarksOpen(true)}
            className="text-xs font-semibold text-[#FB7185] hover:underline cursor-pointer"
          >
            محفوظات GTA 6 ({savedDossierIds.length + savedCodeIds.length})
          </button>
        </div>
      </div>

      {subSection === 'overview' && (
        <OverviewPage
          onNavigate={setSubSection}
          onOpenDossier={setActiveDossier}
          savedDossierIds={savedDossierIds}
          onToggleSaveDossier={toggleSaveDossier}
        />
      )}

      {subSection === 'news' && (
        <NewsArchiveView
          onOpenDossier={setActiveDossier}
          savedDossierIds={savedDossierIds}
          onToggleSaveDossier={toggleSaveDossier}
        />
      )}

      {subSection === 'events' && <EventsAndMapView />}

      {subSection === 'codes' && (
        <SecretCodesVault
          savedCodeIds={savedCodeIds}
          onToggleSaveCode={toggleSaveCode}
        />
      )}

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
        onGoToCodes={() => setSubSection('codes')}
      />
    </div>
  );
}
