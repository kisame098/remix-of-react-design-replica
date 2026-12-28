import { lazy, Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import { DashboardSidebar } from './DashboardSidebar';
import { ChargementPage } from './ChargementPage';
import { BandeauDonneesEnregistrees } from './BandeauDonneesEnregistrees';
import { BandeauAbonnement } from './BandeauAbonnement';
import { AnnonceSiteWeb } from './AnnonceSiteWeb';
import { useSchool } from '@/contexts/SchoolContext';
import { useAuth } from '@/hooks/useAuth';
import { accesGuide } from '@/lib/guide';
import { FiletGuide } from '@/guide/FiletGuide';

// Chargé seulement pour les comptes qui y ont droit (directeur et personnel).
const Guide = lazy(() => import('@/guide/Guide'));

export const DashboardLayout = () => {
  // Une seule annonce pour tout le tableau de bord : les écrans de l'école
  // lisent tous le même contexte, la date vaut donc pour l'ensemble.
  const { instantaneLe } = useSchool();
  const { school, accountRole, staffPermissions } = useAuth();
  const avecGuide = accesGuide(school, accountRole, staffPermissions);

  return (
    <div className="flex h-screen bg-background overflow-hidden">
      <DashboardSidebar />
      <main className="flex-1 min-h-0 overflow-y-auto relative">
        {/* Fin d'essai ou d'abonnement proche : visible sur tous les écrans de l'école. */}
        <BandeauAbonnement />
        {/* Lancement du Site web : annonce aux directeurs pendant 24 h. */}
        <AnnonceSiteWeb />
        {instantaneLe && (
          <div className="px-4 pt-4 md:px-6">
            <BandeauDonneesEnregistrees enregistreLe={instantaneLe} />
          </div>
        )}

        {/* Suspense ICI et pas seulement au sommet de l'application : pendant
            le chargement d'un écran, le menu latéral reste en place au lieu
            de disparaître avec le reste de la page. */}
        <Suspense fallback={<ChargementPage />}>
          <Outlet />
        </Suspense>
      </main>
      {avecGuide && <FiletGuide><Suspense fallback={null}><Guide /></Suspense></FiletGuide>}
    </div>
  );
};
